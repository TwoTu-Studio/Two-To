from fastapi import FastAPI

from app.api.v1 import router as v1_router
from app.core.config import Settings


def create_app() -> FastAPI:
    settings = Settings()
    application = FastAPI(title=settings.app_name)
    application.include_router(v1_router)
    return application


app = create_app()
