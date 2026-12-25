"""Helpers for tests that invite someone to an organisation.

The invite endpoint answers the same way whether or not the email has an
account, so the invitation id comes from the invitee's own memberships.
"""

from httpx import AsyncClient


async def invitation_id(client: AsyncClient, invitee: dict[str, str], org_id: str) -> str:
    mine = (await client.get("/api/v1/organisations/memberships/me", headers=invitee)).json()
    return next(
        str(m["membership_id"])
        for m in mine
        if m["status"] == "invited" and str(m["organisation"]["id"]) == str(org_id)
    )
