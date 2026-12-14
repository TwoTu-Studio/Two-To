from fastapi.testclient import TestClient
from pytest import MonkeyPatch

from app.api.v1 import router as v1_router
from app.main import create_app


def test_app_exposes_openapi(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setenv("TWO_TO_APP_NAME", "Two-To Test")
    with TestClient(create_app()) as client:
        response = client.get("/openapi.json")

    assert response.status_code == 200
    assert response.json()["info"]["title"] == "Two-To Test"


def test_v1_router_prefix() -> None:
    assert v1_router.prefix == "/api/v1"
