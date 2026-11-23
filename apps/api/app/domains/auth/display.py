"""The name other members see.

`display_name` is what every member-facing payload (network, directory,
billing) shows. It is the member's own name; never derived from the email
address. "Member" is the placeholder a new account carries until sign-up sets
the real name, so it is not treated as a real name.
"""

PLACEHOLDER = "Member"


def has_real_name(full_name: str | None) -> bool:
    name = (full_name or "").strip()
    return bool(name) and name.lower() != PLACEHOLDER.lower()


def display_name(full_name: str | None) -> str:
    return (full_name or "").strip() if has_real_name(full_name) else PLACEHOLDER
