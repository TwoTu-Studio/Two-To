from typing import Annotated

from fastapi import Depends, Request
from redis.asyncio import Redis

from app.common.errors import BusinessError
from app.db.session import Database
from app.infrastructure.redis import get_redis
from app.modules.auth.schemas import SessionAccount
from app.modules.auth.service import read_session

SESSION_COOKIE = "two_to_session"
RedisClient = Annotated[Redis, Depends(get_redis)]


async def current_account(
    request: Request, redis: RedisClient, db: Database
) -> SessionAccount | None:
    return await read_session(db, redis, request.cookies.get(SESSION_COOKIE))


async def require_account(
    account: Annotated[SessionAccount | None, Depends(current_account)],
) -> SessionAccount:
    if account is None:
        raise BusinessError(401, "11003", "登录已过期，请重新登录。")
    return account


Viewer = Annotated[SessionAccount, Depends(require_account)]
