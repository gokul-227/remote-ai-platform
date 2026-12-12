"""TURN REST credentials: what coturn's use-auth-secret mode verifies."""

import base64
import hashlib
import hmac
import uuid
from datetime import UTC, datetime

from app.core.config import settings
from app.domains.meetings.router import STUN_SERVERS, ice_servers


def test_stun_only_without_a_relay(monkeypatch):
    monkeypatch.setattr(settings, "TURN_SECRET", "")
    monkeypatch.setattr(settings, "TURN_HOST", "")
    assert ice_servers(uuid.uuid4()) == [{"urls": STUN_SERVERS}]


def test_time_limited_turn_credentials(monkeypatch):
    monkeypatch.setattr(settings, "TURN_SECRET", "s3cret")
    monkeypatch.setattr(settings, "TURN_HOST", "turn.example.com")
    monkeypatch.setattr(settings, "TURN_TTL_SECONDS", 3600)
    user = uuid.uuid4()
    now = datetime(2026, 12, 7, tzinfo=UTC)
    turn = ice_servers(user, now)[1]
    expiry, who = turn["username"].split(":", 1)
    assert int(expiry) == int(now.timestamp()) + 3600
    assert who == str(user)
    expected = base64.b64encode(hmac.new(b"s3cret", turn["username"].encode(), hashlib.sha1).digest()).decode()
    assert turn["credential"] == expected
    assert turn["urls"] == ["turn:turn.example.com:3478?transport=udp", "turn:turn.example.com:3478?transport=tcp"]
    assert "s3cret" not in str(turn)
