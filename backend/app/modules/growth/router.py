from fastapi import APIRouter, Request

from app.common.responses import ApiResponse, success
from app.db.session import Database
from app.modules.auth.dependencies import Viewer
from app.modules.growth import service
from app.modules.growth.schemas import EntryData, EntryPage, EntryQuery, NewEntry

router = APIRouter(
    prefix="/growth",
    tags=["成长日记"],
    responses={status: {"model": ApiResponse[None]} for status in (401, 404, 422)},
)


@router.post("/create", operation_id="createDiaryEntry", summary="写入成长日记")
async def create_entry(
    entry: NewEntry, request: Request, db: Database, viewer: Viewer
) -> ApiResponse[EntryData]:
    saved = await service.create_entry(db, viewer.id, entry)
    request.state.logger.info("已保存成长日记")
    return success(request, saved, "日记已保存")


@router.post("/list", operation_id="listDiaryEntries", summary="查询日记与往年同日的记录")
async def entries(
    query: EntryQuery, request: Request, db: Database, viewer: Viewer
) -> ApiResponse[EntryPage]:
    return success(request, await service.get_entries(db, viewer.id, query))
