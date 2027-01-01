"""Encrypt stored Slack tokens and webhook URLs (Fernet, key from SLACK_CONNECT_ENCRYPTION_KEY).

The key is separate from the Slack client secret, so rotating that secret does not make
stored connections unreadable. A lost or changed key makes them unreadable: delivery
then stops and the organisation reconnects.
"""

import base64

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import settings


def _fernet() -> Fernet:
    if not settings.SLACK_CONNECT_ENCRYPTION_KEY:
        raise RuntimeError("Slack connection encryption key is not set")
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"rap-slack-connect", info=b"v1").derive(
        settings.SLACK_CONNECT_ENCRYPTION_KEY.encode()
    )
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(blob: str | None) -> str | None:
    if not blob:
        return None
    try:
        return _fernet().decrypt(blob.encode()).decode()
    except (InvalidToken, RuntimeError):
        return None
