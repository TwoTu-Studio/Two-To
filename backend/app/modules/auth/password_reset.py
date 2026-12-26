"""Browser-bound password reset grants, consumed by a conditional PostgreSQL update."""

from datetime import datetime, timedelta, timezone
from logging import LoggerAdapter
from uuid import UUID, uuid4

from pydantic import BaseModel, Field
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.errors import BusinessError
from app.core.config import Settings
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.modules.auth import repository, service
from app.modules.auth.registration import (
    GRANT_TTL,
    VerificationFlow,
    limit,
    password_key,
    reserve_notice,
)
from app.modules.auth.schemas import (
    ChangePassword,
    Contact,
    ResetPassword,
    ResetStatus,
    SessionAccount,
    VerifyCode,
)


class ResetGrant(BaseModel):
    account_id: int
    version: UUID | None
    # Each grant proposes a distinct successor. Only the winning browser can
    # recognize its completed write after a lost HTTP response or Redis outage.
    next_version: UUID = Field(default_factory=uuid4)


def expired() -> BusinessError:
    return BusinessError(400, "11016", "重置密码的验证已失效，请重新验证身份。")


async def recipient(db: AsyncSession, contact: Contact) -> SessionAccount:
    """Only called by send() after the puzzle has been consumed."""
    async with db.begin():
        account = await repository.by_contact(db, contact)
        if account is None:
            message = (
                "该邮箱尚未绑定账号，请使用已验证的联系方式。"
                if contact.email
                else "该手机号尚未绑定账号，请使用已验证的联系方式。"
            )
            raise BusinessError(404, "11014", message)
        if not service.contact_verified(account, contact):
            raise BusinessError(403, "11015", "该联系方式尚未验证，暂时无法用于找回密码。")
        return service.account_data(account)


async def verify_code(db: AsyncSession, data: VerifyCode, flow: VerificationFlow) -> ResetStatus:
    await flow.require_code()
    account = await service.verified_account(db, data)
    if not account:
        raise BusinessError(400, "11007", "验证码已失效，请重新获取。")
    grant = ResetGrant(account_id=account.id, version=account.credential_version)
    await flow.verify(data, account=account, reset_grant=grant.model_dump_json())
    return ResetStatus(stage="verified", expires_in=GRANT_TTL)


async def read_grant(flow: VerificationFlow) -> tuple[ResetGrant | None, int]:
    key = flow.key + ":verified"
    async with flow.redis.pipeline() as pipe:
        pipe.get(flow.key)
        pipe.get(key)
        pipe.ttl(key)
        target, value, ttl = await pipe.execute()
    if target != flow.target or not value or ttl <= 0:
        return None, 0
    return ResetGrant.model_validate_json(value), ttl


async def status(db: AsyncSession, flow: VerificationFlow) -> ResetStatus:
    await limit(flow.redis, "status", flow.client, 60)
    grant, ttl = await read_grant(flow)
    if grant:
        account = await service.verified_account(db, flow.contact)
        if account and account.id == grant.account_id:
            if account.credential_version == grant.next_version:
                return ResetStatus(stage="completed")
            if account.credential_version == grant.version:
                return ResetStatus(stage="verified", expires_in=ttl)
    code = await flow.code_status(lambda: service.verified_account(db, flow.contact))
    return ResetStatus(
        stage="sent" if code.expires_in else "start",
        expires_in=code.expires_in,
        resend_after=code.resend_after,
    )


async def _replace(
    db: AsyncSession, data: ResetPassword, flow: VerificationFlow, grant: ResetGrant
) -> list[str]:
    async with db.begin():
        account = await repository.by_contact(db, data)
        if (
            account is None
            or account.id != grant.account_id
            or account.credential_version != grant.version
            or not service.contact_verified(account, data)
        ):
            raise expired()
        digest = await service.replacement_hash(data.new_password, account.password_hash)
        # Hashing may outlast the grant or race a change of contact in another tab.
        active, _ = await read_grant(flow)
        if active != grant:
            raise expired()
        if not await repository.replace_password(db, account, data, digest, grant.next_version):
            raise expired()
        return [address for address in (account.username, account.email, account.phone) if address]


async def reset(
    db: AsyncSession, data: ResetPassword, flow: VerificationFlow, logger: LoggerAdapter
) -> int:
    grant, _ = await read_grant(flow)
    if not grant:
        raise expired()
    await limit(flow.redis, "reset", flow.target, 10)
    # Avoid doing two expensive hashes for a double click. The database version
    # check is authoritative even if the lock expires or two grants race.
    lock = flow.redis.lock(flow.key + ":submitting", timeout=30, blocking=False)
    if not await lock.acquire():
        raise BusinessError(409, "11018", "正在重置密码，请稍后查看进度。")
    try:
        addresses = await _replace(db, data, flow, grant)
    finally:
        try:
            await lock.release()
        except (RedisError, OSError):
            logger.warning("重置提交锁释放失败，等待自动过期")
    # The commit has already revoked every old session, code and reset grant.
    # No post-commit cache or delivery failure should encourage another write.
    await clear_failures(flow.redis, addresses, logger)
    return grant.account_id


async def clear_failures(redis: Redis, addresses: list[str], logger: LoggerAdapter) -> None:
    try:
        await redis.delete(*(password_key(a) + ":failures" for a in addresses))
    except (RedisError, OSError):
        logger.warning("密码已更新，清理密码错误计数失败")


async def change(
    db: AsyncSession,
    redis: Redis,
    viewer: SessionAccount,
    data: ChangePassword,
    logger: LoggerAdapter,
) -> list[Contact]:
    await limit(redis, "change", str(viewer.id), 10)
    async with db.begin():
        user = await service.locked_user(db, viewer)
        await service.check_current_password(user, data.current_password)
        user.password_hash = await service.replacement_hash(data.new_password, user.password_hash)
        user.credential_version = uuid4()
        addresses = [a for a in (user.username, user.email, user.phone) if a]
        contacts = []
        if user.email and user.email_verified_at:
            contacts.append(Contact(email=user.email))
        if user.phone and user.phone_verified_at:
            contacts.append(Contact(phone=user.phone))
    await clear_failures(redis, addresses, logger)
    return contacts


async def notify(
    delivery: RegistrationDelivery,
    redis: Redis,
    settings: Settings,
    channel: str,
    address: str,
    changed_at: datetime,
    logger: LoggerAdapter,
) -> None:
    try:
        delivery.require_channel(channel)
        await reserve_notice(redis, settings, channel)
        local_time = changed_at.astimezone(timezone(timedelta(hours=8)))
        await delivery.send(channel, address, local_time.strftime("%Y-%m-%d %H:%M"))
        logger.info("密码重置安全通知已受理 channel=%s", channel)
    except Exception:
        # Provider exceptions can include credentials, phone numbers and email.
        logger.warning("密码已重置，安全通知投递失败 channel=%s", channel)
