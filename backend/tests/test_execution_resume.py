import json
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.main as main
import app.execution_resume as resume
from app.database import Base, get_session
from app.model_providers import Model
from app.models import AgentExecution, Conversation, Project, Message
from app.repository import Repository


class ResumeTests(unittest.IsolatedAsyncioTestCase):
    async def test_pause_snooze_cancel_and_resume_without_duplicate_messages(self):
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        async with sessions() as db:
            project = Project(owner_id="audit", name="Audit")
            db.add(project)
            await db.flush()
            thread = Conversation(owner_id="audit", project_id=project.id, title="Audit")
            db.add(thread)
            await db.commit()
            project_id, thread_id = project.id, thread.id
        requests = []
        def provider(request):
            requests.append(request)
            if len(requests) == 1:
                return httpx.Response(429, text='{"code":"insufficient_quota"}', headers={"Retry-After": "1"})
            return httpx.Response(200, json={"choices": [{"message": {"content": "Finished"}}]})
        provider_client = httpx.AsyncClient(transport=httpx.MockTransport(provider))
        model = Model("Audit", "test", "https://provider.example", SecretStr("dummy"))
        async def database():
            async with sessions() as db:
                yield db
        main.app.dependency_overrides[get_session] = database
        main.app.state.redis = None
        main.app.state.http = provider_client
        try:
            with tempfile.TemporaryDirectory() as directory, patch(
                "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory)
            ), patch.object(main, "SessionLocal", sessions), patch.object(resume, "SessionLocal", sessions), patch.object(
                main, "require_agent", AsyncMock(return_value=model)
            ), patch.object(resume, "require_agent", AsyncMock(return_value=model)):
                Repository(project_id, thread_id).initialize({"README.md": b"audit\n"})
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://localhost") as client:
                    result = await client.post("/v1/chat/stream", headers={"X-User-ID": "audit"},
                        json={"conversation_id": thread_id, "prompt": "Inspect files"})
                events = [json.loads(line) for line in result.text.splitlines()]
                self.assertEqual(events[-1]["type"], "usage_limit")
                async with sessions() as db:
                    row = (await db.scalars(select(AgentExecution))).one()
                    self.assertEqual(row.state, "RESUME_SCHEDULED")
                    self.assertEqual((await db.scalars(select(Message))).all(), [])
                    row.state = "PAUSED_MANUAL"  # Cancelled schedule cannot be claimed.
                    await db.commit()
                    execution_id = row.id
                await resume.resume_one(execution_id, provider_client)
                self.assertEqual(len(requests), 1)
                async with sessions() as db:
                    row = await db.get(AgentExecution, execution_id)
                    row.state = "RESUME_SCHEDULED"
                    row.reset_at = row.reset_at.replace(year=2020)
                    await db.commit()
                await resume.resume_one(execution_id, provider_client)
                await resume.resume_one(execution_id, provider_client)
                async with sessions() as db:
                    row = await db.get(AgentExecution, execution_id)
                    self.assertEqual(row.state, "COMPLETED")
                    self.assertEqual(len((await db.scalars(select(Message))).all()), 2)
                self.assertEqual(len(requests), 2)
        finally:
            main.app.dependency_overrides.clear()
            await provider_client.aclose()
            await engine.dispose()
