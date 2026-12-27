"""Register version 1 module routers here."""

from fastapi import APIRouter

from app.common.responses import ApiResponse
from app.modules.auth.router import router as auth_router
from app.modules.growth.router import router as growth_router
from app.modules.pet.router import router as pet_router
from app.modules.profile.router import router as profile_router
from app.modules.region.router import router as region_router
from app.modules.system.router import router as system_router

router = APIRouter(prefix="/api/v1")
router.include_router(system_router)
router.include_router(auth_router)
for protected_router in (profile_router, region_router, pet_router, growth_router):
    router.include_router(protected_router, responses={403: {"model": ApiResponse[None]}})
