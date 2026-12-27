"""Versioned system prompts for every AI feature (RAP-F-013).

Each prompt is registered once with a key and a version (`register`), next to the code that uses it.
`AIService.run(template, text)` sends it and records key and version on the call's `ai_usage_logs`
row. tests/test_prompt_registry.py freezes each version's content hash: changing a prompt's text
without bumping its version fails the tests, so a logged version always names one exact text. Each
key has an evaluation set (app/services/ai/evals.py).
"""

import hashlib
import importlib
from dataclasses import dataclass


@dataclass(frozen=True)
class PromptTemplate:
    key: str
    version: str
    content: str

    @property
    def sha(self) -> str:
        """First 12 hex characters of the content's SHA-256 (what the registry test freezes)."""
        return hashlib.sha256(self.content.encode()).hexdigest()[:12]


_PROMPTS: dict[str, PromptTemplate] = {}

# Modules that register prompts; imported by all_prompts() so the registry is complete.
MODULES = (
    "app.agents.resume_parser",
    "app.agents.job_enricher",
    "app.agents.quality_engine",
    "app.domains.assistant.router",
    "app.domains.projects.ai_prompts",
    "app.domains.engineers.ai_prompts",
    "app.domains.applications.shortlist",
)


def register(key: str, version: str, content: str) -> PromptTemplate:
    template = PromptTemplate(key=key, version=version, content=content)
    existing = _PROMPTS.get(key)
    if existing is not None and existing != template:
        raise ValueError(f"AI prompt {key} registered twice with different content")
    _PROMPTS[key] = template
    return template


register(
    "profile_improvement",
    "v1",
    "Analyze this professional profile. Return only JSON with score (0-100), reason (array), "
    "skills_match (array of extracted skills), experience_match (array), recommendations "
    "(array of missing skills or improvements), and summary (string).",
)


def get_prompt(key: str) -> PromptTemplate:
    if key not in _PROMPTS:
        all_prompts()
    try:
        return _PROMPTS[key]
    except KeyError as exc:
        raise ValueError(f"Unknown AI prompt key: {key}") from exc


def all_prompts() -> dict[str, PromptTemplate]:
    for module in MODULES:
        importlib.import_module(module)
    return dict(_PROMPTS)
