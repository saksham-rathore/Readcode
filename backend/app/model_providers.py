from dataclasses import dataclass
from hashlib import sha256
import asyncio
import json
import tempfile
from collections.abc import AsyncIterator

import httpx
from fastapi import HTTPException
from pydantic import SecretStr

from .config import Settings


@dataclass(frozen=True)
class Model:
    label: str
    model: str
    base_url: str
    key: SecretStr
    protocol: str = "openai"
    temperature: float | None = None

    @property
    def available(self) -> bool:
        return bool(self.key.get_secret_value().strip())


@dataclass(frozen=True)
class Completion:
    text: str
    input_tokens: int | None
    output_tokens: int | None


def token_count(value: object) -> int | None:
    if type(value) is int and 0 <= value <= 2**53 - 1:
        return value
    return None


def read_completion(answer: str, usage: object, protocol: str) -> Completion:
    if not isinstance(usage, dict):
        return Completion(answer, None, None)
    if protocol == "anthropic":
        counts = [token_count(usage.get(field, 0)) for field in ("cache_creation_input_tokens", "cache_read_input_tokens")]
        counts.append(token_count(usage.get("input_tokens")))
        input_tokens = sum(count for count in counts if count is not None) if None not in counts else None
        return Completion(answer, input_tokens, token_count(usage.get("output_tokens")))
    return Completion(answer, token_count(usage.get("prompt_tokens")), token_count(usage.get("completion_tokens")))


def provider_http_error(status_code: int) -> HTTPException:
    if status_code == 401:
        return HTTPException(502, "The model provider rejected this API key. Save a valid provider API key in agent setup and select the new agent.")
    if status_code == 403:
        return HTTPException(502, "This API key does not have access to the selected model.")
    if status_code == 404:
        return HTTPException(502, "The model provider could not find this model ID. Check the model selected in agent setup.")
    if status_code == 429:
        return HTTPException(429, "The model provider reached its rate or quota limit.")
    return HTTPException(502, "The model provider rejected the request. Check model and API key configuration.")


async def stream_completion(
    client: httpx.AsyncClient, model: Model, system: str, messages: list[dict[str, str]],
) -> AsyncIterator[tuple[str, str | Completion]]:
    if model.protocol in {"cursor", "copilot"}:
        answer = await complete(client, model, system, messages)
        yield "delta", answer.text
        yield "complete", answer
        return

    base = model.base_url.rstrip("/")
    key = model.key.get_secret_value().strip()
    if model.protocol == "anthropic":
        url = f"{base}/messages"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
        body = {"model": model.model, "system": system, "messages": messages, "max_tokens": 4096, "stream": True}
    else:
        url = f"{base}/chat/completions"
        headers = {"Authorization": f"Bearer {key}"}
        body = {"model": model.model, "messages": [{"role": "system", "content": system}, *messages], "stream": True}
        if model.temperature is not None:
            body["temperature"] = model.temperature
        if model.label in {"OpenAI", "Groq", "xAI Grok"}:
            body["stream_options"] = {"include_usage": True}

    parts: list[str] = []
    usage: dict = {}
    text_blocks = 0
    finished = False
    try:
        async with client.stream("POST", url, headers=headers, json=body) as response:
            response.raise_for_status()
            data_lines: list[str] = []
            async for line in response.aiter_lines():
                if line.startswith("data:"):
                    data_lines.append(line[5:].lstrip())
                    continue
                if line != "" or not data_lines:
                    continue
                raw = "\n".join(data_lines)
                data_lines.clear()
                if raw == "[DONE]":
                    finished = True
                    break
                event = json.loads(raw)
                if event.get("type") == "error" or "error" in event:
                    raise ValueError("The model provider stopped the response.")
                if model.protocol == "anthropic":
                    kind = event.get("type")
                    if kind == "message_start":
                        usage.update(event.get("message", {}).get("usage") or {})
                    elif kind == "message_delta":
                        usage.update(event.get("usage") or {})
                    elif kind == "content_block_start" and event.get("content_block", {}).get("type") == "text":
                        if text_blocks:
                            parts.append("\n")
                            yield "delta", "\n"
                        text_blocks += 1
                        value = event["content_block"].get("text", "")
                        if value:
                            parts.append(value)
                            yield "delta", value
                    elif kind == "content_block_delta" and event.get("delta", {}).get("type") == "text_delta":
                        value = event["delta"].get("text", "")
                        if value:
                            parts.append(value)
                            yield "delta", value
                    elif kind == "message_stop":
                        finished = True
                        break
                else:
                    if isinstance(event.get("usage"), dict):
                        usage = event["usage"]
                    choices = event.get("choices") or []
                    value = (choices[0].get("delta") or {}).get("content") if choices else None
                    if isinstance(value, str) and value:
                        parts.append(value)
                        yield "delta", value
            if not finished:
                raise ValueError("The model provider ended the response early.")
        answer = "".join(parts)
        if not answer.strip():
            raise ValueError("No text response from the provider")
        yield "complete", read_completion(answer, usage, model.protocol)
    except httpx.HTTPStatusError as error:
        raise provider_http_error(error.response.status_code) from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(502, "The model provider returned no usable reply. Try again.") from None


def model_catalog(settings: Settings) -> dict[str, Model]:
    openai_key = SecretStr(settings.openai_api_key or "")
    catalog = {"default": Model("OpenAI", settings.openai_model, settings.openai_base_url, openai_key)}
    providers = (
        ("openai", "OpenAI", settings.openai_models, settings.openai_base_url, openai_key, "openai"),
        ("anthropic", "Anthropic", settings.anthropic_models, "https://api.anthropic.com/v1", settings.anthropic_api_key, "anthropic"),
        ("gemini", "Google Gemini", settings.gemini_models, "https://generativelanguage.googleapis.com/v1beta/openai", settings.gemini_api_key, "openai"),
        ("groq", "Groq", settings.groq_models, "https://api.groq.com/openai/v1", settings.groq_api_key, "openai"),
        ("xai", "xAI Grok", settings.xai_models, "https://api.x.ai/v1", settings.xai_api_key, "openai"),
    )
    for provider, label, models, base_url, key, protocol in providers:
        for model in filter(None, (value.strip() for value in models.split(","))):
            if provider == "openai" and model == settings.openai_model:
                continue
            short_id = sha256(model.encode()).hexdigest()[:20]
            catalog[f"{provider}-{short_id}"] = Model(label, model, base_url, key, protocol)
    for agent_id, agent in settings.workspace_agents.items():
        if agent_id != "default":
            catalog[agent_id] = Model(agent.label, agent.model, str(agent.base_url), agent.api_key, agent.protocol, 0.2)
    return catalog


def get_model(settings: Settings, agent_id: str) -> Model:
    model = model_catalog(settings).get(agent_id)
    if not model:
        raise HTTPException(503, "The assigned model is unavailable. Choose another model.")
    if not model.available:
        raise HTTPException(503, "This model needs provider setup before it can be used.")
    return model


async def complete(
    client: httpx.AsyncClient,
    model: Model,
    system: str,
    messages: list[dict[str, str]],
) -> Completion:
    base = model.base_url.rstrip("/")
    key = model.key.get_secret_value().strip()
    try:
        if model.protocol == "cursor":
            from cursor_sdk import Agent, LocalAgentOptions
            def ask_cursor():
                with tempfile.TemporaryDirectory(prefix="readcode-cursor-") as directory:
                    agent = Agent.create(model="auto", api_key=key, local=LocalAgentOptions(cwd=directory))
                    try:
                        prompt = system + "\n\n" + "\n\n".join(f"{message['role']}: {message['content']}" for message in messages)
                        return agent.send(prompt).text()
                    finally:
                        agent.close()
            try:
                answer = await asyncio.to_thread(ask_cursor)
            except Exception:
                raise HTTPException(502, "Cursor could not answer. Check your API key and account access.") from None
            if not isinstance(answer, str) or not answer.strip():
                raise ValueError("No text response from Cursor")
            return Completion(answer, None, None)
        if model.protocol == "copilot":
            from copilot import CopilotClient
            from copilot.generated.rpc import PermissionDecisionReject
            copilot = CopilotClient(github_token=key, use_logged_in_user=False)
            try:
                session = await copilot.create_session(model="auto", available_tools=[], on_permission_request=lambda _request, _invocation: PermissionDecisionReject())
                prompt = system + "\n\n" + "\n\n".join(f"{message['role']}: {message['content']}" for message in messages)
                response = await session.send_and_wait(prompt)
                answer = response.data.content if response and response.data else None
                if not isinstance(answer, str) or not answer.strip():
                    raise ValueError("No text response from Copilot")
                return Completion(answer, None, None)
            except Exception:
                raise HTTPException(502, "GitHub Copilot could not answer. Check your Copilot subscription or reconnect.") from None
            finally:
                try:
                    await copilot.stop()
                except Exception:
                    pass
        if model.protocol == "anthropic":
            response = await client.post(
                f"{base}/messages",
                headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                json={"model": model.model, "system": system, "messages": messages, "max_tokens": 4096},
            )
            response.raise_for_status()
            data = response.json()
            answer = "\n".join(
                block["text"] for block in data["content"] if block["type"] == "text"
            )
        else:
            body = {"model": model.model, "messages": [{"role": "system", "content": system}, *messages]}
            if model.temperature is not None:
                body["temperature"] = model.temperature
            response = await client.post(
                f"{base}/chat/completions", headers={"Authorization": f"Bearer {key}"}, json=body,
            )
            response.raise_for_status()
            data = response.json()
            answer = data["choices"][0]["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("No text response from the provider")
        return read_completion(answer, data.get("usage"), model.protocol)
    except httpx.HTTPStatusError as error:
        raise provider_http_error(error.response.status_code) from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(502, "The model provider returned no usable reply. Try again.") from None
