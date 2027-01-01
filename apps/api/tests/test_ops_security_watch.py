"""F076: the VM security watch runs programs with argument lists, never through a shell."""

import ast
import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = ROOT / "ops" / "vm" / "security-watch.py"


def _load():
    spec = importlib.util.spec_from_file_location("security_watch", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def test_no_ops_script_uses_a_shell():
    for path in (ROOT / "ops").rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.keyword) and node.arg == "shell":
                pytest.fail(f"{path.relative_to(ROOT)} passes shell= to subprocess")


JOURNAL = "\n".join(
    [
        "Jan 01 sshd[1]: Failed password for root from 198.51.100.7 port 1 ssh2",
        "Jan 01 sshd[1]: Invalid user x from 198.51.100.7",
        "Jan 01 sshd[1]: Accepted publickey for opc from 192.0.2.10 port 2 ssh2",
        "Jan 01 sshd[1]: Accepted publickey for opc from 192.0.2.10 port 3 ssh2",
        "Jan 01 sshd[1]: Accepted publickey for opc from 203.0.113.5 port 4 ssh2",
    ]
)


@pytest.fixture
def watch(monkeypatch, tmp_path):
    module = _load()
    calls: list[list[str]] = []
    posted: list[str] = []

    def fake_run(argv, **kwargs):
        assert isinstance(argv, list), argv
        assert "shell" not in kwargs
        calls.append(argv)
        out = {
            "journalctl": JOURNAL,
            "systemctl": "0\nFri 2027-01-01 03:00:00 UTC\n",
            "df": "Filesystem Size Used Avail Use% Mounted\n/dev/sda1 47G 20G 27G 43% /\n",
            "dnf": "a\nb\n",
        }.get(argv[0], "")
        if argv[:2] == ["openssl", "x509"]:
            out = "notAfter=Mar  1 00:00:00 2027 GMT\n"
        return subprocess.CompletedProcess(argv, 0, stdout=out, stderr="")

    monkeypatch.setattr(module.subprocess, "run", fake_run)
    monkeypatch.setattr(module, "slack", posted.append)
    monkeypatch.setattr(module, "gh", lambda path: [])
    monkeypatch.setattr(module, "STATE", str(tmp_path / "state.json"))
    monkeypatch.setattr(module, "WATCH_FILES", [])
    return module, calls, posted


def test_weekly_summary_computes_the_old_pipelines_in_python(watch):
    module, calls, posted = watch
    module.weekly()
    text = posted[0]
    assert "2 failed attempts" in text
    assert "      2 192.0.2.10\n      1 203.0.113.5" in text
    assert "Disk: 43% used of 47G" in text
    assert "Last backup: Fri 2027-01-01 03:00:00 UTC (exit 0)" in text
    assert "Pending OS security updates: 2" in text
    assert "TLS api.remoteaiplatform.com:" in text
    assert all(isinstance(c, list) for c in calls)


def test_a_hostile_cursor_is_one_argument_not_shell_text(watch):
    module, calls, _ = watch
    module.save({"cursor": "x'; touch /tmp/pwned; echo '"})
    module.ssh_check()
    argv = calls[0]
    assert argv[:3] == ["journalctl", "-u", "sshd"]
    assert argv[argv.index("--after-cursor") + 1] == "x'; touch /tmp/pwned; echo '"


def test_missing_programs_do_not_crash(monkeypatch):
    module = _load()
    assert module.run(["definitely-not-a-real-program-xyz"]) == ""
