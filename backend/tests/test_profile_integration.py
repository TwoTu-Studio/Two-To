import os

import pytest

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1", reason="Local test database only"
)
PROFILE = "/api/v1/profile/"
AUTH = "/api/v1/auth/"
EMPTY = {
    "countryCode": None,
    "provinceCode": None,
    "cityCode": None,
    "nickname": None,
    "bio": None,
    "birthday": None,
    "gender": None,
}


def request(client, action="detail", body=None, status=200):
    response = client.post(PROFILE + action, json=body)
    assert response.status_code == status
    result = response.json()
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-log-id"] == result["logId"]
    assert result["code"] == {200: "00000", 401: "11003", 422: "10001"}[status]
    return result["data"]


def test_require_login(account_client):
    request(account_client, status=401)
    request(account_client, "update", {"nickname": "访客"}, 401)


def test_create_edit_and_clear_preserve_account(account_client, verified_contact):
    c = account_client
    user = verified_contact({"email": "first@example.org"}, "My first login phrase")
    assert request(c) == EMPTY
    data = {
        **EMPTY,
        "nickname": "春日",
        "birthday": "2000-02-29",
        "gender": "undisclosed",
        "bio": "风\n和日丽",
    }
    update = {**data, "nickname": "   春日  "}
    assert request(c, "update", update) == data
    assert request(c) == data
    request(c, "update", {"nickname": "新名字", "birthday": "2100-01-01"}, 422)
    assert request(c) == data
    assert request(c, "update", {"gender": None}) == {**data, "gender": None}
    assert request(c, "update", EMPTY) == EMPTY
    assert request(c) == EMPTY
    assert c.post(AUTH + "current").json()["data"] == user


def test_profile_cannot_select_another_user_or_modify_credentials(account_client, verified_contact):
    c = account_client
    first = {"email": "first@example.org"}
    password = "Wind through the pines"
    owner = verified_contact(first, password)
    saved = request(c, "update", {"nickname": "小雨", "bio": "第一份简介"})
    c.post(AUTH + "logout")
    verified_contact({"phone": "13800138000"}, password)
    assert request(c) == EMPTY
    for key, value in [
        ("userId", owner["id"]),
        ("user_id", owner["id"]),
        ("email", first["email"]),
    ]:
        request(c, "update", {key: value, "nickname": "小雪"}, 422)
    assert request(c, "update", {"nickname": "小雨"}) == {**EMPTY, "nickname": "小雨"}
    c.post(AUTH + "logout")
    request(c, status=401)
    assert c.post(AUTH + "login", json={**first, "password": password}).json()["data"] == owner
    assert request(c) == saved


def test_region_hierarchy_and_partial_clears(account_client, verified_contact):
    c = account_client
    verified_contact({"email": "region@example.org"}, "An evening walk along the canal")
    china = {"countryCode": "CN"}
    hangzhou = {**china, "provinceCode": "330000", "cityCode": "330100"}
    assert request(c, "update", hangzhou) == {**EMPTY, **hangzhou}
    assert request(c, "update", {"bio": "溪边"}) == {**EMPTY, **hangzhou, "bio": "溪边"}
    for invalid in [
        {"cityCode": "320100"},
        {"countryCode": "JP", "provinceCode": "330000"},
        {"provinceCode": None, "cityCode": "330100"},
        {"countryCode": "ZZ"},
        {"provinceCode": "330100"},
        {"countryCode": None, "provinceCode": "110000"},
    ]:
        response = c.post(PROFILE + "update", json={**invalid, "nickname": "错误"})
        assert response.status_code == 422 and response.json()["code"] == "12001"
    assert request(c) == {**EMPTY, **hangzhou, "bio": "溪边"}
    assert request(c, "update", {"provinceCode": "110000"}) == {
        **EMPTY,
        **china,
        "provinceCode": "110000",
        "bio": "溪边",
    }
    assert request(c, "update", {"countryCode": "JP"}) == {
        **EMPTY,
        "countryCode": "JP",
        "bio": "溪边",
    }
    assert request(c, "update", {"countryCode": None}) == {**EMPTY, "bio": "溪边"}
    assert c.post(PROFILE + "update", json={"cityCode": "330100"}).json()["code"] == "12001"


def test_region_route_is_scoped_to_parent(account_client, verified_contact):
    c = account_client
    endpoint = "/api/v1/region/list"
    assert c.post(endpoint, json={}).status_code == 401
    verified_contact({"email": "region@example.org"}, "My village in the hills")

    def options(parent):
        res = c.post(endpoint, json={"parentCode": parent})
        assert res.status_code == 200
        return {entry["code"]: entry for entry in res.json()["data"]["items"]}

    assert options(None)["CN"]["hasChildren"]
    assert not options(None)["JP"]["hasChildren"]
    provinces = options("CN")
    assert provinces["330000"]["name"] == "浙江省"
    assert not provinces["110000"]["hasChildren"]
    assert options("330000")["330100"]["name"] == "杭州市"
    assert not options("110000")
    assert options("420000")["429004"]["name"] == "仙桃市"
    assert c.post(endpoint, json={"parentCode": "invalid"}).status_code == 422
