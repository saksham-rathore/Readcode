import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException

from app.repository import Repository, run_git


class RepositoryTests(unittest.TestCase):
    def test_delete_requires_current_content_and_commands_are_read_only(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory)
        ):
            repo = Repository("audit", "thread")
            repo.initialize({"README.md": b"original\n"})
            repo.open_worktree()
            self.assertIn("README.md", repo.command("files")["output"])
            with self.assertRaises(HTTPException) as mismatch:
                repo.delete_file("README.md", "stale\n")
            self.assertEqual(mismatch.exception.status_code, 409)
            with self.assertRaises(HTTPException):
                repo.command("reset")
            repo.delete_file("README.md", "original\n")
            self.assertNotIn("README.md", repo.files())
            self.assertIn("README.md", repo.command("status")["output"])

    def test_clone_branch_and_fast_forward_pull_real_git_repository(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=str(Path(directory) / "workspaces"))
        ):
            seed = Path(directory) / "seed"
            seed.mkdir()
            run_git(seed, "init", "--initial-branch=main", "--template=")
            (seed / "README.md").write_text("first\n")
            run_git(seed, "add", "--all")
            run_git(seed, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "First")
            remote = Path(directory) / "remote.git"
            run_git(seed, "-c", "protocol.file.allow=always", "clone", "--bare", "--no-local", "--template=", "--", str(seed), str(remote))
            original_git = run_git

            def local_git(folder, *args, **kwargs):
                if args[0] in {"clone", "fetch"}:
                    return original_git(folder, "-c", "protocol.file.allow=always", *args, **kwargs)
                return original_git(folder, *args, **kwargs)

            repo = Repository("audit", "thread")
            with patch("app.repository.run_git", side_effect=local_git), patch("app.repository.public_clone_url", return_value=str(remote)):
                repo.clone(str(remote))
                repo.open_worktree()
                self.assertEqual(repo.switch_branch("feature", "main", "https://github.com/owner/repo", None)["current"], "readcode/thread-feature")
                (seed / "README.md").write_text("second\n")
                run_git(seed, "add", "--all")
                run_git(seed, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "Second")
                run_git(seed, "-c", "protocol.file.allow=always", "push", str(remote), "HEAD:refs/heads/main")
                repo.pull("https://github.com/owner/repo", "main", None)
                self.assertEqual(repo.read_file("README.md")["content"], "second\n")
                repo.switch_branch("__thread__", None, None, None)
                self.assertEqual(repo.read_file("README.md")["content"], "first\n")
                with self.assertRaises(HTTPException) as unmerged:
                    repo.delete_branch("feature")
                self.assertEqual(unmerged.exception.status_code, 409)

    def test_stage_commit_and_branch_remain_inside_thread_worktree(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory)
        ):
            first = Repository("audit", "first")
            second = Repository("audit", "second")
            first.initialize({"README.md": b"original\n"})
            first.open_worktree()
            second.open_worktree()
            first.write_file("README.md", "changed\n", "original\n")
            first.write_file("new.txt", "new\n", None)
            first.write_file("with space.txt", "space\n", None)
            self.assertIn("with space.txt", [entry["path"] for entry in first.changes()["entries"]])
            first.stage("README.md", True)
            self.assertIn("README.md", first.changes()["staged_diff"])
            first.stage("README.md", False)
            self.assertFalse(first.changes()["staged_diff"])
            first.stage("new.txt", True)
            first.stage("with space.txt", True)
            first.commit_staged("Add new file")
            self.assertIn("README.md", first.changes()["status"])
            self.assertEqual(second.read_file("README.md")["content"], "original\n")
            self.assertEqual(first.branches()["current"], "readcode/first")
            with self.assertRaises(HTTPException):
                first.stage("../outside", True)

    def test_edit_checkpoint_restore_and_publish_imported_project(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory)
        ):
            repo = Repository("audit", "thread")
            repo.initialize({"README.md": b"original\n"})
            repo.open_worktree()
            original = repo.checkpoints()[0]["id"]
            repo.write_file("src/new.txt", "new\n", None)
            with self.assertRaises(HTTPException) as conflict:
                repo.write_file("src/new.txt", "overwrite", None)
            self.assertEqual(conflict.exception.status_code, 409)
            repo.checkpoint("Add file")
            calls = []

            def git(directory, *args, **kwargs):
                if args[0] == "push":
                    calls.append((args, kwargs))
                    return ""
                return run_git(directory, *args, **kwargs)

            with patch("app.repository.run_git", side_effect=git):
                repo.push("https://github.com/example/audit", "test_token")
            self.assertEqual(calls[0][0][1], "https://github.com/example/audit.git")
            self.assertEqual(calls[0][1]["authorization"], "test_token")
            repo.restore(original)
            self.assertIn("src/new.txt", repo.changes()["status"])
            self.assertEqual(repo.read_file("README.md")["content"], "original\n")

    def test_paths_cannot_escape_worktree(self):
        with tempfile.TemporaryDirectory() as directory, patch(
            "app.repository.get_settings", return_value=SimpleNamespace(workspace_dir=directory)
        ):
            repo = Repository("audit", "thread")
            repo.initialize({})
            repo.open_worktree()
            for path in ["../escape", ".git/config", "/absolute", "folder/../../escape"]:
                with self.subTest(path=path), self.assertRaises(HTTPException):
                    repo.write_file(path, "invalid", None)
