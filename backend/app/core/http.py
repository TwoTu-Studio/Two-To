import logging
from collections.abc import Mapping
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.middleware.base import RequestResponseEndpoint

from app.common.errors import BusinessError
from app.common.responses import ApiResponse

logger = logging.getLogger("two_to")
logger.setLevel(logging.INFO)
logger.propagate = False
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter(
            "[%(funcName)s] [%(asctime)s] [%(levelname)s] [logId=%(log_id)s] %(message)s"
        )
    )
    logger.addHandler(handler)


def install_http_handlers(app: FastAPI) -> None:
    @app.middleware("http")
    async def request_context(request: Request, call_next: RequestResponseEndpoint) -> Response:
        request.state.log_id = uuid4().hex
        request.state.logger = logging.LoggerAdapter(logger, {"log_id": request.state.log_id})
        response = await call_next(request)
        response.headers["X-Log-Id"] = request.state.log_id
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(BusinessError)
    async def business_error(request: Request, exc: BusinessError) -> JSONResponse:
        request.state.logger.warning("业务请求失败 code=%s", exc.code)
        return error_response(request, exc.status, exc.code, exc.message)

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        if exc.status_code >= 500:
            request.state.logger.error("HTTP %d", exc.status_code)
            return error_response(request, exc.status_code, "90000", "服务暂时不可用", exc.headers)
        message = {404: "接口不存在", 405: "请求方法不支持"}.get(exc.status_code, "请求失败")
        request.state.logger.warning("HTTP %d %s", exc.status_code, message)
        return error_response(request, exc.status_code, "10000", message, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        request.state.logger.warning("请求参数校验失败")
        return error_response(request, 422, "10001", "请求参数校验失败")

    @app.exception_handler(Exception)
    async def server_error(request: Request, exc: Exception) -> JSONResponse:
        request.state.logger.error("服务异常 %s", type(exc).__name__)
        return error_response(request, 500, "90000", "服务暂时不可用")


def error_response(
    request: Request, status: int, code: str, message: str, headers: Mapping[str, str] | None = None
) -> JSONResponse:
    body = ApiResponse[None](code=code, message=message, data=None, log_id=request.state.log_id)
    return JSONResponse(
        status_code=status,
        content=body.model_dump(by_alias=True),
        headers={**(headers or {}), "X-Log-Id": body.log_id},
    )
