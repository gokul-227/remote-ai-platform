"""
GitHub domain FastAPI router — connect your own GitHub account and pick commits.

OAuth web flow with a one-time state bound to the signed-in user; the code is
exchanged only by that same member (POST /complete), never by the callback
alone. Only GitHub's fixed hosts are called. "public" access requests no scopes (public data only);
"private" requests `repo` so deliverables can reference private repositories.
"""

import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.domains.auth.dependencies import get_current_user
from app.domains.auth.models import User
from app.domains.github.crypto import decrypt, encrypt
from app.domains.github.models import GithubConnection, GithubOAuthState, GithubReviewComment

router = APIRouter(prefix="/github", tags=["GitHub"])


class GitHubStatusOut(BaseModel):
    configured: bool
    connected: bool
    login: str | None = None
    private_access: bool


class AuthorizeUrlOut(BaseModel):
    authorize_url: str


class ConnectedOut(BaseModel):
    connected: bool


class RepoOut(BaseModel):
    full_name: str
    html_url: str
    private: bool
    default_branch: str | None = None


class CommitOut(BaseModel):
    sha: str
    message: str
    date: str

AUTHORIZE = "https://github.com/login/oauth/authorize"
TOKEN = "https://github.com/login/oauth/access_token"
API = "https://api.github.com"
TIMEOUT = httpx.Timeout(10.0)
STATE_TTL = timedelta(minutes=10)


def _configured() -> None:
    if not (settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET):
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "GitHub connection isn't set up on this server")


def _callback_url(request: Request) -> str:
    if settings.GITHUB_CALLBACK_URL:
        return settings.GITHUB_CALLBACK_URL
    scheme = "http" if request.url.hostname in {"localhost", "127.0.0.1", "testserver"} else "https"
    return f"{scheme}://{request.url.netloc}/api/v1/github/callback"


def _app_url(result: str) -> str:
    return f"{settings.APP_URL.rstrip('/')}/#settings?github={result}"


async def _gh(method: str, url: str, token: str | None = None, **kw: Any) -> httpx.Response:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "remote-ai-platform"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=False) as client:
        return await client.request(method, url, headers=headers, **kw)


@router.get("/status", response_model=GitHubStatusOut)
async def github_status(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    conn = await db.scalar(select(GithubConnection).where(GithubConnection.user_id == current_user.id))
    return {
        "configured": bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET),
        "connected": conn is not None,
        "login": conn.github_login if conn else None,
        "private_access": bool(conn and "repo" in conn.scopes.split(",")),
    }


@router.post("/connect", response_model=AuthorizeUrlOut)
async def github_connect(
    request: Request,
    access: Literal["public", "private"] = "public",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    _configured()
    await db.execute(delete(GithubOAuthState).where(GithubOAuthState.user_id == current_user.id))
    state = secrets.token_urlsafe(32)
    db.add(GithubOAuthState(state=state, user_id=current_user.id, expires_at=datetime.now(UTC) + STATE_TTL))
    params = {
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": _callback_url(request),
        "state": state,
        "scope": "repo" if access == "private" else "",
        "allow_signup": "false",
    }
    return {"authorize_url": f"{AUTHORIZE}?{urlencode(params)}"}


@router.get("/callback", include_in_schema=False)
async def github_callback(code: str | None = None, state: str | None = None) -> RedirectResponse:
    """GitHub redirects the browser here. Nothing is connected yet: the state alone
    does not prove that this browser belongs to the member who started the flow
    (someone could send a victim their own authorise link). The app finishes with
    POST /github/complete as the signed-in member, which must own the state."""
    if not code or not state:
        return RedirectResponse(_app_url("cancelled"))
    if len(code) > 256 or len(state) > 128:
        return RedirectResponse(_app_url("failed"))
    # In the fragment: never sent to a server or in a Referer header.
    return RedirectResponse(_app_url("confirm") + "&" + urlencode({"code": code, "state": state}))


class CompleteIn(BaseModel):
    code: str = Field(min_length=1, max_length=256)
    state: str = Field(min_length=1, max_length=128)


class CompleteOut(BaseModel):
    result: Literal["connected", "expired", "failed"]


@router.post("/complete", response_model=CompleteOut)
async def github_complete(
    payload: CompleteIn,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Exchange the code for a token for the signed-in member who started the flow."""
    pending = await db.get(GithubOAuthState, payload.state)
    if pending is None or pending.user_id != current_user.id:
        # Another member's state (or none): never attach a token to anyone.
        return {"result": "expired"}
    await db.delete(pending)
    expires = pending.expires_at if pending.expires_at.tzinfo else pending.expires_at.replace(tzinfo=UTC)
    if expires < datetime.now(UTC) or not (settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET):
        await db.commit()
        return {"result": "expired"}
    try:
        res = await _gh("POST", TOKEN, data={
            "client_id": settings.GITHUB_CLIENT_ID, "client_secret": settings.GITHUB_CLIENT_SECRET,
            "code": payload.code, "redirect_uri": _callback_url(request),
        })
        token = res.json().get("access_token") if res.status_code == 200 else None
        scopes = res.json().get("scope", "") if res.status_code == 200 else ""
        me = await _gh("GET", f"{API}/user", token) if token else None
    except (httpx.HTTPError, ValueError):
        token, me = None, None
    if not token or me is None or me.status_code != 200:
        await db.commit()
        return {"result": "failed"}
    login = str(me.json().get("login", ""))[:100]
    conn = await db.scalar(select(GithubConnection).where(GithubConnection.user_id == current_user.id))
    if conn is None:
        db.add(GithubConnection(user_id=current_user.id, github_login=login, scopes=scopes, token_encrypted=encrypt(token)))
    else:
        conn.github_login, conn.scopes, conn.token_encrypted = login, scopes, encrypt(token)
    from app.domains.analytics.service import emit_analytics_event

    await emit_analytics_event(db, "integration_used", current_user.id, {"integration": "github", "action": "connected"})
    await db.commit()
    return {"result": "connected"}


async def _token(db: AsyncSession, user_id: uuid.UUID) -> str:
    conn = await db.scalar(select(GithubConnection).where(GithubConnection.user_id == user_id))
    token = decrypt(conn.token_encrypted) if conn else None
    if not token:
        raise HTTPException(status.HTTP_409_CONFLICT, "Connect your GitHub account first")
    return token


async def user_token(db: AsyncSession, user_id: uuid.UUID) -> str | None:
    """The user's GitHub token, if connected (used to check private-repo commits)."""
    conn = await db.scalar(select(GithubConnection).where(GithubConnection.user_id == user_id))
    return decrypt(conn.token_encrypted) if conn else None


@router.delete("/connection", response_model=ConnectedOut)
async def github_disconnect(current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict[str, bool]:
    conn = await db.scalar(select(GithubConnection).where(GithubConnection.user_id == current_user.id))
    if conn is not None:
        token = decrypt(conn.token_encrypted)
        if token and settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET:
            # Revoke the grant on GitHub too, so the token stops working everywhere.
            try:
                async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                    await client.request(
                        "DELETE", f"{API}/applications/{settings.GITHUB_CLIENT_ID}/grant",
                        auth=(settings.GITHUB_CLIENT_ID, settings.GITHUB_CLIENT_SECRET),
                        json={"access_token": token},
                        headers={"Accept": "application/vnd.github+json", "User-Agent": "remote-ai-platform"},
                    )
            except httpx.HTTPError:
                pass
        await db.delete(conn)
    return {"connected": False}


@router.get("/repos", response_model=list[RepoOut])
async def my_repos(
    page: int = Query(1, ge=1, le=20),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    token = await _token(db, current_user.id)
    res = await _gh("GET", f"{API}/user/repos", token, params={"per_page": 50, "page": page, "sort": "pushed"})
    if res.status_code == 401:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your GitHub connection expired; reconnect it")
    if res.status_code != 200:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "GitHub didn't answer; try again")
    return [
        {"full_name": r["full_name"], "html_url": r["html_url"], "private": r["private"], "default_branch": r["default_branch"]}
        for r in res.json()
    ]


@router.get("/repos/{owner}/{repo}/commits", response_model=list[CommitOut])
async def repo_commits(
    owner: str, repo: str, branch: str | None = Query(None, max_length=255),
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    if not all(c.isalnum() or c in "-_." for c in owner + repo):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid repository name")
    token = await _token(db, current_user.id)
    params: dict[str, Any] = {"per_page": 20}
    if branch:
        params["sha"] = branch
    res = await _gh("GET", f"{API}/repos/{owner}/{repo}/commits", token, params=params)
    if res.status_code != 200:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository or branch not found")
    return [
        {"sha": c["sha"], "message": (c["commit"]["message"] or "").split("\n")[0][:200], "date": c["commit"]["author"]["date"]}
        for c in res.json()
    ]


# ---- Read-only relay for members who connected GitHub (private repositories) ----

# Only reads of repositories, the member's own repository list and repository search pass through.
_RELAY = re.compile(
    r"^(user/repos|search/repositories|repos/[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}"
    r"(/(readme|branches|commits|contents|pulls|issues|compare|languages|contributors|git/trees)(/[^?#]*)?)?)$"
)
_RELAY_PARAMS = {"per_page", "page", "sha", "ref", "state", "q", "sort", "direction", "recursive"}
_RELAY_MAX = 4_000_000


@router.get("/relay")
async def relay(
    request: Request,
    path: str = Query(..., max_length=600),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """GET a GitHub API path with the member's own token. Public data needs no relay: the browser reads it."""
    if ".." in path or "//" in path or not _RELAY.match(path):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This GitHub address can't be opened here")
    token = await _token(db, current_user.id)
    params = {k: v for k, v in request.query_params.items() if k in _RELAY_PARAMS}
    try:
        res = await _gh("GET", f"{API}/{path}", token, params=params)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "GitHub didn't answer; try again") from exc
    if res.status_code == 401:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your GitHub connection expired; reconnect it")
    if res.status_code in (403, 429) and res.headers.get("x-ratelimit-remaining") == "0":
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "GitHub's hourly limit is reached; try again later")
    if res.status_code == 404:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found on GitHub")
    if res.status_code != 200 or len(res.content) > _RELAY_MAX:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "GitHub didn't answer; try again")
    return Response(res.content, media_type="application/json", headers={"Cache-Control": "private, max-age=30"})


# ---- Line comments on pull requests ----

_REPO = re.compile(r"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$")


class ReviewCommentIn(BaseModel):
    path: str = Field(..., min_length=1, max_length=500)
    line: int = Field(..., ge=1, le=1_000_000)
    side: Literal["new", "old"] = "new"
    body: str = Field(..., min_length=1, max_length=5000)


class ReviewCommentOut(BaseModel):
    id: uuid.UUID
    path: str
    line: int
    side: str
    body: str
    public: bool
    author_id: uuid.UUID
    author_name: str
    mine: bool
    created_at: datetime


def _repo_name(owner: str, repo: str) -> str:
    name = f"{owner}/{repo}"
    if not _REPO.match(name) or ".." in name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid repository name")
    return name.lower()


async def _is_public(db: AsyncSession, name: str, user_id: uuid.UUID) -> bool:
    """Whether GitHub shows the repository to anyone. Unknown or hidden repositories are refused."""
    recent = await db.scalar(
        select(GithubReviewComment.id).where(
            GithubReviewComment.repo == name, GithubReviewComment.public.is_(True),
            GithubReviewComment.created_at > datetime.now(UTC) - timedelta(days=1),
        ).limit(1)
    )
    if recent is not None:
        return True
    try:
        res = await _gh("GET", f"{API}/repos/{name}")
        if res.status_code == 200:
            return not res.json().get("private", False)
        token = await user_token(db, user_id)
        if token:
            mine = await _gh("GET", f"{API}/repos/{name}", token)
            if mine.status_code == 200:
                return not mine.json().get("private", True)
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "GitHub didn't answer; try again") from exc
    if res.status_code in (403, 429):
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "GitHub is busy; try again in a few minutes")
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository not found on GitHub")


def _comment_out(c: GithubReviewComment, author: str, me: uuid.UUID) -> dict[str, Any]:
    return {
        "id": c.id, "path": c.path, "line": c.line, "side": c.side, "body": c.body, "public": c.public,
        "author_id": c.author_id, "author_name": author, "mine": c.author_id == me, "created_at": c.created_at,
    }


@router.get("/reviews/{owner}/{repo}/{number}/comments", response_model=list[ReviewCommentOut])
async def review_comments(
    owner: str, repo: str, number: int,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Comments on public repositories from every member, and the member's own on other repositories."""
    name = _repo_name(owner, repo)
    rows = await db.execute(
        select(GithubReviewComment, User.full_name)
        .join(User, User.id == GithubReviewComment.author_id)
        .where(
            GithubReviewComment.repo == name, GithubReviewComment.number == number,
            (GithubReviewComment.public.is_(True)) | (GithubReviewComment.author_id == current_user.id),
        )
        .order_by(GithubReviewComment.created_at)
        .limit(500)
    )
    return [_comment_out(c, author or "Member", current_user.id) for c, author in rows.all()]


@router.post("/reviews/{owner}/{repo}/{number}/comments", response_model=ReviewCommentOut, status_code=201)
async def add_review_comment(
    owner: str, repo: str, number: int, body: ReviewCommentIn,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    name = _repo_name(owner, repo)
    if not 1 <= number <= 10_000_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid pull request number")
    count = await db.scalar(
        select(func.count()).select_from(GithubReviewComment).where(
            GithubReviewComment.author_id == current_user.id,
            GithubReviewComment.created_at > datetime.now(UTC) - timedelta(hours=1),
        )
    )
    if (count or 0) >= 200:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "That's a lot of comments for one hour; try again later")
    c = GithubReviewComment(
        repo=name, number=number, path=body.path, line=body.line, side=body.side, body=body.body.strip(),
        public=await _is_public(db, name, current_user.id), author_id=current_user.id,
    )
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return _comment_out(c, current_user.full_name or "Member", current_user.id)


@router.delete("/reviews/comments/{comment_id}", status_code=204)
async def delete_review_comment(
    comment_id: uuid.UUID, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> Response:
    c = await db.get(GithubReviewComment, comment_id)
    if c is None or c.author_id != current_user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Comment not found")
    await db.delete(c)
    await db.commit()
    return Response(status_code=204)
