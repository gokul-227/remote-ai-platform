"""The ops relay (infra/ops/slack-relay) honours the kill switch, dry run and the billing gate."""

import importlib.util
import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

RELAY = Path(__file__).resolve().parents[3] / "infra" / "ops" / "slack-relay" / "relay.py"


@pytest.fixture
def relay(monkeypatch):
    spec = importlib.util.spec_from_file_location("rap_slack_relay", RELAY)
    assert spec
    assert spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    forwarded: list[tuple[str, dict]] = []
    monkeypatch.setattr(mod, "forward", lambda cid, body: forwarded.append((cid, body)) or True)
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    monkeypatch.setenv("SLACK_CHANNEL_ALERTS_CRITICAL", "C_CRIT")
    monkeypatch.setenv("SLACK_CHANNEL_PAYMENTS", "C_PAY")
    for name in ("SLACK_OPS_ENABLED", "SLACK_DRY_RUN", "BILLING_ENABLED"):
        monkeypatch.delenv(name, raising=False)
    server = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def send(channel: str) -> tuple[int, str]:
        req = urllib.request.Request(
            f"http://127.0.0.1:{server.server_port}/{channel}",
            data=json.dumps({"text": "down"}).encode(),
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as res:  # noqa: S310 - loopback
                return res.status, res.read().decode()
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read().decode()

    yield send, forwarded
    server.shutdown()


def test_relay_forwards_when_enabled(relay):
    send, forwarded = relay
    assert send("critical") == (200, "ok")
    assert forwarded == [("C_CRIT", {"text": "down"})]


@pytest.mark.parametrize(
    ("env", "value"), [("SLACK_OPS_ENABLED", "false"), ("SLACK_DRY_RUN", "true")]
)
def test_relay_suppressed(relay, monkeypatch, env, value):
    send, forwarded = relay
    monkeypatch.setenv(env, value)
    assert send("critical") == (200, "suppressed")
    assert not forwarded


def test_relay_payments_quiet_while_billing_off(relay, monkeypatch):
    send, forwarded = relay
    assert send("payments") == (200, "suppressed")
    monkeypatch.setenv("BILLING_ENABLED", "true")
    assert send("payments") == (200, "ok")
    assert forwarded == [("C_PAY", {"text": "down"})]
