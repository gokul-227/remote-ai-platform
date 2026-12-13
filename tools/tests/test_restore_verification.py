"""Run the restore verification steps with synthetic counts and object listings only."""

import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "ops/backup/restore.sh"


@pytest.mark.parametrize("scenario", ["ok", "rows", "hash", "verify_error", "query_error", "missing"])
def test_restore_success_requires_complete_verification(tmp_path, scenario):
    checks = SCRIPT.read_text().split("# 4. Verify row counts", 1)[1]
    checks = checks[checks.index("pg psql"):]
    harness = r"""
set -euo pipefail
scenario=$1
work=$PWD
start=$(date +%s)
TARGET_DATABASE_URL=fixture
BACKUP_FILE=fixture
PYTHON=fake_python
HERE=$PWD
mkdir -p backup/objects
printf 'profiles\t1\n' > backup/row-counts.tsv
pg() {
    case "$*" in
        *resume_url*) if [ "$scenario" = query_error ]; then return 2; fi ;;
        *) if [ "$scenario" = rows ]; then printf 'profiles\t2\n'; else printf 'profiles\t1\n'; fi ;;
    esac
}
fake_python() {
    case "$2" in
        upload) echo 1 ;;
        download) echo 1 ;;
        verify)
            if [ "$scenario" = verify_error ]; then return 2; fi
            if [ "$scenario" = hash ] && [ "$3" = "$work/check" ]; then echo 'wrong private-key'; else echo 'correct private-key'; fi ;;
        refcheck) if [ "$scenario" = missing ]; then echo private-key; fi ;;
        restore_verify) touch reported ;;
        *) exit 9 ;;
    esac
}
"""
    result = subprocess.run(
        ["bash", "-c", harness + checks, "restore-test", scenario],
        cwd=tmp_path, env={"PATH": "/usr/bin:/bin"}, capture_output=True, text=True,
    )
    success = scenario == "ok"
    assert (result.returncode == 0) == success, result.stderr
    assert ("restore verified" in result.stdout) == success
    assert (tmp_path / "reported").exists() == success
    assert "private-key" not in result.stdout + result.stderr
