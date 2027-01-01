"""A-15: member-facing endpoints declare typed response models in the API contract.

Each entry stays typed, so a later change can't quietly turn it back into a bare object.
"""

import pytest

TYPED = [
    ("/api/v1/notifications", "get"),
    ("/api/v1/notifications/preferences", "get"),
    ("/api/v1/notifications/preferences", "put"),
    ("/api/v1/notifications/push/config", "get"),
    ("/api/v1/notifications/unread-count", "get"),
    ("/api/v1/applications/me", "get"),
    ("/api/v1/applications/me/allowance", "get"),
    ("/api/v1/social/stream", "get"),
    ("/api/v1/social/stream/public", "get"),
    ("/api/v1/social/external", "get"),
    ("/api/v1/social/topics", "get"),
    ("/api/v1/social/topics", "put"),
    ("/api/v1/projects/task-offers", "get"),
    ("/api/v1/projects/my-offers", "get"),
    ("/api/v1/projects/my-tasks", "get"),
    ("/api/v1/projects/client-work", "get"),
    ("/api/v1/projects/reputation/{user_id}", "get"),
    ("/api/v1/projects/{project_id}", "get"),
    ("/api/v1/projects/{project_id}/ledger", "get"),
    ("/api/v1/documents/links/resolve", "post"),
    ("/api/v1/documents/{doc_id}/versions", "get"),
    ("/api/v1/documents/{doc_id}/shares", "get"),
    ("/api/v1/documents/{doc_id}/shares", "post"),
    ("/api/v1/documents/{doc_id}/links", "get"),
    ("/api/v1/documents/{doc_id}/links", "post"),
    ("/api/v1/documents/{doc_id}/comments", "get"),
    ("/api/v1/documents/{doc_id}/comments", "post"),
    ("/api/v1/documents/{doc_id}/presence", "post"),
    ("/api/v1/files/quota", "get"),
    ("/api/v1/files/shared/{token}", "get"),
    ("/api/v1/files/{node_id}/comments", "get"),
    ("/api/v1/files/{node_id}/reviews", "post"),
    ("/api/v1/invites", "get"),
    ("/api/v1/invites", "post"),
    ("/api/v1/invites/accept/{token}", "post"),
    ("/api/v1/contacts/google/import", "post"),
    ("/api/v1/contacts/invites", "post"),
    ("/api/v1/endorsements", "post"),
    ("/api/v1/groups/{group_id}/membership", "get"),
    ("/api/v1/jobs/preferences/me/summary", "get"),
    ("/api/v1/organisations/{company_id}/seats", "get"),
    ("/api/v1/projects/{project_id}/workspace", "get"),
    ("/api/v1/projects/{project_id}/releases", "get"),
    ("/api/v1/projects/{project_id}/releases", "post"),
    ("/api/v1/projects/sprints/{sprint_id}/burndown", "get"),
    ("/api/v1/projects/sprints/{sprint_id}/complete", "post"),
    ("/api/v1/projects/submissions/{submission_id}/ai-review", "post"),
    ("/api/v1/projects/{project_id}/plan", "post"),
    ("/api/v1/projects/tasks/{task_id}/watch", "post"),
    ("/api/v1/channels/{channel_id}/members", "post"),
    ("/api/v1/channels/{channel_id}/canvas", "get"),
    ("/api/v1/channels/{channel_id}/huddle", "post"),
    ("/api/v1/channels/{channel_id}/messages/{message_id}/attachments/{node_id}/download", "get"),
    ("/api/v1/meetings/recordings", "get"),
    ("/api/v1/meetings/{meeting_id}/signals", "get"),
    ("/api/v1/meetings/{meeting_id}/admission", "post"),
    ("/api/v1/social/posts/{post_id}/reaction", "put"),
    ("/api/v1/social/posts/{post_id}/like", "post"),
    ("/api/v1/social/external/{item_id}/report", "post"),
    ("/api/v1/github/status", "get"),
    ("/api/v1/github/repos", "get"),
    ("/api/v1/github/repos/{owner}/{repo}/commits", "get"),
    ("/api/v1/auth/me/ai-usage", "get"),
    ("/api/v1/auth/logout-all", "post"),
    ("/api/v1/applications/{application_id}/attachments/{file_id}", "get"),
    ("/api/v1/conversations/{conversation_id}/messages/{message_id}/attachments/{node_id}/download", "get"),
    ("/api/v1/projects/{project_id}/demos/{demo_id}/view", "get"),
    ("/api/v1/assistant/tools", "get"),
    ("/api/v1/admin/me/permissions", "get"),
    ("/api/v1/admin/staff-roles", "get"),
    ("/api/v1/admin/feature-flags/state", "get"),
    ("/api/v1/admin/feed/items", "get"),
    ("/api/v1/admin/feed/feeds", "get"),
    ("/api/v1/admin/feed/stats", "get"),
]


@pytest.fixture(scope="module")
def paths():
    from app.main import app

    return app.openapi()["paths"]


@pytest.mark.parametrize(("path", "method"), TYPED)
def test_route_has_a_typed_response(paths, path, method):
    responses = paths[path][method]["responses"]
    schema = responses.get("200", responses.get("201"))["content"]["application/json"]["schema"]
    target = schema.get("items", schema)
    assert "$ref" in target or "oneOf" in target, (path, method, schema)


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/api/v1/files/{node_id}/preview", "get"),
        ("/api/v1/files/{node_id}/reviews", "get"),
        ("/api/v1/contracts/{contract_id}/deliverables/{deliverable_id}/preview", "get"),
    ],
)
def test_variant_routes_are_discriminated_unions(paths, path, method):
    schema = paths[path][method]["responses"]["200"]["content"]["application/json"]["schema"]
    target = schema.get("items", schema)
    assert "discriminator" in target, (path, schema)
    assert len(target["oneOf"]) >= 2, (path, schema)
