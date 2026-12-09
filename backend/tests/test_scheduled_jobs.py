import unittest
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.models import Project, ScheduledRun, ScheduledTask
from app.scheduled_jobs import claim_next, enqueue_due, next_occurrence


class ScheduleTimeTests(unittest.TestCase):
    def test_daily_uses_local_wall_time_across_dst(self):
        start = datetime(2026, 3, 7, 14, 0, tzinfo=timezone.utc)  # 9 AM New York
        following = next_occurrence(start, "America/New_York", "daily")
        self.assertEqual(following.astimezone(ZoneInfo("America/New_York")).hour, 9)
        self.assertEqual((following - start).total_seconds(), 23 * 3600)

    def test_monthly_clamps_end_of_month(self):
        start = datetime(2026, 1, 31, 9, tzinfo=timezone.utc)
        self.assertEqual(next_occurrence(start, "UTC", "monthly").date().isoformat(), "2026-02-28")


class ScheduledQueueTests(unittest.IsolatedAsyncioTestCase):
    async def test_due_task_is_enqueued_once_and_claimed_once(self):
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        try:
            async with sessions() as db:
                project = Project(owner_id="owner", name="Audit")
                db.add(project)
                await db.flush()
                task = ScheduledTask(owner_id="owner", project_id=project.id, agent_id="default",
                    prompt="Audit", timezone="UTC", recurrence="once", status="SCHEDULED",
                    next_run_at=datetime.now(timezone.utc) - timedelta(minutes=1))
                db.add(task)
                await db.commit()
                await enqueue_due(db)
                await enqueue_due(db)
                self.assertEqual(len((await db.scalars(select(ScheduledRun))).all()), 1)
                self.assertIsNotNone(await claim_next(db))
                self.assertIsNone(await claim_next(db))
                run = (await db.scalars(select(ScheduledRun))).one()
                run.lease_until = datetime.now(timezone.utc) - timedelta(seconds=1)
                await db.commit()
                self.assertEqual(await claim_next(db), run.id)
                self.assertEqual(run.attempts, 2)
        finally:
            await engine.dispose()
