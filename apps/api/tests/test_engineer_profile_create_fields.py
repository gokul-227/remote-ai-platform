import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_creating_a_profile_keeps_rate_availability_and_preferences(client: AsyncClient):
    reg = await client.post("/api/v1/auth/register", json={"email": "rate-keeper@example.com", "password": "secure-pass", "full_name": "Rate Keeper", "role": "ENGINEER"})
    h = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    body = {
        "headline": "Rust robotics engineer", "skills": ["Rust"], "hourly_rate": 95, "availability": "Available now",
        "timezone": "Europe/Berlin", "remote_preference": "Remote-first", "languages": ["English", "German"], "desired_salary_min": 120000,
        "experience": [{"company": "Acme", "title": "Engineer", "start_date": "2020"}],
    }
    created = await client.post("/api/v1/engineers/me", headers=h, json=body)
    assert created.status_code == 201, created.text
    me = (await client.get("/api/v1/engineers/me", headers=h)).json()
    for key in ("hourly_rate", "availability", "timezone", "remote_preference", "languages", "desired_salary_min"):
        assert me[key] == body[key], key
    assert me["experience"][0]["company"] == "Acme"


@pytest.mark.asyncio
async def test_conditional_setup_rejects_stale_manual_and_resume_posts(client: AsyncClient, auth_headers):
    url = "/api/v1/engineers/me"
    guarded = {**auth_headers, "If-None-Match": "*"}
    original = {
        "headline": "Existing profile",
        "skills": ["Rust"],
        "is_public": True,
        "is_open_to_work": True,
        "experience": [{"company": "Acme", "title": "Engineer", "start_date": "2020"}],
    }
    first = await client.post(url, headers=guarded, json=original)
    assert first.status_code == 201
    for stale in (
        {"skills": [], "experience": [], "headline": "Stale edit"},
        {"is_public": False, "is_open_to_work": False},
    ):
        rejected = await client.post(url, headers=guarded, json=stale)
        assert rejected.status_code == 412
        saved = (await client.get(url, headers=auth_headers)).json()
        for key in original:
            assert saved[key] == first.json()[key]
    legacy = await client.post(url, headers=auth_headers, json={"headline": "Legacy", "skills": []})
    assert legacy.status_code == 201
    assert legacy.json()["headline"] == "Legacy"
    assert legacy.json()["skills"] == []
