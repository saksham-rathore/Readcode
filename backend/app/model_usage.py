from datetime import datetime, timedelta

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .model_providers import Completion, Model
from .model_pricing import LONG_CONTEXT_PRICES, STANDARD_PRICES, rate_for_model
from .models import ModelUsage, now_utc


class ModelTotals(BaseModel):
    provider: str
    model: str
    requests: int
    input_tokens: int | None
    output_tokens: int | None
    estimated_cost_usd: float | None
    requests_with_tokens: int
    priced_requests: int


class TokenBudget(BaseModel):
    period: str
    limit: int
    used: int
    partial: bool
    resets_at: datetime


class CostBudget(BaseModel):
    period: str
    limit_usd: float
    used_usd: float
    partial: bool
    resets_at: datetime


class ModelRate(BaseModel):
    provider: str | None
    model: str
    input: float
    output: float
    source: str | None
    long_context_after_tokens: int | None = None
    long_context_input: float | None = None
    long_context_output: float | None = None


class UsageSummary(BaseModel):
    models: list[ModelTotals]
    budgets: list[TokenBudget]
    cost_budgets: list[CostBudget]
    prices: list[ModelRate]


def usage_record(owner: str, model: Model, completion: Completion, settings: Settings) -> ModelUsage:
    price, _ = rate_for_model(model, settings, completion.input_tokens)
    cost = None
    if price is not None and completion.input_tokens is not None and completion.output_tokens is not None:
        cost = (price.input * completion.input_tokens + price.output * completion.output_tokens) / 1_000_000
    return ModelUsage(
        owner_id=owner,
        provider=model.label,
        model=model.model,
        input_tokens=completion.input_tokens,
        output_tokens=completion.output_tokens,
        estimated_cost_usd=cost,
    )


async def summarize_usage(db: AsyncSession, owner: str, settings: Settings) -> UsageSummary:
    owned = ModelUsage.owner_id == owner
    tokens = ModelUsage.input_tokens + ModelUsage.output_tokens
    totals = await db.execute(select(
        ModelUsage.provider,
        ModelUsage.model,
        func.count().label("requests"),
        func.sum(ModelUsage.input_tokens).label("input_tokens"),
        func.sum(ModelUsage.output_tokens).label("output_tokens"),
        func.sum(ModelUsage.estimated_cost_usd).label("estimated_cost_usd"),
        func.count(tokens).label("requests_with_tokens"),
        func.count(ModelUsage.estimated_cost_usd).label("priced_requests"),
    ).where(owned).group_by(ModelUsage.provider, ModelUsage.model).order_by(ModelUsage.provider, ModelUsage.model))
    models = [ModelTotals.model_validate(row) for row in totals.mappings()]

    today = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    periods = (
        ("Daily", settings.daily_token_budget, today, timedelta(days=1)),
        ("Weekly", settings.weekly_token_budget, today - timedelta(days=today.weekday()), timedelta(days=7)),
    )
    budgets: list[TokenBudget] = []
    cost_budgets: list[CostBudget] = []
    for period, token_limit, start, duration in periods:
        cost_limit = settings.daily_cost_budget_usd if period == "Daily" else settings.weekly_cost_budget_usd
        if token_limit is None and cost_limit is None:
            continue
        end = start + duration
        used, complete, cost, priced, requests = (await db.execute(select(
            func.sum(func.coalesce(ModelUsage.input_tokens, 0) + func.coalesce(ModelUsage.output_tokens, 0)),
            func.count(tokens),
            func.sum(ModelUsage.estimated_cost_usd),
            func.count(ModelUsage.estimated_cost_usd),
            func.count(),
        ).where(owned, ModelUsage.created_at >= start, ModelUsage.created_at < end))).one()
        if token_limit is not None:
            budgets.append(TokenBudget(period=period, limit=token_limit, used=used or 0, partial=complete < requests, resets_at=end))
        if cost_limit is not None:
            cost_budgets.append(CostBudget(period=period, limit_usd=cost_limit, used_usd=cost or 0, partial=priced < requests, resets_at=end))
    prices = []
    for (provider, model), (price, source) in STANDARD_PRICES.items():
        if model in settings.model_prices:
            continue
        long_context = LONG_CONTEXT_PRICES.get((provider, model))
        prices.append(ModelRate(
            provider=provider, model=model, input=price.input, output=price.output, source=source,
            long_context_after_tokens=long_context[0] if long_context else None,
            long_context_input=long_context[1].input if long_context else None,
            long_context_output=long_context[1].output if long_context else None,
        ))
    prices.extend(ModelRate(provider=None, model=model, input=price.input, output=price.output, source=None)
                  for model, price in settings.model_prices.items())
    return UsageSummary(models=models, budgets=budgets, cost_budgets=cost_budgets, prices=prices)
