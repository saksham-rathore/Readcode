import base64
import os
import re
import stat
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory, TemporaryFile
from urllib.parse import urlsplit

from fastapi import HTTPException
from filelock import FileLock, Timeout

from .config import get_settings

TEXT_LIMIT = 256 * 1024
OUTPUT_LIMIT = 512 * 1024
GITHUB_PATH = re.compile(r"/[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}/?")
REPOSITORY_SEGMENT = r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}"
PUBLIC_GIT_PATHS = {
    "github.com": GITHUB_PATH,
    "gitlab.com": re.compile(rf"(/{REPOSITORY_SEGMENT}){{2,}}/?"),
    "codeberg.org": re.compile(rf"(/{REPOSITORY_SEGMENT}){{2}}/?"),
}
OBJECT_ID = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")


def public_clone_url(value: str | None) -> str:
    invalid_url = "Enter an HTTPS repository URL on GitHub, GitLab.com, or Codeberg."
    try:
        url = urlsplit(value or "")
    except ValueError:
        raise HTTPException(422, invalid_url) from None
    host = url.netloc.lower()
    pattern = PUBLIC_GIT_PATHS.get(host)
    if url.scheme != "https" or not pattern or url.query or url.fragment or not pattern.fullmatch(url.path):
        raise HTTPException(422, invalid_url)
    namespace, name = url.path.strip("/").rsplit("/", 1)
    name = name.removesuffix(".git")
    if name in {"", ".", ".."}:
        raise HTTPException(422, "Enter a valid Git repository name.")
    return f"https://{host}/{namespace}/{name}.git"


def run_git(directory: Path, *arguments: str, timeout: int = 20, allowed_codes: tuple[int, ...] = (0,), authorization: str | None = None, authorization_username: str = "x-access-token") -> str:
    env = {key: value for key, value in os.environ.items() if key.upper() in {"PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP"}}
    env.update({"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_TERMINAL_PROMPT": "0", "GIT_LITERAL_PATHSPECS": "1"})
    if authorization is not None:
        credential = base64.b64encode(f"{authorization_username}:{authorization}".encode()).decode()
        env.update({"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "http.extraHeader", "GIT_CONFIG_VALUE_0": f"Authorization: Basic {credential}"})
    command = [
        "git", "-C", str(directory), "-c", f"core.hooksPath={os.devnull}",
        "-c", "core.symlinks=false", "-c", "core.fsmonitor=false", "-c", "credential.helper=",
        "-c", "protocol.allow=never", "-c", "protocol.https.allow=always",
        "-c", "http.followRedirects=false", "-c", "commit.gpgSign=false", *arguments,
    ]
    try:
        with TemporaryFile() as stdout:
            result = subprocess.run(command, stdout=stdout, stderr=subprocess.DEVNULL, env=env, timeout=timeout, check=False)
            stdout.seek(0)
            output = stdout.read(OUTPUT_LIMIT + 1)
    except FileNotFoundError:
        raise HTTPException(503, "Install Git on the backend host to use repository tools.") from None
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "Git timed out. Try again in a moment.") from None
    if result.returncode not in allowed_codes:
        raise HTTPException(409, "Git could not complete this operation. Check the repository and try again.")
    if len(output) > OUTPUT_LIMIT:
        raise HTTPException(413, "This Git result is too large to show in Readcode.")
    return output.decode("utf-8", errors="replace")


class Repository:
    def __init__(self, project_id: str, thread_id: str | None = None):
        self.root = Path(get_settings().workspace_dir).resolve() / project_id
        self.base = self.root / "repository.git"
        self.tree = self.root / "threads" / thread_id if thread_id else None
        self.branch = f"readcode/{thread_id}" if thread_id else None

    @property
    def imported(self) -> bool:
        return (self.base / "HEAD").is_file()

    @property
    def ready(self) -> bool:
        return self.tree is not None and (self.tree / ".git").exists()

    def lock(self):
        self.root.mkdir(parents=True, exist_ok=True)
        return FileLock(str(self.root / "workspace.lock"), timeout=3)

    def clone(self, repository_url: str, token: str | None = None) -> None:
        with self.lock():
            if self.imported:
                return
            with TemporaryDirectory(dir=self.root, prefix="clone-") as temporary:
                incoming = Path(temporary) / "repository.git"
                run_git(
                    self.root, "clone", "--bare", "--depth=1", "--single-branch", "--no-tags", "--template=",
                    "--", repository_url, str(incoming), timeout=90, authorization=token,
                    authorization_username="oauth2" if urlsplit(repository_url).hostname == "gitlab.com" else "x-access-token",
                )
                run_git(incoming, "rev-parse", "--verify", "HEAD")
                incoming.rename(self.base)

    def initialize(self, files: dict[str, bytes]) -> None:
        with self.lock():
            with TemporaryDirectory(dir=self.root, prefix="init-") as temporary:
                seed = Path(temporary) / "seed"
                seed.mkdir()
                for path, content in files.items():
                    target = seed.joinpath(*path.split("/"))
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(content)
                run_git(seed, "init", "--initial-branch=main", "--template=")
                run_git(seed, "add", "-f", "--all")
                run_git(seed, "-c", "user.name=Readcode", "-c", "user.email=workspace@readcode.local",
                        "commit", "--allow-empty", "-m", "Initialize project")
                incoming = Path(temporary) / "repository.git"
                run_git(seed, "-c", "protocol.file.allow=always", "clone", "--bare", "--no-local", "--template=", "--", str(seed), str(incoming))
                run_git(incoming, "remote", "remove", "origin")
                incoming.rename(self.base)

    def open_files(self) -> None:
        assert self.tree is not None and self.branch is not None
        with self.lock():
            if self.ready:
                return
            if not self.imported:
                raise HTTPException(409, "Import the project before opening its files.")
            self.tree.parent.mkdir(exist_ok=True)
            with TemporaryDirectory(dir=self.root, prefix="thread-") as temporary:
                incoming = Path(temporary) / "files"
                run_git(self.root, "-c", "protocol.file.allow=always", "clone", "--no-local", "--no-tags",
                        "--template=", "--", str(self.base), str(incoming), timeout=90)
                run_git(incoming, "switch", "-c", self.branch)
                incoming.rename(self.tree)

    def files_dir(self) -> Path:
        if self.tree is None or not self.ready:
            raise HTTPException(409, "Open this thread's project files first.")
        return self.tree

    def status(self) -> dict:
        if not self.ready:
            return {"imported": self.imported, "ready": False, "branch": None}
        tree = self.files_dir()
        return {"imported": True, "ready": True, "branch": run_git(tree, "branch", "--show-current").strip()}

    def files(self) -> list[str]:
        tree = self.files_dir()
        files = run_git(tree, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")
        return sorted({name for name in files if name and (tree / name).is_file()})[:2000]

    def file_path(self, name: str, *, create: bool = False) -> Path:
        root = self.files_dir()
        parts = name.split("/")
        if not 1 <= len(name) <= 600 or any(
            not part or part in {".", ".."} or part.casefold() == ".git" or part.rstrip(" .") != part or
            any(char in part for char in '\\:*?"<>|') or any(ord(char) < 32 for char in part)
            for part in parts
        ):
            raise HTTPException(422, "Use a relative path inside the project files.")
        target = root
        for index, part in enumerate(parts):
            target /= part
            try:
                info = target.lstat()
            except FileNotFoundError:
                if create:
                    continue
                raise HTTPException(404, "File or parent folder not found.") from None
            if os.path.samestat(info, (root / ".git").lstat()):
                raise HTTPException(422, "Git metadata is outside the file editor.")
            expected = stat.S_ISDIR if index < len(parts) - 1 else stat.S_ISREG
            if not expected(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                raise HTTPException(422, "Select a regular file inside the project files.")
        return target

    def read_file(self, name: str) -> dict:
        target = self.file_path(name)
        with target.open("rb") as source:
            data = source.read(TEXT_LIMIT + 1)
        if len(data) > TEXT_LIMIT or b"\x00" in data:
            raise HTTPException(413, "Readcode opens UTF-8 text files up to 256 KiB.")
        try:
            return {"path": name, "content": data.decode("utf-8")}
        except UnicodeDecodeError:
            raise HTTPException(422, "This file is not UTF-8 text.") from None

    def write_file(self, name: str, content: str, expected: str | None) -> dict:
        data = content.encode("utf-8")
        if len(data) > TEXT_LIMIT or b"\x00" in data:
            raise HTTPException(413, "Readcode saves text files up to 256 KiB.")
        with self.lock():
            target = self.file_path(name, create=True)
            if (self.read_file(name)["content"] if target.exists() else None) != expected:
                raise HTTPException(409, "The file changed. Reopen it before saving.")
            target.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=target.parent, prefix=".readcode-", delete=False) as temporary:
                temporary.write(data)
            staging = Path(temporary.name)
            try:
                if target.exists():
                    staging.chmod(stat.S_IMODE(target.stat().st_mode))
                staging.replace(target)
            finally:
                staging.unlink(missing_ok=True)
        return {"path": name, "content": content}

    def delete_file(self, name: str, expected: str) -> dict:
        with self.lock():
            target = self.file_path(name)
            if self.read_file(name)["content"] != expected:
                raise HTTPException(409, "The file changed. Reopen it before deleting.")
            target.unlink()
        return {"path": name, "deleted": True}

    def command(self, name: str) -> dict:
        commands = {
            "status": ("status", "--short"),
            "diff": ("diff", "--no-ext-diff", "--no-textconv", "--no-color", "HEAD", "--"),
            "log": ("log", "-n", "12", "--oneline"),
            "files": ("ls-files",),
        }
        if name not in commands:
            raise HTTPException(422, "Choose an available repository command.")
        arguments = commands[name]
        output = run_git(self.files_dir(), *arguments)
        return {"command": "git " + " ".join(arguments), "output": output[:40_000]}

    def changes(self) -> dict:
        tree = self.files_dir()
        raw = run_git(tree, "status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0")
        entries = []
        index = 0
        while index < len(raw) and raw[index]:
            item = raw[index]
            code = item[:2]
            path = item[3:]
            previous = None
            if "R" in code or "C" in code:
                index += 1
                previous = raw[index] if index < len(raw) else None
            entries.append({"status": code, "path": path, "previous": previous})
            index += 1
        return {
            "status": run_git(tree, "status", "--porcelain=v1", "--untracked-files=all"),
            "entries": entries[:2000],
            "diff": run_git(tree, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "HEAD", "--"),
            "staged_diff": run_git(tree, "diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-color", "--"),
            "unstaged_diff": run_git(tree, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--"),
        }

    def git_path(self, name: str) -> str:
        parts = name.split("/")
        if not 1 <= len(name) <= 600 or any(
            not part or part in {".", ".."} or part.casefold() == ".git" or part.rstrip(" .") != part or
            any(char in part for char in '\\:*?"<>|') or any(ord(char) < 32 for char in part)
            for part in parts
        ):
            raise HTTPException(422, "Use a relative path inside the project files.")
        target = self.files_dir() / name
        if target.exists():
            self.file_path(name)
        elif not run_git(self.files_dir(), "ls-files", "--error-unmatch", "--", name, allowed_codes=(0, 1)):
            raise HTTPException(404, "File is not tracked in this project.")
        return name

    def stage(self, path: str, staged: bool) -> dict:
        with self.lock():
            name = self.git_path(path)
            run_git(self.files_dir(), *("add", "--", name) if staged else ("restore", "--staged", "--", name))
            return self.changes()

    def commit_staged(self, title: str) -> list[dict]:
        with self.lock():
            if not run_git(self.files_dir(), "diff", "--cached", "--name-only", "--"):
                raise HTTPException(409, "Stage at least one changed file before committing.")
            run_git(self.files_dir(), "-c", "user.name=Readcode", "-c", "user.email=workspace@readcode.invalid",
                    "commit", "-m", title)
            return self.checkpoints()

    def branches(self) -> dict:
        current = run_git(self.files_dir(), "branch", "--show-current").strip()
        names = run_git(self.files_dir(), "for-each-ref", "--format=%(refname:short)", "refs/heads").splitlines()
        prefix = f"readcode/{self.tree.name}"
        return {"current": current, "local": [name for name in names if name == prefix or name.startswith(prefix + "-")]}

    def switch_branch(self, name: str, source: str | None, repository_url: str | None, token: str | None) -> dict:
        if name != "__thread__" and (not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", name) or name.endswith(".lock")):
            raise HTTPException(422, "Use a short branch name with letters, numbers, dots, dashes or underscores.")
        with self.lock():
            tree = self.files_dir()
            if run_git(tree, "status", "--porcelain=v1"):
                raise HTTPException(409, "Commit or restore changes before switching branches.")
            branch = f"readcode/{self.tree.name}" + ("" if name == "__thread__" else f"-{name}")
            if branch in self.branches()["local"]:
                run_git(tree, "switch", branch)
            else:
                if not source or not repository_url:
                    raise HTTPException(422, "Choose a remote branch to base the new branch on.")
                if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,150}", source) or ".." in source or source.endswith(("/", ".lock")):
                    raise HTTPException(422, "Choose a valid remote branch.")
                remote_ref = f"refs/remotes/origin/{source}"
                run_git(tree, "fetch", "--no-tags", "--depth=1", "--", public_clone_url(repository_url),
                        f"refs/heads/{source}:{remote_ref}", timeout=90, authorization=token,
                        authorization_username="oauth2" if urlsplit(repository_url).hostname == "gitlab.com" else "x-access-token")
                run_git(tree, "switch", "-c", branch, remote_ref)
            return self.branches()

    def delete_branch(self, name: str) -> dict:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", name):
            raise HTTPException(422, "Choose a thread branch to delete.")
        with self.lock():
            branch = f"readcode/{self.tree.name}-{name}"
            branches = self.branches()
            if branch not in branches["local"] or branch == branches["current"]:
                raise HTTPException(409, "Switch away from this thread branch before deleting it.")
            run_git(self.files_dir(), "merge-base", "--is-ancestor", branch, "HEAD")
            run_git(self.files_dir(), "branch", "-D", branch)
            return self.branches()

    def pull(self, repository_url: str, source: str, token: str | None) -> dict:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,150}", source) or ".." in source or source.endswith(("/", ".lock")):
            raise HTTPException(422, "Choose a valid remote branch.")
        with self.lock():
            tree = self.files_dir()
            if run_git(tree, "status", "--porcelain=v1"):
                raise HTTPException(409, "Commit or restore changes before pulling updates.")
            remote_ref = f"refs/remotes/origin/{source}"
            run_git(tree, "fetch", "--no-tags", "--", public_clone_url(repository_url),
                    f"refs/heads/{source}:{remote_ref}", timeout=90, authorization=token,
                    authorization_username="oauth2" if urlsplit(repository_url).hostname == "gitlab.com" else "x-access-token")
            run_git(tree, "merge", "--ff-only", remote_ref)
            return self.status()

    def checkpoints(self) -> list[dict]:
        lines = run_git(self.files_dir(), "log", "-n", "25", "--format=%H%x09%s").splitlines()
        return [{"id": commit, "title": title} for commit, title in (line.split("\t", 1) for line in lines) if OBJECT_ID.fullmatch(commit)]

    def checkpoint(self, title: str) -> list[dict]:
        with self.lock():
            tree = self.files_dir()
            if not run_git(tree, "status", "--porcelain=v1"):
                raise HTTPException(409, "There are no changes to checkpoint.")
            run_git(tree, "add", "--all", "--", ".")
            run_git(tree, "-c", "user.name=Readcode", "-c", "user.email=workspace@readcode.invalid", "commit", "-m", title)
            return self.checkpoints()

    def push(self, repository_url: str, token: str) -> dict[str, str]:
        url = public_clone_url(repository_url)
        if urlsplit(url).hostname not in {"github.com", "gitlab.com"}:
            raise HTTPException(422, "Publishing supports GitHub and GitLab repositories.")
        with self.lock():
            tree = self.files_dir()
            if run_git(tree, "status", "--porcelain=v1"):
                raise HTTPException(409, "Commit your changes in Checkpoints before publishing.")
            if run_git(tree, "rev-parse", "HEAD").strip() == run_git(self.base, "rev-parse", "HEAD").strip():
                raise HTTPException(409, "Commit a checkpoint before publishing this branch.")
            try:
                branch = run_git(tree, "branch", "--show-current").strip()
                if branch not in self.branches()["local"]:
                    raise HTTPException(409, "Switch to a thread branch before publishing.")
                run_git(tree, "push", url, f"HEAD:refs/heads/{branch}", timeout=90, authorization=token,
                        authorization_username="oauth2" if urlsplit(url).hostname == "gitlab.com" else "x-access-token")
            except HTTPException as error:
                if error.status_code == 409:
                    raise HTTPException(409, "The Git host rejected the push. Check repository write access and try again.") from None
                raise
            return {"branch": branch, "url": url.removesuffix(".git") + ("/-/tree/" if urlsplit(url).hostname == "gitlab.com" else "/tree/") + branch}

    def restore(self, commit: str) -> dict:
        with self.lock():
            tree = self.files_dir()
            if run_git(tree, "status", "--porcelain=v1"):
                raise HTTPException(409, "Checkpoint your current changes before restoring.")
            if not OBJECT_ID.fullmatch(commit):
                raise HTTPException(422, "Choose a checkpoint from this thread.")
            run_git(tree, "merge-base", "--is-ancestor", commit, "HEAD")
            run_git(tree, "restore", f"--source={commit}", "--staged", "--worktree", "--", ".")
            return self.changes()


def call_repository(function, *args):
    try:
        return function(*args)
    except Timeout:
        raise HTTPException(409, "Another operation is using this project. Try again in a moment.") from None
    except OSError:
        raise HTTPException(500, "The workspace storage could not complete this operation.") from None
