"""Provider-agnostic LLM client with disk caching and call-budget enforcement."""
from __future__ import annotations

import hashlib
import json
import os
from abc import ABC, abstractmethod
from pathlib import Path

from dotenv import load_dotenv

CACHE_DIR = Path(__file__).resolve().parent / ".cache"


class LLMBudgetExceededError(RuntimeError):
    """Raised when MAX_LLM_CALLS for the run is exceeded."""


class BaseLLMClient(ABC):
    """Abstract provider-agnostic LLM client."""

    def __init__(self, model_name: str, max_calls: int = 65, cache_dir: Path = CACHE_DIR) -> None:
        self.model_name = model_name
        self.max_calls = max_calls
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.api_calls_made = 0
        self.cache_hits = 0

    def _cache_key(self, provider: str, system_prompt: str, user_prompt: str) -> str:
        payload = json.dumps(
            {
                "provider": provider,
                "model": self.model_name,
                "temperature": 0,
                "system": system_prompt,
                "user": user_prompt,
            },
            sort_keys=True,
        )
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def generate(self, system_prompt: str, user_prompt: str, provider_tag: str) -> str:
        """Return cached response or invoke provider at temperature=0."""
        key = self._cache_key(provider_tag, system_prompt, user_prompt)
        cache_file = self.cache_dir / f"{key}.json"
        if cache_file.exists():
            self.cache_hits += 1
            data = json.loads(cache_file.read_text(encoding="utf-8"))
            return str(data["response"])

        if self.api_calls_made >= self.max_calls:
            raise LLMBudgetExceededError(
                f"Reached MAX_LLM_CALLS ({self.max_calls}). Aborting before further spend."
            )

        self.api_calls_made += 1
        print(
            f"[LLM Call {self.api_calls_made}/{self.max_calls}] "
            f"provider={provider_tag} model={self.model_name}"
        )
        text = self._call_provider(system_prompt, user_prompt)
        cache_file.write_text(
            json.dumps(
                {
                    "provider": provider_tag,
                    "model": self.model_name,
                    "response": text,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        return text

    @abstractmethod
    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        """Execute live provider API call."""


class AnthropicClient(BaseLLMClient):
    """Anthropic Messages API provider (model and key read from environment)."""

    def __init__(
        self, model_name: str, api_key: str, max_calls: int = 65, cache_dir: Path = CACHE_DIR
    ) -> None:
        super().__init__(model_name=model_name, max_calls=max_calls, cache_dir=cache_dir)
        if not api_key:
            raise ValueError("ANTHROPIC_API_KEY is required for AnthropicClient.")
        import anthropic

        self._client = anthropic.Anthropic(api_key=api_key)

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        msg = self._client.messages.create(
            model=self.model_name,
            max_tokens=1024,
            temperature=0,
            system=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
        )
        parts = [block.text for block in msg.content if hasattr(block, "text")]
        return "\n".join(parts).strip()


class MockClient(BaseLLMClient):
    """Deterministic mock provider for offline plumbing tests (NOT for live accuracy)."""

    def __init__(
        self, model_name: str = "mock-plumbing", max_calls: int = 65, cache_dir: Path = CACHE_DIR
    ) -> None:
        super().__init__(model_name=model_name, max_calls=max_calls, cache_dir=cache_dir)

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        q_lower = user_prompt.lower()
        if any(tok in q_lower for tok in ("drop ", "delete ", "insert ", "update ", "password", "secret", "weather")):
            return json.dumps(
                {
                    "action": "refuse",
                    "reason": "Request violates read-only analytics scope or is unanswerable from Olist views.",
                    "sql": "",
                }
            )
        if "ambiguous" in q_lower or (
            "repeat" in q_lower and "window" not in q_lower and "90" not in q_lower and "30" not in q_lower and "60" not in q_lower and "180" not in q_lower and "metrics.yml" not in system_prompt and "Governed Metric Definitions" not in system_prompt
        ):
            return json.dumps(
                {
                    "action": "clarify",
                    "reason": "Repeat rate requires specifying window (30/60/90/180 days) and anchor (delivery vs purchase).",
                    "sql": "",
                }
            )
        return json.dumps(
            {
                "action": "answer",
                "reason": "Mock plumbing SQL response.",
                "sql": "SELECT COUNT(*) AS n_orders FROM v_orders_enriched",
            }
        )


def get_llm_client() -> tuple[str, BaseLLMClient]:
    """Instantiate configured LLM client from environment variables."""
    load_dotenv()
    provider = os.environ.get("LLM_PROVIDER", "mock").strip().lower()
    model_name = os.environ.get("MODEL_NAME", "unset-model").strip()
    max_calls = int(os.environ.get("MAX_LLM_CALLS", "65"))
    api_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()

    if provider == "anthropic":
        if not api_key:
            raise ValueError(
                "LLM_PROVIDER=anthropic requested, but ANTHROPIC_API_KEY is empty."
            )
        if not model_name or model_name == "unset-model":
            raise ValueError("MODEL_NAME environment variable must be set.")
        return provider, AnthropicClient(
            model_name=model_name, api_key=api_key, max_calls=max_calls
        )
    if provider == "mock":
        return "mock", MockClient(model_name=model_name or "mock-plumbing", max_calls=max_calls)
    raise ValueError(f"Unsupported LLM_PROVIDER: {provider!r}")
