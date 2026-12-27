import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.api.v1 import router as v1_router
from app.core.config import Settings
from app.core.http import install_http_handlers
from app.db.session import create_engine
from app.infrastructure.redis import create_redis
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.modules.auth.deletion import cleanup_loop


def create_app(settings: Settings | None = None, *, run_cleanup: bool = False) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings)
        try:
            app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
            async with create_redis(settings) as redis, asyncio.TaskGroup() as tasks:
                app.state.redis = redis
                # Isolated test apps do not start independent database writers.
                worker = (
                    tasks.create_task(cleanup_loop(app.state.session_factory))
                    if run_cleanup
                    else None
                )
                try:
                    yield
                finally:
                    if worker:
                        worker.cancel()
        finally:
            await engine.dispose()

    application = FastAPI(title=settings.app_name, lifespan=lifespan)
    application.state.settings = settings
    application.state.binding_delivery = RegistrationDelivery(settings)
    application.state.login_delivery = RegistrationDelivery(settings, purpose="login")
    application.state.reset_delivery = RegistrationDelivery(settings, purpose="reset")
    application.state.reset_notice = RegistrationDelivery(settings, purpose="reset_notice")
    install_http_handlers(application)
    application.include_router(v1_router)
    return application


app = create_app(run_cleanup=True)
