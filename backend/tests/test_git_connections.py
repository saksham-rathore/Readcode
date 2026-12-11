import unittest

import httpx
from fastapi import HTTPException

from app.git_connections import api_repository_path, provider_request
from app.git_requests import create_request, merge_request, update_request


class GitConnectionsTests(unittest.IsolatedAsyncioTestCase):
    async def test_provider_requests_stay_on_fixed_hosts_and_use_token(self):
        seen = []

        def reply(request):
            seen.append(request)
            return httpx.Response(200, json={"login": "owner"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
            await provider_request(client, "github", "secret-token", "GET", "/user")
            await provider_request(client, "gitlab", "secret-token", "GET", "/user")
            with self.assertRaises(HTTPException):
                await provider_request(client, "github", "secret-token", "GET", "//evil.example/user")
        self.assertEqual([request.url.host for request in seen], ["api.github.com", "gitlab.com"])
        self.assertTrue(all(request.headers["authorization"] == "Bearer secret-token" for request in seen))
        self.assertEqual(api_repository_path("https://gitlab.com/group/subgroup/repo")[1], "/projects/group%2Fsubgroup%2Frepo")

    async def test_create_update_and_merge_requests_use_provider_api(self):
        for provider, host, number_key, request_url in (
            ("github", "github.com", "number", "https://github.com/owner/repo/pull/8"),
            ("gitlab", "gitlab.com", "iid", "https://gitlab.com/owner/repo/-/merge_requests/8"),
        ):
            seen = []

            def reply(request):
                seen.append(request)
                if request.url.path.endswith("/merge"):
                    return httpx.Response(200, json={"merged": True})
                row = {number_key: 8, "title": "Change", "state": "open", "sha": "a" * 40,
                       "head": {"sha": "a" * 40}, "html_url": request_url, "web_url": request_url}
                return httpx.Response(200, json=row)

            async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
                url = f"https://{host}/owner/repo"
                created = await create_request(client, url, "secret-token", "readcode/thread", "main", "Change", "Details", False)
                self.assertEqual(created["number"], 8)
                updated = await update_request(client, url, "secret-token", 8, "Change", "Details", None)
                self.assertEqual(updated["title"], "Change")
                self.assertTrue((await merge_request(client, url, "secret-token", 8, "a" * 40))["merged"])
            self.assertTrue(all(request.url.host in {"api.github.com", "gitlab.com"} for request in seen))
            self.assertEqual(seen[-1].method, "PUT")
