"""Location aliases shared by search, snapshot counts and salary samples."""

import json
import re
from pathlib import Path

CATALOGUE = json.loads(Path(__file__).with_name("seo_catalogue.json").read_text())


def place_pattern(aliases: list[str]) -> str:
    # Explicit boundaries work in PostgreSQL and SQLite, including after U.S.
    names = "|".join(re.escape(a.strip(", ")) for a in aliases)
    return rf"(^|[^a-z0-9_])({names})([^a-z0-9_]|$)"


# Only compile known catalogue values. Custom search terms keep substring semantics.
PLACES = {slug: match.split("|") for slug, match in CATALOGUE["places"].items()}
CATALOGUE_PATTERNS = {tuple(names): place_pattern(names) for names in PLACES.values()}
