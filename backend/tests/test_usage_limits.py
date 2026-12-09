import unittest
from datetime import datetime, timedelta, timezone

import httpx

from app.usage_limits import detect_usage_limit


class UsageLimitTests(unittest.TestCase):
    def response(self, status, body, headers=None):
        return httpx.Response(status, text=body, headers=headers or {}, request=httpx.Request("POST", "https://provider.example"))

    def test_retry_after_is_used_for_temporary_rate_limit(self):
        before = datetime.now(timezone.utc)
        limit = detect_usage_limit(self.response(429, '{"error":"rate_limit_exceeded"}', {"Retry-After": "60"}))
        self.assertEqual(limit.reason, "rate_limit")
        self.assertTrue(before + timedelta(seconds=59) <= limit.reset_at <= before + timedelta(seconds=62))

    def test_quota_without_reset_does_not_invent_a_schedule(self):
        limit = detect_usage_limit(self.response(429, '{"code":"insufficient_quota"}'))
        self.assertEqual(limit.reason, "quota")
        self.assertIsNone(limit.reset_at)

    def test_non_limit_errors_are_ignored(self):
        self.assertIsNone(detect_usage_limit(self.response(403, "model access denied")))
        self.assertIsNone(detect_usage_limit(self.response(500, "internal error")))
