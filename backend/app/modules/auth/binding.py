"""Logged-in contact verification. Each proof belongs to one account and one session."""

from datetime import UTC, datetime
from time import time
from uuid import uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.errors import BusinessError
from app.modules.auth import repository, service
from app.modules.auth.models import UserAccount
from app.modules.auth.registration import VerificationFlow, limit
from app.modules.auth.schemas import (
    BindContact,
    BindingStatus,
    Contact,
    SessionAccount,
    UnbindContact,
)


async def already_verified(db: AsyncSession, viewer: SessionAccount, contact: Contact) -> bool:
    async with db.begin():
        user = await service.locked_user(db, viewer)
        current = user.phone if contact.phone else user.email
        return current == contact.address and service.contact_verified(user, contact)


async def recipient(db: AsyncSession, viewer: SessionAccount, contact: Contact) -> SessionAccount:
    if await already_verified(db, viewer, contact):
        raise BusinessError(409, "11023", "请填写与原绑定不同的新联系方式。")
    return viewer


async def status(db: AsyncSession, viewer: SessionAccount, flow: VerificationFlow) -> BindingStatus:
    await limit(flow.redis, "status", flow.client, 60)
    if await already_verified(db, viewer, flow.contact):
        return BindingStatus(stage="completed")
    code = await flow.code_status(lambda: resolve(viewer))
    return BindingStatus(
        stage="sent" if code.expires_in else "start",
        expires_in=code.expires_in,
        resend_after=code.resend_after,
    )


async def resolve(viewer: SessionAccount) -> SessionAccount:
    return viewer


def check_target(user: UserAccount, contact: BindContact) -> None:
    existing = user.phone if contact.phone else user.email
    if contact.replace:
        if not existing or existing == contact.address:
            raise BusinessError(409, "11023", "请填写与原绑定不同的新联系方式。")
    elif existing and (existing != contact.address or service.contact_verified(user, contact)):
        raise BusinessError(409, "11022", "已绑定该渠道，请在账号安全中选择换绑。")


async def unbind(db: AsyncSession, viewer: SessionAccount, data: UnbindContact) -> SessionAccount:
    async with db.begin():
        user = await service.locked_user(db, viewer)
        await service.check_current_password(user, data.current_password)
        phone = data.channel == "phone"
        if not (user.phone if phone else user.email):
            raise BusinessError(409, "11022", "当前账号未绑定该联系方式。")
        if not (user.username or (user.email if phone else user.phone)):
            raise BusinessError(409, "11025", "请先设置用户名或绑定另一种联系方式，再解绑。")
        if phone:
            user.phone = user.phone_verified_at = None
        else:
            user.email = user.email_verified_at = None
        user.credential_version = uuid4()
    return service.account_data(user)


async def bind(
    db: AsyncSession, viewer: SessionAccount, flow: VerificationFlow, data: BindContact
) -> SessionAccount:
    await flow.require_code()
    await limit(flow.redis, "bind", str(viewer.id), 10)
    try:
        async with db.begin():
            user = await service.locked_user(db, viewer)
            check_target(user, data)
            if data.current_password:
                await service.check_current_password(user, data.current_password)
            elif user.email or user.phone or viewer.signup_until <= time():
                raise BusinessError(400, "11021", "请输入当前登录密码以确认身份。")
            await flow.verify(data, account=viewer)
            # Check ownership only after proof. A concurrent write is also caught by
            # the database uniqueness constraints, without modifying either owner.
            await repository.release_contact(db, data)
            other = await repository.by_contact(db, data)
            if other and other.id != viewer.id:
                raise conflict()
            now = datetime.now(UTC)
            if data.email:
                user.email, user.email_verified_at = data.email, now
            else:
                user.phone, user.phone_verified_at = data.phone, now
            if data.replace:
                # A code or reset grant tied to the old contact must never revive on rebinding.
                user.credential_version = uuid4()
        return service.account_data(user)
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise conflict() from None


def conflict() -> BusinessError:
    return BusinessError(409, "11002", "该联系方式已用于其他账号，请更换或登录原账号。")
