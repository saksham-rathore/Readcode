from contextlib import asynccontextmanager
from datetime import timedelta, timezone

from sqlalchemy import case, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import ACCOUNT_OWNER_PREFIX
from .models import Project, WorkspaceActivity, now_utc
from .workspace_actions import ACTION_DESCRIPTIONS

APPROVAL_DURATION = timedelta(minutes=15)


@asynccontextmanager
async def record_activity(db: AsyncSession, owner: str, project_id: str | None, thread_id: str | None,
                          agent_id: str | None, kind: str, label: str):
    activity_id = None
    if project_id and owner.startswith(ACCOUNT_OWNER_PREFIX):
        activity = WorkspaceActivity(
            owner_id=owner, project_id=project_id, thread_id=thread_id,
            agent_id=agent_id, kind=kind, label=label,
        )
        db.add(activity)
        await db.flush()
        activity_id = activity.id
    await db.commit()
    try:
        yield
        if activity_id:
            await finish_activity(db, activity_id, "completed")
        await db.commit()
    except BaseException:
        await db.rollback()
        if activity_id:
            await finish_activity(db, activity_id, "failed")
            await db.commit()
        raise


async def finish_activity(db: AsyncSession, activity_id: str, status: str) -> None:
    await db.execute(update(WorkspaceActivity).where(WorkspaceActivity.id == activity_id).values(
        status=status, finished_at=now_utc(),
    ))


async def recent_activity(db: AsyncSession, owner: str) -> list[dict]:
    abandoned = now_utc() - timedelta(minutes=3)
    active = (WorkspaceActivity.status == "running") & (WorkspaceActivity.started_at >= abandoned)
    pending = (WorkspaceActivity.status == "pending") & (WorkspaceActivity.started_at >= now_utc() - APPROVAL_DURATION)
    rows = await db.execute(
        select(WorkspaceActivity, Project.name)
        .join(Project, Project.id == WorkspaceActivity.project_id)
        .where(WorkspaceActivity.owner_id == owner, Project.owner_id == owner)
        .order_by(case((active | pending, 0), else_=1), WorkspaceActivity.started_at.desc(), WorkspaceActivity.id)
        .limit(40)
    )
    return [{
        "id": item.id, "project_id": item.project_id, "project": project, "thread_id": item.thread_id,
        "agent_id": item.agent_id, "kind": item.kind, "label": ACTION_DESCRIPTIONS.get(item.label, item.label) if item.kind == "approval" else item.label,
        "status": activity_status(item, abandoned),
        "started_at": item.started_at.replace(tzinfo=timezone.utc),
    } for item, project in rows]


def activity_status(item: WorkspaceActivity, abandoned) -> str:
    started = item.started_at.replace(tzinfo=timezone.utc)
    if item.status == "running" and started < abandoned:
        return "interrupted"
    if item.status == "pending" and started < now_utc() - APPROVAL_DURATION:
        return "expired"
    return item.status
