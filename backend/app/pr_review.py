import asyncio
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field, SecretStr

from .pull_requests import pull_request_urls
from .repository import OBJECT_ID, Repository, TEXT_LIMIT, public_clone_url, run_git


class ReviewFile(BaseModel):
    path: str
    patch: str
    deleted: bool


class ReviewComment(BaseModel):
    id: int
    author: str
    body: str
    path: str | None = None
    line: int | None = None


class Check(BaseModel):
    id: int
    name: str
    status: str
    retryable: bool = False


class ReviewTarget(BaseModel):
    head: str = Field(pattern=r"^[a-f0-9]{40}$")
    path: str = Field(min_length=1, max_length=600)


class ReviewRequest(ReviewTarget):
    action: Literal["review"]
    prompt: str = Field(default="", max_length=1500)


class Edit(BaseModel):
    original: str = Field(min_length=1, max_length=16000)
    replacement: str = Field(max_length=16000)


class Suggestion(BaseModel):
    comment: str = Field(min_length=1, max_length=4000, pattern=r"\S")
    edit: Edit | None


class ApplyEdit(ReviewTarget):
    action: Literal["apply"]
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    edit: Edit


class PublishComment(BaseModel):
    action: Literal["comment"]
    head: str = Field(pattern=r"^[a-f0-9]{40}$")
    token: SecretStr | None = Field(default=None, max_length=512)
    body: str = Field(min_length=1, max_length=4000, pattern=r"\S")


class RetryCI(BaseModel):
    action: Literal["retry"]
    head: str = Field(pattern=r"^[a-f0-9]{40}$")
    token: SecretStr | None = Field(default=None, max_length=512)
    run_id: int = Field(gt=0, le=2**53 - 1)


def revision(content: str) -> str:
    return sha256(content.encode("utf-8")).hexdigest()


def edited_content(content: str, edit: Edit) -> str:
    start = content.find(edit.original)
    if start < 0 or content.find(edit.original, start + 1) >= 0 or edit.original == edit.replacement:
        raise HTTPException(422, "The proposed edit must replace one unique block of text.")
    updated = content[:start] + edit.replacement + content[start + len(edit.original):]
    if len(updated.encode("utf-8")) > TEXT_LIMIT or "\0" in updated:
        raise HTTPException(422, "The proposed edit must produce a text file no larger than 256 KiB.")
    return updated


class ReviewHost:
    def __init__(self, client: httpx.AsyncClient, remote: str | None, number: int, token: str | None = None):
        api, _, key = pull_request_urls(remote)
        self.client = client
        self.remote = public_clone_url(remote)
        self.github = key == "number"
        self.project = api.rsplit("/", 1)[0]
        self.pull = f"{api}/{number}"
        self.ref = f"refs/pull/{number}/head" if self.github else f"refs/merge-requests/{number}/head"
        self.token = SecretStr(token) if token else None

    async def request(self, url: str, *, params=None, token: SecretStr | None = None, post: dict | None = None):
        headers = {"Accept": "application/json", "User-Agent": "Readcode"}
        credential = token or self.token
        if credential:
            value = credential.get_secret_value().strip()
            if not value or any(not 33 <= ord(char) <= 126 for char in value):
                raise HTTPException(422, "Enter a valid Git host access token.")
            headers["Authorization"] = f"Bearer {value}"
        try:
            response = await self.client.request(
                "GET" if post is None else "POST", url, params=params, headers=headers, json=post,
                timeout=12, follow_redirects=False,
            )
            if response.status_code == 404:
                raise HTTPException(404, "The Git host could not find this PR or resource with the current permissions.")
            if response.status_code == 429 or (response.status_code == 403 and response.headers.get("x-ratelimit-remaining") == "0"):
                raise HTTPException(429, "The Git host rate limit was reached. Try again after it resets.")
            if response.status_code in (401, 403):
                raise HTTPException(403, "The Git host denied this action. Check the repository permissions on your token.")
            if response.status_code in (409, 422):
                raise HTTPException(409, "The Git host rejected this action in the current PR state. Refresh the review.")
            response.raise_for_status()
            return response.json() if response.content and post is None else None
        except (httpx.HTTPError, ValueError):
            raise HTTPException(502, "Could not complete the review request with the Git host.") from None

    async def head(self) -> str:
        data = await self.request(self.pull)
        head = (data.get("head") or {}).get("sha") if self.github else data.get("sha")
        if not isinstance(head, str) or len(head) != 40 or not OBJECT_ID.fullmatch(head):
            raise HTTPException(502, "The Git host did not provide a valid pull request commit.")
        return head

    async def files(self) -> list[ReviewFile]:
        rows = await self.request(f"{self.pull}/{'files' if self.github else 'diffs'}", params={"per_page": 100})
        return [ReviewFile(
            path=row["filename"] if self.github else row["new_path"],
            patch=(row.get("patch" if self.github else "diff") or "")[:12000],
            deleted=row.get("status") == "removed" if self.github else row.get("deleted_file", False),
        ) for row in rows]

    async def comments(self) -> list[ReviewComment]:
        if not self.github:
            discussions = await self.request(f"{self.pull}/discussions", params={"per_page": 50})
            comments = []
            for discussion in discussions:
                position = {}
                for row in discussion["notes"]:
                    if row.get("system"):
                        continue
                    position = row.get("position") or position
                    comments.append(ReviewComment(
                        id=row["id"], author=row["author"]["username"], body=row["body"][:4000],
                        path=position.get("new_path") or position.get("old_path"),
                        line=position.get("new_line") or position.get("old_line"),
                    ))
            return comments[:100]
        inline, reviews = await asyncio.gather(*(
            self.request(f"{self.pull}/{endpoint}", params={"per_page": 50}) for endpoint in ("comments", "reviews")
        ))
        return [ReviewComment(
            id=row["id"], author=(row.get("user") or {}).get("login", "Unknown"), body=row["body"][:4000],
            path=row.get("path"), line=row.get("line"),
        ) for row in [*reviews, *inline] if row.get("body") and row.get("state") != "PENDING"]

    async def runs(self, head: str, token: SecretStr | None = None) -> list[dict]:
        if self.github:
            data = await self.request(f"{self.project}/actions/runs", params={"head_sha": head, "per_page": 50}, token=token)
            return [row for row in data["workflow_runs"] if row.get("head_sha") == head]
        data = await self.request(f"{self.pull}/pipelines", params={"per_page": 50}, token=token)
        return [row for row in data if row.get("sha") == head]

    async def checks(self, head: str) -> list[Check]:
        if not self.github:
            return [Check(id=row["id"], name=f"Pipeline #{row['id']}", status=row["status"],
                          retryable=row["status"] in {"failed", "canceled"}) for row in await self.runs(head)]
        runs, checks = await asyncio.gather(
            self.runs(head), self.request(f"{self.project}/commits/{head}/check-runs", params={"per_page": 50}),
            return_exceptions=True,
        )
        if isinstance(runs, BaseException) and isinstance(checks, BaseException):
            raise checks
        workflow_runs = [] if isinstance(runs, BaseException) else runs
        check_runs = [] if isinstance(checks, BaseException) else checks["check_runs"]
        return [Check(id=row["id"], name=row["name"], status=row.get("conclusion") or row["status"],
                      retryable=row["status"] == "completed") for row in workflow_runs] + [
            Check(id=row["id"], name=row["name"], status=row.get("conclusion") or row["status"])
            for row in check_runs
        ]

    async def publish(self, payload: PublishComment):
        if await self.head() != payload.head:
            raise HTTPException(409, "The pull request changed. Refresh before posting a review.")
        body = {"body": payload.body}
        if self.github:
            body.update(event="COMMENT", commit_id=payload.head)
        await self.request(f"{self.pull}/{'reviews' if self.github else 'notes'}", token=payload.token, post=body)

    async def retry(self, payload: RetryCI):
        runs = await self.runs(payload.head, payload.token)
        statuses = {"completed"} if self.github else {"failed", "canceled"}
        run = next((row for row in runs if row["id"] == payload.run_id and row["status"] in statuses), None)
        if not run or await self.head() != payload.head:
            raise HTTPException(409, "This CI run is no longer eligible for retry on the current commit. Refresh the review.")
        if self.github:
            url = f"{self.project}/actions/runs/{payload.run_id}/rerun"
        else:
            project = run.get("project_id")
            if type(project) is not int or project < 1:
                raise HTTPException(502, "The Git host did not identify the pipeline's project.")
            url = f"https://gitlab.com/api/v4/projects/{project}/pipelines/{payload.run_id}/retry"
        await self.request(url, token=payload.token, post={})


class ReviewRepository(Repository):
    def __init__(self, project_id: str, thread_id: str, number: int, head: str, host: ReviewHost):
        super().__init__(project_id)
        self.base = self.root / "reviews.git"
        self.tree = self.root / "reviews" / thread_id / str(number) / head
        self.head = head
        self.host = host

    def prepare(self) -> Path:
        with self.lock():
            if self.ready:
                return self.files_dir()
            self.tree.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=self.root, prefix="review-") as temporary:
                incoming = Path(temporary) / "files"
                run_git(self.root, "init", "--template=", str(incoming))
                run_git(incoming, "fetch", "--no-tags", "--depth=1", "--", self.host.remote, self.host.ref,
                        timeout=20, authorization=self.host.token.get_secret_value() if self.host.token else None,
                        authorization_username="oauth2" if not self.host.github else "x-access-token")
                if run_git(incoming, "rev-parse", "--verify", "FETCH_HEAD").strip() != self.head:
                    raise HTTPException(409, "The pull request changed during checkout. Refresh the review.")
                run_git(incoming, "switch", "--detach", "FETCH_HEAD")
                incoming.rename(self.tree)
            return self.files_dir()

    def review_changes(self) -> dict:
        if not self.ready:
            return {"diff": "", "whitespace": None, "notice": None}
        with self.lock():
            tree = self.files_dir()
            try:
                return {
                    "diff": run_git(tree, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "HEAD", "--"),
                    "whitespace": run_git(tree, "diff", "--check", "--no-ext-diff", "--no-textconv", "HEAD", "--", allowed_codes=(0, 2)),
                    "notice": None,
                }
            except HTTPException as error:
                return {"diff": "", "whitespace": None, "notice": error.detail}

    def apply(self, payload: ApplyEdit) -> dict:
        content = self.read_file(payload.path)["content"]
        if revision(content) != payload.revision:
            raise HTTPException(409, "The review file changed. Ask the agent for a new suggestion.")
        try:
            updated = edited_content(content, payload.edit)
        except UnicodeError:
            raise HTTPException(422, "The proposed edit must contain valid UTF-8 text.") from None
        self.write_file(payload.path, updated, content)
        return self.review_changes()
