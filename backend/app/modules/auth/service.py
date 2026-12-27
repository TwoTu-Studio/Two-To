import hashlib
import secrets
from ipaddress import ip_address, ip_network
from time import time

from pwdlib import PasswordHash
from pydantic import SecretStr
from redis.asyncio import Redis
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.common.errors import BusinessError
from app.modules.auth import repository
from app.modules.auth.models import UserAccount
from app.modules.auth.registration import VerificationFlow, password_key
from app.modules.auth.schemas import (
    Contact,
    Credentials,
    PasswordLogin,
    Registration,
    SessionAccount,
    SetUsername,
    VerifyCode,
)

AUTH_PREFIX = "two_to:auth:"
SESSION_TTL = 7 * 24 * 60 * 60
_passwords = PasswordHash.recommended()
_dummy_hash = _passwords.hash(secrets.token_urlsafe())


def account_data(account: UserAccount) -> SessionAccount:
    phone = account.phone
    masked = f"{phone[:6]}****{phone[-4:]}" if phone else None
    return SessionAccount(
        id=account.id,
        username=account.username,
        email_verified=bool(account.email and account.email_verified_at),
        phone_verified=bool(account.phone and account.phone_verified_at),
        email=account.email,
        phone=masked,
        deletion_at=account.deletion_at,
        credential_version=account.credential_version,
    )


async def hash_password(credentials: Credentials | Registration) -> str:
    return await run_in_threadpool(_passwords.hash, credentials.password.get_secret_value())


async def replacement_hash(new_password: SecretStr, old_hash: str) -> str:
    value = new_password.get_secret_value()
    if await run_in_threadpool(_passwords.verify, value, old_hash):
        raise BusinessError(400, "11017", "新密码不能与原密码相同，请重新设置。")
    return await run_in_threadpool(_passwords.hash, value)


async def register(db: AsyncSession, data: Registration, flow: VerificationFlow) -> SessionAccount:
    if data.agreement_version != flow.settings.agreement_version:
        raise BusinessError(400, "11009", "请阅读并同意当前版本的用户协议与隐私政策。")
    await flow.solve(data.captcha)
    digest = await hash_password(data)
    async with db.begin():
        account = await repository.create_account(db, data, digest)
    if account is None:
        raise BusinessError(409, "11019", "这个用户名已被使用，请换一个或直接登录。")
    session = account_data(account)
    # Only this new session can bind the very first contact without repeating the password.
    session.signup_until = int(time()) + 600
    return session


def contact_verified(account: UserAccount, contact: Contact) -> bool:
    return (account.email_verified_at if contact.email else account.phone_verified_at) is not None


async def verified_account(db: AsyncSession, contact: Contact) -> SessionAccount | None:
    async with db.begin():
        account = await repository.by_contact(db, contact)
        return account_data(account) if account and contact_verified(account, contact) else None


async def login_by_code(
    db: AsyncSession, data: VerifyCode, flow: VerificationFlow
) -> SessionAccount:
    await flow.require_code()
    account = await verified_account(db, data)
    await flow.verify(data, account=account)
    if account is None:
        raise BusinessError(400, "11007", "验证码已失效，请重新获取。")
    return account


def _network(client: str) -> str | None:
    # Treat a change of network as a risk signal. Never trust a raw forwarded header.
    try:
        address = ip_address(client)
    except ValueError:
        return None
    network = ip_network((address, 24 if address.version == 4 else 48), strict=False)
    return hashlib.sha256(str(network).encode()).hexdigest()


async def record_login(challenge: VerificationFlow) -> None:
    key = password_key(challenge.contact.address)
    network = _network(challenge.client)
    async with challenge.redis.pipeline() as pipe:
        pipe.delete(key + ":failures")
        if network:
            pipe.set(key + ":network", network, ex=SESSION_TTL)
        await pipe.execute()


async def login(
    db: AsyncSession,
    credentials: PasswordLogin,
    challenge: VerificationFlow,
) -> SessionAccount:
    key = password_key(challenge.contact.address)
    failures = key + ":failures"
    if credentials.captcha:
        await challenge.solve(credentials.captcha)
    elif int(await challenge.redis.get(failures) or 0) >= 3:
        raise BusinessError(400, "11013", "请先完成滑块验证再登录。")

    async with db.begin():
        account = (
            await repository.by_username(db, credentials.username)
            if credentials.username
            else await repository.by_contact(db, credentials)
        )
        valid = await run_in_threadpool(
            _passwords.verify,
            credentials.password.get_secret_value(),
            account.password_hash if account else _dummy_hash,
        )
        if not valid or account is None:
            async with challenge.redis.pipeline() as pipe:
                await pipe.incr(failures).expire(failures, 10 * 60).execute()
            raise BusinessError(401, "11001", "账号或密码有误，请重新输入。")
        # Check only after verifying the password to avoid revealing account existence.
        network = _network(challenge.client)
        if network and not credentials.captcha:
            previous = await challenge.redis.get(key + ":network")
            if previous and previous != network:
                raise BusinessError(400, "11013", "登录网络有变化，请先完成滑块验证。")
        return account_data(account)


async def limit_attempts(redis: Redis, client: str) -> None:
    key = f"{AUTH_PREFIX}attempts:{hashlib.sha256(client.encode()).hexdigest()}"
    async with redis.pipeline() as pipe:
        attempts, _ = await pipe.incr(key).expire(key, 60, nx=True).execute()
    if attempts > 30:
        raise BusinessError(429, "11004", "尝试次数过多，请一分钟后再试。")


def _key(token: str) -> str:
    return AUTH_PREFIX + "session:" + hashlib.sha256(token.encode()).hexdigest()


async def start_session(redis: Redis, account: SessionAccount, previous: str | None) -> str:
    token = secrets.token_urlsafe(32)
    async with redis.pipeline() as pipe:
        if previous:
            pipe.delete(_key(previous))
        # Contact details and the deletion deadline are always read from PostgreSQL.
        stored = account.model_dump_json(include={"id", "credential_version", "signup_until"})
        pipe.set(_key(token), stored, ex=SESSION_TTL)
        await pipe.execute()
    return token


async def stored_session(redis: Redis, token: str | None) -> SessionAccount | None:
    data = await redis.get(_key(token)) if token else None
    return SessionAccount.model_validate_json(data) if data else None


async def read_session(db: AsyncSession, redis: Redis, token: str | None) -> SessionAccount | None:
    account = await stored_session(redis, token)
    if account is None:
        return None
    async with db.begin():
        # The session authenticates the ID and version. Aliases may change on another device.
        user = await repository.session_user(db, account)
        if user:
            current = account_data(user)
            current.signup_until = account.signup_until
            return current
    await end_session(redis, token)
    return None


async def locked_user(db: AsyncSession, viewer: SessionAccount) -> UserAccount:
    user = await repository.session_user(db, viewer, lock=True)
    if not user:
        raise BusinessError(401, "11003", "登录已过期，请重新登录。")
    if user.deletion_at is not None:
        raise BusinessError(403, "11026", "账号正在注销中，请先撤销注销。")
    return user


async def check_current_password(user: UserAccount, password: SecretStr) -> None:
    if not await run_in_threadpool(
        _passwords.verify, password.get_secret_value(), user.password_hash
    ):
        raise BusinessError(400, "11001", "当前密码有误，请重新输入。")


async def set_username(
    db: AsyncSession, viewer: SessionAccount, data: SetUsername
) -> SessionAccount:
    try:
        async with db.begin():
            user = await locked_user(db, viewer)
            if user.username is not None:
                raise BusinessError(409, "11020", "已设置用户名，无法再次修改。")
            await check_current_password(user, data.password)
            await repository.release_username(db, data.username)
            user.username = data.username
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise BusinessError(409, "11019", "这个用户名已被使用，请换一个。") from None
    return account_data(user)


async def end_session(redis: Redis, token: str | None) -> None:
    if token:
        await redis.delete(_key(token))
