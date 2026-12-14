import asyncio
from collections.abc import Awaitable
from datetime import UTC, datetime
from typing import Annotated

from asyncpg import PostgresError
from fastapi import APIRouter, Depends, Request, Response, status
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.responses import ApiResponse
from app.db.session import get_session
from app.infrastructure.redis import get_redis
from app.modules.system.schemas import DependencyData, DependencyStatus, HealthData

router = APIRouter(prefix="/system", tags=["系统"])


@router.get(
    "/health",
    operation_id="getSystemHealth",
    summary="检查 API 连接",
    responses={500: {"model": ApiResponse[None]}},
)
async def health(request: Request, response: Response) -> ApiResponse[HealthData]:
    """验证 API 能够响应请求，不检查数据库或其他外部依赖。"""
    response.headers["Cache-Control"] = "no-store"
    request.state.logger.info("API 连接检查成功")
    return ApiResponse(
        code="00000",
        message="后端连接正常",
        data=HealthData(
            status="ok",
            service_name=request.app.title,
            server_time=datetime.now(UTC),
        ),
        log_id=request.state.log_id,
    )


async def _probe(request: Request, name: str, operation: Awaitable[object]) -> DependencyStatus:
    try:
        async with asyncio.timeout(3):
            if await operation:
                return "ok"
    except (OSError, PostgresError, SQLAlchemyError, RedisError) as exc:
        request.state.logger.warning("%s 连接失败 %s", name, type(exc).__name__)
    return "unavailable"


@router.get(
    "/check-dependencies",
    operation_id="checkSystemDependencies",
    summary="检查 PostgreSQL 和 Redis 连接",
    responses={503: {"model": ApiResponse[DependencyData]}, 500: {"model": ApiResponse[None]}},
)
async def check_dependencies(
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> ApiResponse[DependencyData]:
    """只执行 SELECT 1 和 PING，不读写业务数据。"""
    response.headers["Cache-Control"] = "no-store"
    postgresql, redis_status = await asyncio.gather(
        _probe(request, "PostgreSQL", session.scalar(select(1))),
        _probe(request, "Redis", redis.ping()),
    )
    ready = postgresql == redis_status == "ok"
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    request.state.logger.info("PostgreSQL=%s Redis=%s", postgresql, redis_status)
    return ApiResponse(
        code="00000" if ready else "90000",
        message="依赖连接正常" if ready else "部分依赖不可用",
        data=DependencyData(postgresql=postgresql, redis=redis_status),
        log_id=request.state.log_id,
    )
