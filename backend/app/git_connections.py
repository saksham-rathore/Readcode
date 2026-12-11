"""Encrypted Git host credentials and fixed-origin provider API access."""
from urllib.parse import quote, urlsplit

import httpx
from cryptography.fernet import InvalidToken
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .custom_agents import cipher
from .models import ProviderConnection
from .repository import public_clone_url

HOSTS = {"github": "github.com", "gitlab": "gitlab.com"}
API = {"github": "https://api.github.com", "gitlab": "https://gitlab.com/api/v4"}


def provider_for_url(url: str | None) -> str | None:
    host = urlsplit(public_clone_url(url)).hostname
    return next((provider for provider, name in HOSTS.items() if host == name), None)


async def connected_token(db: AsyncSession, owner: str, provider: str) -> str | None:
    connection = await db.get(ProviderConnection, (owner, f"git-{provider}"))
    if connection is None:
        return None
    try:
        return cipher(get_settings()).decrypt(connection.encrypted_token.encode()).decode()
    except InvalidToken:
        raise HTTPException(503, "Reconnect your Git account; its saved token could not be read.") from None


def provider_headers(provider: str, token: str) -> dict[str, str]:
    if provider not in HOSTS:
        raise HTTPException(422, "Choose GitHub or GitLab.")
    if not token or any(not 33 <= ord(char) <= 126 for char in token):
        raise HTTPException(422, "Enter a valid Git host access token.")
    return {"Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "Readcode"}


async def provider_request(client: httpx.AsyncClient, provider: str, token: str, method: str, path: str,
                           *, json: dict | None = None, params: dict | None = None):
    if provider not in HOSTS or not path.startswith("/") or "//" in path or ".." in path:
        raise HTTPException(422, "Invalid Git host request.")
    try:
        response = await client.request(method, API[provider] + path, headers=provider_headers(provider, token),
                                        json=json, params=params, timeout=15, follow_redirects=False)
        if response.status_code in (401, 403):
            raise HTTPException(403, "Git host access was denied. Reconnect with repository read and write access.")
        if response.status_code == 404:
            raise HTTPException(404, "Repository or request not found on the connected Git account.")
        if response.status_code in (400, 405, 409, 422):
            raise HTTPException(409, "The Git host rejected this operation in its current state.")
        if response.status_code == 429:
            raise HTTPException(429, "Git host rate limit reached. Try again later.")
        response.raise_for_status()
        return response.json() if response.content else {}
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "Could not reach the Git host. Try again.") from None


def api_repository_path(url: str) -> tuple[str, str]:
    remote = urlsplit(public_clone_url(url))
    provider = provider_for_url(url)
    if provider is None:
        raise HTTPException(422, "This operation supports GitHub and GitLab repositories.")
    path = remote.path.removesuffix(".git").lstrip("/")
    return provider, f"/repos/{path}" if provider == "github" else f"/projects/{quote(path, safe='')}"
