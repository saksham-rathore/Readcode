"""Activate or revoke server-funded model access without a public admin endpoint.

From backend/: python -m app.manage_plan user@example.com plus --days 30
               python -m app.manage_plan user@example.com free
"""
import argparse
import asyncio
from datetime import timedelta

from sqlalchemy import select

from .database import SessionLocal
from .models import Account, now_utc


async def update_plan(email: str, plan: str, days: int | None) -> bool:
    async with SessionLocal() as db:
        account = await db.scalar(select(Account).where(Account.email == email.casefold()))
        if account is None:
            return False
        account.plan = plan
        account.plan_expires_at = now_utc() + timedelta(days=days) if days is not None else None
        await db.commit()
        return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Manually activate or revoke a Readcode plan")
    parser.add_argument("email")
    parser.add_argument("plan", choices=("free", "plus", "pro"))
    parser.add_argument("--days", type=int, help="Number of days until paid access expires")
    args = parser.parse_args()
    if args.plan != "free" and (args.days is None or args.days < 1):
        parser.error("Paid plans require --days with a positive value")
    if args.plan == "free" and args.days is not None:
        parser.error("Free plans do not use --days")
    if not asyncio.run(update_plan(args.email, args.plan, args.days)):
        parser.error("Account not found")
    print(f"Updated {args.email.casefold()} to {args.plan}.")


if __name__ == "__main__":
    main()
