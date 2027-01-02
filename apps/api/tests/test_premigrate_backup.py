"""RAP-F-007: every deploy takes an encrypted database backup before `alembic upgrade head`, and a
failed backup stops the deploy before any migration runs.

infra/docker/deploy.sh runs here against stub `docker`, `sudo` and `curl` commands that only record
what they were asked to do, so the order of the steps can be checked without a VM.
"""

import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

_parents = Path(__file__).resolve().parents
ROOT = _parents[3] if len(_parents) > 3 else _parents[-1]
DEPLOY = ROOT / "infra" / "docker" / "deploy.sh"
OPS = ROOT / "ops" / "backup"

pytestmark = pytest.mark.skipif(not DEPLOY.is_file() or shutil.which("bash") is None, reason="infra/ not in this build context")
SHA = "a" * 40


def _exe(path: Path, body: str) -> None:
    path.write_text("#!/usr/bin/env bash\n" + body)
    path.chmod(path.stat().st_mode | stat.S_IXUSR)


def _deploy(
    tmp_path: Path, backup_body: str, env_lines: str = "", heads: str = "", current: str = ""
) -> tuple[subprocess.CompletedProcess, list[str]]:
    bin_dir, log = tmp_path / "bin", tmp_path / "calls.log"
    bin_dir.mkdir()
    # docker: record the call; answer the API version check with the deployed SHA.
    _exe(
        bin_dir / "docker",
        f'echo "docker $*" >> {log}\n'
        f'case "$*" in *health/version*) echo \'{{"git_sha":"{SHA}"}}\';; *"ps -q"*) echo cid;; '
        f'*"alembic heads"*) echo "{heads}";; *"alembic current"*) echo "{current}";; esac\n',
    )
    _exe(bin_dir / "sudo", f'echo "sudo $*" >> {log}\n[ "$1" = -n ] && shift\nexec "$@"\n')
    _exe(
        bin_dir / "curl",
        f'case "$*" in *3002*) echo "Operations console";; *api/version*) echo \'{{"git_sha":"{SHA}"}}\';; esac\n',
    )
    backup = tmp_path / "pre-migrate.sh"
    _exe(backup, f'echo "backup $*" >> {log}\n' + backup_body)
    env_file = tmp_path / "rap.env"
    env_file.write_text(env_lines)
    env = {
        **os.environ,
        "PATH": f"{bin_dir}:{os.environ['PATH']}",
        "RAP_ENV_FILE": str(env_file),
        "RAP_STATE_DIR": str(tmp_path / "state"),
        "RAP_PRE_MIGRATE_BACKUP": str(backup),
    }
    result = subprocess.run(["bash", str(DEPLOY), SHA], env=env, capture_output=True, text=True, timeout=120)
    calls = log.read_text().splitlines() if log.exists() else []
    return result, calls


def _index(calls: list[str], needle: str) -> int:
    return next(i for i, c in enumerate(calls) if needle in c)


def test_backup_runs_before_migrations_and_its_id_is_logged(tmp_path):
    result, calls = _deploy(tmp_path, 'echo "pre-migrate backup id: pre-migrate/remote-ai-platform-x.tar.enc sha256 abc"\n')
    assert result.returncode == 0, result.stderr
    assert f"backup {SHA}" in calls
    assert _index(calls, "backup ") < _index(calls, "alembic upgrade head")
    out = result.stdout
    assert out.index("pre-migrate backup id: pre-migrate/") < out.index(f"deployed {SHA}")


def test_failed_backup_stops_the_deploy_before_any_migration(tmp_path):
    result, calls = _deploy(tmp_path, "echo 'pg_dump: connection refused' >&2\nexit 3\n")
    assert result.returncode != 0
    assert "pre-migrate backup FAILED: not migrating" in result.stderr
    assert not any("alembic upgrade" in c for c in calls)
    assert not (tmp_path / "state" / "current").exists()


def test_no_backup_when_the_release_changes_no_tables(tmp_path):
    result, calls = _deploy(tmp_path, "exit 1\n", heads="0137_x (head)", current="0137_x (head)")
    assert result.returncode == 0, result.stderr
    assert "this release changes no tables" in result.stdout
    assert not any(c.startswith("backup ") for c in calls)
    assert any("alembic upgrade head" in c for c in calls)


@pytest.mark.parametrize(
    ("heads", "current"),
    [("0138_y (head)", "0137_x"), ("0138_y (head)", ""), ("", ""), ("0138_y (head)", "0137_x (head)"), ("", "0137_x (head)")],
)
def test_any_doubt_about_the_tables_means_a_backup(tmp_path, heads, current):
    result, calls = _deploy(tmp_path, "true\n", heads=heads, current=current)
    assert result.returncode == 0, result.stderr
    assert _index(calls, "backup ") < _index(calls, "alembic upgrade head")


@pytest.mark.skipif(not OPS.is_dir(), reason="ops/ not in this build context")
def test_database_password_never_reaches_a_command_line():
    for line in (OPS / "backup.sh").read_text().splitlines():
        if line.lstrip().startswith(("pg ", "docker run", "server_major")):
            assert "SOURCE_DATABASE_URL" not in line


def test_skip_is_explicit_and_logged(tmp_path):
    result, calls = _deploy(tmp_path, "exit 1\n", env_lines="PRE_MIGRATE_BACKUP=skip\n")
    assert result.returncode == 0, result.stderr
    assert "WARNING: pre-migrate backup skipped" in result.stderr
    assert not any(c.startswith("backup ") for c in calls)
    assert any("alembic upgrade head" in c for c in calls)


@pytest.mark.skipif(not OPS.is_dir(), reason="ops/ not in this build context")
def test_pre_migrate_archives_are_database_only_and_kept_apart_from_nightly():
    script = (OPS / "vm" / "pre-migrate.sh").read_text()
    assert "BACKUP_DB_ONLY=1" in script
    assert 'ARCHIVE_PREFIX="${PRE_MIGRATE_PREFIX:-pre-migrate/}"' in script
    assert os.access(OPS / "vm" / "pre-migrate.sh", os.X_OK)
    backup = (OPS / "backup.sh").read_text()
    assert "openssl enc -aes-256-cbc -pbkdf2" in backup  # same encryption as the nightly archive
    assert "database_only=%s" in backup
    assert 'DB_ONLY" = "true" ] || "$PYTHON" "$HERE/objects.py" preflight' in (OPS / "restore.sh").read_text()


@pytest.mark.skipif(not OPS.is_dir(), reason="ops/ not in this build context")
def test_nightly_prune_never_counts_pre_migrate_archives(monkeypatch):
    import importlib.util

    spec = importlib.util.spec_from_file_location("offsite", OPS / "vm" / "offsite.py")
    assert spec
    assert spec.loader
    offsite = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(offsite)

    class S3:
        def get_paginator(self, _name):
            class P:
                def paginate(self, **kw):
                    keys = [
                        "remote-ai-platform-20261201T000000Z.tar.enc",
                        "pre-migrate/remote-ai-platform-20261202T000000Z.tar.enc",
                        "remote-ai-platform-20261203T000000Z.tar.enc.sha256",
                    ]
                    yield {"Contents": [{"Key": k} for k in keys if k.startswith(kw["Prefix"])]}

            return P()

    assert offsite._archives(S3(), "b", "") == ["remote-ai-platform-20261201T000000Z.tar.enc"]
    assert offsite._archives(S3(), "b", "pre-migrate/") == ["pre-migrate/remote-ai-platform-20261202T000000Z.tar.enc"]
