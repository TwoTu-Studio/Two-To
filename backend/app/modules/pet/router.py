from fastapi import APIRouter, Request

from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth.dependencies import Viewer
from app.modules.pet import service
from app.modules.pet.schemas import NewPet, PetData

router = APIRouter(prefix="/pet", tags=["宠物档案"], responses={401: {"model": ApiResponse[None]}})


@router.post("/detail", operation_id="getMyPet", summary="读取当前账号的宠物档案")
async def pet_detail(request: Request, db: Database, viewer: Viewer) -> ApiResponse[PetData | None]:
    return success(request, await service.get_pet(db, viewer.id))


@router.post(
    "/create",
    operation_id="createPet",
    summary="新建宠物档案",
    responses={409: {"model": ApiResponse[None]}, 422: {"model": ApiResponse[None]}},
)
async def create_pet(
    pet: NewPet, request: Request, db: Database, viewer: Viewer
) -> ApiResponse[PetData]:
    created = await service.create_pet(db, viewer.id, pet)
    request.state.logger.info("已创建宠物档案")
    return success(request, created, "建档成功")
