from fastapi import APIRouter, Request

from app.common.responses import ApiResponse, success
from app.modules.auth.dependencies import Viewer
from app.modules.region import service
from app.modules.region.schemas import RegionList, RegionQuery

router = APIRouter(prefix="/region", tags=["地区"], responses={401: {"model": ApiResponse[None]}})


@router.post(
    "/list",
    operation_id="listRegions",
    summary="按上级编码列出可选地区",
    responses={422: {"model": ApiResponse[None]}},
)
async def list_regions(
    query: RegionQuery, request: Request, viewer: Viewer
) -> ApiResponse[RegionList]:
    return success(request, service.options(query.parent_code))
