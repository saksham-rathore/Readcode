import json
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

import app.main as main_module
from app.database import Base, get_session
from app.model_providers import Model
from app.models import Conversation, Message, ModelUsage


class ChatStreamTests(unittest.IsolatedAsyncioTestCase):
    async def test_stream_saves_reply_and_token_usage(self):
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        async with sessions() as db:
            conversation = Conversation(owner_id="stream-test", title="Test")
            db.add(conversation)
            await db.commit()
            conversation_id = conversation.id

        events = [
            {"choices": [{"delta": {"content": "Hello"}}], "usage": None},
            {"choices": [{"delta": {"content": " there"}}], "usage": None},
            {"choices": [], "usage": {"prompt_tokens": 8, "completion_tokens": 2}},
        ]
        body = "".join(f"data: {json.dumps(event)}\n\n" for event in events) + "data: [DONE]\n\n"
        provider = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, text=body)))
        model = Model("OpenAI", "test-model", "https://api.openai.com/v1", SecretStr("test"))

        async def session_override():
            async with sessions() as db:
                yield db

        main_module.app.dependency_overrides[get_session] = session_override
        main_module.app.state.redis = None
        main_module.app.state.http = provider
        try:
            with patch.object(main_module, "SessionLocal", sessions), patch.object(
                main_module, "require_agent", AsyncMock(return_value=model),
            ):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main_module.app), base_url="http://localhost") as client:
                    response = await client.post("/v1/chat/stream", headers={"X-User-ID": "stream-test"}, json={
                        "conversation_id": conversation_id, "prompt": "Hi",
                    })
            self.assertEqual(response.status_code, 200)
            chunks = [json.loads(line) for line in response.text.splitlines()]
            self.assertEqual(chunks, [
                {"type": "delta", "text": "Hello"},
                {"type": "delta", "text": " there"},
                {"type": "done"},
            ])
            async with sessions() as db:
                messages = (await db.scalars(select(Message).order_by(Message.created_at))).all()
                usage = (await db.scalars(select(ModelUsage))).one()
            self.assertEqual([(item.role, item.content) for item in messages], [
                ("user", "Hi"), ("assistant", "Hello there"),
            ])
            self.assertEqual((usage.input_tokens, usage.output_tokens), (8, 2))
        finally:
            main_module.app.dependency_overrides.clear()
            await provider.aclose()
            await engine.dispose()
