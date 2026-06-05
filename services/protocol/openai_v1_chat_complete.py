from __future__ import annotations

from typing import Any

from services.upstream_openai import get_upstream_client


def handle(body: dict[str, Any]):
    return get_upstream_client(str(body.get("upstream_id") or "") or None).chat_completions(dict(body))
