"""Validate release recording in a temporary Git repository without running a deployment."""

import subprocess
from pathlib import Path

import pytest

GATE = Path(__file__).resolve().parents[2] / "ops/deploy/release-gate.sh"


@pytest.mark.parametrize("change", ["clean", "dirty_start", "untracked_end", "new_head"])
def test_pass_record_requires_same_clean_checkout(tmp_path, change):
    def run(*args):
        return subprocess.run(args, cwd=tmp_path, check=True, capture_output=True, text=True).stdout.strip()

    run("git", "init", "-q")
    run("git", "config", "user.name", "Fixture")
    run("git", "config", "user.email", "fixture@example.test")
    (tmp_path / ".gitignore").write_text(".release-gate/\n")
    run("git", "add", ".gitignore")
    run("git", "commit", "-qm", "initial")
    sha = run("git", "rev-parse", "HEAD")
    if change == "dirty_start":
        (tmp_path / "draft").touch()
    action = {
        "clean": ":",
        "dirty_start": "rm draft",
        "untracked_end": "touch draft",
        "new_head": "git commit -qm next --allow-empty",
    }[change]
    script = GATE.read_text()
    # Substitute only the expensive checks. Exercise the real metadata and recording code.
    body = script[:script.index("failed=()")] + '[[ "$PYTHONPATH" == "$PWD/apps/api"* ]] || exit 1\n'
    body += action + "\n" + script[script.index('if [ "$recordable"'):]
    run("bash", "-c", body)
    assert (tmp_path / ".release-gate" / f"{sha}.pass").is_file() == (change == "clean")
