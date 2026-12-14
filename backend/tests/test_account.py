import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.modules.auth import router


@pytest.mark.parametrize(
    "path,body",
    [
        ("pet/detail", {}),
        ("pet/create", {"petName": "奶糖", "species": "cat"}),
        ("growth/list", {"petId": 1}),
        ("growth/create", {"petId": 1, "eventDate": "2025-03-02", "content": "吃了几口"}),
    ],
)
def test_anonymous_access(path, body):
    with TestClient(create_app()) as client:
        response = client.post(f"/api/v1/{path}", json=body)
        assert response.status_code == 401
        assert response.json()["code"] == "11003"
        assert response.json()["logId"] == response.headers["X-Log-Id"]
        assert response.headers["Cache-Control"] == "no-store"


def test_invalid_account_data():
    app = create_app()
    app.dependency_overrides[router._limit] = lambda: None
    with TestClient(app) as client:
        assert client.post("/api/v1/auth/current").json()["data"] is None
        for email, password in [
            ("bad", "valid-password"),
            ("a@example.org", "short"),
            ("a@example.org", "a" * 129),
        ]:
            res = client.post("/api/v1/auth/register", json={"email": email, "password": password})
            assert res.status_code == 422
            assert res.json()["code"] == "10001"
            assert password not in res.text
