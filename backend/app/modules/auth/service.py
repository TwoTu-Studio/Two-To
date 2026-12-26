import hashlib
import secrets
from ipaddress import ip_address, ip_network

from pwdlib import PasswordHash
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.common.errors import BusinessError
from app.modules.auth import repository
from app.modules.auth.models import UserAccount
from app.modules.auth.registration import RegistrationFlow, VerificationFlow
from app.modules.auth.schemas import (
    AccountData,
    Contact,
    Credentials,
    PasswordLogin,
    Registration,
    RegistrationStatus,
    VerifyCode,
)

AUTH_PREFIX = "two_to:auth:"
SESSION_TTL = 7 * 24 * 60 * 60
_passwords = PasswordHash.recommended()
_dummy_hash = _passwords.hash(secrets.token_urlsafe())


def account_data(account: UserAccount) -> AccountData:
    phone = account.phone
    masked = f"{phone[:6]}****{phone[-4:]}" if phone else None
    return AccountData(id=account.id, email=account.email, phone=masked)


async def hash_password(credentials: Credentials) -> str:
    return await run_in_threadpool(_passwords.hash, credentials.password.get_secret_value())


async def registration_status(db: AsyncSession, flow: RegistrationFlow) -> RegistrationStatus:
    status = await flow.status()
    if status.stage == "verified" and await repository.by_contact(db, flow.contact) is not None:
        return RegistrationStatus(stage="login")
    return status


async def register(db: AsyncSession, data: Registration, flow: RegistrationFlow) -> AccountData:
    if not data.agreement_version or data.agreement_version != flow.settings.agreement_version:
        raise BusinessError(400, "11009", "请阅读并同意当前版本的用户协议与隐私政策。")
    verified = await flow.take_verification()
    if verified is None:
        raise BusinessError(400, "11008", "请先验证当前邮箱或手机号。")
    try:
        digest = await hash_password(data)
        async with db.begin():
            account = await repository.create_account(db, data, digest, verified)
    except Exception:
        await flow.restore(verified)
        raise
    if account is None:
        raise BusinessError(409, "11002", "这个邮箱或手机号已注册，请登录原账号。")
    return account_data(account)


async def verified_account(db: AsyncSession, contact: Contact) -> AccountData | None:
    async with db.begin():
        account = await repository.by_contact(db, contact)
        if not account:
            return None
        verified = account.email_verified_at if contact.email else account.phone_verified_at
        return account_data(account) if verified else None


async def login_by_code(db: AsyncSession, data: VerifyCode, flow: VerificationFlow) -> AccountData:
    account = await verified_account(db, data)
    await flow.verify(data, account_id=account.id if account else None)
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
    key = challenge.prefix + challenge.target
    network = _network(challenge.client)
    async with challenge.redis.pipeline() as pipe:
        pipe.delete(key + ":failures")
        if network:
            pipe.set(key + ":network", network, ex=SESSION_TTL)
        await pipe.execute()


async def login(
    db: AsyncSession,
    credentials: PasswordLogin,
    flow: RegistrationFlow | None,
    challenge: VerificationFlow,
) -> AccountData:
    key = challenge.prefix + challenge.target
    failures = key + ":failures"
    if credentials.captcha:
        await challenge.solve(credentials.captcha)
    elif int(await challenge.redis.get(failures) or 0) >= 3:
        raise BusinessError(400, "11013", "请先完成滑块验证再登录。")

    async with db.begin():
        account = await repository.by_contact(db, credentials)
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
        # Mark a legacy address only after the same browser proves BOTH factors.
        if flow and credentials.email and account.email_verified_at is None:
            verified = await flow.take_verification()
            if verified:
                account.email_verified_at = verified
        return account_data(account)


async def limit_attempts(redis: Redis, client: str) -> None:
    key = f"{AUTH_PREFIX}attempts:{hashlib.sha256(client.encode()).hexdigest()}"
    async with redis.pipeline() as pipe:
        attempts, _ = await pipe.incr(key).expire(key, 60, nx=True).execute()
    if attempts > 30:
        raise BusinessError(429, "11004", "尝试次数过多，请一分钟后再试。")


def _key(token: str) -> str:
    return AUTH_PREFIX + "session:" + hashlib.sha256(token.encode()).hexdigest()


async def start_session(redis: Redis, account: AccountData, previous: str | None) -> str:
    token = secrets.token_urlsafe(32)
    async with redis.pipeline() as pipe:
        if previous:
            pipe.delete(_key(previous))
        pipe.set(_key(token), account.model_dump_json(), ex=SESSION_TTL)
        await pipe.execute()
    return token


async def read_session(redis: Redis, token: str | None) -> AccountData | None:
    data = await redis.get(_key(token)) if token else None
    return AccountData.model_validate_json(data) if data else None


async def end_session(redis: Redis, token: str | None) -> None:
    if token:
        await redis.delete(_key(token))
