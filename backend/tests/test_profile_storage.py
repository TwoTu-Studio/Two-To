import os

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.modules.profile.models import UserProfile


@pytest.mark.skipif(os.getenv("TWO_TO_RUN_INTEGRATION") != "1", reason="Local test database only")
def test_profiles_are_optional_and_unique_per_account(account_client, verified_contact):
    user = verified_contact({"email": "profile@example.org"}, "Walk through the hills")
    conn = account_client.app.state.test_connection
    profile = UserProfile.__table__

    async def check():
        row = select(profile).where(profile.c.user_id == user["id"])
        assert (await conn.execute(row)).first() is None
        insert = profile.insert().values(user_id=user["id"])
        await conn.execute(insert)
        saved = (await conn.execute(row)).one()
        assert saved.nickname is saved.gender is saved.bio is saved.birthday is None
        assert saved.created_at and saved.updated_at
        for removed in ("other", "undisclosed"):
            with pytest.raises(IntegrityError):
                async with conn.begin_nested():
                    await conn.execute(
                        profile.update()
                        .where(profile.c.user_id == user["id"])
                        .values(gender=removed)
                    )
        with pytest.raises(IntegrityError):
            async with conn.begin_nested():
                await conn.execute(insert)
        with pytest.raises(IntegrityError):
            async with conn.begin_nested():
                await conn.execute(
                    profile.update()
                    .where(profile.c.user_id == user["id"])
                    .values(city_code="330100")
                )

    account_client.portal.call(check)
