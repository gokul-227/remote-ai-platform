"""RSL-01: the Slack tables are deny-by-default under row level security."""

import importlib.util
import io
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations

import app.main  # noqa: F401  (registers every model)
from app.core.database import Base

SLACK_TABLES = {
    "slack_event_policies",
    "staff_devices",
    "slack_connections",
    "slack_oauth_states",
    "slack_event_receipts",
}


def _load(name: str):
    path = Path(__file__).parents[1] / "alembic/versions" / name
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _emit(module, dialect: str) -> str:
    sql = io.StringIO()
    context = MigrationContext.configure(dialect_name=dialect, opts={"as_sql": True, "output_buffer": sql})
    with Operations.context(context):
        module.upgrade()
    return sql.getvalue()


def test_migration_enables_rls_on_every_slack_table():
    module = _load("133_slack_rls.py")
    emitted = _emit(module, "postgresql")
    for table in SLACK_TABLES:
        assert f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY' in emitted
    assert "CREATE POLICY" not in emitted
    assert "DISABLE ROW LEVEL SECURITY" not in emitted
    assert len(module.revision) <= 32
    assert module.down_revision == "132_slack_connections"


def test_migration_covers_every_table_created_by_131_and_132():
    module = _load("133_slack_rls.py")
    created = set()
    for name in ("131_slack_event_policies.py", "132_slack_connections.py"):
        emitted = _emit(_load(name), "postgresql")
        created |= {t for t in Base.metadata.tables if f"CREATE TABLE {t} " in emitted}
    assert created == SLACK_TABLES == set(module.TABLES)


def test_migration_is_a_no_op_off_postgresql():
    assert "ROW LEVEL SECURITY" not in _emit(_load("133_slack_rls.py"), "sqlite")
