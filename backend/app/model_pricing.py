"""Standard text-token rates in USD per million tokens for verified model IDs."""

from .config import ModelPrice, Settings
from .model_providers import Model
from .provider_discovery import PROVIDERS


STANDARD_PRICES: dict[tuple[str, str], tuple[ModelPrice, str]] = {
    ("anthropic", "claude-sonnet-5-5"): (ModelPrice(input=2, output=10), "https://platform.claude.com/docs/en/about-claude/pricing"),
    ("anthropic", "claude-haiku-5-5"): (ModelPrice(input=0.10, output=0.50), "https://platform.claude.com/docs/en/models/haiku-5-5/overview"),
    ("anthropic", "claude-haiku-4-5"): (ModelPrice(input=1, output=5), "https://platform.claude.com/docs/en/models/haiku-4-5/overview"),
    ("openai", "gpt-4o-mini"): (ModelPrice(input=0.15, output=0.60), "https://developers.openai.com/api/docs/models/gpt-4o-mini"),
    ("groq", "openai/gpt-oss-120b"): (ModelPrice(input=0.33, output=0.71), "https://console.groq.com/docs/models"),
}

LONG_CONTEXT_PRICES: dict[tuple[str, str], tuple[int, ModelPrice]] = {
    ("anthropic", "claude-haiku-5-5"): (100_000, ModelPrice(input=0.50, output=2.50)),
}


def provider_for_model(model: Model) -> str | None:
    return next((provider for provider, (_, endpoint, _) in PROVIDERS.items() if model.base_url.rstrip("/") == endpoint), None)


def rate_for_model(model: Model, settings: Settings, input_tokens: int | None = None) -> tuple[ModelPrice | None, str | None]:
    configured = settings.model_prices.get(model.model)
    if configured is not None:
        return configured, None
    identity = (provider_for_model(model), model.model)
    standard, source = STANDARD_PRICES.get(identity, (None, None))
    long_context = LONG_CONTEXT_PRICES.get(identity)
    if long_context and input_tokens is not None and input_tokens > long_context[0]:
        return long_context[1], source
    return standard, source
