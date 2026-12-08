import asyncio
import json
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from pydantic import SecretStr, ValidationError

from app.coding_agent import complete_with_tools
from app.model_providers import Model
from app.repository import Repository
from app.schemas import ChatRequest


class CodingAgentTests(unittest.IsolatedAsyncioTestCase):
    def test_chat_token_is_validated_and_redacted(self):
        request = ChatRequest(prompt="Push code", github_token="ghp_secret123456789")
        self.assertNotIn("ghp_secret123456789", repr(request))
        with self.assertRaises(ValidationError):
            ChatRequest(prompt="Push code", github_token="bad token")

    async def test_push_uses_turn_token_without_sending_it_to_model(self):
        class FakeRepo:
            def __init__(self):
                self.committed = ""
                self.pushed_with = ""

            def checkpoint(self, title):
                self.committed = title
                return [{"id": "a" * 40, "title": title}]

            def push(self, url, token):
                self.pushed_with = token
                return {"branch": "readcode/thread", "url": url + "/tree/readcode/thread"}

        secret = "ghp_secret123456789"
        repo = FakeRepo()
        requests = []

        def provider(request):
            body = json.loads(request.content)
            requests.append(body)
            name = ["create_checkpoint", "publish_branch", None][len(requests) - 1]
            if name:
                message = {"role": "assistant", "content": None, "tool_calls": [{
                    "id": f"call_{len(requests)}", "type": "function", "function": {
                        "name": name, "arguments": json.dumps({"title": "Add checkout"} if name == "create_checkpoint" else {}),
                    },
                }]}
            else:
                message = {"role": "assistant", "content": "Pushed the branch."}
            return httpx.Response(200, json={"choices": [{"message": message}]})

        model = Model("OpenAI", "test-model", "https://example.test/v1", SecretStr("test"))
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            result = await complete_with_tools(
                client, model, "System", [{"role": "user", "content": "Push my checkout code"}],
                repo, "https://github.com/example/store", secret,
            )
        self.assertEqual(result.text, "Pushed the branch.")
        self.assertEqual(repo.committed, "Add checkout")
        self.assertEqual(repo.pushed_with, secret)
        self.assertTrue(all(secret not in json.dumps(body) for body in requests))

    async def test_cursor_run_is_cancelled_when_chat_stops(self):
        class FakeRun:
            def __init__(self):
                self.started = asyncio.Event()
                self.cancelled = False

            async def text(self):
                self.started.set()
                await asyncio.Future()

            async def cancel(self):
                self.cancelled = True

        class FakeAgent:
            def __init__(self, run):
                self.run = run
                self.closed = False

            async def send(self, _prompt):
                return self.run

            async def close(self):
                self.closed = True

        class FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return None

        class FakeRepo:
            def worktree(self):
                return "worktree"

        run = FakeRun()
        agent = FakeAgent(run)
        model = Model("Cursor", "auto", "", SecretStr("test"), "cursor")
        with patch("cursor_sdk.asyncio.AsyncClient.launch_bridge", new=AsyncMock(return_value=FakeClient())), patch(
            "cursor_sdk.asyncio.AsyncAgent.create", new=AsyncMock(return_value=agent),
        ):
            async with httpx.AsyncClient() as client:
                task = asyncio.create_task(complete_with_tools(client, model, "System", [{"role": "user", "content": "Edit"}], FakeRepo()))
                await run.started.wait()
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
        self.assertTrue(run.cancelled)
        self.assertTrue(agent.closed)

    async def test_openai_tool_call_creates_checkout_page(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory),
        ):
            repo = Repository("project", "thread")
            repo.initialize({"src/app/page.tsx": b"export default function Home() { return null }\n"})
            repo.open_worktree()
            requests = []

            def provider(request):
                body = json.loads(request.content)
                requests.append(body)
                if len(requests) == 1:
                    self.assertIn("write_file", [tool["function"]["name"] for tool in body["tools"]])
                    message = {"role": "assistant", "content": None, "tool_calls": [{
                        "id": "call_1", "type": "function", "function": {
                            "name": "write_file", "arguments": json.dumps({
                                "path": "src/app/checkout/page.tsx", "content": "export default function Checkout() { return null }\n", "expected": None,
                            }),
                        },
                    }]}
                else:
                    self.assertEqual(body["messages"][-1]["role"], "tool")
                    self.assertEqual(json.loads(body["messages"][-1]["content"]), {
                        "path": "src/app/checkout/page.tsx", "written": True,
                    })
                    message = {"role": "assistant", "content": "Created the checkout page."}
                return httpx.Response(200, json={"choices": [{"message": message}], "usage": {
                    "prompt_tokens": 5, "completion_tokens": 3,
                }})

            model = Model("OpenAI", "test-model", "https://example.test/v1", SecretStr("test"))
            async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
                result = await complete_with_tools(client, model, "Edit files", [{"role": "user", "content": "Add checkout"}], repo)
            self.assertEqual(result.text, "Created the checkout page.")
            self.assertEqual((result.input_tokens, result.output_tokens), (10, 6))
            self.assertIn("Checkout", repo.read_file("src/app/checkout/page.tsx")["content"])

    async def test_anthropic_tool_result_and_path_rejection(self):
        class FakeRepo:
            def write_file(self, path, content, expected):
                if path == "../outside":
                    raise HTTPException(422, "Use a relative path inside the worktree.")
                raise AssertionError("Unexpected path")

        requests = []

        def provider(request):
            body = json.loads(request.content)
            requests.append(body)
            if len(requests) == 1:
                content = [{"type": "tool_use", "id": "tool_1", "name": "write_file", "input": {
                    "path": "../outside", "content": "bad", "expected": None,
                }}]
            else:
                self.assertTrue(body["messages"][-1]["content"][0]["is_error"])
                content = [{"type": "text", "text": "The path was rejected."}]
            return httpx.Response(200, json={"content": content, "usage": {"input_tokens": 2, "output_tokens": 2}})

        model = Model("Anthropic", "test-model", "https://example.test/v1", SecretStr("test"), "anthropic")
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            result = await complete_with_tools(client, model, "Edit files", [{"role": "user", "content": "Edit"}], FakeRepo())
        self.assertEqual(result.text, "The path was rejected.")
