from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from api.support import require_admin
from services.config import config
from services.upstream_openai import get_upstream_client


class UpstreamCreateRequest(BaseModel):
    name: str = ""
    base_url: str = ""
    api_key: str = ""
    default_image_model: str = "gpt-image-2"
    default_text_model: str = ""
    enabled: bool = True


class UpstreamUpdateRequest(BaseModel):
    name: str | None = None
    base_url: str | None = None
    api_key: str | None = None
    default_image_model: str | None = None
    default_text_model: str | None = None
    enabled: bool | None = None


class UpstreamModelsPreviewRequest(BaseModel):
    base_url: str = ""
    api_key: str = ""


def _response() -> dict[str, Any]:
    return {
        "items": config.list_upstreams(),
        "active_upstream_id": config.active_upstream_id,
    }


def _models_from_payload(payload: dict[str, Any]) -> list[dict[str, Any]]:
    return config.extract_models(payload)


def _build_result(ok: bool, *, status: int, latency_ms: int, model_count: int, error: str | None) -> dict[str, Any]:
    return {
        "ok": ok,
        "status": status,
        "latency_ms": latency_ms,
        "model_count": model_count,
        "error": error,
    }


async def _refresh_models_for_upstream(upstream_id: str) -> tuple[dict[str, object] | None, dict[str, Any]]:
    started = time.time()
    upstream = config.get_upstream_record(upstream_id, include_disabled=True)
    if upstream is None:
        raise HTTPException(status_code=404, detail={"error": "上游配置不存在"})
    try:
        payload = await run_in_threadpool(
            get_upstream_client(
                base_url=str(upstream.get("base_url") or ""),
                api_key=str(upstream.get("api_key") or ""),
            ).list_models,
        )
        models = _models_from_payload(payload)
        item = config.update_upstream_models(upstream_id, models)
        return item, _build_result(
            True,
            status=200,
            latency_ms=int((time.time() - started) * 1000),
            model_count=len(models),
            error=None,
        )
    except Exception as exc:
        detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
        item = config.update_upstream_models(upstream_id, None, error=str(detail))
        return item, _build_result(
            False,
            status=exc.status_code if isinstance(exc, HTTPException) else 0,
            latency_ms=int((time.time() - started) * 1000),
            model_count=0,
            error=str(detail),
        )


def create_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/upstreams")
    async def list_upstreams(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        return _response()

    @router.post("/api/upstreams")
    async def create_upstream(body: UpstreamCreateRequest, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        try:
            item = config.create_upstream(body.model_dump(mode="python"))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"error": str(exc)}) from exc
        refreshed_item, result = await _refresh_models_for_upstream(str(item.get("id") or ""))
        return {**_response(), "item": refreshed_item or item, "result": result}

    @router.post("/api/upstreams/{upstream_id}")
    async def update_upstream(upstream_id: str, body: UpstreamUpdateRequest, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        try:
            item = config.update_upstream(upstream_id, body.model_dump(mode="python", exclude_unset=True))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"error": str(exc)}) from exc
        if item is None:
            raise HTTPException(status_code=404, detail={"error": "上游配置不存在"})
        refreshed_item, result = await _refresh_models_for_upstream(upstream_id)
        return {**_response(), "item": refreshed_item or item, "result": result}

    @router.delete("/api/upstreams/{upstream_id}")
    async def delete_upstream(upstream_id: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        if not config.delete_upstream(upstream_id):
            raise HTTPException(status_code=404, detail={"error": "上游配置不存在"})
        return _response()

    @router.post("/api/upstreams/{upstream_id}/activate")
    async def activate_upstream(upstream_id: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        item = config.activate_upstream(upstream_id)
        if item is None:
            raise HTTPException(status_code=404, detail={"error": "上游配置不存在或未启用"})
        return {**_response(), "item": item}

    @router.post("/api/upstreams/{upstream_id}/test")
    async def test_upstream(upstream_id: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        item, result = await _refresh_models_for_upstream(upstream_id)
        return {**_response(), "item": item, "result": result}

    @router.post("/api/upstreams/models/preview")
    async def preview_upstream_models(body: UpstreamModelsPreviewRequest, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        base_url = body.base_url.strip()
        api_key = body.api_key.strip()
        if not base_url or not api_key:
            raise HTTPException(status_code=400, detail={"error": "Base URL 和 API Key 不能为空"})
        started = time.time()
        try:
            payload = await run_in_threadpool(get_upstream_client(base_url=base_url, api_key=api_key).list_models)
            models = _models_from_payload(payload)
            return {
                "result": _build_result(
                    True,
                    status=200,
                    latency_ms=int((time.time() - started) * 1000),
                    model_count=len(models),
                    error=None,
                ),
                "models": models,
            }
        except Exception as exc:
            detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
            return {
                "result": _build_result(
                    False,
                    status=exc.status_code if isinstance(exc, HTTPException) else 0,
                    latency_ms=int((time.time() - started) * 1000),
                    model_count=0,
                    error=str(detail),
                ),
                "models": [],
            }

    @router.post("/api/upstreams/{upstream_id}/models/refresh")
    async def refresh_upstream_models(upstream_id: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        item, result = await _refresh_models_for_upstream(upstream_id)
        return {**_response(), "item": item, "result": result}

    return router
