from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError

from app.modules.profile.schemas import ProfileUpdate
from app.modules.region.service import options, validate


@pytest.mark.parametrize(
    "invalid",
    [
        {},
        {"userId": 12},
        {"username": "login"},
        {"nickname": "  "},
        {"nickname": "长" * 21},
        {"nickname": "两\n行"},
        {"gender": "unknown"},
        {"gender": "other"},
        {"gender": "undisclosed"},
        {"birthday": "2025-02-29"},
        {"birthday": "2024-01-03T00:00:00"},
        {"birthday": 0},
        {
            "birthday": (
                datetime.now(ZoneInfo("Asia/Shanghai")).date() + timedelta(days=1)
            ).isoformat()
        },
        {"bio": "a\x00b"},
        {"bio": "长" * 201},
    ],
)
def test_reject_invalid_update(invalid):
    with pytest.raises(ValidationError):
        ProfileUpdate.model_validate(invalid)


def test_partial_update_differentiates_null_and_not_present():
    body = {"nickname": "晴" * 20, "birthday": None, "bio": "风" * 200}
    profile = ProfileUpdate(**body)
    assert profile.model_dump(exclude_unset=True) == body


def test_region_data_is_unique_and_all_choices_can_be_saved():
    seen = set()
    countries = options(None).items
    assert len(countries) == 246
    assert len(options("CN").items) == 34
    for country in countries:
        assert country.code not in seen
        seen.add(country.code)
        validate(country.code, None, None)
        for province in options(country.code).items:
            assert province.code not in seen
            seen.add(province.code)
            validate(country.code, province.code, None)
            for city in options(province.code).items:
                assert city.code not in seen and not city.has_children
                seen.add(city.code)
                validate(country.code, province.code, city.code)
    assert len(seen) == 246 + 34 + 365
