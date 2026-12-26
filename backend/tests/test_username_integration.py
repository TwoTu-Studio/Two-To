import os
from uuid import uuid4

import pytest
from sqlalchemy import insert
from sqlalchemy.exc import IntegrityError

from app.modules.auth.models import UserAccount

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Requires isolated PostgreSQL and Redis",
)


def test_username_or_legacy_contact_required(account_client):
    conn = account_client.app.state.test_connection

    async def check():
        name = "user_" + uuid4().hex[:12]
        statement = insert(UserAccount).values(password_hash="fixture").returning(UserAccount.id)
        assert await conn.scalar(statement.values(username=name))
        assert await conn.scalar(statement.values(email=f"{name}@example.org"))
        assert await conn.scalar(statement.values(phone="+8613900000001"))
        for invalid in (name, None, "", "a", "13800138000", "a@b.com", "UPPER", "a" * 33):
            with pytest.raises(IntegrityError):
                async with conn.begin_nested():
                    await conn.execute(statement.values(username=invalid))

    account_client.portal.call(check)
