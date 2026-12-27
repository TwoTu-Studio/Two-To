from fastapi import APIRouter, Request

from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth.dependencies import Viewer
from app.modules.profile import service
from app.modules.profile.schemas import ProfileData, ProfileUpdate

router = APIRouter(
    prefix="/profile", tags=["个人资料"], responses={401: {"model": ApiResponse[None]}}
)


@router.post("/detail", operation_id="getMyProfile", summary="读取本人的个人资料")
async def detail(request: Request, db: Database, viewer: Viewer) -> ApiResponse[ProfileData]:
    return success(request, await service.detail(db, viewer.id))


@router.post(
    "/update",
    operation_id="updateMyProfile",
    summary="更新本人提供的字段，传 null 清空",
    responses={422: {"model": ApiResponse[None]}},
)
async def update(
    data: ProfileUpdate, request: Request, db: Database, viewer: Viewer
) -> ApiResponse[ProfileData]:
    profile = await service.update(db, viewer, data)
    request.state.logger.info("个人资料已保存")
    return success(request, profile, "个人资料已保存")
