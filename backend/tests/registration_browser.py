"""Private Playwright process. Run only via npm run test:registration."""

import asyncio
import json
import os
import sys
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

import uvicorn
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BACKEND_DIR, Settings
from app.db.session import create_engine, get_session
from app.main import create_app
from app.modules.auth import captcha, registration, service


def report(**event):
    # The test worker owns this pipe. Never put test solutions on an HTTP route.
    sys.stdout.write(json.dumps(event) + "\n")
    sys.stdout.flush()


class TestMailbox:
    def require_channel(self, channel):
        pass

    async def send(self, channel, address, code):
        report(channel=channel, code=code)


async def serve():
    if os.getenv("TWO_TO_BROWSER_TEST") != "1" or sys.stdout.isatty() or sys.stdin.isatty():
        raise RuntimeError("请通过 npm run test:registration 启动")
    for key in ("TWO_TO_DATABASE_URL", "TWO_TO_REDIS_URL"):
        os.environ.pop(key, None)
    settings = Settings(_env_file=BACKEND_DIR / ".env.test")
    pg = make_url(settings.database_url.get_secret_value())
    redis = urlsplit(settings.redis_url.get_secret_value())
    if pg.host != "127.0.0.1" or pg.database != "two_to_test" or pg.query:
        raise RuntimeError("仅允许本机 two_to_test 测试库")
    if redis.hostname != "127.0.0.1" or redis.path != "/15" or redis.query:
        raise RuntimeError("仅允许本机 Redis 15 号测试库")

    settings.sms_daily_limit = settings.email_daily_limit = 10
    registration.PREFIX = f"two_to:test:{uuid4().hex}:"
    service.AUTH_PREFIX = registration.PREFIX + "auth:"
    app = create_app(settings)
    app.state.registration_delivery = TestMailbox()
    app.state.login_delivery = TestMailbox()
    app.state.reset_delivery = TestMailbox()
    app.state.reset_notice = TestMailbox()
    render = captcha.make_puzzle

    def capture():
        data, x = render()
        report(puzzle=data.captcha_id, x=x)
        return data, x

    engine = create_engine(settings)
    try:
        async with engine.connect() as conn:
            await conn.begin()
            lock = asyncio.Lock()

            async def session():
                async with (
                    lock,
                    AsyncSession(
                        conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
                    ) as db,
                ):
                    yield db

            app.dependency_overrides[get_session] = session
            config = uvicorn.Config(app, host="127.0.0.1", port=8002, access_log=False)
            server = uvicorn.Server(config)

            async def shutdown():
                await asyncio.to_thread(sys.stdin.read)
                server.should_exit = True

            with patch.object(captcha, "make_puzzle", capture):
                # The parent ends stdin at teardown, including failed browser runs.
                await asyncio.gather(server.serve(), shutdown())
            await conn.rollback()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(serve())
