from dataclasses import dataclass
from hashlib import sha256
import asyncio
import tempfile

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
        if error.response.status_code == 401:
            raise HTTPException(502, "The model provider rejected this API key. Save a valid provider API key in agent setup and select the new agent.") from None
        if error.response.status_code == 403:
            raise HTTPException(502, "This API key does not have access to the selected model.") from None
        if error.response.status_code == 404:
            raise HTTPException(502, "The model provider could not find this model ID. Check the model selected in agent setup.") from None
        if error.response.status_code == 429:
            raise HTTPException(429, "The model provider reached its rate or quota limit.") from None
        raise HTTPException(502, "The model provider rejected the request. Check model and API key configuration.") from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(502, "The model provider returned no usable reply. Try again.") from None
