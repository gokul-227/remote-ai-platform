"""Exercise the scripts with a private PATH and no real Git, services or checks."""

import shutil
import subprocess
from pathlib import Path

import pytest

DEPLOY = Path(__file__).resolve().parents[2] / "ops/deploy"


def stub(path, body):
    path.write_text("#!/bin/sh\n" + body + "\n")
    path.chmod(0o755)


@pytest.fixture
def checkout(tmp_path):
    root = tmp_path / "developer's checkout"
    for directory in ("bin", "apps/api/.venv/bin", "apps/web", "apps/admin", "tests/e2e", "ops/deploy"):
        (root / directory).mkdir(parents=True)
    commands = root / "bin"
    for name in ("bash", "mkdir", "rm", "mktemp", "date", "mv"):
        (commands / name).symlink_to(shutil.which(name))
    for name in ("curl", "npm", "npx"):
        stub(commands / name, "exit 0")
    stub(commands / "make", ': > "$ROOT/finished"')
    stub(commands / "docker", 'echo "$@" > "$ROOT/docker-call"; exit 42')
    stub(commands / "git", """
phase=start
if [ -f "$ROOT/finished" ]; then phase=end; fi
case "$*" in
  'rev-parse --show-toplevel') echo "$ROOT" ;;
  'rev-parse HEAD')
    if [ "$CASE" = new_head ] && [ "$phase" = end ]; then echo next; else echo initial; fi ;;
  'status --porcelain')
    case "$CASE" in
      error_$phase) exit 1 ;;
      dirty_$phase) echo '?? draft' ;;
    esac ;;
  *) exit 99 ;;
esac
""")
    for name in ("pytest", "ruff", "mypy"):
        stub(root / "apps/api/.venv/bin" / name, '[ "$PWD" = "$ROOT/apps/api" ] && [ "$PYTHONPATH" = "$PWD" ]')
    stub(root / "ops/deploy/pg-tests.sh", 'test "$CASE" != failed_check')
    return root


def run_script(root, script, **env):
    return subprocess.run(
        ["bash", str(DEPLOY / script)], cwd=root, capture_output=True, text=True,
        env={"ROOT": str(root), "PATH": str(root / "bin"), "CASE": "", "E2E": "1", **env},
    )


@pytest.mark.parametrize("change", ["clean", "dirty_start", "dirty_end", "new_head"])
def test_pass_record_requires_same_clean_checkout(checkout, change):
    result = run_script(checkout, "release-gate.sh", CASE=change)
    assert result.returncode == 0, result.stdout + result.stderr
    marker = checkout / ".release-gate/initial.pass"
    assert marker.is_file() == (change == "clean")
    if change == "clean":
        assert marker.read_text().strip()


@pytest.mark.parametrize("failure", ["error_start", "error_end", "failed_check", "date", "mv"])
def test_failure_invalidates_prior_pass(checkout, failure):
    marker = checkout / ".release-gate/initial.pass"
    marker.parent.mkdir()
    marker.write_text("old pass")
    if failure in ("date", "mv"):
        command = checkout / "bin" / failure
        command.unlink()
        stub(command, "exit 1")
    result = run_script(checkout, "release-gate.sh", CASE=failure)
    assert result.returncode != 0
    assert "release gate passed" not in result.stdout
    assert not list(marker.parent.glob("*.pass*"))


@pytest.mark.parametrize("port", ["0", "00000", "65536", "99999", "100000", "-1", "abc"])
def test_invalid_port_stops_before_docker(checkout, port):
    result = run_script(checkout, "pg-tests.sh", PG_TEST_PORT=port)
    assert result.returncode == 2
    assert "PG_TEST_PORT" in result.stderr
    assert not (checkout / "docker-call").exists()


@pytest.mark.parametrize("port", ["", "1", "00008", "65535"])
def test_valid_port_reaches_stub(checkout, port):
    result = run_script(checkout, "pg-tests.sh", PG_TEST_PORT=port)
    assert result.returncode == 42, result.stderr
    assert f"127.0.0.1:{port}:5432" in (checkout / "docker-call").read_text()
