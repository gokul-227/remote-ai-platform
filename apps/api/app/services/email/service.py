"""Provider-independent transactional email.

Mirrors the same shape as app.services.payments: a Protocol interface, a
default no-op provider (honest -- no email was ever actually sent before
this, so a silent no-op preserves that rather than pretending), and a real
provider selected only by explicit config.
"""

from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("services.email")


def _recipient_domain(to: str) -> str:
    """Logs name only the recipient's domain: enough to spot a provider or DNS
    problem, without writing personal addresses into logs (PRIV-01)."""
    return to.rsplit("@", 1)[-1].lower() if "@" in to else "invalid"


def plain_text(html: str) -> str:
    """Text alternative for an HTML message: mail without one scores worse with
    spam filters and is unreadable in text-only clients. Links keep their URL."""
    import html as html_lib
    import re

    text = re.sub(r"(?is)<(script|style)\b.*?</\1>", "", html)
    text = re.sub(
        r'(?is)<a\b[^>]*href="([^"]*)"[^>]*>(.*?)</a>',
        lambda m: m[2] if m[1].startswith("mailto:") else f"{m[2]} ({m[1]})",
        text,
    )
    text = re.sub(r"(?i)<br\s*/?>|</(p|h[1-6]|tr|div|li)>", "\n", text)
    text = html_lib.unescape(re.sub(r"<[^>]+>", "", text))
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return "\n\n".join(line for line in lines if line)


RESEND_API_URL = "https://api.resend.com/emails"
BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"


@dataclass(frozen=True)
class EmailResult:
    sent: bool
    provider_message_id: str | None = None
    # Redacted failure category ("HTTP 429", "ConnectTimeout"); never a body.
    error: str | None = None
    # False for failures a retry cannot fix (bad address, rejected content).
    retryable: bool = True


class EmailProvider(Protocol):
    async def send_email(
        self,
        to: str,
        subject: str,
        html: str,
        idempotency_key: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> EmailResult: ...


class NoopEmailProvider:
    """Default. Logs the intent to send rather than silently swallowing it,
    but never contacts a real email network -- matches this app's actual
    behavior prior to any email provider existing at all."""

    async def send_email(
        self,
        to: str,
        subject: str,
        html: str,
        idempotency_key: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> EmailResult:
        logger.info(
            "Email suppressed (EMAIL_PROVIDER=none)", recipient_domain=_recipient_domain(to)
        )
        return EmailResult(sent=False, error="email disabled", retryable=False)


class ResendEmailProvider:
    def __init__(self) -> None:
        if not settings.RESEND_API_KEY:
            raise RuntimeError("RESEND_API_KEY must be set to use EMAIL_PROVIDER=resend")

    async def send_email(
        self,
        to: str,
        subject: str,
        html: str,
        idempotency_key: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> EmailResult:
        request_headers = {"Authorization": f"Bearer {settings.RESEND_API_KEY}"}
        if idempotency_key:
            # Resend drops a repeat of the same key, so a retry after an
            # unacknowledged success does not deliver twice (MAIL-01).
            request_headers["Idempotency-Key"] = idempotency_key[:256]
        payload: dict[str, object] = {
            "from": f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM_ADDRESS}>",
            "to": [to],
            "subject": subject,
            "html": html,
            "text": plain_text(html),
        }
        if headers:
            # Email headers such as List-Unsubscribe (F067).
            payload["headers"] = dict(headers)
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(
                    RESEND_API_URL, headers=request_headers, json=payload
                )
        except httpx.HTTPError as e:
            logger.error(
                "Resend email send failed",
                recipient_domain=_recipient_domain(to),
                error=type(e).__name__,
            )
            return EmailResult(sent=False, error=type(e).__name__)
        if response.status_code >= 400:
            # Status only: the provider's error body can echo the address and content.
            logger.error(
                "Resend email send failed",
                recipient_domain=_recipient_domain(to),
                status_code=response.status_code,
            )
            # 422/400: the message itself is unacceptable; 429/5xx: try later.
            retryable = response.status_code == 429 or response.status_code >= 500
            return EmailResult(
                sent=False, error=f"HTTP {response.status_code}", retryable=retryable
            )
        return EmailResult(sent=True, provider_message_id=response.json().get("id"))


class BrevoEmailProvider:
    """Brevo transactional email (free plan: 300 emails/day)."""

    def __init__(self) -> None:
        if not settings.BREVO_API_KEY:
            raise RuntimeError("BREVO_API_KEY must be set to use EMAIL_PROVIDER=brevo")

    async def send_email(
        self,
        to: str,
        subject: str,
        html: str,
        idempotency_key: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> EmailResult:
        request_headers = {"api-key": settings.BREVO_API_KEY or "", "accept": "application/json"}
        body: dict[str, object] = {
            "sender": {"name": settings.EMAIL_FROM_NAME, "email": settings.EMAIL_FROM_ADDRESS},
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": html,
            "textContent": plain_text(html),
        }
        email_headers = dict(headers or {})  # List-Unsubscribe and friends (F067)
        if idempotency_key:
            # Brevo has no idempotency header; the key travels as a custom header
            # so a duplicate can be traced, and the outbox prevents re-sends.
            email_headers["X-Idempotency-Key"] = idempotency_key[:256]
        if email_headers:
            body["headers"] = email_headers
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(BREVO_API_URL, headers=request_headers, json=body)
        except httpx.HTTPError as e:
            logger.error(
                "Brevo email send failed",
                recipient_domain=_recipient_domain(to),
                error=type(e).__name__,
            )
            return EmailResult(sent=False, error=type(e).__name__)
        if response.status_code >= 400:
            logger.error(
                "Brevo email send failed",
                recipient_domain=_recipient_domain(to),
                status_code=response.status_code,
            )
            retryable = response.status_code == 429 or response.status_code >= 500
            return EmailResult(
                sent=False, error=f"HTTP {response.status_code}", retryable=retryable
            )
        return EmailResult(sent=True, provider_message_id=response.json().get("messageId"))


def get_email_provider() -> NoopEmailProvider | ResendEmailProvider | BrevoEmailProvider:
    if settings.EMAIL_PROVIDER == "brevo":
        return BrevoEmailProvider()
    if settings.EMAIL_PROVIDER == "resend":
        return ResendEmailProvider()
    return NoopEmailProvider()
