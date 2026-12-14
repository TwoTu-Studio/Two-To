from datetime import UTC, datetime
from io import StringIO
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.http import logger
from app.main import create_app

HEALTH_URL = "/api/v1/system/health"


def test_health_is_fresh_and_correlates_with_logs(monkeypatch) -> None:
    monkeypatch.setenv("TWO_TO_APP_NAME", "Two-To Test")
    output = StringIO()
    monkeypatch.setattr(logger.handlers[0], "stream", output)
    with TestClient(create_app()) as client:
        start = datetime.now(UTC)
        response = client.get(HEALTH_URL)
        end = datetime.now(UTC)
        second = client.get(HEALTH_URL)

    payload = response.json()
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert set(payload) == {"code", "message", "data", "logId"}
    assert payload["code"] == "00000"
    assert payload["message"] == "后端连接正常"
    assert payload["data"]["status"] == "ok"
    assert payload["data"]["serviceName"] == "Two-To Test"
    assert start <= datetime.fromisoformat(payload["data"]["serverTime"]) <= end
    log_id = payload["logId"]
    assert UUID(log_id).hex == response.headers["X-Log-Id"]
    assert second.json()["logId"] != log_id
    assert any(
        line.startswith("[health] ") and f"[logId={log_id}]" in line
        for line in output.getvalue().splitlines()
    )


@pytest.mark.parametrize(
    ("method", "path", "status", "code"),
    [
        ("POST", HEALTH_URL, 405, "10000"),
        ("GET", "/api/v1/unknown", 404, "10000"),
        ("GET", "/test", 422, "10001"),
        ("GET", "/test?value=1", 500, "90000"),
        ("GET", "/test?value=2", 503, "90000"),
    ],
)
def test_error_envelope(method, path, status, code) -> None:
    app = create_app()

    @app.get("/test")
    async def fail(value: int) -> None:
        if value == 2:
            raise HTTPException(503, "private detail")
        raise RuntimeError("private detail")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.request(method, path)

    assert response.status_code == status
    payload = response.json()
    assert set(payload) == {"code", "message", "data", "logId"}
    assert payload["code"] == code
    assert payload["message"] and "private detail" not in response.text
    assert payload["data"] is None
    assert payload["logId"] == response.headers["X-Log-Id"]
    if status == 405:
        assert "GET" in response.headers["Allow"]
