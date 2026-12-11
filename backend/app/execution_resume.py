"""Durable usage-limit recovery for the existing workspace agent loop."""
import asyncio
import json

from sqlalchemy import select, update

from .coding_agent import complete_with_tools
from .custom_agents import require_agent
from .database import SessionLocal
from .model_usage import usage_record
from .models import AgentEvent, AgentExecution, Conversation, Message, now_utc
from .repository import Repository
from .usage_limits import UsageLimit
from .config import get_settings


def execution_view(row: AgentExecution) -> dict:
    return {"id": row.id, "state": row.state, "reset_at": row.reset_at.isoformat() if row.reset_at else None,
            "snoozed": row.snoozed, "reason": "usage_limit" if row.state in {"PAUSED_USAGE_LIMIT", "RESUME_SCHEDULED"} else "manual" if row.state == "PAUSED_MANUAL" else "running"}


async def append_agent_event(db, execution_id: str, kind: str, payload: dict) -> dict:
    event = AgentEvent(execution_id=execution_id, kind=kind, payload=payload)
    db.add(event)
    await db.commit()
    return {"id": event.id, "kind": kind, "payload": payload,
            "created_at": event.created_at.isoformat()}


async def resume_one(execution_id: str, client):
    async with SessionLocal() as db:
        row = await db.get(AgentExecution, execution_id)
        if not row:
            return
        claimed = await db.execute(update(AgentExecution).where(
            AgentExecution.id == execution_id, AgentExecution.state == "RESUME_SCHEDULED",
            AgentExecution.reset_at <= now_utc(),
        ).values(state="RUNNING", attempts=AgentExecution.attempts + 1).returning(AgentExecution.id).execution_options(synchronize_session=False))
        if not claimed.scalar_one_or_none():
            await db.rollback()
            return
        await db.commit()
        await db.refresh(row)
        try:
            model = await require_agent(db, row.owner_id, get_settings(), row.agent_id)
            thread = await db.get(Conversation, row.thread_id)
            if not thread or not thread.project_id:
                raise RuntimeError("Thread is no longer available")
            repo = Repository(thread.project_id, row.thread_id)
            async def progress(snapshot):
                await db.refresh(row)
                if row.state != "RUNNING":
                    raise RuntimeError("Execution was cancelled")
                row.snapshot = json.dumps(snapshot)
                row.updated_at = now_utc()
                await db.commit()
            async def on_event(kind: str, payload: dict):
                await db.refresh(row)
                if row.state != "RUNNING":
                    raise RuntimeError("Execution was cancelled")
                await append_agent_event(db, row.id, kind, payload)
            answer = await complete_with_tools(client, model, row.system_prompt,
                [], repo, row.repository_url, progress=progress, resume_state=json.loads(row.snapshot), on_event=on_event)
            # State update and messages are committed together; a cancelled execution cannot publish a reply.
            await db.refresh(row)
            if row.state != "RUNNING":
                return
            db.add(Message(conversation_id=row.thread_id, role="user", content=row.prompt))
            db.add(Message(conversation_id=row.thread_id, role="assistant", content=answer.text))
            db.add(usage_record(row.owner_id, model, answer, get_settings()))
            row.state = "COMPLETED"
            row.updated_at = now_utc()
            await db.commit()
        except UsageLimit as limit:
            await db.rollback()
            row = await db.get(AgentExecution, execution_id)
            if row and row.state == "RUNNING":
                row.reset_at = limit.reset_at
                row.state = "RESUME_SCHEDULED" if limit.reset_at else "PAUSED_USAGE_LIMIT"
                row.snoozed = False
                row.updated_at = now_utc()
                await db.commit()
        except Exception:
            await db.rollback()
            row = await db.get(AgentExecution, execution_id)
            if row and row.state == "RUNNING":
                row.state = "PAUSED_MANUAL"
                row.snoozed = False
                row.updated_at = now_utc()
                await db.commit()


async def resume_scheduler(client):
    # Database state is the schedule; process restarts need no in-memory jobs.
    while True:
        async with SessionLocal() as db:
            rows = await db.scalars(select(AgentExecution.id).where(
                AgentExecution.state == "RESUME_SCHEDULED", AgentExecution.reset_at <= now_utc()
            ).limit(20))
            ids = rows.all()
        for execution_id in ids:
            try:
                await resume_one(execution_id, client)
            except Exception:
                # A broken execution must not stop recovery for other threads.
                continue
        await asyncio.sleep(15)
