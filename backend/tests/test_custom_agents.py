import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import Settings
from app.custom_agents import cipher, public_id, require_agent
from app.database import Base
from app.models import CustomAgent


class CustomAgentTests(unittest.IsolatedAsyncioTestCase):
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
