from urllib.parse import quote, urlsplit

import httpx
from fastapi import HTTPException
from pydantic import BaseModel

from .repository import public_clone_url


class PullRequest(BaseModel):
    number: int
    title: str
    state: str
    url: str
    updated_at: str | None = None
    head: str | None = None
    description: str = ""


def pull_request_urls(repository_url: str | None) -> tuple[str, str, str]:
    if not repository_url:
        raise HTTPException(409, "Connect a public GitHub or GitLab repository first.")
    remote = urlsplit(public_clone_url(repository_url))
    path = remote.path.removesuffix(".git")
    if remote.hostname == "github.com":
        return f"https://api.github.com/repos{path}/pulls", f"https://github.com{path}/pull", "number"
    if remote.hostname == "gitlab.com":
        return f"https://gitlab.com/api/v4/projects/{quote(path.lstrip('/'), safe='')}/merge_requests", f"https://gitlab.com{path}/-/merge_requests", "iid"
    raise HTTPException(422, "Pull requests are available for public GitHub and GitLab repositories.")


async def fetch_pull_requests(client: httpx.AsyncClient, repository_url: str | None, number: int | None = None,
                              token: str | None = None) -> list[PullRequest]:
    api, web, number_key = pull_request_urls(repository_url)
    try:
        response = await client.get(
            f"{api}/{number}" if number is not None else api,
            headers={"Authorization": f"Bearer {token}", "User-Agent": "Readcode"} if token else {"User-Agent": "Readcode"},
            params=None if number is not None else {
                "per_page": 30, "state": "all", "sort": "updated",
            } if number_key == "number" else {
                "per_page": 30, "scope": "all", "order_by": "updated_at",
            },
            follow_redirects=False,
        )
        if response.status_code == 404:
            raise HTTPException(404, "The public repository or pull request could not be found.")
        if response.status_code in (403, 429):
            raise HTTPException(503, "Pull requests are temporarily unavailable from the Git host.")
        response.raise_for_status()
        data = response.json()
        return [
            PullRequest(
                number=row[number_key], title=row["title"],
                state="merged" if row.get("merged_at") else "open" if row["state"] == "opened" else row["state"],
                url=f"{web}/{int(row[number_key])}",
                updated_at=row.get("updated_at"),
                head=(row.get("head") or {}).get("sha") if number_key == "number" else row.get("sha"),
                description=row.get("body" if number_key == "number" else "description") or "",
            )
            for row in ([data] if number is not None else data)
        ]
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        raise HTTPException(502, "Could not read pull requests from the Git host.") from None
