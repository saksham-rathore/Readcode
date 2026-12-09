"""Run repository file tools for a workspace chat request."""

import asyncio
import json
import re
from pathlib import Path

import httpx
from fastapi import HTTPException

from .model_providers import Completion, Model, provider_http_error, read_completion
from .repository import Repository, call_repository
from .usage_limits import detect_usage_limit


TOOL_PARAMETERS = {
    "list_files": {"type": "object", "properties": {}, "required": []},
    "read_file": {
        "type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"],
    },
    "write_file": {
        "type": "object",
        "properties": {
            "path": {"type": "string"},
            "content": {"type": "string"},
            "expected": {"type": ["string", "null"], "description": "Previous content from read_file, or null for a new file."},
        },
        "required": ["path", "content", "expected"],
    },
    "get_changes": {"type": "object", "properties": {}, "required": []},
    "create_checkpoint": {
        "type": "object", "properties": {"title": {"type": "string"}}, "required": ["title"],
    },
    "publish_branch": {"type": "object", "properties": {}, "required": []},
}
TOOL_DESCRIPTIONS = {
    "list_files": "List files in this thread's worktree.",
    "read_file": "Read a UTF-8 file in this thread's worktree before editing it.",
    "write_file": "Create or replace a UTF-8 file in this thread's worktree. For an existing file, pass its exact previous content as expected.",
    "get_changes": "Inspect the uncommitted Git status and diff in this thread's worktree.",
    "create_checkpoint": "Commit the current worktree changes to this thread's branch. Use a short descriptive title.",
    "publish_branch": "Push the committed thread branch to GitHub. Requires a GitHub token supplied for this turn in the composer; never include the token in a model message.",
}


async def run_tool(
    repo: Repository, name: str, arguments: object,
    repository_url: str | None = None, push_token: str | None = None,
    allow_checkpoint: bool = False, allow_publish: bool = False,
) -> dict:
    if not isinstance(arguments, dict) or name not in TOOL_PARAMETERS:
        return {"error": "Unknown tool or invalid arguments."}
    try:
        if name == "list_files":
            return {"files": await asyncio.to_thread(call_repository, repo.files)}
        if name == "get_changes":
            changes = await asyncio.to_thread(call_repository, repo.changes)
            return {"status": changes["status"][:12_000], "diff": changes["diff"][:40_000]}
        if name == "create_checkpoint":
            if not allow_checkpoint:
                return {"error": "A checkpoint was not requested in this turn."}
            title = arguments.get("title")
            if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
                return {"error": "title must be 1 to 120 characters."}
            checkpoints = await asyncio.to_thread(call_repository, repo.checkpoint, title.strip())
            return {"commit": checkpoints[0]["id"], "title": checkpoints[0]["title"]}
        if name == "publish_branch":
            if not allow_publish:
                return {"error": "Publishing was not requested in this turn."}
            if not repository_url or not repository_url.startswith("https://github.com/"):
                return {"error": "Connect a GitHub repository before publishing."}
            if not push_token:
                return {"error": "Add a repository write token in the composer and send the push request again."}
            return await asyncio.to_thread(call_repository, repo.push, repository_url, push_token)
        path = arguments.get("path")
        if not isinstance(path, str):
            return {"error": "path must be a string."}
        if name == "read_file":
            return await asyncio.to_thread(call_repository, repo.read_file, path)
        content, expected = arguments.get("content"), arguments.get("expected")
        if not isinstance(content, str) or (expected is not None and not isinstance(expected, str)):
            return {"error": "content must be text; expected must be prior text or null."}
        if "expected" not in arguments:
            return {"error": "expected is required. Read the file first, or use null for a new file."}
        result = await asyncio.to_thread(call_repository, repo.write_file, path, content, expected)
        return {"path": result["path"], "written": True}
    except HTTPException as error:
        return {"error": str(error.detail)}


async def complete_with_tools(
    client: httpx.AsyncClient, model: Model, system: str,
    messages: list[dict[str, str]], repo: Repository,
    repository_url: str | None = None, push_token: str | None = None,
    progress=None, resume_state: dict | None = None,
) -> Completion:
    """Use the provider's native tool calls; keep all paths inside Repository."""
    if model.protocol == "cursor":
        from cursor_sdk import LocalAgentOptions
        from cursor_sdk.asyncio import AsyncAgent, AsyncClient

        tree = str(repo.worktree())
        try:
            async with await AsyncClient.launch_bridge(workspace=tree) as cursor:
                agent = await AsyncAgent.create(
                    client=cursor, model="auto", api_key=model.key.get_secret_value().strip(),
                    local=LocalAgentOptions(cwd=tree),
                )
                try:
                    prompt = system + "\n\n" + "\n\n".join(f"{item['role']}: {item['content']}" for item in messages)
                    run = await agent.send(prompt)
                    try:
                        answer = await run.text()
                    except asyncio.CancelledError:
                        try:
                            await asyncio.shield(run.cancel())
                        except Exception:
                            pass
                        raise
                    if not isinstance(answer, str) or not answer.strip():
                        raise ValueError("Cursor returned no text response")
                    return Completion(answer, None, None)
                finally:
                    await agent.close()
        except Exception:
            raise HTTPException(502, "Cursor could not finish the workspace edit. Check the thread diff before retrying.") from None
    if model.protocol == "copilot":
        from copilot import CopilotClient
        from copilot.generated.rpc import PermissionDecisionApproveOnce, PermissionDecisionReject

        tree = repo.worktree().resolve()

        def allow_worktree_files(request, _invocation):
            if request.kind not in {"read", "write"} or getattr(request, "request_sandbox_bypass", False):
                return PermissionDecisionReject()
            value = getattr(request, "resolved_path", None) or getattr(request, "path", None) or getattr(request, "file_name", None)
            if not isinstance(value, str) or not value:
                return PermissionDecisionReject()
            path = Path(value)
            target = (path if path.is_absolute() else tree / path).resolve()
            return PermissionDecisionApproveOnce() if target.is_relative_to(tree) else PermissionDecisionReject()

        copilot = CopilotClient(
            github_token=model.key.get_secret_value().strip(), use_logged_in_user=False,
            working_directory=str(tree),
        )
        try:
            session = await copilot.create_session(
                model="auto", working_directory=str(tree), on_permission_request=allow_worktree_files,
            )
            prompt = system + "\n\n" + "\n\n".join(f"{item['role']}: {item['content']}" for item in messages)
            response = await session.send_and_wait(prompt)
            answer = response.data.content if response and response.data else None
            if not isinstance(answer, str) or not answer.strip():
                raise ValueError("Copilot returned no text response")
            return Completion(answer, None, None)
        except Exception:
            raise HTTPException(502, "GitHub Copilot could not finish the workspace edit. Check the thread diff before retrying.") from None
        finally:
            await copilot.stop()
    if model.protocol not in {"openai", "anthropic"}:
        raise HTTPException(422, "This model connection does not support workspace file tools yet. Select an API model to edit files.")
    latest = messages[-1]["content"] if messages else ""
    request_text = latest if isinstance(latest, str) else " ".join(block.get("text", "") for block in latest if isinstance(block, dict))
    allow_publish = bool(re.search(r"\b(push|publish)\b", request_text, re.IGNORECASE))
    allow_checkpoint = bool(re.search(r"\b(commit|checkpoint)\b", request_text, re.IGNORECASE)) or (allow_publish and bool(push_token))
    available_tools = {
        name: description for name, description in TOOL_DESCRIPTIONS.items()
        if name not in {"create_checkpoint", "publish_branch"}
        or (name == "create_checkpoint" and allow_checkpoint)
        or (name == "publish_branch" and allow_publish)
    }
    conversation: list[dict] = resume_state["conversation"] if resume_state else list(messages)
    input_tokens = resume_state.get("input_tokens", 0) if resume_state else 0
    output_tokens = resume_state.get("output_tokens", 0) if resume_state else 0
    counted = resume_state.get("counted", False) if resume_state else False
    for _ in range(16):
        if model.protocol == "anthropic":
            body = {
                "model": model.model, "system": system, "messages": conversation,
                "max_tokens": 8192,
                "tools": [
                    {"name": name, "description": description, "input_schema": TOOL_PARAMETERS[name]}
                    for name, description in available_tools.items()
                ],
            }
            url = f"{model.base_url.rstrip('/')}/messages"
            headers = {"x-api-key": model.key.get_secret_value().strip(), "anthropic-version": "2023-06-01"}
        else:
            body = {
                "model": model.model,
                "messages": [{"role": "system", "content": system}, *conversation],
                "tools": [
                    {"type": "function", "function": {"name": name, "description": description, "parameters": TOOL_PARAMETERS[name]}}
                    for name, description in available_tools.items()
                ],
            }
            if model.temperature is not None:
                body["temperature"] = model.temperature
            url = f"{model.base_url.rstrip('/')}/chat/completions"
            headers = {"Authorization": f"Bearer {model.key.get_secret_value().strip()}"}
        try:
            response = await client.post(url, headers=headers, json=body)
            response.raise_for_status()
            data = response.json()
            if model.protocol == "anthropic":
                blocks = data["content"]
                text = "\n".join(block.get("text", "") for block in blocks if block.get("type") == "text").strip()
                calls = [block for block in blocks if block.get("type") == "tool_use"]
            else:
                message = data["choices"][0]["message"]
                text = message.get("content") or ""
                calls = message.get("tool_calls") or []
            usage = read_completion("", data.get("usage"), model.protocol)
            if usage.input_tokens is not None:
                input_tokens += usage.input_tokens
                counted = True
            if usage.output_tokens is not None:
                output_tokens += usage.output_tokens
                counted = True
        except httpx.HTTPStatusError as error:
            limit = detect_usage_limit(error.response)
            if limit:
                raise limit from None
            raise provider_http_error(error.response.status_code) from None
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError):
            raise HTTPException(502, "The model provider returned no usable tool reply. Try again.") from None
        if not calls:
            if not isinstance(text, str) or not text.strip():
                raise HTTPException(502, "The model provider returned no usable reply. Try again.")
            return Completion(text, input_tokens if counted else None, output_tokens if counted else None)
        if model.protocol == "anthropic":
            conversation.append({"role": "assistant", "content": blocks})
            results = []
            for call in calls:
                result = await run_tool(repo, call["name"], call.get("input"), repository_url, push_token, allow_checkpoint, allow_publish)
                results.append({"type": "tool_result", "tool_use_id": call["id"], "content": json.dumps(result), "is_error": "error" in result})
            conversation.append({"role": "user", "content": results})
        else:
            conversation.append(message)
            for call in calls:
                try:
                    arguments = json.loads(call["function"]["arguments"])
                except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                    arguments = None
                result = await run_tool(repo, call["function"]["name"], arguments, repository_url, push_token, allow_checkpoint, allow_publish)
                conversation.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result)})
        if progress:
            await progress({"conversation": conversation, "input_tokens": input_tokens, "output_tokens": output_tokens, "counted": counted})
    raise HTTPException(502, "The coding agent reached its tool limit. Review the current diff before retrying.")
