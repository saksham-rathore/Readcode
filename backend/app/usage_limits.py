"""Normalize provider usage limits without treating every 429 as quota exhaustion."""
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import re

import httpx


class UsageLimit(Exception):
    def __init__(self, reset_at: datetime | None, reason: str):
        self.reset_at = reset_at
        self.reason = reason
        super().__init__(reason)


def detect_usage_limit(response: httpx.Response) -> UsageLimit | None:
    if response.status_code not in {402, 403, 429}:
        return None
    body = response.text[:4096].lower()
    quota = bool(re.search(r"insufficient[_ -]quota|quota[_ -]exceeded|billing[_ -]limit|usage[_ -]limit|credit[s_ -]exhausted|out of credits|spend[_ -]limit|monthly[_ -]limit", body))
    temporary = response.status_code == 429 and not quota
    if not quota and not temporary:
        return None
    now = datetime.now(timezone.utc)
    reset = None
    for header in ("retry-after", "anthropic-ratelimit-tokens-reset", "anthropic-ratelimit-requests-reset", "x-ratelimit-reset"):
        value = response.headers.get(header)
        if not value:
            continue
        try:
            if value.isdecimal():
                number = int(value)
                reset = now + timedelta(seconds=number) if header == "retry-after" else datetime.fromtimestamp(number, timezone.utc)
            elif header == "retry-after":
                reset = parsedate_to_datetime(value).astimezone(timezone.utc)
            else:
                reset = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
            if reset <= now:
                reset = None
            if reset:
                break
        except (ValueError, OverflowError):
            pass
    return UsageLimit(reset, "quota" if quota else "rate_limit")
