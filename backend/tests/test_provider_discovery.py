import unittest

import httpx
from fastapi import HTTPException

from app.provider_discovery import discover_models


class ProviderDiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def test_anthropic_uses_key_and_paginates(self):
        requests = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            self.assertEqual(request.headers["x-api-key"], "personal-key")
            if "after_id" in request.url.params:
                return httpx.Response(200, json={"data": [{"id": "claude-haiku-real", "display_name": "Claude Haiku"}], "has_more": False})
            return httpx.Response(200, json={"data": [{"id": "claude-sonnet-real", "display_name": "Claude Sonnet"}], "has_more": True, "last_id": "claude-sonnet-real"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            models = await discover_models(client, "anthropic", "personal-key")
        self.assertEqual(models, [("claude-sonnet-real", "Claude Sonnet"), ("claude-haiku-real", "Claude Haiku")])
        self.assertEqual(len(requests), 2)

    async def test_gemini_only_imports_generation_models(self):
        def respond(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.headers["x-goog-api-key"], "gemini-key")
            return httpx.Response(200, json={"models": [
                {"name": "models/gemini-chat", "displayName": "Gemini Chat", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/embedding-only", "supportedGenerationMethods": ["embedContent"]},
            ]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            models = await discover_models(client, "gemini", "gemini-key")
        self.assertEqual(models, [("gemini-chat", "Gemini Chat")])

    async def test_bad_key_does_not_create_models(self):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(401))) as client:
            with self.assertRaises(HTTPException) as error:
                await discover_models(client, "openai", "bad-key")
        self.assertEqual(error.exception.status_code, 422)

    async def test_openai_excludes_non_chat_models(self):
        def respond(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.headers["Authorization"], "Bearer personal-key")
            return httpx.Response(200, json={"data": [
                {"id": "gpt-chat-real"}, {"id": "text-embedding-real"}, {"id": "gpt-audio-real"},
            ]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            self.assertEqual(await discover_models(client, "openai", "personal-key"), [("gpt-chat-real", "gpt-chat-real")])

    async def test_groq_loads_models_from_its_own_api(self):
        def respond(request: httpx.Request) -> httpx.Response:
            self.assertEqual(str(request.url), "https://api.groq.com/openai/v1/models")
            self.assertEqual(request.headers["Authorization"], "Bearer groq-key")
            return httpx.Response(200, json={"data": [{"id": "llama-chat"}, {"id": "whisper-large-v3"}]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            self.assertEqual(await discover_models(client, "groq", "groq-key"), [("llama-chat", "llama-chat")])

    async def test_grok_loads_models_from_xai_api(self):
        def respond(request: httpx.Request) -> httpx.Response:
            self.assertEqual(str(request.url), "https://api.x.ai/v1/models")
            self.assertEqual(request.headers["Authorization"], "Bearer xai-key")
            return httpx.Response(200, json={"data": [{"id": "grok-chat"}, {"id": "grok-image"}]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            self.assertEqual(await discover_models(client, "xai", "xai-key"), [("grok-chat", "grok-chat")])
