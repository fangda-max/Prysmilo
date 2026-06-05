from __future__ import annotations

from typing import Any

from services.upstream_openai import get_upstream_client


def list_models(upstream_id: str | None = None) -> dict[str, Any]:
    return get_upstream_client(upstream_id).list_models()
