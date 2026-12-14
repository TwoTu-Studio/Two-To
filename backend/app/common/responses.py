from fastapi import Request
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ApiResponse[T](ApiModel):
    code: str = Field(pattern=r"^[0-9]{5}$")
    message: str
    data: T
    log_id: str


def success[T](request: Request, data: T, message: str = "操作成功") -> ApiResponse[T]:
    return ApiResponse(code="00000", message=message, data=data, log_id=request.state.log_id)
