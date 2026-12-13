"""File models shared with other domains (attachment downloads in channels, messages, meetings)."""

from pydantic import BaseModel


class DownloadLink(BaseModel):
    url: str
    expires_in: int
