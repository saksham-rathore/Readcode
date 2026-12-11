import unittest

from pydantic import SecretStr

from app.config import ModelPrice, Settings
from app.model_pricing import rate_for_model
from app.model_providers import Completion, Model
from app.model_usage import usage_record


class ModelPricingTests(unittest.TestCase):
    def test_verified_standard_rate_prices_usage(self):
        settings = Settings(_env_file=None, model_prices={})
        model = Model("OpenAI", "gpt-4o-mini", "https://api.openai.com/v1", SecretStr("key"))
        rate, source = rate_for_model(model, settings)
        self.assertEqual((rate.input, rate.output), (0.15, 0.60))
        self.assertIn("developers.openai.com", source)
        record = usage_record("owner", model, Completion("done", 1_000_000, 1_000_000), settings)
        self.assertAlmostEqual(record.estimated_cost_usd, 0.75)

    def test_configured_rate_overrides_standard_rate(self):
        settings = Settings(_env_file=None, model_prices={"gpt-4o-mini": ModelPrice(input=1, output=2)})
        model = Model("OpenAI", "gpt-4o-mini", "https://api.openai.com/v1", SecretStr("key"))
        rate, source = rate_for_model(model, settings)
        self.assertEqual((rate.input, rate.output, source), (1, 2, None))

    def test_unknown_model_has_no_estimated_price(self):
        settings = Settings(_env_file=None, model_prices={})
        model = Model("Custom", "unknown", "https://example.com/v1", SecretStr("key"))
        self.assertEqual(rate_for_model(model, settings), (None, None))

    def test_haiku_long_context_uses_higher_rate(self):
        settings = Settings(_env_file=None, model_prices={})
        model = Model("Claude Haiku", "claude-haiku-5-5", "https://api.anthropic.com/v1", SecretStr("key"), "anthropic")
        self.assertEqual(rate_for_model(model, settings, 100_000)[0].input, 0.10)
        self.assertEqual(rate_for_model(model, settings, 100_001)[0].input, 0.50)
        record = usage_record("owner", model, Completion("done", 100_001, 1_000), settings)
        self.assertAlmostEqual(record.estimated_cost_usd, (100_001 * 0.50 + 1_000 * 2.50) / 1_000_000)
