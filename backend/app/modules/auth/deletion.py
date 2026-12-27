"""A pending deletion only permits sign-in to review and withdraw the request."""

import logging
from asyncio import sleep
from datetime import timedelta
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.common.errors import BusinessError
from app.modules.auth import repository, service
from app.modules.auth.schemas import DeletionSchedule, RequestDeletion, SessionAccount

RETENTION = timedelta(days=30)


async def schedule(
    db: AsyncSession, viewer: SessionAccount, data: RequestDeletion
) -> DeletionSchedule:
    async with db.begin():
        user = await service.locked_user(db, viewer)
        await service.check_current_password(user, data.current_password)
        # Invalidate every existing session, login code and password reset grant.
        user.credential_version = uuid4()
        user.deletion_at = await repository.database_time(db) + RETENTION
        return DeletionSchedule(deletion_at=user.deletion_at)


async def cancel(db: AsyncSession, viewer: SessionAccount) -> SessionAccount:
    async with db.begin():
        user = await repository.undo_deletion(db, viewer)
        if not user:
            raise BusinessError(409, "11027", "没有可撤销的注销申请，请重新核对账号状态。")
        return service.account_data(user)


async def cleanup_loop(factory: async_sessionmaker[AsyncSession]) -> None:
    while True:
        log = logging.LoggerAdapter(logging.getLogger("two_to"), {"log_id": uuid4().hex})
        try:
            async with factory.begin() as db:
                count = await repository.purge_due(db)
            if count:
                log.info("已清理到期注销账号 count=%d", count)
            if count == repository.PURGE_BATCH:
                continue
        except Exception as exc:
            # A database outage must not take down public routes or stop future passes.
            log.error("注销清理失败，将自动重试 %s", type(exc).__name__)
        await sleep(60)
