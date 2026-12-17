import pytest
from auth_support import token_for

from app.domains.auth.models import User, UserRole


@pytest.mark.asyncio
async def test_user_count_and_stable_pages(client, db, auth_headers):
    url = "/api/v1/admin/users"
    denied = await client.get(url, headers=auth_headers)
    assert denied.status_code == 403
    assert "X-Total-Count" not in denied.headers
    admin = User(
        auth_subject="00000000-0000-4000-8000-000000000001",
        email="staff@example.com",
        full_name="Staff",
        role=UserRole.ADMIN,
    )
    db.add(admin)
    db.add_all(
        User(
            email=f"person{i}@example.com",
            full_name="Sample",
            role=UserRole.ENGINEER,
            is_active=i != 0,
        )
        for i in range(1001)
    )
    await db.flush()
    headers = {"Authorization": f"Bearer {token_for(admin)}"}
    await db.commit()
    seen = set()
    for skip in range(0, 1100, 100):
        page = await client.get(url, params={"skip": skip, "limit": 100}, headers=headers)
        assert page.status_code == 200
        assert page.headers["X-Total-Count"] == "1003"
        seen.update(row["id"] for row in page.json())
    assert len(seen) == 1003
    filtered = await client.get(
        url,
        params={"q": "SAMPLE", "is_active": "false", "role": "ENGINEER", "skip": 1},
        headers=headers,
    )
    assert filtered.json() == []
    assert filtered.headers["X-Total-Count"] == "1"


@pytest.mark.asyncio
async def test_public_profile_pages(client, db):
    from app.domains.engineers.models import EngineerProfile

    for i in range(103):
        member = User(
            email=f"member{i}@example.com",
            full_name="Member",
            role=UserRole.ENGINEER,
            is_active=i != 102,
        )
        db.add(
            EngineerProfile(
                user=member,
                headline="Design" if i else "Writing",
                is_public=i != 101,
                is_open_to_work=i % 2 == 0,
            )
        )
    await db.commit()
    url = "/api/v1/engineers"
    first = await client.get(url, params={"limit": 100})
    last = await client.get(url, params={"skip": 100})
    assert first.headers["X-Total-Count"] == last.headers["X-Total-Count"] == "101"
    assert len({row["id"] for row in first.json() + last.json()}) == 101
    search = await client.get(url + "/search", params={"query": "Design", "is_open_to_work": True})
    assert search.headers["X-Total-Count"] == "50"
    for keyword, expected in [("Design", 100), ("Member", 101), ("%", 0), ("_", 0)]:
        result = await client.get("/api/v1/search", params={"q": keyword, "limit": 10, "skip": 100})
        assert result.status_code == 200
        assert result.json()["total_engineers"] == expected
        assert len(result.json()["engineers"]) == max(0, expected - 100)


@pytest.mark.asyncio
async def test_directory_filter_totals_and_order(client, db):
    from app.domains.engineers.models import EngineerProfile

    for i, rate in enumerate([None, 60, 30, 100, 45, 50]):
        member = User(email=f"rate{i}@example.com", full_name="Test", role=UserRole.ENGINEER)
        db.add(
            EngineerProfile(
                user=member,
                hourly_rate=rate,
                timezone="Europe/Berlin" if i != 4 else "Asia/Tokyo",
                years_of_experience=i * 2,
                is_open_to_work=i != 1,
                availability="Available now",
                is_public=i != 5,
            )
        )
    await db.commit()
    url = "/api/v1/engineers/search"
    for filters, expected in [
        ({"sort": "rate"}, [30, 45, 60, 100, None]),
        ({"sort": "experience"}, [45, 100, 30, 60, None]),
        ({"rate_band": "30", "levels": "Expert,Entry"}, [45]),
        ({"rate_band": "60"}, [60]),
        ({"rate_band": "100"}, [100]),
        ({"max_rate": 60, "timezone_region": "Europe", "available_now": True}, [30]),
    ]:
        for i, rate in enumerate(expected):
            res = await client.get(url, params={**filters, "limit": 1, "skip": i})
            assert res.status_code == 200
            assert res.headers["X-Total-Count"] == str(len(expected))
            assert res.json()[0]["hourly_rate"] == rate
            assert "profile_score" not in res.json()[0]
    for invalid in [{"sort": "private"}, {"max_rate": -1}, {"levels": "bogus"}]:
        assert (await client.get(url, params=invalid)).status_code == 422
