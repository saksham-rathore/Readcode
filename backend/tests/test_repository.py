import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException

from app.repository import Repository, run_git


class RepositoryTests(unittest.TestCase):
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
