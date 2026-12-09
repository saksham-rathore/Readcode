import unittest
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch

import httpx
from fastapi import HTTPException, Response

from app.oauth import authorize
from app.pull_requests import fetch_pull_requests


class IntegrationBoundaryTests(unittest.IsolatedAsyncioTestCase):
    async def test_oauth_authorization_preserves_pkce_and_state(self):
        for provider in ("google", "github"):
            with patch("app.oauth.provider_config", return_value=("client", "secret", "https://app.example/callback")):
                response = Response()
                result = await authorize(provider, "s" * 43, "c" * 43, response)
            query = parse_qs(urlsplit(result["url"]).query)
            self.assertEqual(query["state"], ["s" * 43])
            self.assertEqual(query["code_challenge"], ["c" * 43])
            self.assertEqual(query["code_challenge_method"], ["S256"])
            self.assertNotIn("secret", result["url"])
            self.assertEqual(response.headers["Cache-Control"], "no-store")

    async def test_pull_requests_normalize_github_and_gitlab(self):
        for host, key in (("github.com", "number"), ("gitlab.com", "iid")):
            transport = httpx.MockTransport(lambda request: httpx.Response(200, json=[{
                key: 7, "title": "Audit", "state": "closed", "merged_at": "2026-01-01"
            }]))
            async with httpx.AsyncClient(transport=transport) as client:
                result = await fetch_pull_requests(client, f"https://{host}/owner/repo")
            self.assertEqual(result[0].state, "merged")
            self.assertEqual(result[0].number, 7)
            self.assertTrue(result[0].url.endswith("/7"))

    async def test_pull_request_host_failures_have_actionable_statuses(self):
        for host_status, expected in ((404, 404), (429, 503), (500, 502)):
            async with httpx.AsyncClient(transport=httpx.MockTransport(
                lambda request: httpx.Response(host_status)
            )) as client:
                with self.assertRaises(HTTPException) as caught:
                    await fetch_pull_requests(client, "https://github.com/owner/repo")
            self.assertEqual(caught.exception.status_code, expected)
