from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from redis.exceptions import RedisError

from app.common.errors import BusinessError
from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth import password_reset, service
from app.modules.auth.dependencies import SESSION_COOKIE, RedisClient, current_account
from app.modules.auth.registration import (
    FLOW_TTL,
    RegistrationFlow,
    VerificationFlow,
    clear_flow,
    limit,
)
from app.modules.auth.schemas import (
    AccountData,
    CaptchaData,
    Contact,
    LoginCaptcha,
    PasswordLogin,
    Registration,
    RegistrationStatus,
    ResetPassword,
    ResetStatus,
    SendCode,
    SentCode,
    SessionAccount,
    VerifyCode,
)

router = APIRouter(prefix="/auth", tags=["账号"])
errors = {status: {"model": ApiResponse[None]} for status in (422, 429, 500)}


async def _issue_cookie(
    request: Request, response: Response, redis: RedisClient, account: SessionAccount
) -> None:
    token = await service.start_session(redis, account, request.cookies.get(SESSION_COOKIE))
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=service.SESSION_TTL,
        path="/api/v1",
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="strict",
    )


async def _clear_registration(request: Request, response: Response, redis: RedisClient) -> None:
    if token := request.cookies.get(SIGNUP_COOKIE):
        await clear_flow(redis, token)
        response.delete_cookie(SIGNUP_COOKIE, path="/api/v1/auth", httponly=True, samesite="strict")


async def _limit(request: Request, redis: RedisClient) -> None:
    await service.limit_attempts(redis, request.client.host if request.client else "unknown")


SIGNUP_COOKIE = "two_to_registration"
RESET_COOKIE = "two_to_password_reset"
LOGIN_COOKIES = {"login": "two_to_login", "password": "two_to_password_challenge"}
registration_errors = {
    **errors,
    400: {"model": ApiResponse[None]},
    503: {"model": ApiResponse[None]},
}


def _set_flow_cookie(request: Request, response: Response, name: str, token: str) -> None:
    response.set_cookie(
        name,
        token,
        max_age=FLOW_TTL,
        path="/api/v1/auth",
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="strict",
    )


def _flow(request: Request, redis: RedisClient, contact: Contact) -> RegistrationFlow:
    return RegistrationFlow(
        redis,
        request.app.state.settings,
        contact,
        request.client.host if request.client else "unknown",
        request.cookies.get(SIGNUP_COOKIE),
    )


@router.post(
    "/registration-captcha",
    operation_id="registrationCaptcha",
    summary="获取注册滑块拼图，刷新后旧图失效",
    responses=registration_errors,
)
async def registration_captcha(
    contact: Contact, request: Request, response: Response, redis: RedisClient
) -> ApiResponse[CaptchaData]:
    flow = _flow(request, redis, contact)
    request.app.state.registration_delivery.require_channel(contact.channel)
    puzzle = await flow.puzzle()
    _set_flow_cookie(request, response, SIGNUP_COOKIE, flow.token)
    return success(request, puzzle)


@router.post(
    "/send-registration-code",
    operation_id="sendRegistrationCode",
    summary="校验拼图并发送注册邮件或短信",
    responses=registration_errors,
)
async def send_registration_code(
    data: SendCode, request: Request, redis: RedisClient
) -> ApiResponse[SentCode]:
    result = await _flow(request, redis, data).send(data, request.app.state.registration_delivery)
    request.state.logger.info("注册验证码发送已受理 channel=%s", data.channel)
    return success(request, result, "验证码发送已受理")


@router.post(
    "/verify-registration-code",
    operation_id="verifyRegistrationCode",
    summary="验证联系方式，已有账号转登录",
    responses=registration_errors,
)
async def verify_registration_code(
    data: VerifyCode, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[RegistrationStatus]:
    flow = _flow(request, redis, data)
    await flow.verify(data)
    status = await service.registration_status(db, flow)
    request.state.logger.info("注册验证码验证成功 channel=%s", data.channel)
    return success(request, status)


@router.post(
    "/registration-status",
    operation_id="registrationStatus",
    summary="恢复本次注册步骤与倒计时",
    responses=errors,
)
async def registration_status(
    contact: Contact, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[RegistrationStatus]:
    flow = _flow(request, redis, contact)
    await limit(redis, "status", flow.client, 60)
    return success(request, await service.registration_status(db, flow))


@router.post(
    "/register",
    operation_id="register",
    summary="使用已验证的联系方式和协议版本注册并登录",
    dependencies=[Depends(_limit)],
    responses={**registration_errors, 409: {"model": ApiResponse[None]}},
)
async def register(
    credentials: Registration,
    request: Request,
    response: Response,
    db: Database,
    redis: RedisClient,
) -> ApiResponse[AccountData]:
    flow = _flow(request, redis, credentials)
    account = await service.register(db, credentials, flow)
    try:
        await flow.completed()
        await _clear_login(request, response, redis)
        await _issue_cookie(request, response, redis, account)
    except (RedisError, OSError):
        raise BusinessError(503, "11012", "账号已创建，请使用刚设置的密码登录。") from None
    request.state.logger.info("账号注册成功 channel=%s", credentials.channel)
    return success(request, account, "注册成功")


def _login_flow(
    request: Request,
    redis: RedisClient,
    contact: Contact,
    purpose: Literal["login", "password"] = "login",
) -> VerificationFlow:
    return VerificationFlow(
        redis,
        request.app.state.settings,
        contact,
        request.client.host if request.client else "unknown",
        request.cookies.get(LOGIN_COOKIES[purpose]),
        purpose=purpose,
    )


async def _clear_login(request: Request, response: Response, redis: RedisClient) -> None:
    for purpose, name in {**LOGIN_COOKIES, "reset": RESET_COOKIE}.items():
        if token := request.cookies.get(name):
            await clear_flow(redis, token, purpose)
            response.delete_cookie(name, path="/api/v1/auth", httponly=True, samesite="strict")


async def _finish_login(
    request: Request,
    response: Response,
    redis: RedisClient,
    account: SessionAccount,
    challenge: VerificationFlow,
) -> ApiResponse[AccountData]:
    await _clear_registration(request, response, redis)
    await _clear_login(request, response, redis)
    await service.record_login(challenge)
    await _issue_cookie(request, response, redis, account)
    request.state.logger.info("登录成功 channel=%s", challenge.contact.channel)
    return success(request, account, "登录成功")


@router.post(
    "/login-captcha",
    operation_id="loginCaptcha",
    summary="获取发码或密码登录专用拼图",
    responses=registration_errors,
)
async def login_captcha(
    data: LoginCaptcha, request: Request, response: Response, redis: RedisClient
) -> ApiResponse[CaptchaData]:
    purpose = "password" if data.purpose == "password" else "login"
    if purpose == "login":
        request.app.state.login_delivery.require_channel(data.channel)
    flow = _login_flow(request, redis, data, purpose)
    puzzle = await flow.puzzle()
    _set_flow_cookie(request, response, LOGIN_COOKIES[purpose], flow.token)
    return success(request, puzzle)


@router.post(
    "/send-login-code",
    operation_id="sendLoginCode",
    summary="校验拼图并申请登录验证码",
    responses=registration_errors,
)
async def send_login_code(
    data: SendCode, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[SentCode]:
    flow = _login_flow(request, redis, data)
    result = await flow.send(
        data,
        request.app.state.login_delivery,
        resolve_account=lambda: service.verified_account(db, data),
    )
    request.state.logger.info("登录验证码申请已受理 channel=%s", data.channel)
    return success(request, result, "若该联系方式已注册并验证，请查收登录验证码。")


@router.post(
    "/login-code-status",
    operation_id="loginCodeStatus",
    summary="查询登录验证码剩余时间",
    responses=errors,
)
async def login_code_status(
    data: Contact, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[SentCode]:
    flow = _login_flow(request, redis, data)
    await limit(redis, "status", flow.client, 60)
    return success(request, await flow.code_status(lambda: service.verified_account(db, data)))


@router.post(
    "/login-by-code",
    operation_id="loginByCode",
    summary="凭登录验证码登录已核验账号",
    dependencies=[Depends(_limit)],
    responses={**errors, 400: {"model": ApiResponse[None]}},
)
async def login_by_code(
    data: VerifyCode, request: Request, response: Response, db: Database, redis: RedisClient
) -> ApiResponse[AccountData]:
    account = await service.login_by_code(db, data, _login_flow(request, redis, data))
    return await _finish_login(
        request, response, redis, account, _login_flow(request, redis, data, "password")
    )


@router.post(
    "/login",
    operation_id="login",
    summary="使用密码登录，风险触发时需同时提交滑块答案",
    dependencies=[Depends(_limit)],
    responses={**errors, 400: {"model": ApiResponse[None]}, 401: {"model": ApiResponse[None]}},
)
async def login(
    credentials: PasswordLogin,
    request: Request,
    response: Response,
    db: Database,
    redis: RedisClient,
) -> ApiResponse[AccountData]:
    flow = _flow(request, redis, credentials) if request.cookies.get(SIGNUP_COOKIE) else None
    challenge = _login_flow(request, redis, credentials, "password")
    account = await service.login(db, credentials, flow, challenge)
    return await _finish_login(request, response, redis, account, challenge)


def _reset_flow(request: Request, redis: RedisClient, contact: Contact) -> VerificationFlow:
    return VerificationFlow(
        redis,
        request.app.state.settings,
        contact,
        request.client.host if request.client else "unknown",
        request.cookies.get(RESET_COOKIE),
        purpose="reset",
    )


@router.post(
    "/reset-password-captcha",
    operation_id="resetPasswordCaptcha",
    summary="获取找回密码专用滑块拼图",
    responses=registration_errors,
)
async def reset_password_captcha(
    contact: Contact, request: Request, response: Response, redis: RedisClient
) -> ApiResponse[CaptchaData]:
    request.app.state.reset_delivery.require_channel(contact.channel)
    flow = _reset_flow(request, redis, contact)
    puzzle = await flow.puzzle()
    _set_flow_cookie(request, response, RESET_COOKIE, flow.token)
    return success(request, puzzle)


@router.post(
    "/send-reset-password-code",
    operation_id="sendResetPasswordCode",
    summary="核验拼图与账号，发送找回密码验证码",
    responses={
        **registration_errors,
        403: {"model": ApiResponse[None]},
        404: {"model": ApiResponse[None]},
    },
)
async def send_reset_password_code(
    data: SendCode, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[SentCode]:
    flow = _reset_flow(request, redis, data)
    result = await flow.send(
        data,
        request.app.state.reset_delivery,
        resolve_account=lambda: password_reset.recipient(db, data),
    )
    request.state.logger.info("找回密码验证码发送已受理 channel=%s", data.channel)
    return success(request, result, "验证码发送已受理")


@router.post(
    "/verify-reset-password-code",
    operation_id="verifyResetPasswordCode",
    summary="验证找回密码验证码，取得一次性重置资格",
    responses={**errors, 400: {"model": ApiResponse[None]}},
)
async def verify_reset_password_code(
    data: VerifyCode, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[ResetStatus]:
    result = await password_reset.verify_code(db, data, _reset_flow(request, redis, data))
    request.state.logger.info("重置密码身份验证成功 channel=%s", data.channel)
    return success(request, result)


@router.post(
    "/reset-password-status",
    operation_id="resetPasswordStatus",
    summary="查询本次找回密码进度和剩余时间",
    responses=errors,
)
async def reset_password_status(
    contact: Contact, request: Request, db: Database, redis: RedisClient
) -> ApiResponse[ResetStatus]:
    return success(request, await password_reset.status(db, _reset_flow(request, redis, contact)))


@router.post(
    "/reset-password",
    operation_id="resetPassword",
    summary="设置新密码并撤销该账号的全部旧会话",
    dependencies=[Depends(_limit)],
    responses={**errors, 400: {"model": ApiResponse[None]}, 409: {"model": ApiResponse[None]}},
)
async def reset_password(
    data: ResetPassword,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    db: Database,
    redis: RedisClient,
) -> ApiResponse[ResetStatus]:
    flow = _reset_flow(request, redis, data)
    session = await service.stored_session(redis, request.cookies.get(SESSION_COOKIE))
    account_id = await password_reset.reset(db, data, flow, request.state.logger)
    if session and session.id == account_id:
        response.delete_cookie(SESSION_COOKIE, path="/api/v1", httponly=True, samesite="strict")
    tasks.add_task(
        password_reset.notify,
        request.app.state.reset_notice,
        redis,
        request.app.state.settings,
        data.channel,
        data.address,
        datetime.now(UTC),
        request.state.logger,
    )
    request.state.logger.info("密码重置成功，旧会话已失效 channel=%s", data.channel)
    return success(
        request,
        ResetStatus(stage="completed"),
        "密码已重置成功，所有设备已退出登录，请使用新密码重新登录。",
    )


@router.post("/current", operation_id="getCurrentAccount", summary="读取当前会话")
async def current(
    request: Request, account: Annotated[AccountData | None, Depends(current_account)]
) -> ApiResponse[AccountData | None]:
    return success(request, account)


@router.post("/logout", operation_id="logout", summary="退出登录")
async def logout(request: Request, response: Response, redis: RedisClient) -> ApiResponse[None]:
    await service.end_session(redis, request.cookies.get(SESSION_COOKIE))
    await _clear_login(request, response, redis)
    await _clear_registration(request, response, redis)
    response.delete_cookie(SESSION_COOKIE, path="/api/v1", httponly=True, samesite="strict")
    request.state.logger.info("已退出登录")
    return success(request, None, "已退出登录")
