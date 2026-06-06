from __future__ import annotations

import base64
import hashlib
import time
from pathlib import Path
from typing import Any, Iterator

import httpx
from curl_cffi import CurlMime
from curl_cffi import requests
from fastapi import HTTPException
from fastapi.responses import Response, StreamingResponse

from services.config import config
from services.proxy_service import proxy_settings

IMAGE_EDIT_TIMEOUT_SECONDS = 600
IMAGE_GENERATION_TIMEOUT_SECONDS = 600
IMAGE_SAVE_TIMEOUT_SECONDS = 60
MAX_SAVED_IMAGE_BYTES = 32 * 1024 * 1024
UPSTREAM_TIMEOUT_MESSAGE = "上游超时，建议切换上游后重试。"


def upstream_enabled(upstream_id: str | None = None) -> bool:
    return config.resolve_upstream(upstream_id) is not None


def _clean_url(value: str) -> str:
    return value.strip().rstrip("/")


def _strip_none(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _strip_none(item) for key, item in value.items() if item is not None}
    if isinstance(value, list):
        return [_strip_none(item) for item in value]
    return value


def _is_timeout_error(exc: Exception) -> bool:
    if isinstance(exc, httpx.TimeoutException):
        return True
    message = str(exc).lower()
    return "operation timed out" in message or "timed out" in message or "curl: (28)" in message


def _timeout_exception(exc: Exception) -> HTTPException:
    return HTTPException(
        status_code=504,
        detail={
            "error": UPSTREAM_TIMEOUT_MESSAGE,
            "upstream_error": str(exc) or exc.__class__.__name__,
        },
    )


def _build_image_prompt(prompt: str, size: str | None) -> str:
    if not size:
        return prompt
    if size not in {"1:1", "16:9", "9:16", "4:3", "3:4"}:
        return f"{prompt.strip()}\n\n输出图片，宽高比为 {size}。"
    hint = {
        "1:1": "输出为 1:1 正方形构图，主体居中，适合正方形画幅。",
        "16:9": "输出为 16:9 横屏构图，适合宽画幅展示。",
        "9:16": "输出为 9:16 竖屏构图，适合竖版画幅展示。",
        "4:3": "输出为 4:3 比例，兼顾宽度与高度，适合展示画面细节。",
        "3:4": "输出为 3:4 比例，纵向构图，适合人物肖像或竖向场景。",
    }[size]
    return f"{prompt.strip()}\n\n{hint}"


def _save_image_bytes(image_data: bytes, base_url: str | None = None) -> str:
    config.cleanup_old_images()
    file_hash = hashlib.md5(image_data).hexdigest()
    filename = f"{int(time.time())}_{file_hash}.png"
    relative_dir = Path(time.strftime("%Y"), time.strftime("%m"), time.strftime("%d"))
    file_path = config.images_dir / relative_dir / filename
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_bytes(image_data)
    return f"{(base_url or config.base_url)}/images/{relative_dir.as_posix()}/{filename}"


def _save_remote_image_url(image_url: str, base_url: str | None = None) -> str:
    url = str(image_url or "").strip()
    if not url or url.startswith((base_url or config.base_url or "").rstrip("/") + "/images/"):
        return url
    with httpx.Client(
        timeout=IMAGE_SAVE_TIMEOUT_SECONDS,
        follow_redirects=True,
        headers={"Accept": "image/*,*/*", "User-Agent": "Prysmilo image saver/1.0"},
        **({"proxy": config.get_proxy_settings()} if config.get_proxy_settings() else {}),
    ) as client:
        with client.stream("GET", url) as response:
            response.raise_for_status()
            content_type = str(response.headers.get("content-type") or "").split(";", 1)[0].lower()
            if not content_type.startswith("image/"):
                raise RuntimeError(f"remote result is not an image: {content_type or 'unknown'}")
            chunks: list[bytes] = []
            size = 0
            for chunk in response.iter_bytes(chunk_size=1024 * 1024):
                if not chunk:
                    continue
                size += len(chunk)
                if size > MAX_SAVED_IMAGE_BYTES:
                    raise RuntimeError("remote result image exceeds 32MB")
                chunks.append(chunk)
    return _save_image_bytes(b"".join(chunks), base_url)


def _format_image_result(
    items: list[dict[str, Any]],
    prompt: str,
    response_format: str,
    base_url: str | None = None,
    created: int | None = None,
) -> dict[str, Any]:
    data: list[dict[str, Any]] = []
    for item in items:
        revised_prompt = str(item.get("revised_prompt") or prompt).strip() or prompt
        b64_json = str(item.get("b64_json") or "").strip()
        raw_url = str(item.get("url") or "").strip()
        if b64_json:
            url = _save_image_bytes(base64.b64decode(b64_json), base_url)
        elif raw_url:
            try:
                url = _save_remote_image_url(raw_url, base_url)
            except Exception:
                url = raw_url
        else:
            continue
        if response_format == "b64_json":
            item_data = {"url": url, "revised_prompt": revised_prompt}
            if b64_json:
                item_data["b64_json"] = b64_json
            data.append(item_data)
        else:
            data.append({"url": url, "revised_prompt": revised_prompt})
    return {"created": created or int(time.time()), "data": data}


def _normalize_image_payload(payload: dict[str, Any], upstream: dict[str, Any]) -> dict[str, Any]:
    next_payload = {
        key: value
        for key, value in payload.items()
        if key not in {"base_url", "history_disabled", "upstream_id"}
    }
    if not str(next_payload.get("model") or "").strip():
        next_payload["model"] = str(upstream.get("default_image_model") or "gpt-image-2")
    size = str(next_payload.get("size") or "").strip()
    if ":" in size:
        next_payload["prompt"] = _build_image_prompt(str(next_payload.get("prompt") or ""), size)
        next_payload.pop("size", None)
    return next_payload


class UpstreamOpenAIClient:
    def __init__(
        self,
        upstream_id: str | None = None,
        *,
        base_url: str | None = None,
        api_key: str | None = None,
    ) -> None:
        if base_url and api_key:
            upstream = {
                "id": "preview",
                "name": "预览上游",
                "base_url": base_url,
                "api_key": api_key,
                "default_image_model": "gpt-image-2",
                "default_text_model": "",
                "enabled": True,
            }
        else:
            upstream = config.resolve_upstream(upstream_id)
        if upstream is None:
            raise HTTPException(status_code=400, detail={"error": "请先配置可用的上游 API"})
        self.upstream = upstream
        self.base_url = _clean_url(str(upstream.get("base_url") or ""))
        self.session = requests.Session(
            **proxy_settings.build_session_kwargs(
                impersonate="edge101",
                verify=True,
            ),
        )
        self.session.headers.update({
            "Authorization": f"Bearer {upstream.get('api_key')}",
            "Accept": "application/json",
            "User-Agent": "Prysmilo-upstream/1.0",
        })
        httpx_kwargs: dict[str, Any] = {
            "timeout": httpx.Timeout(120.0),
            "headers": {
                "Authorization": f"Bearer {upstream.get('api_key')}",
                "Accept": "application/json",
                "User-Agent": "Prysmilo-upstream/1.0",
            },
        }
        proxy = config.get_proxy_settings()
        if proxy:
            httpx_kwargs["proxy"] = proxy
        self.http = httpx.Client(**httpx_kwargs)

    def _url(self, path: str) -> str:
        return f"{self.base_url}/{path.lstrip('/')}"

    @staticmethod
    def _response_error(response) -> HTTPException:
        message: Any
        content_type = str(response.headers.get("content-type") or "").lower()
        if "application/json" in content_type:
            try:
                message = response.json()
            except Exception:
                message = response.text
        else:
            message = response.text
        if isinstance(message, dict):
            detail = message
        else:
            detail = {"error": str(message or f"HTTP {response.status_code}")}
        return HTTPException(status_code=response.status_code, detail=detail)

    @staticmethod
    def _httpx_response_error(response: httpx.Response) -> HTTPException:
        message: Any
        content_type = str(response.headers.get("content-type") or "").lower()
        if "application/json" in content_type:
            try:
                message = response.json()
            except Exception:
                message = response.text
        else:
            message = response.text
        detail = message if isinstance(message, dict) else {"error": str(message or f"HTTP {response.status_code}")}
        return HTTPException(status_code=response.status_code, detail=detail)

    def _request(
        self,
        method: str,
        path: str,
        *,
        json: Any = None,
        data: Any = None,
        multipart: CurlMime | None = None,
        timeout: int = 120,
        stream: bool = False,
    ):
        try:
            response = self.session.request(
                method,
                self._url(path),
                json=_strip_none(json) if json is not None else None,
                data=data,
                multipart=multipart,
                timeout=timeout,
                stream=stream,
            )
        except Exception as exc:
            if _is_timeout_error(exc):
                raise _timeout_exception(exc) from exc
            raise
        if response.status_code >= 400:
            raise self._response_error(response)
        return response

    def _to_streaming_response(self, response) -> StreamingResponse:
        content_type = str(response.headers.get("content-type") or "application/octet-stream")

        def iterator() -> Iterator[bytes]:
            try:
                for chunk in response.iter_content(chunk_size=8192):
                    if chunk:
                        yield chunk
            finally:
                response.close()

        return StreamingResponse(iterator(), status_code=response.status_code, media_type=content_type)

    def proxy_json(
        self,
        method: str,
        path: str,
        *,
        json: Any = None,
        data: Any = None,
        multipart: CurlMime | None = None,
        timeout: int = 120,
    ) -> dict[str, Any]:
        if multipart is None:
            try:
                response = self.http.request(
                    method,
                    self._url(path),
                    json=_strip_none(json) if json is not None else None,
                    data=data,
                    timeout=timeout,
                )
            except httpx.HTTPError as exc:
                if _is_timeout_error(exc):
                    raise _timeout_exception(exc) from exc
                try:
                    response = self._request(method, path, json=json, data=data, timeout=timeout)
                except HTTPException:
                    raise
                except Exception as fallback_exc:
                    message = str(fallback_exc) or str(exc) or fallback_exc.__class__.__name__
                    raise HTTPException(status_code=502, detail={"error": message}) from fallback_exc
            if response.status_code >= 400:
                if isinstance(response, httpx.Response):
                    raise self._httpx_response_error(response)
                raise self._response_error(response)
            try:
                payload = response.json()
            except Exception as exc:
                raise HTTPException(status_code=502, detail={"error": f"invalid upstream JSON: {exc}"}) from exc
        else:
            response = self._request(method, path, json=json, data=data, multipart=multipart, timeout=timeout)
            try:
                payload = response.json()
            except Exception as exc:
                raise HTTPException(status_code=502, detail={"error": f"invalid upstream JSON: {exc}"}) from exc
        return payload if isinstance(payload, dict) else {"data": payload}

    def proxy_response(
        self,
        method: str,
        path: str,
        *,
        json: Any = None,
        data: Any = None,
        multipart: CurlMime | None = None,
        timeout: int = 120,
    ) -> Response:
        response = self._request(method, path, json=json, data=data, multipart=multipart, timeout=timeout, stream=True)
        return self._to_streaming_response(response)

    @staticmethod
    def _format_image_response(
        payload: dict[str, Any],
        *,
        prompt: str,
        response_format: str,
        base_url: str | None = None,
    ) -> dict[str, Any]:
        data = payload.get("data")
        if not isinstance(data, list):
            return payload
        normalized_data = []
        for item in data:
            if not isinstance(item, dict):
                continue
            normalized = dict(item)
            url = str(normalized.get("url") or "")
            if not normalized.get("b64_json") and url.startswith("data:image/") and ";base64," in url:
                normalized["b64_json"] = url.split(",", 1)[1]
            normalized_data.append(normalized)
        created = int(payload.get("created") or 0) or None
        formatted = _format_image_result(normalized_data, prompt, response_format, base_url, created)
        if not formatted.get("data"):
            return payload
        for key, value in payload.items():
            formatted.setdefault(key, value)
        return formatted

    def list_models(self) -> dict[str, Any]:
        return self.proxy_json("GET", "/models", timeout=60)

    def generate_images(self, payload: dict[str, Any]) -> dict[str, Any] | Response:
        base_url = str(payload.get("base_url") or "") or None
        payload = _normalize_image_payload(payload, self.upstream)
        if payload.get("stream"):
            return self.proxy_response("POST", "/images/generations", json=payload, timeout=IMAGE_GENERATION_TIMEOUT_SECONDS)
        result = self.proxy_json("POST", "/images/generations", json=payload, timeout=IMAGE_GENERATION_TIMEOUT_SECONDS)
        return self._format_image_response(
            result,
            prompt=str(payload.get("prompt") or ""),
            response_format=str(payload.get("response_format") or "b64_json"),
            base_url=base_url,
        )

    def edit_images(
        self,
        data: dict[str, Any],
        files: list[tuple[str, tuple[str, bytes, str]]],
        *,
        base_url: str | None = None,
    ) -> dict[str, Any] | Response:
        data = _normalize_image_payload(data, self.upstream)
        multipart = CurlMime.from_list([
            *[
                {"name": str(key), "data": str(value).encode()}
                for key, value in data.items()
                if value is not None
            ],
            *[
                {
                    "name": field_name,
                    "filename": filename,
                    "content_type": content_type,
                    "data": file_data,
                }
                for field_name, (filename, file_data, content_type) in files
            ],
        ])
        if str(data.get("stream") or "").lower() == "true":
            return self.proxy_response("POST", "/images/edits", multipart=multipart, timeout=IMAGE_EDIT_TIMEOUT_SECONDS)
        result = self.proxy_json("POST", "/images/edits", multipart=multipart, timeout=IMAGE_EDIT_TIMEOUT_SECONDS)
        return self._format_image_response(
            result,
            prompt=str(data.get("prompt") or ""),
            response_format=str(data.get("response_format") or "b64_json"),
            base_url=base_url,
        )

    def chat_completions(self, payload: dict[str, Any]) -> dict[str, Any] | Response:
        payload = {key: value for key, value in payload.items() if key != "upstream_id"}
        if not str(payload.get("model") or "").strip() and self.upstream.get("default_text_model"):
            payload["model"] = str(self.upstream.get("default_text_model"))
        if payload.get("stream"):
            return self.proxy_response("POST", "/chat/completions", json=payload, timeout=180)
        return self.proxy_json("POST", "/chat/completions", json=payload, timeout=180)

    def responses(self, payload: dict[str, Any]) -> dict[str, Any] | Response:
        payload = {key: value for key, value in payload.items() if key != "upstream_id"}
        if not str(payload.get("model") or "").strip() and self.upstream.get("default_text_model"):
            payload["model"] = str(self.upstream.get("default_text_model"))
        if payload.get("stream"):
            return self.proxy_response("POST", "/responses", json=payload, timeout=180)
        return self.proxy_json("POST", "/responses", json=payload, timeout=180)


def get_upstream_client(
    upstream_id: str | None = None,
    *,
    base_url: str | None = None,
    api_key: str | None = None,
) -> UpstreamOpenAIClient:
    return UpstreamOpenAIClient(upstream_id, base_url=base_url, api_key=api_key)
