"""Database queue and worker for scheduled coding tasks."""
import asyncio
import calendar
import json
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .chat_context import prepare_chat_context
from .coding_agent import complete_with_tools
from .config import get_settings
from .custom_agents import require_agent
from .database import SessionLocal
from .model_usage import usage_record
from .models import (Conversation, ConversationTask, Message, Project, ScheduledNotification,
                     ScheduledRun, ScheduledTask, now_utc)
from .repository import Repository


def next_occurrence(current: datetime, zone_name: str, recurrence: str) -> datetime | None:
    if recurrence == "once":
        return None
    zone = ZoneInfo(zone_name)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    local = current.astimezone(zone)
    if recurrence == "daily":
        day = local.date() + timedelta(days=1)
    elif recurrence == "weekly":
        day = local.date() + timedelta(days=7)
    elif recurrence == "monthly":
        year, month = local.year + (local.month == 12), local.month % 12 + 1
        day = local.date().replace(year=year, month=month, day=min(local.day, calendar.monthrange(year, month)[1]))
    else:
        raise ValueError("Unsupported recurrence")
    # Round-trip through UTC to resolve nonexistent wall times at DST transitions.
    target = datetime.combine(day, local.timetz().replace(tzinfo=None), zone)
    utc = target.astimezone(timezone.utc)
    return max(utc, current + timedelta(seconds=1))


def notify(db: AsyncSession, task: ScheduledTask, run: ScheduledRun, kind: str, text: str):
    db.add(ScheduledNotification(owner_id=task.owner_id, run_id=run.id, kind=kind, text=text[:240]))


async def enqueue_due(db: AsyncSession):
    now = now_utc()
    rows = await db.scalars(select(ScheduledTask).where(
        ScheduledTask.status == "SCHEDULED", ScheduledTask.next_run_at <= now
    ).with_for_update(skip_locked=True).limit(20))
    for task in rows.all():
        # A task can have at most one active occurrence.
        active = await db.scalar(select(ScheduledRun.id).where(
            ScheduledRun.task_id == task.id, ScheduledRun.state.in_(("QUEUED", "RUNNING"))).limit(1))
        if active:
            continue
        run = ScheduledRun(task_id=task.id, due_at=task.next_run_at, state="QUEUED", attempts=0)
        db.add(run)
        await db.flush()
        task.last_run_id = run.id
        task.status = "QUEUED"
        task.updated_at = now
    await db.commit()


async def claim_next(db: AsyncSession) -> str | None:
    now = now_utc()
    row = await db.scalar(select(ScheduledRun).join(ScheduledTask).where(
        ScheduledTask.status.in_(("QUEUED", "RUNNING")),
        ((ScheduledRun.state == "QUEUED") & ((ScheduledRun.retry_at.is_(None)) | (ScheduledRun.retry_at <= now))) |
        ((ScheduledRun.state == "RUNNING") & (ScheduledRun.lease_until < now)),
    ).with_for_update(skip_locked=True).order_by(ScheduledRun.due_at).limit(1))
    if not row:
        return None
    row.state = "RUNNING"
    row.attempts += 1
    row.lease_until = now + timedelta(minutes=15)
    task = await db.get(ScheduledTask, row.task_id)
    task.status = "RUNNING"
    notify(db, task, row, "started", "Scheduled agent started")
    await db.commit()
    return row.id


async def execute_run(run_id: str, client: httpx.AsyncClient):
    async with SessionLocal() as db:
        run = await db.get(ScheduledRun, run_id)
        task = await db.get(ScheduledTask, run.task_id)
        project = await db.get(Project, task.project_id)
        if not project or project.owner_id != task.owner_id:
            raise RuntimeError("Scheduled project is unavailable")
        model = await require_agent(db, task.owner_id, get_settings(), task.agent_id)
        if model.protocol not in {"openai", "anthropic"}:
            raise RuntimeError("This model cannot run in a scheduled worker")
        # The thread ID is stable for retries, so file edits stay in the same project copy.
        if not run.thread_id:
            thread = Conversation(owner_id=task.owner_id, project_id=project.id, title=task.prompt[:80])
            db.add(thread)
            await db.flush()
            db.add(ConversationTask(conversation_id=thread.id, agent_id=task.agent_id, status="in_progress"))
            run.thread_id = thread.id
            await db.commit()
        repo = Repository(project.id, run.thread_id)
        if not project.repository_url and not repo.imported:
            raise RuntimeError("Scheduled repository is unavailable on this worker")
        context = await asyncio.to_thread(prepare_chat_context, project.id, run.thread_id, project.repository_url, task.prompt)
        system = ("You are Readcode, a coding assistant. Inspect and edit these project files. "
                  "Never publish or merge without a new approval. Describe changed files.\n\n" + context)
        async def progress(snapshot):
            await db.refresh(run)
            await db.refresh(task)
            if task.status == "CANCELLED" or run.state != "RUNNING":
                raise RuntimeError("Scheduled task was cancelled")
            run.snapshot = json.dumps(snapshot)
            await db.commit()
        from .chat_attachments import user_message
        from .schemas import ChatAttachment
        message = user_message(task.prompt, [ChatAttachment.model_validate(item) for item in (task.attachments or [])], model.protocol)
        answer = await asyncio.wait_for(complete_with_tools(client, model, system,
            [message], repo,
            progress=progress, resume_state=json.loads(run.snapshot) if run.snapshot else None), timeout=12 * 60)
        await db.refresh(run)
        await db.refresh(task)
        if task.status == "CANCELLED" or run.state != "RUNNING":
            if task.status == "CANCELLED":
                run.state = "CANCELLED"
                run.finished_at = now_utc()
                await db.commit()
            return
        changes = await asyncio.to_thread(repo.changes)
        if changes["status"]:
            await asyncio.to_thread(repo.checkpoint, "Scheduled task result")
        db.add(Message(conversation_id=run.thread_id, role="user", content=task.prompt))
        db.add(Message(conversation_id=run.thread_id, role="assistant", content=answer.text))
        db.add(usage_record(task.owner_id, model, answer, get_settings()))
        run.result = answer.text[:4000]
        run.state = "COMPLETED"
        run.finished_at = now_utc()
        following = next_occurrence(run.due_at, task.timezone, task.recurrence)
        while following and following <= now_utc():
            following = next_occurrence(following, task.timezone, task.recurrence)
        task.next_run_at = following
        task.status = "SCHEDULED" if task.next_run_at else "COMPLETED"
        task.updated_at = now_utc()
        notify(db, task, run, "completed", "Scheduled agent completed")
        await db.commit()


async def fail_run(run_id: str, error: Exception):
    async with SessionLocal() as db:
        run = await db.get(ScheduledRun, run_id)
        task = await db.get(ScheduledTask, run.task_id)
        if task.status == "CANCELLED":
            run.state = "CANCELLED"
        elif run.attempts < 3:
            run.state = "QUEUED"
            run.retry_at = now_utc() + timedelta(minutes=2 ** run.attempts)
            task.status = "QUEUED"
        else:
            run.state = "FAILED"
            run.finished_at = now_utc()
            task.status = "FAILED"
            notify(db, task, run, "failed", "Scheduled agent failed; open the task for details")
        run.result = type(error).__name__[:80]
        await db.commit()


async def worker_loop():
    async with httpx.AsyncClient(timeout=httpx.Timeout(60, connect=5)) as client:
        while True:
            try:
                async with SessionLocal() as db:
                    await enqueue_due(db)
                    run_id = await claim_next(db)
                if run_id:
                    try:
                        await execute_run(run_id, client)
                    except Exception as error:
                        await fail_run(run_id, error)
                else:
                    await asyncio.sleep(5)
            except Exception:
                await asyncio.sleep(10)


if __name__ == "__main__":
    asyncio.run(worker_loop())
