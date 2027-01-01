"""Source redistribution boundaries, verified against official API terms.

Remotive/Himalayas prohibit Google Jobs syndication; Adzuna/Working Nomads
need explicit redistribution permission before use; We Work Remotely offers RSS
for reading, not for re-syndication. Remote First Jobs (REMOTE_RSS) allows display
with its name and a link to its page, and no Google Jobs markup. Keep all six out of
search notifications and our indexable sitemap pending a policy review.
"""

SEARCH_SYNDICATION_BLOCKED_SOURCES = frozenset(
    {"REMOTIVE", "HIMALAYAS", "WORKINGNOMADS", "ADZUNA", "WEWORKREMOTELY", "REMOTE_RSS"}
)

# Terms that require a working link back to the source next to every listing (Remotive also forbids asking for a
# sign-up first). Visitors see the original link for these without an account.
LINK_BACK_SOURCES = frozenset({"REMOTIVE", "HIMALAYAS", "REMOTEOK", "JOBICY", "REMOTE_RSS"})
