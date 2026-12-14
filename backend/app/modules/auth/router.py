from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth import service
from app.modules.auth.dependencies import SESSION_COOKIE, RedisClient, current_account
from app.modules.auth.schemas import AccountData, Credentials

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


async def _limit(request: Request, redis: RedisClient) -> None:
    await service.limit_attempts(redis, request.client.host if request.client else "unknown")


@router.post(
    "/register",
    operation_id="register",
    summary="注册并登录",
    dependencies=[Depends(_limit)],
    responses={**errors, 409: {"model": ApiResponse[None]}},
)
async def register(
    credentials: Credentials, request: Request, response: Response, db: Database, redis: RedisClient
) -> ApiResponse[AccountData]:
    account = await service.register(db, credentials)
    await _issue_cookie(request, response, redis, account)
    request.state.logger.info("账号注册成功")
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
    account = await service.login(db, credentials)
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
    response.delete_cookie(SESSION_COOKIE, path="/api/v1", httponly=True, samesite="strict")
    request.state.logger.info("已退出登录")
    return success(request, None, "已退出登录")
