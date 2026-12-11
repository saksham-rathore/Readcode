import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import Settings
from app.custom_agents import cipher, public_id, require_agent
from app.database import Base
from app.models import Account, CustomAgent, now_utc
from datetime import timedelta


class CustomAgentTests(unittest.IsolatedAsyncioTestCase):
    async def test_server_model_requires_an_active_plan_but_personal_key_does_not(self):
        with tempfile.TemporaryDirectory() as directory:
            settings = Settings(_env_file=None, workspace_dir=str(Path(directory) / "workspaces"), openai_api_key="test-server-key")
            engine = create_async_engine("sqlite+aiosqlite:///:memory:")
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
            sessions = async_sessionmaker(engine, expire_on_commit=False)
            async with sessions() as session:
                account = Account(id="one", email="one@example.com", password_hash="unused", plan="free")
                agent = CustomAgent(owner_id="account:one", label="Personal", model="test-model",
                                    base_url="https://example.com/v1", protocol="openai",
                                    encrypted_api_key=cipher(settings).encrypt(b"personal-key").decode())
                session.add_all((account, agent))
                await session.commit()
                self.assertEqual((await require_agent(session, "account:one", settings, public_id(agent))).key.get_secret_value(), "personal-key")
                with self.assertRaises(HTTPException) as denied:
                    await require_agent(session, "account:one", settings, "default")
                self.assertEqual(denied.exception.status_code, 403)
                account.plan = "plus"
                account.plan_expires_at = now_utc() + timedelta(days=1)
                await session.commit()
                self.assertEqual((await require_agent(session, "account:one", settings, "default")).key.get_secret_value(), "test-server-key")
                account.plan_expires_at = now_utc() - timedelta(days=1)
                await session.commit()
                with self.assertRaises(HTTPException) as expired:
                    await require_agent(session, "account:one", settings, "default")
                self.assertEqual(expired.exception.status_code, 403)
            await engine.dispose()

    async def test_encrypted_agent_is_available_only_to_its_owner(self):
        with tempfile.TemporaryDirectory() as directory:
            settings = Settings(_env_file=None, workspace_dir=str(Path(directory) / "workspaces"))
            engine = create_async_engine("sqlite+aiosqlite:///:memory:")
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
            sessions = async_sessionmaker(engine, expire_on_commit=False)
            async with sessions() as session:
                agent = CustomAgent(owner_id="account:one", label="Mine", model="test-model",
                                    base_url="https://example.com/v1", protocol="openai",
                                    encrypted_api_key=cipher(settings).encrypt(b"secret-key").decode())
                session.add(agent)
                await session.commit()
                resolved = await require_agent(session, "account:one", settings, public_id(agent))
                self.assertEqual(resolved.key.get_secret_value(), "secret-key")
                with self.assertRaises(HTTPException) as denied:
                    await require_agent(session, "account:two", settings, public_id(agent))
                self.assertEqual(denied.exception.status_code, 422)
            await engine.dispose()
