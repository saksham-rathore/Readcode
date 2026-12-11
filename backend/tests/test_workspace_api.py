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
                        for module in ("repository", "workspace", "auth", "git_connections")]
        for item in self.patches:
            item.start()
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with self.engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.sessions = sessions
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
        await self.request("POST", t + "/project-files", {"approved": True})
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

    async def test_new_threads_cycle_through_distinct_saved_bot_art(self):
        from app.workspace import THREAD_AVATARS

        prefix = "/v1/workspace/"
        agent = await self.request("POST", prefix + "agents", {
            "label": "Audit", "model": "test", "base_url": "https://example.com/v1", "api_key": "dummy-test-only"
        }, 201)
        project = await self.request("POST", prefix + "project-sources", {"source": "new", "name": "Audit"}, 201)
        path = prefix + "projects/" + project["id"] + "/threads"
        created = [await self.request("POST", path, {"title": f"Thread {index}", "agent_id": agent["id"]}, 201)
                   for index in range(len(THREAD_AVATARS) + 1)]

        self.assertEqual([thread["avatar"] for thread in created], [*THREAD_AVATARS, THREAD_AVATARS[0]])
        self.assertEqual(len({thread["avatar"] for thread in created[:-1]}), len(THREAD_AVATARS))
        self.assertEqual((await self.request("GET", prefix + "threads/" + created[0]["id"]))["avatar"], THREAD_AVATARS[0])

    async def test_git_connection_is_encrypted_and_owned_by_account(self):
        def git_host(request):
            if request.url.path == "/user":
                return httpx.Response(200, json={"login": "audit"})
            if request.url.path == "/user/repos":
                return httpx.Response(200, json=[{"full_name": "audit/private", "html_url": "https://github.com/audit/private", "private": True}])
            return httpx.Response(404)

        host_client = httpx.AsyncClient(transport=httpx.MockTransport(git_host))
        previous_http = getattr(app.state, "http", None)
        app.state.http = host_client
        try:
            prefix = "/v1/workspace/"
            self.assertEqual(await self.request("GET", prefix + "git-connections"), [])
            connected = await self.request("POST", prefix + "git-connections/github", {"token": "secret-test-token"})
            self.assertEqual(connected, {"provider": "github", "account": "audit"})
            self.assertNotIn("secret-test-token", str(await self.request("GET", prefix + "git-connections")))
            repositories = await self.request("GET", prefix + "git-repositories/github")
            self.assertEqual(repositories[0]["url"], "https://github.com/audit/private.git")
            other = await self.request("POST", "/v1/auth/sign-up", {"email": "other@example.com", "password": "AuditPassword123"}, 201)
            self.client.headers["Authorization"] = "Bearer " + other["token"]
            self.assertEqual(await self.request("GET", prefix + "git-connections"), [])
            await self.request("GET", prefix + "git-repositories/github", status=409)
        finally:
            app.state.http = previous_http
            await host_client.aclose()

    async def test_provider_key_adds_discovered_models_to_picker(self):
        from sqlalchemy import select
        from app.custom_agents import require_agent
        from app.models import CustomAgent

        def provider(request):
            self.assertEqual(request.headers["x-api-key"], "personal-key")
            return httpx.Response(200, json={"data": [
                {"id": "claude-sonnet-real", "display_name": "Claude Sonnet"},
                {"id": "claude-haiku-real", "display_name": "Claude Haiku"},
            ], "has_more": False})

        host_client = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        previous_http = getattr(app.state, "http", None)
        app.state.http = host_client
        try:
            payload = {"provider": "anthropic", "api_key": "personal-key"}
            connected = await self.request("POST", "/v1/workspace/agents/connect", payload)
            self.assertEqual([agent["model"] for agent in connected], ["claude-sonnet-real", "claude-haiku-real"])
            self.assertTrue(all(agent["provider"] == "anthropic" for agent in connected))
            self.assertTrue(all(agent["access"] == "personal" for agent in connected))
            self.assertEqual([agent["id"] for agent in connected], [agent["id"] for agent in await self.request("POST", "/v1/workspace/agents/connect", payload)])
            listed = await self.request("GET", "/v1/workspace/agents")
            self.assertTrue(all(any(item["id"] == agent["id"] for item in listed) for agent in connected))
            async with self.sessions() as session:
                rows = (await session.scalars(select(CustomAgent).where(CustomAgent.model == "claude-haiku-real"))).all()
                self.assertEqual(len(rows), 1)
                self.assertNotIn("personal-key", rows[0].encrypted_api_key)
                model = await require_agent(session, rows[0].owner_id, self.settings, connected[1]["id"])
                self.assertEqual((model.model, model.key.get_secret_value()), ("claude-haiku-real", "personal-key"))
            other = await self.request("POST", "/v1/auth/sign-up", {"email": "other@example.com", "password": "AuditPassword123"}, 201)
            self.client.headers["Authorization"] = "Bearer " + other["token"]
            self.assertFalse(any(agent["id"] == connected[0]["id"] for agent in await self.request("GET", "/v1/workspace/agents")))
        finally:
            app.state.http = previous_http
            await host_client.aclose()

    async def test_schedule_create_edit_cancel_and_ownership(self):
        from datetime import datetime, timedelta, timezone
        from pydantic import SecretStr
        from app.model_providers import Model
        from unittest.mock import AsyncMock
        from app.repository import Repository
        from app import scheduled_jobs
        agent = await self.request("POST", "/v1/workspace/agents", {
            "label": "Audit", "model": "test", "base_url": "https://example.com/v1", "api_key": "dummy-test-only"
        }, 201)
        project = await self.request("POST", "/v1/workspace/project-sources", {"source": "new", "name": "Scheduled"}, 201)
        payload = {"project_id": project["id"], "agent_id": agent["id"], "prompt": "Inspect repository",
                   "run_at": (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat(), "timezone": "UTC", "recurrence": "daily"}
        task = await self.request("POST", "/v1/workspace/schedules", payload, 201)
        self.assertEqual(task["status"], "SCHEDULED")
        self.assertEqual(len(await self.request("GET", "/v1/workspace/schedules")), 1)
        payload["prompt"] = "Review code"
        changed = await self.request("POST", f"/v1/workspace/schedules/{task['id']}/edit", payload)
        self.assertEqual(changed["prompt"], "Review code")
        await self.request("POST", f"/v1/workspace/schedules/{task['id']}/pause", {})
        await self.request("POST", f"/v1/workspace/schedules/{task['id']}/resume", {})
        await self.request("POST", f"/v1/workspace/schedules/{task['id']}/run", {})
        with patch.object(scheduled_jobs, "SessionLocal", self.sessions), patch.object(
            scheduled_jobs, "require_agent", AsyncMock(return_value=Model("Audit", "test", "https://example.com/v1", SecretStr("dummy")))
        ), patch.object(scheduled_jobs, "complete_with_tools", AsyncMock(return_value=__import__("app.model_providers", fromlist=["Completion"]).Completion("Reviewed", 5, 3))):
            async with self.sessions() as db:
                await scheduled_jobs.enqueue_due(db)
                run_id = await scheduled_jobs.claim_next(db)
                self.assertIsNotNone(run_id)
                self.assertIsNone(await scheduled_jobs.claim_next(db))
            await scheduled_jobs.execute_run(run_id, None)
        runs = await self.request("GET", f"/v1/workspace/schedules/{task['id']}/runs")
        self.assertEqual(runs[0]["state"], "COMPLETED")
        self.assertEqual(runs[0]["result"], "Reviewed")
        self.assertEqual(len(await self.request("GET", "/v1/workspace/notifications")), 2)
        other = await self.request("POST", "/v1/auth/sign-up", {"email": "second@example.com", "password": "AuditPassword123"}, 201)
        self.client.headers["Authorization"] = "Bearer " + other["token"]
        await self.request("GET", f"/v1/workspace/schedules/{task['id']}/runs", status=404)
        self.assertEqual(await self.request("GET", "/v1/workspace/schedules"), [])
