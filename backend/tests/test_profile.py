from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError

from app.modules.profile.schemas import ProfileUpdate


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
