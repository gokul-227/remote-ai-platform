"""
AI Job Post Enricher Agent.
"""

from typing import Any

from app.core.logging import get_logger
from app.services.ai import AIService
from app.services.ai.prompts import register

logger = get_logger("agents.job_enricher")

SYSTEM_PROMPT = """
You are an AI Tech Job Analyst.
Given a job post title and description, analyze and return a clean JSON object with extracted requirements:

{
  "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
  "experience_level": "senior",
  "primary_role": "Backend Engineer",
  "key_responsibilities": ["Design REST APIs", "Manage PostgreSQL database"],
  "tech_stack": ["Python", "FastAPI", "Docker"],
  "summary": "1-2 sentence executive summary of the position"
  "estimated_timeline": "8 weeks",
  "milestones": [{"title": "Frontend", "tasks": ["Build UI"]}],
  "tasks": [{"title": "Build UI", "milestone": "Frontend", "skills": ["React"]}]
}

Return ONLY valid JSON.
"""


PROMPT = register("job_enricher", "1", SYSTEM_PROMPT)


class JobEnricherAgent:
    def __init__(self, model_name: str | None = None):
        # Enriching a posted job is platform work: it never uses the poster's AI calls.
        self.ai = AIService(model=model_name, bill_user=False)

    async def enrich_job(self, title: str, description: str) -> dict[str, Any]:
        """Analyze job post and extract clean structured requirements."""
        prompt = f"Title: {title}\n\nDescription:\n{description[:3000]}"
        response = await self.ai.run(PROMPT, prompt)
        result = response.data
        result.setdefault("skills", response.skills_match)
        result.setdefault(
            "experience_level", response.experience_match[0] if response.experience_match else "mid"
        )

        return {
            "skills": result.get("skills", []),
            "experience_level": result.get("experience_level") or None,
            "primary_role": result.get("primary_role") or None,
            "key_responsibilities": result.get("key_responsibilities", []),
            "tech_stack": result.get("tech_stack", []),
            "summary": result.get("summary", ""),
            "estimated_timeline": result.get("estimated_timeline"),
            "milestones": result.get("milestones", []),
            "tasks": result.get("tasks", []),
        }
