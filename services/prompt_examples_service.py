from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
import hashlib
import json
import mimetypes
from pathlib import Path
import shutil
import time
from threading import RLock, Thread
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import zipfile

import httpx
import requests as py_requests
from curl_cffi import requests as curl_requests
from fastapi import HTTPException

from services.config import BASE_DIR, config
from services.proxy_service import proxy_settings

PROMPT_FRAME_ITEMS_URL = "https://prompts.marshu.dpdns.org/api/items"
CACHE_TTL_SECONDS = 24 * 60 * 60
IMAGE_DOWNLOAD_TIMEOUT_SECONDS = 30.0
MAX_IMAGE_BYTES = 20 * 1024 * 1024
IMAGE_CACHE_CONCURRENCY = 4
SNAPSHOT_SCHEMA_VERSION = 1
PROMPT_EXAMPLE_IMAGES_ARCHIVES = (
    {"name": "prompt-example-images-1.1.8-part01.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part01.zip", "sha256": "857ef0e79d0c20368fe4d46566182a0ef8ed758a3f9fcd10cabe52be9b652713", "size": 20847013},
    {"name": "prompt-example-images-1.1.8-part02.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part02.zip", "sha256": "b7e34343ff1be98db12092c189b6578110e14f76a9c20abca6d39c1911ec7a33", "size": 20815232},
    {"name": "prompt-example-images-1.1.8-part03.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part03.zip", "sha256": "b51e914b730b073e4f9af791786113cab0812815c1b11019bac28ae22251fe3b", "size": 20759169},
    {"name": "prompt-example-images-1.1.8-part04.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part04.zip", "sha256": "2092cefef7ad52303d4ef4a8ca0fe696be68a9a4821cadb5cbde88ad8e9c2427", "size": 20858111},
    {"name": "prompt-example-images-1.1.8-part05.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part05.zip", "sha256": "cc41d24430a877dba079826e708713f82b5d581bb0f85a8db380d4bc290824f8", "size": 20821346},
    {"name": "prompt-example-images-1.1.8-part06.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part06.zip", "sha256": "af4b7fc2ea9a4056be127291b2dc3245d784b35dcca3d94d04249e129091ba9c", "size": 20618982},
    {"name": "prompt-example-images-1.1.8-part07.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part07.zip", "sha256": "e20b115df2c113f98a9f60b4e98367ae36e368e5ca3677084389ace12196c5da", "size": 20772055},
    {"name": "prompt-example-images-1.1.8-part08.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part08.zip", "sha256": "1d0468e17593c52248df221e5af63111672daddc458e7afa6960a08e4cc79044", "size": 20703746},
    {"name": "prompt-example-images-1.1.8-part09.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part09.zip", "sha256": "5abfc8d716313a1c6d9c406a469ee385e7078913ad082e4a5605be3bf7e03244", "size": 20491528},
    {"name": "prompt-example-images-1.1.8-part10.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part10.zip", "sha256": "88c76c979798350e0152fb97d06514a212909e4201e206bfd8000f6175c0bbe1", "size": 20649125},
    {"name": "prompt-example-images-1.1.8-part11.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part11.zip", "sha256": "e942cf091be5668f60bda9895ebfc309b2dc5526b297c7d9dbdd616575011b85", "size": 20594164},
    {"name": "prompt-example-images-1.1.8-part12.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part12.zip", "sha256": "7d6e851736ea13ed2dc25b0c21a934922706b40a87e7a4d326b74456d6ba8635", "size": 20852909},
    {"name": "prompt-example-images-1.1.8-part13.zip", "url": "https://github.com/fangda-max/Prysmilo/releases/download/v1.1.8/prompt-example-images-1.1.8-part13.zip", "sha256": "fe482af6191a0341535347e58c56f8d5ca366cf26c3cccca24e0995f4381a5ea", "size": 14462550},
)
MAX_IMAGE_ARCHIVE_BYTES = 64 * 1024 * 1024
MAX_IMAGE_ARCHIVE_UNPACKED_BYTES = 1024 * 1024 * 1024
IMAGE_ARCHIVE_DOWNLOAD_TIMEOUT_SECONDS = 300.0

PROMPT_DATA_DIR = BASE_DIR / "promptData"
PROMPT_EXAMPLES_CACHE_FILE = PROMPT_DATA_DIR / "prompt_examples_cache.json"
PROMPT_EXAMPLE_IMAGES_DIR = PROMPT_DATA_DIR / "prompt_example_images"
PROMPT_EXAMPLE_IMAGE_CACHE_DIR = PROMPT_EXAMPLE_IMAGES_DIR
PROMPT_EXAMPLE_IMAGE_INDEX_FILE = PROMPT_EXAMPLE_IMAGES_DIR / "index.json"


def _clean(value: object) -> str:
    return str(value or "").strip()


def _now() -> float:
    return time.time()


def _clean_tags(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for item in value:
        text = _clean(item)
        key = text.lower()
        if not text or key in seen:
            continue
        seen.add(key)
        result.append(text)
        if len(result) >= 24:
            break
    return result


def _example_id(post_number: int, image_index: int, image_url: str) -> str:
    return hashlib.sha1(f"{post_number}:{image_index}:{image_url}".encode("utf-8")).hexdigest()[:16]


def _suffix_for_content_type(content_type: str) -> str:
    return {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(content_type, ".png")


def _content_type_for_suffix(path: Path) -> str:
    return {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }.get(path.suffix.lower(), "image/png")


def _read_json_object(path: Path) -> dict[str, object]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    return payload if isinstance(payload, dict) else {}


def _atomic_write_json(path: Path, payload: dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f"{path.suffix}.tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def _normalize_item(raw: object) -> dict[str, object] | None:
    if not isinstance(raw, dict):
        return None
    try:
        post_number = int(raw.get("post_number"))
    except (TypeError, ValueError):
        return None
    try:
        image_index = int(raw.get("image_index") or 1)
    except (TypeError, ValueError):
        image_index = 1
    username = _clean(raw.get("username"))
    image_url = _clean(raw.get("image_url"))
    prompt = _clean(raw.get("prompt"))
    if not post_number or not username or not image_url or not prompt or prompt == "未提供":
        return None
    tags = _clean_tags(raw.get("original_tags")) + _clean_tags(raw.get("user_tags")) + _clean_tags(raw.get("tags"))
    deduped_tags = list(dict.fromkeys(tags))
    title = _clean(raw.get("title")) or f"第{post_number}层-图{image_index}"
    example_id = _clean(raw.get("id")) or _example_id(post_number, image_index, image_url)
    local_image_url = f"/api/prompt-examples/image/{example_id}?source=local"
    return {
        "id": example_id,
        "title": title,
        "prompt": prompt,
        "image_url": image_url,
        "thumb_url": _clean(raw.get("thumb_url")) or image_url,
        "cached_image_url": local_image_url,
        "cached_thumb_url": local_image_url,
        "local_image_url": "",
        "image_cached": False,
        "username": username,
        "post_number": post_number,
        "post_url": _clean(raw.get("post_url")),
        "image_index": max(1, image_index),
        "tags": deduped_tags[:24],
    }


@dataclass
class _PromptExampleCache:
    items: list[dict[str, object]]
    fetched_at: float
    source: str


class PromptExamplesService:
    def __init__(self) -> None:
        self._lock = RLock()
        self._cache: _PromptExampleCache | None = None
        self._image_index: dict[str, dict[str, object]] = {}
        self._image_index_loaded = False
        self._image_cache_running = False
        self._image_cache_started_at: float | None = None
        self._image_cache_finished_at: float | None = None
        self._image_cache_last_error: str | None = None
        self._archive_sync_running = False
        self._archive_sync_status = "idle"
        self._archive_sync_started_at: float | None = None
        self._archive_sync_finished_at: float | None = None
        self._archive_sync_last_error: str | None = None
        self._archive_sync_downloaded_bytes = 0
        self._archive_sync_total_bytes: int | None = None
        self._archive_sync_current_part = 0
        self._archive_sync_total_parts = len(PROMPT_EXAMPLE_IMAGES_ARCHIVES)
        self._archive_sync_current_archive = ""

    def _http_client(self, *, timeout: float) -> httpx.Client:
        kwargs: dict[str, Any] = {
            "timeout": timeout,
            "headers": {
                "Accept": "application/json,image/*,*/*",
                "User-Agent": "Prysmilo prompt examples/1.0",
            },
            "follow_redirects": True,
        }
        proxy = config.get_proxy_settings()
        if proxy:
            kwargs["proxy"] = proxy
        return httpx.Client(**kwargs)

    def _fetch_items(self) -> list[dict[str, object]]:
        with self._http_client(timeout=30.0) as client:
            response = client.get(PROMPT_FRAME_ITEMS_URL)
            response.raise_for_status()
            payload = response.json()
        raw_items: object = []
        if isinstance(payload, dict):
            raw_items = payload.get("items") if isinstance(payload.get("items"), list) else payload.get("data")
        elif isinstance(payload, list):
            raw_items = payload
        items = self._normalize_items(raw_items)
        if not items:
            raise RuntimeError("PromptFrame returned no valid examples")
        return items

    @staticmethod
    def _normalize_items(raw_items: object) -> list[dict[str, object]]:
        items = [
            normalized
            for raw in (raw_items if isinstance(raw_items, list) else [])
            if (normalized := _normalize_item(raw)) is not None
        ]
        seen: set[str] = set()
        result: list[dict[str, object]] = []
        for item in items:
            item_id = str(item.get("id") or "")
            if not item_id or item_id in seen:
                continue
            seen.add(item_id)
            result.append(item)
        return result

    def _load_disk_snapshot(self) -> _PromptExampleCache | None:
        payload = _read_json_object(PROMPT_EXAMPLES_CACHE_FILE)
        if not payload or int(payload.get("schema_version") or 0) != SNAPSHOT_SCHEMA_VERSION:
            return None
        items = self._normalize_items(payload.get("items"))
        if not items:
            return None
        try:
            cached_at = float(payload.get("cached_at") or 0)
        except (TypeError, ValueError):
            cached_at = 0
        return _PromptExampleCache(items=items, fetched_at=cached_at or _now(), source="disk")

    def _save_disk_snapshot(self, items: list[dict[str, object]], fetched_at: float) -> None:
        _atomic_write_json(
            PROMPT_EXAMPLES_CACHE_FILE,
            {
                "schema_version": SNAPSHOT_SCHEMA_VERSION,
                "source_url": PROMPT_FRAME_ITEMS_URL,
                "cached_at": int(fetched_at),
                "items": items,
            },
        )

    def _load_image_index_locked(self) -> dict[str, dict[str, object]]:
        if self._image_index_loaded:
            return self._image_index
        payload = _read_json_object(PROMPT_EXAMPLE_IMAGE_INDEX_FILE)
        raw_items = payload.get("items") if isinstance(payload.get("items"), dict) else {}
        index: dict[str, dict[str, object]] = {}
        if isinstance(raw_items, dict):
            for key, value in raw_items.items():
                if isinstance(value, dict):
                    index[str(key)] = dict(value)
        self._image_index = index
        self._image_index_loaded = True
        return self._image_index

    def _save_image_index_locked(self) -> None:
        _atomic_write_json(
            PROMPT_EXAMPLE_IMAGE_INDEX_FILE,
            {
                "schema_version": SNAPSHOT_SCHEMA_VERSION,
                "updated_at": int(_now()),
                "items": self._image_index,
            },
        )

    def _local_image_path_for_item_locked(self, item: dict[str, object]) -> Path | None:
        index = self._load_image_index_locked()
        entry = index.get(str(item.get("id") or ""))
        if not entry:
            return None
        filename = _clean(entry.get("filename"))
        if not filename:
            return None
        path = (PROMPT_EXAMPLE_IMAGES_DIR / filename).resolve()
        try:
            path.relative_to(PROMPT_EXAMPLE_IMAGES_DIR.resolve())
        except ValueError:
            return None
        return path if path.is_file() else None

    def _legacy_cached_image_for_item(self, item: dict[str, object]) -> Path | None:
        item_id = _clean(item.get("id"))
        stem = f"prompt-example-{item.get('post_number')}-{item.get('image_index')}-{item_id}"
        for suffix in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
            path = PROMPT_EXAMPLE_IMAGES_DIR / f"{stem}{suffix}"
            if path.is_file():
                return path
        return None

    def _with_local_urls(self, items: list[dict[str, object]]) -> list[dict[str, object]]:
        with self._lock:
            self._load_image_index_locked()
            result: list[dict[str, object]] = []
            for item in items:
                path = self._local_image_path_for_item_locked(item) or self._legacy_cached_image_for_item(item)
                local_image_url = f"/api/prompt-examples/image/{item.get('id')}?source=local"
                result.append(
                    {
                        **item,
                        "cached_image_url": local_image_url,
                        "cached_thumb_url": local_image_url,
                        "local_image_url": local_image_url if path else "",
                        "image_cached": bool(path),
                    }
                )
            return result

    def _cache_status_locked(self, total: int | None = None) -> dict[str, object]:
        index = self._load_image_index_locked()
        cached = 0
        failed = 0
        bytes_total = 0
        for entry in index.values():
            filename = _clean(entry.get("filename"))
            path = PROMPT_EXAMPLE_IMAGES_DIR / filename if filename else None
            if filename and path and path.is_file():
                cached += 1
                try:
                    bytes_total += path.stat().st_size
                except OSError:
                    pass
            if entry.get("last_error"):
                failed += 1
        return {
            "total": int(total if total is not None else 0),
            "cached": cached,
            "failed": failed,
            "running": self._image_cache_running,
            "bytes": bytes_total,
            "started_at": int(self._image_cache_started_at) if self._image_cache_started_at else None,
            "finished_at": int(self._image_cache_finished_at) if self._image_cache_finished_at else None,
            "last_error": self._image_cache_last_error,
        }

    def _build_response(
        self,
        cache: _PromptExampleCache,
        *,
        stale: bool,
        error: str = "",
    ) -> dict[str, object]:
        now = _now()
        items = self._with_local_urls(cache.items)
        with self._lock:
            status = self._cache_status_locked(total=len(items))
        return {
            "items": items,
            "stale": stale,
            "source": cache.source,
            "cached_at": int(cache.fetched_at),
            "cache_age_seconds": max(0, int(now - cache.fetched_at)),
            "image_cache": status,
            "archive_sync": self.archive_sync_status(),
            **({"error": error} if error else {}),
        }

    def list_examples(self, *, refresh: bool = False) -> dict[str, object]:
        now = _now()
        with self._lock:
            cached = self._cache
            if cached and not refresh:
                return self._build_response(cached, stale=False)
        disk_cache = self._load_disk_snapshot()
        if disk_cache:
            with self._lock:
                self._cache = disk_cache
            return self._build_response(disk_cache, stale=False)
        raise HTTPException(
            status_code=503,
            detail={"error": f"Local prompt examples cache was not found: {PROMPT_EXAMPLES_CACHE_FILE}"},
        )

    def refresh_from_remote(self) -> dict[str, object]:
        now = _now()
        items = self._fetch_items()
        cache = _PromptExampleCache(items=items, fetched_at=now, source="network")
        with self._lock:
            self._cache = cache
        self._save_disk_snapshot(items, now)
        self.start_image_precache(items)
        return self._build_response(cache, stale=False)

    def get_example(self, example_id: str) -> dict[str, object] | None:
        target_id = _clean(example_id)
        if not target_id:
            return None
        payload = self.list_examples()
        for item in payload.get("items") if isinstance(payload.get("items"), list) else []:
            if isinstance(item, dict) and item.get("id") == target_id:
                return item
        return None

    def _validate_image_payload(self, payload: bytes, content_type: str, content_length: str = "") -> tuple[bytes, str]:
        normalized_type = _clean(content_type).split(";", 1)[0].lower()
        if not normalized_type.startswith("image/"):
            raise HTTPException(status_code=415, detail={"error": "Remote resource is not an image"})
        if content_length and int(content_length) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail={"error": "Prompt example image exceeds 20MB"})
        if len(payload) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail={"error": "Prompt example image exceeds 20MB"})
        if not payload:
            raise HTTPException(status_code=502, detail={"error": "Prompt example image is empty"})
        return payload, normalized_type

    def _download_remote_image(self, image_url: str) -> tuple[bytes, str]:
        try:
            response = py_requests.get(
                image_url,
                headers={
                    "Accept": "image/*,*/*",
                    "User-Agent": "Mozilla/5.0 (Prysmilo prompt examples)",
                },
                timeout=IMAGE_DOWNLOAD_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            return self._validate_image_payload(
                bytes(response.content or b""),
                _clean(response.headers.get("content-type")),
                _clean(response.headers.get("content-length")),
            )
        except HTTPException:
            raise
        except Exception as requests_exc:
            first_error = requests_exc

        try:
            with self._http_client(timeout=IMAGE_DOWNLOAD_TIMEOUT_SECONDS) as client:
                response = client.get(image_url)
                response.raise_for_status()
                return self._validate_image_payload(
                    bytes(response.content or b""),
                    _clean(response.headers.get("content-type")),
                    _clean(response.headers.get("content-length")),
                )
        except HTTPException:
            raise
        except Exception as httpx_exc:
            second_error = httpx_exc

        try:
            request = Request(
                image_url,
                headers={
                    "Accept": "image/*,*/*",
                    "User-Agent": "Mozilla/5.0 (Prysmilo prompt examples)",
                },
            )
            with urlopen(request, timeout=IMAGE_DOWNLOAD_TIMEOUT_SECONDS) as response:
                payload = response.read(MAX_IMAGE_BYTES + 1)
                return self._validate_image_payload(
                    payload,
                    _clean(response.headers.get("content-type")),
                    _clean(response.headers.get("content-length")),
                )
        except HTTPException:
            raise
        except (HTTPError, URLError, OSError) as urllib_exc:
            third_error: object = urllib_exc
        except Exception as urllib_exc:
            third_error = urllib_exc

        session = None
        try:
            session = curl_requests.Session(
                **proxy_settings.build_session_kwargs(
                    impersonate="edge101",
                    verify=True,
                ),
            )
            response = session.get(
                image_url,
                headers={
                    "Accept": "image/*,*/*",
                    "User-Agent": "Mozilla/5.0 (Prysmilo prompt examples)",
                },
                timeout=IMAGE_DOWNLOAD_TIMEOUT_SECONDS,
            )
            if response.status_code >= 400:
                raise HTTPException(status_code=response.status_code, detail={"error": f"Remote image returned HTTP {response.status_code}"})
            return self._validate_image_payload(
                bytes(response.content or b""),
                _clean(response.headers.get("content-type")),
                _clean(response.headers.get("content-length")),
            )
        except HTTPException:
            raise
        except Exception as curl_exc:
            raise HTTPException(
                status_code=502,
                detail={"error": f"Failed to download prompt example image: {curl_exc or third_error or second_error or first_error}"},
            ) from curl_exc
        finally:
            if session is not None:
                try:
                    session.close()
                except Exception:
                    pass

    def _save_image_cache_entry(self, item: dict[str, object], payload: bytes, content_type: str) -> Path:
        item_id = _clean(item.get("id"))
        if not item_id:
            raise HTTPException(status_code=404, detail={"error": "Prompt example ID is missing"})
        image_url = _clean(item.get("image_url"))
        suffix = _suffix_for_content_type(content_type)
        filename = f"{item_id}{suffix}"
        target = PROMPT_EXAMPLE_IMAGES_DIR / filename
        PROMPT_EXAMPLE_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(f"{target.suffix}.tmp")
        tmp.write_bytes(payload)
        tmp.replace(target)
        with self._lock:
            index = self._load_image_index_locked()
            previous = index.get(item_id) or {}
            previous_filename = _clean(previous.get("filename"))
            if previous_filename and previous_filename != filename:
                try:
                    (PROMPT_EXAMPLE_IMAGES_DIR / previous_filename).unlink()
                except OSError:
                    pass
            index[item_id] = {
                "image_url": image_url,
                "filename": filename,
                "content_type": content_type,
                "size": len(payload),
                "cached_at": int(_now()),
                "last_error": "",
            }
            self._save_image_index_locked()
        return target

    def _adopt_legacy_cache_entry(self, item: dict[str, object], path: Path) -> Path:
        item_id = _clean(item.get("id"))
        if not item_id:
            return path
        content_type = mimetypes.guess_type(path.name)[0] or _content_type_for_suffix(path)
        with self._lock:
            index = self._load_image_index_locked()
            index[item_id] = {
                "image_url": _clean(item.get("image_url")),
                "filename": path.name,
                "content_type": content_type,
                "size": path.stat().st_size if path.is_file() else 0,
                "cached_at": int(_now()),
                "last_error": "",
            }
            self._save_image_index_locked()
        return path

    def _mark_image_cache_error(self, item: dict[str, object], error: str) -> None:
        item_id = _clean(item.get("id"))
        if not item_id:
            return
        with self._lock:
            index = self._load_image_index_locked()
            entry = dict(index.get(item_id) or {})
            entry["image_url"] = _clean(item.get("image_url"))
            entry["last_error"] = error
            entry["last_error_at"] = int(_now())
            index[item_id] = entry
            self._save_image_index_locked()

    def _ensure_image_cached(self, item: dict[str, object], *, force: bool = False) -> Path | None:
        item_id = _clean(item.get("id"))
        image_url = _clean(item.get("image_url"))
        if not item_id or not image_url:
            return None
        with self._lock:
            path = self._local_image_path_for_item_locked(item)
            entry = self._load_image_index_locked().get(item_id) or {}
            if path and not force and _clean(entry.get("image_url")) == image_url:
                return path
            legacy_path = self._legacy_cached_image_for_item(item)
            if legacy_path and not force:
                return self._adopt_legacy_cache_entry(item, legacy_path)
        payload, content_type = self._download_remote_image(image_url)
        return self._save_image_cache_entry(item, payload, content_type)

    def start_image_precache(self, items: list[dict[str, object]] | None = None) -> dict[str, object]:
        if items is None:
            payload = self.list_examples()
            items = [item for item in payload.get("items") if isinstance(item, dict)] if isinstance(payload.get("items"), list) else []
        with self._lock:
            if self._image_cache_running:
                return self._cache_status_locked(total=len(items))
            self._image_cache_running = True
            self._image_cache_started_at = _now()
            self._image_cache_finished_at = None
            self._image_cache_last_error = None
            status = self._cache_status_locked(total=len(items))
        thread = Thread(target=self._precache_images_worker, args=(list(items),), name="prompt-example-image-cache", daemon=True)
        thread.start()
        return status

    def _precache_images_worker(self, items: list[dict[str, object]]) -> None:
        try:
            pending: list[dict[str, object]] = []
            with self._lock:
                self._load_image_index_locked()
                for item in items:
                    item_id = _clean(item.get("id"))
                    entry = self._image_index.get(item_id) or {}
                    path = self._local_image_path_for_item_locked(item) or self._legacy_cached_image_for_item(item)
                    if path and _clean(entry.get("image_url")) == _clean(item.get("image_url")):
                        continue
                    pending.append(item)
            with ThreadPoolExecutor(max_workers=IMAGE_CACHE_CONCURRENCY) as executor:
                futures = {executor.submit(self._ensure_image_cached, item): item for item in pending}
                for future in as_completed(futures):
                    item = futures[future]
                    try:
                        future.result()
                    except Exception as exc:
                        detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
                        self._mark_image_cache_error(item, str(detail))
        except Exception as exc:
            with self._lock:
                self._image_cache_last_error = str(exc) or exc.__class__.__name__
        finally:
            with self._lock:
                self._image_cache_running = False
                self._image_cache_finished_at = _now()
                self._save_image_index_locked()

    def cache_status(self) -> dict[str, object]:
        total = 0
        with self._lock:
            if self._cache:
                total = len(self._cache.items)
        if total == 0:
            disk_cache = self._load_disk_snapshot()
            if disk_cache:
                total = len(disk_cache.items)
        with self._lock:
            return self._cache_status_locked(total=total)

    def archive_sync_status(self) -> dict[str, object]:
        with self._lock:
            return {
                "running": self._archive_sync_running,
                "status": self._archive_sync_status,
                "downloaded_bytes": self._archive_sync_downloaded_bytes,
                "total_bytes": self._archive_sync_total_bytes,
                "current_part": self._archive_sync_current_part,
                "total_parts": self._archive_sync_total_parts,
                "current_archive": self._archive_sync_current_archive,
                "started_at": int(self._archive_sync_started_at) if self._archive_sync_started_at else None,
                "finished_at": int(self._archive_sync_finished_at) if self._archive_sync_finished_at else None,
                "last_error": self._archive_sync_last_error,
                "archives": PROMPT_EXAMPLE_IMAGES_ARCHIVES,
            }

    def start_archive_sync(self, *, archive_url: str = "", sha256: str = "") -> dict[str, object]:
        with self._lock:
            if self._archive_sync_running:
                return self.archive_sync_status()
            self._archive_sync_running = True
            self._archive_sync_status = "queued"
            self._archive_sync_started_at = _now()
            self._archive_sync_finished_at = None
            self._archive_sync_last_error = None
            self._archive_sync_downloaded_bytes = 0
            self._archive_sync_total_bytes = sum(int(item.get("size") or 0) for item in PROMPT_EXAMPLE_IMAGES_ARCHIVES)
            self._archive_sync_current_part = 0
            self._archive_sync_total_parts = len(PROMPT_EXAMPLE_IMAGES_ARCHIVES)
            self._archive_sync_current_archive = ""
            status = self.archive_sync_status()
        thread = Thread(
            target=self._archive_sync_worker,
            args=(archive_url, sha256),
            name="prompt-example-archive-sync",
            daemon=True,
        )
        thread.start()
        return status

    def _set_archive_sync_state(self, status: str, **updates: object) -> None:
        with self._lock:
            self._archive_sync_status = status
            if "downloaded_bytes" in updates:
                self._archive_sync_downloaded_bytes = int(updates["downloaded_bytes"] or 0)
            if "total_bytes" in updates:
                total = updates["total_bytes"]
                self._archive_sync_total_bytes = int(total) if total is not None else None
            if "last_error" in updates:
                self._archive_sync_last_error = _clean(updates["last_error"])
            if "current_part" in updates:
                self._archive_sync_current_part = int(updates["current_part"] or 0)
            if "total_parts" in updates:
                self._archive_sync_total_parts = int(updates["total_parts"] or 0)
            if "current_archive" in updates:
                self._archive_sync_current_archive = _clean(updates["current_archive"])

    def _download_archive(
        self,
        archive_url: str,
        expected_sha256: str,
        archive_name: str,
        *,
        completed_bytes: int = 0,
    ) -> Path:
        download_dir = PROMPT_DATA_DIR / ".downloads"
        download_dir.mkdir(parents=True, exist_ok=True)
        safe_name = Path(archive_name).name or "prompt-example-images.zip"
        target = download_dir / safe_name
        tmp = target.with_suffix(".zip.tmp")
        if tmp.exists():
            tmp.unlink()
        hasher = hashlib.sha256()
        downloaded = 0
        with self._http_client(timeout=IMAGE_ARCHIVE_DOWNLOAD_TIMEOUT_SECONDS) as client:
            with client.stream("GET", archive_url) as response:
                response.raise_for_status()
                content_length = _clean(response.headers.get("content-length"))
                total = int(content_length) if content_length.isdigit() else None
                if total and total > MAX_IMAGE_ARCHIVE_BYTES:
                    raise RuntimeError("Prompt example image archive part exceeds the 64MB limit")
                with tmp.open("wb") as output:
                    for chunk in response.iter_bytes(chunk_size=1024 * 1024):
                        if not chunk:
                            continue
                        downloaded += len(chunk)
                        if downloaded > MAX_IMAGE_ARCHIVE_BYTES:
                            raise RuntimeError("Prompt example image archive part exceeds the 64MB limit")
                        output.write(chunk)
                        hasher.update(chunk)
                        self._set_archive_sync_state("downloading", downloaded_bytes=completed_bytes + downloaded)
        digest = hasher.hexdigest()
        if expected_sha256 and digest.lower() != expected_sha256.lower():
            try:
                tmp.unlink()
            except OSError:
                pass
            raise RuntimeError(f"Prompt example image archive checksum mismatch: {digest}")
        tmp.replace(target)
        return target

    def _safe_archive_target(self, root: Path, member_name: str) -> Path:
        clean_name = member_name.replace("\\", "/").lstrip("/")
        parts = [part for part in clean_name.split("/") if part and part != "."]
        if parts and parts[0] == PROMPT_EXAMPLE_IMAGES_DIR.name:
            parts = parts[1:]
        if not parts or any(part == ".." for part in parts):
            raise RuntimeError(f"Unsafe archive member path: {member_name}")
        target = (root / Path(*parts)).resolve()
        try:
            target.relative_to(root.resolve())
        except ValueError as exc:
            raise RuntimeError(f"Unsafe archive member path: {member_name}") from exc
        return target

    def _extract_archive(self, archive_path: Path) -> int:
        extract_dir = PROMPT_DATA_DIR / ".prompt_example_images_extract"
        if extract_dir.exists():
            shutil.rmtree(extract_dir)
        extract_dir.mkdir(parents=True, exist_ok=True)
        extracted = 0
        unpacked_bytes = 0
        try:
            with zipfile.ZipFile(archive_path) as archive:
                for member in archive.infolist():
                    if member.is_dir():
                        continue
                    unpacked_bytes += int(member.file_size or 0)
                    if unpacked_bytes > MAX_IMAGE_ARCHIVE_UNPACKED_BYTES:
                        raise RuntimeError("Prompt example image archive expands beyond the 1GB limit")
                    target = self._safe_archive_target(extract_dir, member.filename)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with archive.open(member) as source, target.open("wb") as output:
                        shutil.copyfileobj(source, output)
                    extracted += 1
            PROMPT_EXAMPLE_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
            for path in sorted(extract_dir.rglob("*")):
                if not path.is_file():
                    continue
                relative = path.relative_to(extract_dir)
                target = PROMPT_EXAMPLE_IMAGES_DIR / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(path), str(target))
            with self._lock:
                self._image_index_loaded = False
                self._image_index = {}
            return extracted
        finally:
            if extract_dir.exists():
                shutil.rmtree(extract_dir, ignore_errors=True)

    def _archive_sync_worker(self, archive_url: str, expected_sha256: str) -> None:
        try:
            archives = (
                ({"name": Path(archive_url).name or "prompt-example-images.zip", "url": archive_url, "sha256": expected_sha256, "size": 0},)
                if archive_url
                else PROMPT_EXAMPLE_IMAGES_ARCHIVES
            )
            total_bytes = sum(int(item.get("size") or 0) for item in archives) or None
            self._set_archive_sync_state(
                "downloading",
                total_bytes=total_bytes,
                total_parts=len(archives),
                current_part=0,
                current_archive="",
            )
            extracted = 0
            completed_bytes = 0
            for index, archive in enumerate(archives, start=1):
                archive_name = _clean(archive.get("name")) or f"prompt-example-images-part{index:02d}.zip"
                self._set_archive_sync_state(
                    "downloading",
                    current_part=index,
                    current_archive=archive_name,
                )
                archive_path = self._download_archive(
                    _clean(archive.get("url")),
                    _clean(archive.get("sha256")),
                    archive_name,
                    completed_bytes=completed_bytes,
                )
                completed_bytes += archive_path.stat().st_size
                self._set_archive_sync_state("extracting", downloaded_bytes=completed_bytes)
                extracted += self._extract_archive(archive_path)
            with self._lock:
                self._archive_sync_running = False
                self._archive_sync_status = "success"
                self._archive_sync_finished_at = _now()
                self._archive_sync_last_error = None
                self._archive_sync_current_archive = ""
            self._set_archive_sync_state("success", last_error="", downloaded_bytes=completed_bytes)
            if extracted <= 0:
                self._set_archive_sync_state("success", last_error="Archive did not contain any files")
        except Exception as exc:
            with self._lock:
                self._archive_sync_running = False
                self._archive_sync_status = "error"
                self._archive_sync_finished_at = _now()
                self._archive_sync_last_error = str(exc) or exc.__class__.__name__

    def get_local_image(self, example_id: str) -> tuple[bytes, str, str]:
        item = self.get_example(example_id)
        if item is None:
            raise HTTPException(status_code=404, detail={"error": "Prompt example was not found"})
        with self._lock:
            path = self._local_image_path_for_item_locked(item)
            if path is None:
                legacy_path = self._legacy_cached_image_for_item(item)
                if legacy_path is not None:
                    path = self._adopt_legacy_cache_entry(item, legacy_path)
        if path is None:
            raise HTTPException(status_code=404, detail={"error": "Prompt example image is not cached locally yet"})
        return path.read_bytes(), _content_type_for_suffix(path), path.name

    def download_image(self, example_id: str, *, source: str = "auto") -> tuple[bytes, str, str]:
        item = self.get_example(example_id)
        if item is None:
            raise HTTPException(status_code=404, detail={"error": "Prompt example was not found"})
        if source == "local":
            return self.get_local_image(example_id)
        if source not in {"auto", "remote"}:
            raise HTTPException(status_code=400, detail={"error": "Unsupported prompt example image source"})
        image_url = _clean(item.get("image_url"))
        if not image_url:
            raise HTTPException(status_code=404, detail={"error": "Prompt example remote image URL is missing"})
        try:
            payload, content_type = self._download_remote_image(image_url)
            self._save_image_cache_entry(item, payload, content_type)
            suffix = _suffix_for_content_type(content_type)
            filename = f"prompt-example-{item.get('post_number')}-{item.get('image_index')}{suffix}"
            return payload, content_type, filename
        except Exception:
            if source == "remote":
                raise
            return self.get_local_image(example_id)

    def cached_image_path(self, example_id: str) -> tuple[Path, str, str]:
        item = self.get_example(example_id)
        if item is None:
            raise HTTPException(status_code=404, detail={"error": "Prompt example was not found"})
        with self._lock:
            path = self._local_image_path_for_item_locked(item)
            if path is None:
                legacy_path = self._legacy_cached_image_for_item(item)
                if legacy_path is not None:
                    path = self._adopt_legacy_cache_entry(item, legacy_path)
        if path is None:
            path = self._ensure_image_cached(item)
        if path is None:
            raise HTTPException(status_code=502, detail={"error": "Prompt example image cache failed"})
        detected_type = mimetypes.guess_type(path.name)[0]
        return path, detected_type or _content_type_for_suffix(path), path.name


prompt_examples_service = PromptExamplesService()
