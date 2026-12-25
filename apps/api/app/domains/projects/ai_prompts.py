"""Registered prompts of the project AI tools (RAP-F-013): plan and the three project reports."""

from app.services.ai.prompts import register

PROJECT_PLAN = register(
    "project_plan",
    "1",
    "Create a project delivery plan. Return JSON with milestones (array of objects with title, description, position), tasks (array of objects with title, description, milestone, required_skills, priority, estimated_hours), timeline, dependencies, and summary.",
)
PROGRESS_SUMMARY = register(
    "project_progress_summary",
    "1",
    "Summarize project progress. Return JSON with summary, completed_tasks, pending_tasks, delayed_tasks, and recommendations.",
)
RISK_ANALYSIS = register(
    "project_risk_analysis",
    "1",
    "Analyze delivery risks. Return JSON with risk_level, reason, delayed_tasks, blocked_tasks, and recommendations.",
)
DOCUMENTATION = register(
    "project_documentation",
    "1",
    "Generate concise technical documentation. Return JSON with summary, architecture, setup, and release_notes.",
)
