import re

from fastapi import HTTPException

from .repository import Repository, public_clone_url

SOURCE_SUFFIXES = (".js", ".jsx", ".ts", ".tsx", ".py", ".vue", ".svelte", ".html", ".css", ".json")
SKIP_PARTS = {"node_modules", "dist", "build", ".next", "coverage", "vendor"}
SKIP_NAMES = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"}
STOP_WORDS = {"about", "after", "again", "adding", "button", "click", "could", "from", "have", "into", "not", "problem", "quickly", "request", "should", "there", "this", "when", "with", "would"}


def _safe_source(path: str) -> bool:
    parts = path.lower().split("/")
    name = parts[-1]
    return (
        not any(part in SKIP_PARTS for part in parts)
        and name not in SKIP_NAMES
        and not name.startswith(".env")
        and not any(word in name for word in ("secret", "credential", "private"))
        and name.endswith(SOURCE_SUFFIXES)
    )


def prepare_chat_context(project_id: str, thread_id: str, repository_url: str | None, prompt: str,
                         token: str | None = None) -> str:
    repo = Repository(project_id, thread_id)
    if not repo.imported:
        if not repository_url:
            raise HTTPException(409, "Connect or import a repository before editing files.")
        repo.clone(public_clone_url(repository_url), token)
    if not repo.ready:
        repo.open_worktree()

    paths = repo.files()
    source_paths = [path for path in paths if _safe_source(path)]
    words = {word for word in re.findall(r"[a-z][a-z0-9]{2,}", prompt.lower()) if word not in STOP_WORDS}
    # Prefer files whose names match the request. Related stores and contexts are useful for UI bugs.
    related = {"cart", "product", "store", "context", "provider", "hook", "component"} if words & {"cart", "product", "quick"} else set()
    ranked = sorted(source_paths, key=lambda path: (-sum(4 for word in words if word in path.lower()) - sum(2 for word in related if word in path.lower()), len(path), path))
    selected = [path for path in ranked if any(word in path.lower() for word in words | related)][:8]
    if not selected:
        selected = ranked[:4]

    listing = "\n".join(paths[:600])[:12_000]
    excerpts = []
    remaining = 32_000
    for path in selected:
        if remaining <= 0:
            break
        try:
            content = repo.read_file(path)["content"]
        except HTTPException:
            continue
        excerpt = f"\nFile: {path}\n{content[:min(6_000, remaining)]}\n"
        excerpts.append(excerpt)
        remaining -= len(excerpt)
    return f"Repository file list:\n{listing}\nRelevant source excerpts:\n{''.join(excerpts) or 'No readable source excerpts were found.'}"
