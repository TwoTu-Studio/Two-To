from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response

from app.common.responses import ApiResponse
from app.modules.system.schemas import HealthData

router = APIRouter(prefix="/system", tags=["系统"])


@router.get(
    "/health",
    operation_id="getSystemHealth",
    summary="检查 API 连接",
    responses={500: {"model": ApiResponse[None]}},
)
async def health(request: Request, response: Response) -> ApiResponse[HealthData]:
    """验证 API 能够响应请求，不检查数据库或其他外部依赖。"""
    response.headers["Cache-Control"] = "no-store"
    request.state.logger.info("API 连接检查成功")
    return ApiResponse(
        code="00000",
        message="后端连接正常",
        data=HealthData(
            status="ok",
            service_name=request.app.title,
            server_time=datetime.now(UTC),
        ),
        log_id=request.state.log_id,
    )
