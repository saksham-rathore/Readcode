"""Write PRs and MRs through the connected account's fixed Git host API."""
import httpx
from fastapi import HTTPException

from .git_connections import api_repository_path, provider_request


def request_path(repository_url: str) -> tuple[str, str]:
    provider, project = api_repository_path(repository_url)
    return provider, project + ("/pulls" if provider == "github" else "/merge_requests")


def request_summary(provider: str, row: dict) -> dict:
    number = row.get("number" if provider == "github" else "iid")
    url = row.get("html_url" if provider == "github" else "web_url")
    head = (row.get("head") or {}).get("sha") if provider == "github" else row.get("sha")
    if type(number) is not int or not isinstance(url, str):
        raise HTTPException(502, "The Git host returned an invalid pull request.")
    state = "merged" if row.get("merged_at") else row.get("state", "")
    return {"number": number, "title": row.get("title", ""), "state": "open" if state == "opened" else state,
            "url": url, "head": head, "description": row.get("body" if provider == "github" else "description") or ""}


async def create_request(client: httpx.AsyncClient, repository_url: str, token: str, branch: str,
                         target: str, title: str, description: str, draft: bool) -> dict:
    provider, path = request_path(repository_url)
    if provider == "github":
        body = {"head": branch, "base": target, "title": title, "body": description, "draft": draft}
    else:
        body = {"source_branch": branch, "target_branch": target,
                "title": f"Draft: {title}" if draft and not title.startswith("Draft:") else title,
                "description": description}
    row = await provider_request(client, provider, token, "POST", path, json=body)
    return request_summary(provider, row)


async def update_request(client: httpx.AsyncClient, repository_url: str, token: str, number: int,
                         title: str | None, description: str | None, state: str | None) -> dict:
    provider, path = request_path(repository_url)
    if provider == "github":
        body = {key: value for key, value in (("title", title), ("body", description), ("state", state)) if value is not None}
    else:
        body = {key: value for key, value in (("title", title), ("description", description),
                                             ("state_event", "close" if state == "closed" else "reopen" if state == "open" else None)) if value is not None}
    row = await provider_request(client, provider, token, "PATCH" if provider == "github" else "PUT", f"{path}/{number}", json=body)
    return request_summary(provider, row)


async def merge_request(client: httpx.AsyncClient, repository_url: str, token: str, number: int, head: str) -> dict:
    provider, path = request_path(repository_url)
    current = await provider_request(client, provider, token, "GET", f"{path}/{number}")
    current_head = (current.get("head") or {}).get("sha") if provider == "github" else current.get("sha")
    if current_head != head:
        raise HTTPException(409, "The pull request changed. Refresh it before merging.")
    body = {"sha": head}
    result = await provider_request(client, provider, token, "PUT", f"{path}/{number}/merge", json=body)
    if provider == "github" and not result.get("merged"):
        raise HTTPException(409, "GitHub did not merge this pull request.")
    return {"merged": True}
