from datetime import datetime
from typing import Literal

from app.common.responses import ApiModel


class HealthData(ApiModel):
    status: Literal["ok"]
    service_name: str
    server_time: datetime


DependencyStatus = Literal["ok", "unavailable"]


class DependencyData(ApiModel):
    postgresql: DependencyStatus
    redis: DependencyStatus
