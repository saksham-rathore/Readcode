import json
import unittest

import httpx
from fastapi import HTTPException
from pydantic import SecretStr

from app.model_providers import Model, stream_completion


class ModelStreamTests(unittest.IsolatedAsyncioTestCase):
    async def test_anthropic_text_and_usage_arrive_incrementally(self):
        events = [
            {"type": "message_start", "message": {"usage": {"input_tokens": 25, "output_tokens": 0}}},
            {"type": "content_block_start", "content_block": {"type": "text", "text": ""}},
            {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hello"}},
            {"type": "content_block_delta", "delta": {"type": "text_delta", "text": " world"}},
            {"type": "message_delta", "usage": {"output_tokens": 3}},
            {"type": "message_stop"},
        ]
        payload = "".join(f"event: {item['type']}\ndata: {json.dumps(item)}\n\n" for item in events)

        def handler(request):
            self.assertEqual(request.url.path, "/v1/messages")
            self.assertTrue(json.loads(request.content)["stream"])
            return httpx.Response(200, text=payload)

        model = Model("Anthropic", "claude-haiku-5-5", "https://api.anthropic.com/v1", SecretStr("test"), "anthropic")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            result = [item async for item in stream_completion(client, model, "System", [{"role": "user", "content": "Hi"}])]
        self.assertEqual([value for kind, value in result if kind == "delta"], ["Hello", " world"])
        completion = result[-1][1]
        self.assertEqual((completion.text, completion.input_tokens, completion.output_tokens), ("Hello world", 25, 3))

    async def test_openai_usage_chunk_and_auth_error(self):
        events = [
            {"choices": [{"delta": {"content": "Hi"}}], "usage": None},
            {"choices": [{"delta": {"content": "!"}}], "usage": None},
            {"choices": [], "usage": {"prompt_tokens": 5, "completion_tokens": 2}},
        ]
        payload = "".join(f"data: {json.dumps(item)}\n\n" for item in events) + "data: [DONE]\n\n"

        def handler(request):
            self.assertTrue(json.loads(request.content)["stream_options"]["include_usage"])
            return httpx.Response(200, text=payload)

        model = Model("OpenAI", "test-model", "https://api.openai.com/v1", SecretStr("test"))
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            result = [item async for item in stream_completion(client, model, "System", [{"role": "user", "content": "Hi"}])]
        self.assertEqual([value for kind, value in result if kind == "delta"], ["Hi", "!"])
        self.assertEqual((result[-1][1].input_tokens, result[-1][1].output_tokens), (5, 2))

        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(401))) as client:
            with self.assertRaises(HTTPException) as failure:
                [item async for item in stream_completion(client, model, "System", [{"role": "user", "content": "Hi"}])]
        self.assertEqual(failure.exception.status_code, 502)
