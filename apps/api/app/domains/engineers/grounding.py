"""Checks that AI-written text about a member says nothing their profile does not already say.

Used by CV tailoring (RAP-F-036) and the seeker drafts that follow it. The model is told the same rules;
this is the server's own check, so a suggestion that adds a number, a date, an employer or a skill the
member never listed is dropped before anyone sees it.
"""

import re
from collections.abc import Iterable
from typing import Any

from app.domains.engineers.models import EngineerProfile

_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


def profile_text(profile: EngineerProfile) -> str:
    """Everything the member has said about themselves, as one searchable text."""
    parts: list[str] = [
        profile.headline or "",
        profile.bio or "",
        profile.primary_role or "",
        " ".join(profile.skills or []),
        " ".join(profile.previous_companies or []),
        str(profile.years_of_experience or ""),
    ]
    for group in (profile.experience, profile.projects, profile.education, profile.certifications):
        for item in group or []:
            if isinstance(item, dict):
                parts.extend(_flatten(item.values()))
    return "\n".join(p for p in parts if p)


def _flatten(values: Iterable[Any]) -> list[str]:
    out: list[str] = []
    for value in values:
        if isinstance(value, list | tuple):
            out.extend(_flatten(value))
        elif value is not None and not isinstance(value, dict):
            out.append(str(value))
    return out


def _has_term(term: str, text: str) -> bool:
    # Word boundaries that also work for terms such as "C++" or ".NET".
    return re.search(rf"(?<![\w+#.]){re.escape(term.lower())}(?![\w+#])", text.lower()) is not None


def invented(suggested: str, source: str, terms: Iterable[str]) -> list[str]:
    """What `suggested` adds that `source` does not support: numbers (dates, metrics) and any of
    `terms` (the job's skills and employer name). Empty when the text is grounded."""
    known = set(_NUMBER.findall(source))
    problems = [
        f"adds the number {n}" for n in dict.fromkeys(_NUMBER.findall(suggested)) if n not in known
    ]
    for term in dict.fromkeys(t.strip() for t in terms if t and t.strip()):
        if _has_term(term, suggested) and not _has_term(term, source):
            problems.append(f"adds {term}, which your profile does not mention")
    return problems
