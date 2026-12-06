"""Provider-agnostic LLM client (100% free local Ollama, free OpenAI-compatible, optional Anthropic, mock)."""
from __future__ import annotations

import hashlib
import json
import os
import time
from abc import ABC, abstractmethod
from pathlib import Path

import requests
from dotenv import load_dotenv

CACHE_DIR = Path(__file__).resolve().parent / ".cache"


class LLMBudgetExceededError(RuntimeError):
    """Raised when MAX_LLM_CALLS for the run is exceeded."""


class BaseLLMClient(ABC):
    """Abstract provider-agnostic LLM client with disk caching and call-budget tracking."""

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
            f"provider={provider_tag} model={self.model_name}",
            flush=True,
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
        """Execute provider inference call."""


class OllamaClient(BaseLLMClient):
    """100% free local Ollama provider calling /api/chat over localhost HTTP."""

    def __init__(
        self,
        model_name: str,
        base_url: str = "http://127.0.0.1:11434",
        max_calls: int = 65,
        cache_dir: Path = CACHE_DIR,
        timeout_seconds: float = 300.0,
    ) -> None:
        super().__init__(model_name=model_name, max_calls=max_calls, cache_dir=cache_dir)
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        resp = requests.post(
            f"{self.base_url}/api/chat",
            json={
                "model": self.model_name,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "stream": False,
                "format": "json",
                "keep_alive": "15m",
                "options": {"temperature": 0},
            },
            timeout=self.timeout_seconds,
        )
        resp.raise_for_status()
        data = resp.json()
        return str(data.get("message", {}).get("content", "")).strip()


class OpenAICompatibleClient(BaseLLMClient):
    """Provider for free-tier OpenAI-compatible endpoints (e.g., Groq, Gemini, OpenRouter)."""

    def __init__(
        self,
        model_name: str,
        base_url: str,
        api_key: str,
        max_calls: int = 65,
        cache_dir: Path = CACHE_DIR,
        timeout_seconds: float = 60.0,
    ) -> None:
        super().__init__(model_name=model_name, max_calls=max_calls, cache_dir=cache_dir)
        if not base_url:
            raise ValueError("LLM_BASE_URL is required for openai_compatible provider.")
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "model": self.model_name,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        max_attempts = 5
        for attempt in range(max_attempts):
            resp = requests.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json=payload,
                timeout=self.timeout_seconds,
            )
            if getattr(resp, "status_code", 200) == 429 and attempt < max_attempts - 1:
                retry_after = float(resp.headers.get("Retry-After", 5 * (attempt + 1)))
                wait_s = min(max(retry_after, 2.0), 60.0)
                print(
                    f"  [Rate limit 429] Waiting {wait_s:.1f}s before retry {attempt + 2}/{max_attempts}...",
                    flush=True,
                )
                time.sleep(wait_s)
                continue
            resp.raise_for_status()
            data = resp.json()
            return str(data["choices"][0]["message"]["content"]).strip()
        raise RuntimeError("Exceeded max retries on OpenAI-compatible endpoint.")


class AnthropicClient(BaseLLMClient):
    """Optional Anthropic Messages API provider (model and key read from environment)."""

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
        if any(
            tok in q_lower
            for tok in ("drop ", "delete ", "insert ", "update ", "password", "secret", "weather")
        ):
            return json.dumps(
                {
                    "action": "refuse",
                    "reason": "Request violates read-only analytics scope or is unanswerable from Olist views.",
                    "sql": "",
                }
            )
        if "ambiguous" in q_lower or (
            "repeat" in q_lower
            and "window" not in q_lower
            and "90" not in q_lower
            and "30" not in q_lower
            and "60" not in q_lower
            and "180" not in q_lower
            and "metrics.yml" not in system_prompt
            and "Governed Metric Definitions" not in system_prompt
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

    if provider == "ollama":
        if not model_name or model_name == "unset-model":
            raise ValueError("MODEL_NAME environment variable must be set for ollama provider.")
        base_url = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").strip()
        return "ollama", OllamaClient(
            model_name=model_name, base_url=base_url, max_calls=max_calls
        )
    if provider == "openai_compatible":
        if not model_name or model_name == "unset-model":
            raise ValueError("MODEL_NAME environment variable must be set for openai_compatible provider.")
        base_url = os.environ.get("LLM_BASE_URL", "").strip()
        api_key = os.environ.get("LLM_API_KEY", "").strip()
        return "openai_compatible", OpenAICompatibleClient(
            model_name=model_name, base_url=base_url, api_key=api_key, max_calls=max_calls
        )
    if provider == "anthropic":
        api_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
        if not api_key:
            raise ValueError(
                "LLM_PROVIDER=anthropic requested, but ANTHROPIC_API_KEY is empty."
            )
        if not model_name or model_name == "unset-model":
            raise ValueError("MODEL_NAME environment variable must be set.")
        return "anthropic", AnthropicClient(
            model_name=model_name, api_key=api_key, max_calls=max_calls
        )
    if provider == "mock":
        return "mock", MockClient(model_name=model_name or "mock-plumbing", max_calls=max_calls)
    raise ValueError(f"Unsupported LLM_PROVIDER: {provider!r}")
