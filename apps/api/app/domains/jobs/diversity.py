"""Mix the first results without losing jobs or moving them across a paging boundary."""

from collections import defaultdict
from collections.abc import Callable, Sequence
from typing import TypeVar

T = TypeVar("T")
WINDOW = 100


def employer_rounds(rows: Sequence[T], employer: Callable[[T], str | None]) -> list[T]:
    # Stable sort keeps relevance/recency within each round. Leave unknown employers independent.
    counts: dict[str, int] = defaultdict(int)

    def occurrence(row: T) -> int:
        key = " ".join((employer(row) or "").casefold().split())
        if not key or key == "unknown company":
            return 1
        counts[key] += 1
        return counts[key]

    return sorted(rows[:WINDOW], key=occurrence) + list(rows[WINDOW:])
