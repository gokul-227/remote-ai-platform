"""Only one catalogue import runs at a time (PostgreSQL advisory lock), and a run that
waits for the slot is not mistaken for a lost one. See test_postgres_concurrency.py."""

import os
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.domains.tasks.models import TaskRun
from app.worker import runtime, tasks

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")


async def test_second_import_waits_until_the_first_is_done(monkeypatch):
    engine = create_async_engine(URL, poolclass=NullPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(runtime, "session_factory", lambda: factory)
    old = datetime.now(UTC) - timedelta(hours=2)
    run_id = uuid.uuid4()
    async with factory() as db:
        db.add(
            TaskRun(
                id=run_id,
                task_name=tasks.TASK_IMPORT_SOURCE,
                idempotency_key=f"slot-{run_id}",
                status="QUEUED",
                updated_at=old,
            )
        )
        await db.commit()

    first = await tasks._take_import_slot(uuid.uuid4())
    assert first not in (True, False)
    assert await tasks._take_import_slot(run_id) is False
    async with factory() as db:
        run = await db.get(TaskRun, run_id)
        assert run.updated_at > datetime.now(UTC) - timedelta(minutes=1)
        await db.delete(run)
        await db.commit()

    await tasks._free_import_slot(first)
    second = await tasks._take_import_slot(run_id)
    assert second not in (True, False)
    await tasks._free_import_slot(second)
    await engine.dispose()


def test_a_busy_slot_puts_the_import_back_in_the_queue(monkeypatch):
    from celery.exceptions import Retry

    async def busy(_run_id):
        return False

    monkeypatch.setattr(tasks, "_take_import_slot", busy)
    monkeypatch.setattr(runtime, "run", lambda coro: (coro.close(), False)[1])
    asked = {}

    def retry(**kwargs):
        asked.update(kwargs)
        return Retry()

    monkeypatch.setattr(tasks.import_source, "retry", retry)
    with pytest.raises(Retry):
        tasks.import_source.run(str(uuid.uuid4()), "TEST")
    assert asked == {"countdown": tasks.IMPORT_WAIT_SECONDS, "max_retries": None}
