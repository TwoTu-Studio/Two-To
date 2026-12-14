from fastapi import Request
from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff

from app.core.config import Settings


def create_redis(settings: Settings) -> Redis:
    return Redis.from_url(
        settings.redis_url.get_secret_value(),
        decode_responses=True,
        max_connections=20,
        socket_connect_timeout=3,
        socket_timeout=3,
        # Replaying a write after a timeout can increment a counter twice.
        retry=Retry(NoBackoff(), 0),
    )


async def get_redis(request: Request) -> Redis:
    return request.app.state.redis
