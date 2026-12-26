from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from redis.exceptions import RedisError

from app.common.errors import BusinessError
from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth import service
from app.modules.auth.dependencies import SESSION_COOKIE, RedisClient, current_account
from app.modules.auth.registration import FLOW_TTL, RegistrationFlow, clear_flow, limit
from app.modules.auth.schemas import (
    AccountData,
    CaptchaData,
    Contact,
    Credentials,
    Registration,
    RegistrationStatus,
    SendCode,
    SentCode,
    VerifyCode,
)

router = APIRouter(prefix="/auth", tags=["账号"])
errors = {status: {"model": ApiResponse[None]} for status in (422, 429, 500)}


async def _issue_cookie(
    request: Request, response: Response, redis: RedisClient, account: AccountData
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
registration_errors = {
    **errors,
    400: {"model": ApiResponse[None]},
    503: {"model": ApiResponse[None]},
}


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
    response.set_cookie(
        SIGNUP_COOKIE,
        flow.token,
        max_age=FLOW_TTL,
        path="/api/v1/auth",
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="strict",
    )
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
        await _issue_cookie(request, response, redis, account)
    except (RedisError, OSError):
        raise BusinessError(503, "11012", "账号已创建，请使用刚设置的密码登录。") from None
    request.state.logger.info("账号注册成功 channel=%s", credentials.channel)
    return success(request, account, "注册成功")


@router.post(
    "/login",
    operation_id="login",
    summary="登录",
    dependencies=[Depends(_limit)],
    responses={**errors, 401: {"model": ApiResponse[None]}},
)
async def login(
    credentials: Credentials, request: Request, response: Response, db: Database, redis: RedisClient
) -> ApiResponse[AccountData]:
    flow = _flow(request, redis, credentials) if request.cookies.get(SIGNUP_COOKIE) else None
    account = await service.login(db, credentials, flow)
    await _clear_registration(request, response, redis)
    await _issue_cookie(request, response, redis, account)
    request.state.logger.info("登录成功")
    return success(request, account, "登录成功")


@router.post("/current", operation_id="getCurrentAccount", summary="读取当前会话")
async def current(
    request: Request, account: Annotated[AccountData | None, Depends(current_account)]
) -> ApiResponse[AccountData | None]:
    return success(request, account)


@router.post("/logout", operation_id="logout", summary="退出登录")
async def logout(request: Request, response: Response, redis: RedisClient) -> ApiResponse[None]:
    await service.end_session(redis, request.cookies.get(SESSION_COOKIE))
    await _clear_registration(request, response, redis)
    response.delete_cookie(SESSION_COOKIE, path="/api/v1", httponly=True, samesite="strict")
    request.state.logger.info("已退出登录")
    return success(request, None, "已退出登录")
