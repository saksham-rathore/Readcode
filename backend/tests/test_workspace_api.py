import tempfile
import unittest
from unittest.mock import patch

import httpx
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.main import app
from app.config import Settings
from app.database import Base, get_session


class WorkspaceAPITests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.settings = Settings(_env_file=None, workspace_dir=self.directory.name)
        self.patches = [patch(f"app.{module}.get_settings", return_value=self.settings)
                        for module in ("repository", "workspace", "auth")]
        for item in self.patches:
            item.start()
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with self.engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        async def database():
            async with sessions() as session:
                yield session
        app.dependency_overrides[get_session] = database
        app.state.redis = None
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://localhost")
        response = await self.client.post("/v1/auth/sign-up", json={"email": "audit@example.com", "password": "AuditPassword123"})
        self.assertEqual(response.status_code, 201, response.text)
        self.client.headers["Authorization"] = "Bearer " + response.json()["token"]

    async def asyncTearDown(self):
        await self.client.aclose()
        app.dependency_overrides.clear()
        await self.engine.dispose()
        for item in reversed(self.patches):
            item.stop()
        self.directory.cleanup()

    async def request(self, method, path, body=None, status=200):
        response = await self.client.request(method, path, json=body)
        self.assertEqual(response.status_code, status, response.text)
        return response.json() if response.content else None

    async def test_account_session_profile_and_signout(self):
        await self.request("GET", "/v1/auth/session")
        profile = await self.request("PATCH", "/v1/auth/profile", {"display_name": "Audit", "avatar": "star"})
        self.assertEqual(profile["display_name"], "Audit")
        await self.request("POST", "/v1/auth/sign-in", {"email": "audit@example.com", "password": "wrong"}, 401)
        await self.request("POST", "/v1/auth/sign-out", status=204)
        await self.request("GET", "/v1/auth/session", status=401)

    async def test_workspace_lifecycle_and_ownership(self):
        prefix = "/v1/workspace/"
        agent = await self.request("POST", prefix + "agents", {
            "label": "Audit", "model": "test", "base_url": "https://example.com/v1", "api_key": "dummy-test-only"
        }, 201)
        agent_id = agent["id"]
        await self.request("POST", prefix + "model-preference", {"agent_id": agent_id})
        project = await self.request("POST", prefix + "project-sources", {"source": "new", "name": "Audit"}, 201)
        p = prefix + "projects/" + project["id"]
        thread = await self.request("POST", p + "/threads", {"title": "Audit", "agent_id": agent_id}, 201)
        t = prefix + "threads/" + thread["id"]
        for path in ("/v1/projects", p + "/threads", p + "/repository", t, prefix + "usage", prefix + "activity", prefix + "agents", prefix + "model-preference"):
            await self.request("GET", path)
        await self.request("POST", t + "/worktree", {"approved": True})
        initial = (await self.request("GET", t + "/checkpoints"))[0]["id"]
        write = {"approved": True, "path": "src/example.txt", "content": "hello\n", "expected": None}
        await self.request("POST", t + "/file", write)
        await self.request("POST", t + "/file", write, 409)
        self.assertIn("src/example.txt", await self.request("GET", t + "/files"))
        self.assertEqual((await self.request("GET", t + "/file?path=src/example.txt"))["content"], "hello\n")
        await self.request("GET", t + "/file?path=../escape", status=422)
        await self.request("POST", t + "/checkpoints", {"approved": True, "title": "Save audit"})
        await self.request("POST", t + "/restore", {"approved": True, "commit": initial})
        self.assertIn("src/example.txt", (await self.request("GET", t + "/diff"))["status"])
        await self.request("POST", t + "/task", {"agent_id": agent_id, "task_status": "done"})
        await self.request("POST", t + "/agent", {"agent_id": agent_id})
        side = await self.request("POST", t + "/side-chat", {"agent_id": agent_id})
        self.assertEqual(side["id"], (await self.request("GET", t + "/side-chat"))["id"])
        for action in ("files", "terminal"):
            await self.request("POST", p + "/actions", {"action": action, "thread_id": thread["id"]})
        await self.request("POST", t + "/publish", {"approved": True, "github_token": "dummy_test_token"}, 409)
        other = await self.request("POST", "/v1/auth/sign-up", {"email": "other@example.com", "password": "AuditPassword123"}, 201)
        self.client.headers["Authorization"] = "Bearer " + other["token"]
        for path in (p + "/threads", t, t + "/files", t + "/checkpoints"):
            await self.request("GET", path, status=404)
        self.assertEqual(await self.request("GET", "/v1/projects"), [])
