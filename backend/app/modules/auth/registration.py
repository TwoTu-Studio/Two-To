"""Browser-bound puzzles and one-time codes. Only registration can create a signup grant."""

import hashlib
import hmac
import secrets
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Literal

from redis.asyncio import Redis
from starlette.concurrency import run_in_threadpool

from app.common.errors import BusinessError
from app.core.config import Settings
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.modules.auth import captcha
from app.modules.auth.schemas import (
    AccountData,
    CaptchaData,
    Contact,
    PuzzleAnswer,
    RegistrationStatus,
    SendCode,
    SentCode,
    VerifyCode,
)

Purpose = Literal["registration", "login", "password"]
PREFIX = "two_to:registration:"
FLOW_TTL = 1800
CODE_TTL = 300
CODE_ATTEMPTS = 5
COOLDOWN = 60
GRANT_TTL = 600

# Check all buckets first. A blocked number must not consume other users' daily quota.
_RESERVE = """
if redis.call('EXISTS', KEYS[1]) == 1 then return 1 end
for i = 2, #KEYS do
    if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[2*i-1]) then
        return i
    end
end
if ARGV[1] ~= '' then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
    for i = 2, #KEYS do
        if redis.call('INCR', KEYS[i]) == 1 then
            redis.call('EXPIRE', KEYS[i], ARGV[2*i])
        end
    end
end
return 0
"""

# Only the current reservation may publish a code. A slow provider reply can
# otherwise overwrite a newer code after the resend interval or a channel change.
_PUBLISH = """
if redis.call('GET', KEYS[1]) ~= ARGV[1] or redis.call('GET', KEYS[2]) ~= ARGV[2] then
    return -1
end
redis.call('HSET', KEYS[3], 'owner', ARGV[3], 'digest', ARGV[4], 'left', ARGV[5])
redis.call('EXPIRE', KEYS[3], ARGV[6])
redis.call('DEL', KEYS[4], KEYS[5])
return redis.call('TTL', KEYS[1])
"""

# A stale tab cannot consume a newer puzzle. Each puzzle permits one answer.
_TAKE_PUZZLE = """
if redis.call('HGET', KEYS[1], 'id') ~= ARGV[1] then return -1 end
local x = redis.call('HGET', KEYS[1], 'x')
redis.call('DEL', KEYS[1])
return tonumber(x)
"""

# Wrong guesses, consumption and creation of the verified state must be atomic.
_VERIFY = """
if redis.call('GET', KEYS[4]) ~= ARGV[5] then return 0 end
if redis.call('HGET', KEYS[1], 'owner') ~= ARGV[1] then return 0 end
if redis.call('HGET', KEYS[1], 'digest') ~= ARGV[2] then
    if redis.call('HINCRBY', KEYS[1], 'left', -1) <= 0 then
        redis.call('DEL', KEYS[1])
        return 0
    end
    return -1
end
redis.call('DEL', KEYS[1], KEYS[3])
if ARGV[3] ~= '' then redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4]) end
return 1
"""


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


async def limit(redis: Redis, scope: str, value: str, maximum: int) -> None:
    key = f"{PREFIX}attempt:{scope}:{_digest(value)}"
    async with redis.pipeline() as pipe:
        count, _ = await pipe.incr(key).expire(key, 60, nx=True).execute()
    if count > maximum:
        raise BusinessError(429, "11004", "操作过于频繁，请稍后再试。")


def _namespace(purpose: Purpose) -> str:
    # Keep existing registration cookies and in-flight codes valid on rollout.
    return PREFIX if purpose == "registration" else f"{PREFIX}{purpose}:"


class VerificationFlow:
    def __init__(
        self,
        redis: Redis,
        settings: Settings,
        contact: Contact,
        client: str,
        token: str | None,
        *,
        purpose: Purpose,
    ):
        self.purpose = purpose
        self.prefix = _namespace(purpose)
        self.redis = redis
        self.settings = settings
        self.contact = contact
        self.client = client
        self.token = token or secrets.token_urlsafe(32)
        self.owner = _digest(self.token)
        self.key = f"{self.prefix}flow:{self.owner}"
        self.target = _digest(contact.address)
        self.recipient = f"{self.prefix}recipient:{self.target}"

    def _code_digest(self, code: str, account_id: int | None) -> str:
        # The raw cookie secret is never persisted in Redis.
        payload = f"{self.target}:{code}"
        if self.purpose == "login":
            payload = f"login:{account_id}:{payload}"
        return hmac.digest(self.token.encode(), payload.encode(), "sha256").hex()

    async def active(self) -> bool:
        return await self.redis.get(self.key) == self.target

    async def _check_quota(self, *, reservation: str = "") -> None:
        settings = self.settings
        channel = self.contact.channel
        daily = settings.sms_daily_limit if channel == "sms" else settings.email_daily_limit
        # Aggregate provider cost and contact limits across signup and login.
        shared = f"{PREFIX}recipient:{self.target}"
        buckets = [
            (shared + ":hour", settings.registration_contact_hourly_limit, 3600),
            (shared + ":day", settings.registration_contact_daily_limit, 86400),
            (PREFIX + "ip:" + _digest(self.client), settings.registration_ip_hourly_limit, 3600),
            (self.key + ":sends", 5, FLOW_TTL),
            (PREFIX + "budget:" + channel, daily, 86400),
        ]
        blocked = await self.redis.eval(
            _RESERVE,
            1 + len(buckets),
            self.recipient + ":cooldown",
            *(key for key, _, _ in buckets),
            reservation,
            COOLDOWN,
            *(v for _, count, ttl in buckets for v in (count, ttl)),
        )
        if blocked == len(buckets) + 1:
            raise BusinessError(503, "11010", "当前发送渠道暂不可用，请稍后再试。")
        if blocked:
            raise BusinessError(429, "11004", "验证码发送过于频繁，请稍后再试。")

    async def puzzle(self) -> CaptchaData:
        await limit(self.redis, "puzzle", self.client, 30)
        if self.purpose != "password":
            await self._check_quota()
        if not await self.active():
            # Never adopt an unknown caller-supplied cookie as a new flow.
            await self.redis.delete(self.key, self.key + ":verified", self.key + ":puzzle")
            self.token = secrets.token_urlsafe(32)
            self.owner = _digest(self.token)
            self.key = f"{self.prefix}flow:{self.owner}"
        result, answer = await run_in_threadpool(captcha.make_puzzle)
        key = self.key + ":puzzle"
        async with self.redis.pipeline() as pipe:
            pipe.set(self.key, self.target, ex=FLOW_TTL)
            pipe.hset(key, mapping={"id": result.captcha_id, "x": answer})
            pipe.expire(key, captcha.CAPTCHA_TTL)
            await pipe.execute()
        return result

    async def solve(self, data: PuzzleAnswer) -> None:
        if not await self.active():
            raise BusinessError(400, "11005", "请重新完成滑块拼图。")
        await limit(self.redis, "puzzle-answer", self.target, 8)
        answer = await self.redis.eval(_TAKE_PUZZLE, 1, self.key + ":puzzle", data.captcha_id)
        if answer < 0 or abs(answer - data.offset_x) > captcha.TOLERANCE:
            raise BusinessError(400, "11005", "拼图未通过或已失效，请重试。")

    async def send(
        self,
        data: SendCode,
        delivery: RegistrationDelivery,
        *,
        login_account: Callable[[], Awaitable[AccountData | None]] | None = None,
    ) -> SentCode:
        await limit(self.redis, "send", self.client, 30)
        await self.solve(data)
        delivery.require_channel(data.channel)
        await self._check_quota(reservation=data.captcha_id)
        # Defer account lookup until the browser has passed the puzzle and rate limits.
        account = await login_account() if login_account is not None else None
        account_id = account.id if account else None
        # Unknown and unverified contacts get the same public countdown but no
        # message or usable code. A real login code is bound to the original account.
        digest = "-"
        if self.purpose == "registration" or account_id is not None:
            previous = await self.redis.hget(self.recipient + ":code", "digest")
            while True:
                code = f"{secrets.randbelow(1_000_000):06d}"
                digest = self._code_digest(code, account_id)
                if digest != previous:
                    break
            # Do not replace a usable code until the provider accepts its successor.
            await delivery.send(data.channel, data.address, code)
        delay = await self.redis.eval(
            _PUBLISH,
            5,
            self.recipient + ":cooldown",
            self.key,
            self.recipient + ":code",
            self.key + ":verified",
            self.key + ":registered",
            data.captcha_id,
            self.target,
            self.owner,
            digest,
            CODE_ATTEMPTS,
            CODE_TTL,
        )
        if delay < 0:
            raise BusinessError(503, "11011", "发送请求已失效，请检查当前验证进度。")
        return SentCode(expires_in=CODE_TTL, resend_after=delay)

    async def verify(self, data: VerifyCode, *, account_id: int | None = None) -> None:
        await limit(self.redis, "verify", self.client, 30)
        if not await self.active():
            raise BusinessError(400, "11007", "验证码已失效，请重新获取。")
        await limit(self.redis, "guess", self.target, 10)
        result = await self.redis.eval(
            _VERIFY,
            4,
            self.recipient + ":code",
            self.key + ":verified",
            self.key + ":puzzle",
            self.key,
            self.owner,
            self._code_digest(data.code.get_secret_value(), account_id),
            datetime.now(UTC).isoformat() if self.purpose == "registration" else "",
            GRANT_TTL,
            self.target,
        )
        if result == -1:
            raise BusinessError(400, "11006", "验证码不正确，请重新输入。")
        if result == 0:
            raise BusinessError(400, "11007", "验证码已失效，请重新获取。")

    async def code_status(self) -> SentCode:
        key = self.recipient + ":code"
        async with self.redis.pipeline() as pipe:
            pipe.get(self.key)
            pipe.ttl(self.recipient + ":cooldown")
            pipe.hget(key, "owner")
            pipe.ttl(key)
            target, delay, owner, ttl = await pipe.execute()
        return SentCode(
            expires_in=max(0, ttl) if target == self.target and owner == self.owner else 0,
            resend_after=max(0, delay) if target == self.target else 0,
        )


class RegistrationFlow(VerificationFlow):
    def __init__(
        self, redis: Redis, settings: Settings, contact: Contact, client: str, token: str | None
    ):
        super().__init__(redis, settings, contact, client, token, purpose="registration")

    async def status(self) -> RegistrationStatus:
        delay = 0
        if await self.active():
            delay = max(0, await self.redis.ttl(self.recipient + ":cooldown"))
            key = self.recipient + ":code"
            async with self.redis.pipeline() as pipe:
                pipe.ttl(self.key + ":registered")
                pipe.ttl(self.key + ":verified")
                pipe.hget(key, "owner")
                pipe.ttl(key)
                registered, verified, owner, ttl = await pipe.execute()
            if registered > 0:
                return RegistrationStatus(stage="registered", expires_in=registered)
            if verified > 0:
                return RegistrationStatus(
                    stage="verified",
                    expires_in=verified,
                    agreement_version=self.settings.agreement_version,
                )
            if owner == self.owner and ttl > 0:
                return RegistrationStatus(stage="sent", expires_in=ttl, resend_after=delay)
        return RegistrationStatus(stage="start", resend_after=delay)

    async def take_verification(self) -> datetime | None:
        if not await self.active():
            return None
        value = await self.redis.getdel(self.key + ":verified")
        return datetime.fromisoformat(value) if value else None

    async def restore(self, verified: datetime) -> None:
        # A rolled-back insert may be retried, but never extend the original expiry.
        if await self.active():
            await self.redis.set(
                self.key + ":verified",
                verified.isoformat(),
                nx=True,
                exat=int(verified.timestamp()) + GRANT_TTL,
            )

    async def completed(self) -> None:
        await self.redis.set(self.key + ":registered", "1", ex=GRANT_TTL)


async def clear_flow(redis: Redis, token: str, purpose: Purpose = "registration") -> None:
    key = _namespace(purpose) + "flow:" + _digest(token)
    await redis.delete(key, key + ":verified", key + ":registered", key + ":puzzle")
