"""iCalendar (RFC 5545) text for one meeting (RAP-F-051) and the member's feed (RAP-F-088): a single VEVENT with the time in UTC, the title,
the agenda and a link to the meeting in the app (the provider's room link is only given out from 15
minutes before the start, by GET /meetings/{id}/join). No participant names or email addresses."""

from datetime import UTC, datetime, timedelta
from typing import Any

from app.domains.meetings.models import Meeting

PRODID = "-//Remote AI Platform//Meetings//EN"


def _escape(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\n")
        .replace("\n", "\\n")
    )


def _fold(line: str) -> str:
    """Lines longer than 75 octets continue on the next line after a space (RFC 5545 3.1)."""
    data = line.encode()
    parts: list[str] = []
    while len(data) > 75:
        cut = 75 if not parts else 74
        while cut > 0 and (data[cut] & 0xC0) == 0x80:  # never split a UTF-8 character
            cut -= 1
        parts.append(data[:cut].decode())
        data = data[cut:]
    parts.append(data.decode())
    return "\r\n ".join(parts)


def _utc(dt: datetime) -> str:
    dt = dt if dt.tzinfo else dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def _sequence(m: Any) -> int:
    changed = m.updated_at or m.created_at
    created = m.created_at or changed
    if changed is None or created is None:
        return 0
    return max(0, int((changed - created).total_seconds()))


def _calendar(vevents: list[list[str]], name: str | None = None) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    if name:
        lines.append(f"X-WR-CALNAME:{_escape(name)}")
    for vevent in vevents:
        lines += vevent
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"


def meeting_vevent(m: Meeting, open_url: str, now: datetime | None = None) -> list[str]:
    description = "\n\n".join(
        p for p in ((m.agenda or "").strip(), f"Open the meeting: {open_url}") if p
    )
    return [
        "BEGIN:VEVENT",
        f"UID:{m.id}@remoteaiplatform.com",
        f"DTSTAMP:{_utc(now or datetime.now(UTC))}",
        f"DTSTART:{_utc(m.starts_at)}",
        f"DTEND:{_utc(m.ends_at)}",
        f"SUMMARY:{_escape(m.title)}",
        f"DESCRIPTION:{_escape(description)}",
        f"URL:{open_url}",
        f"STATUS:{'CANCELLED' if m.status == 'CANCELLED' else 'CONFIRMED'}",
        # Grows with every change (reschedule, cancel), so calendars replace the old copy.
        f"SEQUENCE:{_sequence(m)}",
        "END:VEVENT",
    ]


def event_vevent(e: Any, open_url: str, now: datetime | None = None) -> list[str]:
    """A community event (RAP-F-088): same shape; its place (if any) as LOCATION, no online link."""
    ends = e.ends_at or (e.starts_at + timedelta(hours=1))
    description = "\n\n".join(
        p for p in ((e.description or "").strip()[:2000], f"Open the event: {open_url}") if p
    )
    lines = [
        "BEGIN:VEVENT",
        f"UID:event-{e.id}@remoteaiplatform.com",
        f"DTSTAMP:{_utc(now or datetime.now(UTC))}",
        f"DTSTART:{_utc(e.starts_at)}",
        f"DTEND:{_utc(ends)}",
        f"SUMMARY:{_escape(e.title)}",
        f"DESCRIPTION:{_escape(description)}",
        f"URL:{open_url}",
        f"STATUS:{'CANCELLED' if e.is_cancelled else 'CONFIRMED'}",
        f"SEQUENCE:{_sequence(e)}",
    ]
    if e.location:
        lines.append(f"LOCATION:{_escape(e.location)}")
    return [*lines, "END:VEVENT"]


def meeting_ics(m: Meeting, open_url: str, now: datetime | None = None) -> str:
    return _calendar([meeting_vevent(m, open_url, now)])


def feed_ics(vevents: list[list[str]]) -> str:
    return _calendar(vevents, "Remote AI Platform")
