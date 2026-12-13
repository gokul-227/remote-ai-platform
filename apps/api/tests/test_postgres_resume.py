"""Replacement races against a migrated PostgreSQL test database."""

import io
import os
import uuid
from datetime import UTC, datetime
from unittest.mock import AsyncMock
from urllib.parse import urlsplit

import pytest
from fastapi import UploadFile
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from starlette.datastructures import Headers

from app.core.config import settings
from app.domains.auth.models import User, UserRole
from app.domains.engineers import service
from app.domains.engineers.models import EngineerProfile
from app.domains.engineers.repository import EngineerRepository
from app.domains.tasks.service import TaskService

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")


@pytest.mark.asyncio
async def test_worker_commits_between_replacement_read_and_write(monkeypatch):
    assert urlsplit(URL).hostname in {"localhost", "127.0.0.1", "::1"}
    engine = create_async_engine(URL)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    user_id = uuid.uuid4()
    token = uuid.uuid4().hex
    storage = AsyncMock()
    storage.read_file.return_value = b"old"
    monkeypatch.setattr(settings, "RESUME_PARSE_IN_WORKER", True)
    monkeypatch.setattr(service, "get_storage", lambda: storage)
    monkeypatch.setattr(service, "generate_presigned_url", lambda *args, **kwargs: "download")
    monkeypatch.setattr(service, "run_resume_parser", AsyncMock(return_value=("parsed", {"headline": "Old"})))
    enqueue = AsyncMock()
    monkeypatch.setattr(TaskService, "enqueue", enqueue)

    async def finish_old_job(**kwargs):
        async with sessions() as worker:
            assert await service.parse_resume_job(worker, user_id, token) == "parsed"

    storage.upload_file.side_effect = finish_old_job
    try:
        async with sessions() as uploader:
            uploader.add(User(id=user_id, email=f"{user_id}@example.com", full_name="CV", role=UserRole.ENGINEER))
            await uploader.flush()
            uploader.add(EngineerProfile(
                user_id=user_id, skills=[], resume_url="old.pdf", resume_parse_token=token,
                resume_parse_status="processing", resume_parse_started_at=datetime.now(UTC),
            ))
            await uploader.commit()
            upload = UploadFile(
                io.BytesIO(b"%PDF-1.7 replacement"), filename="new.pdf",
                headers=Headers({"content-type": "application/pdf"}),
            )
            await service.EngineerService(EngineerRepository(uploader)).upload_resume(user_id, upload)
            await uploader.commit()
            uploader.expire_all()
            profile = await uploader.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user_id))
            assert profile.resume_url != "old.pdf"
            assert profile.parsed_resume_data is None
            assert profile.resume_parse_status == "processing"
            assert profile.resume_parse_token != token
            assert profile.resume_parse_token == enqueue.await_args.args[1]["token"]
    finally:
        async with sessions.begin() as cleanup:
            await cleanup.execute(delete(User).where(User.id == user_id))
        await engine.dispose()
