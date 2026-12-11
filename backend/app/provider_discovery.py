"""Discover models for a user's key from known provider endpoints."""

from typing import Literal

import httpx
from fastapi import HTTPException


Provider = Literal["anthropic", "openai", "gemini", "groq", "xai"]

PROVIDERS: dict[Provider, tuple[str, str, str]] = {
    "anthropic": ("Anthropic", "https://api.anthropic.com/v1", "anthropic"),
    "openai": ("OpenAI", "https://api.openai.com/v1", "openai"),
    "gemini": ("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "openai"),
    "groq": ("Groq", "https://api.groq.com/openai/v1", "openai"),
    "xai": ("xAI Grok", "https://api.x.ai/v1", "openai"),
}


def supports_text_chat(provider: Provider, model_id: str) -> bool:
    name = model_id.lower()
    if provider == "openai":
        return (name.startswith(("gpt-", "chatgpt-")) or name.startswith("o") and len(name) > 1 and name[1].isdigit()) and not any(
            part in name for part in ("audio", "realtime", "transcribe", "tts", "image", "search", "embedding", "moderation", "deep-research"))
    if provider == "gemini":
        return name.startswith("gemini-") and not any(part in name for part in ("image", "tts", "live", "embedding"))
    if provider == "groq":
        return not any(part in name for part in ("whisper", "guard", "orpheus", "tts", "transcription"))
    if provider == "xai":
        return not any(part in name for part in ("image", "video", "voice"))
    return True


async def discover_models(client: httpx.AsyncClient, provider: Provider, key: str) -> list[tuple[str, str]]:
    """Return model IDs and display names; never accept a caller supplied URL."""
    _, base_url, _ = PROVIDERS[provider]
    if provider == "anthropic":
        url = f"{base_url}/models"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
    elif provider == "gemini":
        url = "https://generativelanguage.googleapis.com/v1beta/models"
        headers = {"x-goog-api-key": key}
    else:
        url = f"{base_url}/models"
        headers = {"Authorization": f"Bearer {key}"}

    models: dict[str, str] = {}
    cursor: str | None = None
    try:
        while True:
            params = {"limit": 100, **({"after_id": cursor} if cursor else {})} if provider == "anthropic" else {"pageSize": 1000, **({"pageToken": cursor} if cursor else {})} if provider == "gemini" else None
            response = await client.get(url, headers=headers, params=params, timeout=12)
            if response.status_code in {401, 403}:
                raise HTTPException(422, "This API key could not list models for the selected provider.")
            if response.status_code == 429:
                raise HTTPException(429, "The provider is rate limiting model discovery. Try again shortly.")
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict):
                raise ValueError("Invalid model list")
            rows = payload.get("models" if provider == "gemini" else "data")
            if not isinstance(rows, list):
                raise ValueError("Invalid model list")
            for row in rows:
                if not isinstance(row, dict):
                    continue
                model_id = row.get("name" if provider == "gemini" else "id")
                if provider == "gemini":
                    if "generateContent" not in row.get("supportedGenerationMethods", []):
                        continue
                    if isinstance(model_id, str):
                        model_id = model_id.removeprefix("models/")
                if not isinstance(model_id, str) or not model_id or len(model_id) > 120 or not supports_text_chat(provider, model_id):
                    continue
                name = row.get("displayName" if provider == "gemini" else "display_name")
                models[model_id] = name[:80] if isinstance(name, str) and name.strip() else model_id[:80]
            if len(models) > 500:
                raise HTTPException(502, "The provider returned too many models to add at once.")
            next_cursor = payload.get("last_id") if provider == "anthropic" and payload.get("has_more") else payload.get("nextPageToken") if provider == "gemini" else None
            if not isinstance(next_cursor, str) or not next_cursor or next_cursor == cursor:
                break
            cursor = next_cursor
    except HTTPException:
        raise
    except (httpx.HTTPError, ValueError, TypeError):
        raise HTTPException(502, "Could not load models from this provider. Check the key and try again.") from None
    if not models:
        raise HTTPException(422, "This key returned no models usable for chat.")
    return list(models.items())
