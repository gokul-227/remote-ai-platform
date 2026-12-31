"""RAP-F-059: CSV bulk posting — preview, per-row errors, formula cells refused, plan job limit respected."""

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from test_applications import _company_job_and_engineer

from app.domains.jobs.models import JobPost

URL = "/api/v1/jobs/bulk"
CSV = """Title,Description,Job Type,Salary Min,Skills,Colour
Backend Engineer,Build APIs in Go,full_time,90000,Go; Postgres,blue
,Missing a title,,,,
Data Analyst,Analyse things,full_time,lots,,
=HYPERLINK("http://x"),Formula title,,,,
Writer,"Write docs, guides
and release notes",contract,,Markdown|Docs,
"""


async def _count(title: str) -> int:
    from conftest import TestingSessionLocal

    async with TestingSessionLocal() as db:
        return int(await db.scalar(select(func.count()).select_from(JobPost).where(JobPost.title == title)) or 0)


@pytest.mark.asyncio
async def test_preview_reports_each_row_and_publish_posts_only_valid_ones(client: AsyncClient):
    co, eng, _, _ = await _company_job_and_engineer(client, "bulk1")
    preview = await client.post(URL, headers=co, json={"csv": CSV})
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["published"] == 0
    assert (body["valid"], body["invalid"]) == (2, 3)
    assert body["ignored_columns"] == ["Colour"]
    rows = {r["row"]: r for r in body["rows"]}
    assert rows[2]["ok"] is True
    assert rows[3]["errors"] == ["title is required"]
    assert rows[4]["errors"] == ["salary_min is not a number"]
    assert "formula" in rows[5]["errors"][0]
    assert rows[7]["title"] == "Writer"  # a quoted cell across two lines: the row number is where it ends
    assert await _count("Backend Engineer") == 0  # preview posts nothing

    done = (await client.post(URL, headers=co, json={"csv": CSV, "publish": True})).json()
    assert done["published"] == 2
    assert await _count("Backend Engineer") == 1
    assert await _count("Writer") == 1
    job_id = next(r["job_id"] for r in done["rows"] if r["title"] == "Writer")
    job = (await client.get(f"/api/v1/jobs/{job_id}")).json()
    assert job["skills"] == ["Markdown", "Docs"]
    assert job["company_name"] == "Invite Labs bulk1"
    assert job["source"] == "DIRECT"


@pytest.mark.asyncio
async def test_bad_files_and_who_may_post(client: AsyncClient):
    co, eng, _, _ = await _company_job_and_engineer(client, "bulk2")
    for text, msg in (
        ("Name,Text\nA,B\n", "needs the columns"),
        ("Title,Description\n", "no jobs"),
        ("Title,Description\n" + "Role,Desc\n" * 201, "At most 200"),
        ("Title,Description\n" + "x" * (600 * 1024), "larger than"),
    ):
        res = await client.post(URL, headers=co, json={"csv": text})
        assert res.status_code == 422, text[:40]
        assert msg in res.text
    # A professional without an organisation cannot post.
    assert (await client.post(URL, headers=eng, json={"csv": CSV})).status_code == 404


@pytest.mark.asyncio
async def test_publishing_stops_at_the_plan_job_limit(client: AsyncClient, monkeypatch):
    from app.domains.billing import hiring
    from app.domains.jobs import bulk

    co, _, _, _ = await _company_job_and_engineer(client, "bulk3")  # already has one active job

    async def limit(*_a, **_k):
        return 2

    async def allowed(*_a, **_k):
        return None

    monkeypatch.setattr(hiring, "paywall_on", lambda: True)
    monkeypatch.setattr(hiring.grants, "max_value", limit)
    monkeypatch.setattr(bulk, "require_hiring", allowed)
    text = "Title,Description\nOne,First role\nTwo,Second role\nThree,Third role\n"
    body = (await client.post(URL, headers=co, json={"csv": text, "publish": True})).json()
    assert body["published"] == 1
    assert [r["errors"] for r in body["rows"]] == [[], ["over your plan's active job limit"], ["over your plan's active job limit"]]
    assert await _count("One") == 1
    assert await _count("Two") == 0
