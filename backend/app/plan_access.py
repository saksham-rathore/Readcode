"""Server-funded model entitlement. Personal provider credentials bypass this gate."""
from datetime import timezone

from sqlalchemy.ext.asyncio import AsyncSession

from .auth import ACCOUNT_OWNER_PREFIX
from .models import Account, now_utc


PAID_PLANS = {"plus", "pro"}


async def has_server_model_access(db: AsyncSession, owner: str) -> bool:
    if not owner.startswith(ACCOUNT_OWNER_PREFIX):
        return False
    account = await db.get(Account, owner.removeprefix(ACCOUNT_OWNER_PREFIX))
    if account is None or account.plan not in PAID_PLANS:
        return False
    expires_at = account.plan_expires_at
    if expires_at is None:
        return True
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at > now_utc()
