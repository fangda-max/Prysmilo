from __future__ import annotations

from datetime import datetime
import json
import os
import sys
from pathlib import Path
import time
import uuid

from services.storage.base import StorageBackend

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
CONFIG_FILE = BASE_DIR / "config.json"
VERSION_FILE = BASE_DIR / "VERSION"
BACKUP_STATE_FILE = DATA_DIR / "backup_state.json"

DEFAULT_BACKUP_INCLUDE = {
    "config": True,
    "logs": True,
    "image_tasks": True,
    "auth_keys_snapshot": True,
    "images": False,
}


def _normalize_bool(value: object, default: bool = False) -> bool:
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {"1", "true", "yes", "on"}:
            return True
        if lowered in {"0", "false", "no", "off"}:
            return False
    if value is None:
        return default
    return bool(value)


def _normalize_positive_int(value: object, default: int, minimum: int = 0) -> int:
    try:
        normalized = int(value)
    except (TypeError, ValueError):
        normalized = default
    return max(minimum, normalized)


def _normalize_backup_include(value: object) -> dict[str, bool]:
    source = value if isinstance(value, dict) else {}
    normalized = dict(DEFAULT_BACKUP_INCLUDE)
    for key in normalized:
        normalized[key] = _normalize_bool(source.get(key), normalized[key])
    return normalized


def _normalize_backup_settings(value: object) -> dict[str, object]:
    source = value if isinstance(value, dict) else {}
    return {
        "enabled": _normalize_bool(source.get("enabled"), False),
        "provider": "cloudflare_r2",
        "account_id": str(source.get("account_id") or "").strip(),
        "access_key_id": str(source.get("access_key_id") or "").strip(),
        "secret_access_key": str(source.get("secret_access_key") or "").strip(),
        "bucket": str(source.get("bucket") or "").strip(),
        "prefix": str(source.get("prefix") or "backups").strip().strip("/") or "backups",
        "interval_minutes": _normalize_positive_int(source.get("interval_minutes"), 360, 1),
        "rotation_keep": _normalize_positive_int(source.get("rotation_keep"), 10, 0),
        "encrypt": _normalize_bool(source.get("encrypt"), False),
        "passphrase": str(source.get("passphrase") or "").strip(),
        "include": _normalize_backup_include(source.get("include")),
    }


def _normalize_backup_state(value: object) -> dict[str, object]:
    source = value if isinstance(value, dict) else {}
    return {
        "last_started_at": str(source.get("last_started_at") or "").strip() or None,
        "last_finished_at": str(source.get("last_finished_at") or "").strip() or None,
        "last_status": str(source.get("last_status") or "idle").strip() or "idle",
        "last_error": str(source.get("last_error") or "").strip() or None,
        "last_object_key": str(source.get("last_object_key") or "").strip() or None,
    }


def _normalize_auth_key(value: object) -> str:
    return str(value or "").strip()


def _normalize_url(value: object) -> str:
    return str(value or "").strip().rstrip("/")


def _now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


def _mask_secret(value: object) -> str:
    text = _normalize_auth_key(value)
    if not text:
        return ""
    if len(text) <= 12:
        return f"{text[:3]}***{text[-2:]}"
    return f"{text[:7]}***{text[-4:]}"


def _normalize_upstream(raw: object, *, fallback_name: str = "默认上游") -> dict[str, object] | None:
    if not isinstance(raw, dict):
        return None
    base_url = _normalize_url(raw.get("base_url"))
    api_key = _normalize_auth_key(raw.get("api_key"))
    item_id = str(raw.get("id") or "").strip() or _new_id()
    now = _now_iso()
    if not base_url and not api_key:
        return None
    return {
        "id": item_id,
        "name": str(raw.get("name") or fallback_name).strip() or fallback_name,
        "base_url": base_url,
        "api_key": api_key,
        "default_image_model": str(raw.get("default_image_model") or "gpt-image-2").strip() or "gpt-image-2",
        "default_text_model": str(raw.get("default_text_model") or "").strip(),
        "models": _normalize_model_list(raw.get("models")),
        "models_updated_at": str(raw.get("models_updated_at") or "").strip() or None,
        "models_error": str(raw.get("models_error") or "").strip() or None,
        "enabled": _normalize_bool(raw.get("enabled"), True),
        "created_at": str(raw.get("created_at") or now),
        "updated_at": str(raw.get("updated_at") or now),
    }


def _normalize_model(raw: object) -> dict[str, object] | None:
    if not isinstance(raw, dict):
        return None
    model_id = str(raw.get("id") or "").strip()
    if not model_id:
        return None
    endpoint_types = raw.get("supported_endpoint_types")
    return {
        "id": model_id,
        "object": str(raw.get("object") or "model").strip() or "model",
        "owned_by": str(raw.get("owned_by") or "").strip(),
        "created": _normalize_positive_int(raw.get("created"), 0, 0),
        "supported_endpoint_types": [
            item_text
            for item in endpoint_types
            if (item_text := str(item).strip())
        ]
        if isinstance(endpoint_types, list)
        else [],
    }


def _normalize_model_list(value: object) -> list[dict[str, object]]:
    raw_items = value if isinstance(value, list) else []
    items = [normalized for raw in raw_items if (normalized := _normalize_model(raw)) is not None]
    seen: set[str] = set()
    result: list[dict[str, object]] = []
    for item in items:
        model_id = str(item.get("id") or "").strip()
        if not model_id or model_id in seen:
            continue
        seen.add(model_id)
        result.append(item)
    return result


def _is_invalid_auth_key(value: object) -> bool:
    return _normalize_auth_key(value) == ""


def _read_json_object(path: Path, *, name: str) -> dict[str, object]:
    if not path.exists():
        return {}
    if path.is_dir():
        print(
            f"Warning: {name} at '{path}' is a directory, ignoring it and falling back to other configuration sources.",
            file=sys.stderr,
        )
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def _env(name: str) -> str:
    return os.getenv(name) or ""


class ConfigStore:
    def __init__(self, path: Path):
        self.path = path
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        self.data = self._load()
        self._storage_backend: StorageBackend | None = None
        changed = self._migrate_upstreams()
        normalized_backup = _normalize_backup_settings(self.data.get("backup"))
        if normalized_backup != self.data.get("backup"):
            self.data["backup"] = normalized_backup
            changed = True
        if changed:
            self._save()
        if _is_invalid_auth_key(self.auth_key):
            raise ValueError(
                "❌ auth-key 未设置！\n"
                "请按以下任意一种方式解决：\n"
                "1. 在 Render 的 Environment 变量中添加：\n"
                "   PRYSMILO_AUTH_KEY = your_real_auth_key\n"
                "2. 或者在 config.json 中填写：\n"
                '   "auth-key": "your_real_auth_key"'
            )

    def _load(self) -> dict[str, object]:
        return _read_json_object(self.path, name="config.json")

    def _save(self) -> None:
        self.path.write_text(json.dumps(self.data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    @property
    def auth_key(self) -> str:
        return _normalize_auth_key(_env("PRYSMILO_AUTH_KEY") or self.data.get("auth-key"))

    @property
    def upstream_base_url(self) -> str:
        env_value = _normalize_url(_env("PRYSMILO_UPSTREAM_BASE_URL"))
        if env_value:
            return env_value
        upstream = self.resolve_upstream()
        return str(upstream.get("base_url") or "") if upstream else ""

    @property
    def upstream_api_key(self) -> str:
        env_value = _normalize_auth_key(_env("PRYSMILO_UPSTREAM_API_KEY"))
        if env_value:
            return env_value
        upstream = self.resolve_upstream()
        return str(upstream.get("api_key") or "") if upstream else ""

    @property
    def upstream_enabled(self) -> bool:
        return bool(self.upstream_base_url and self.upstream_api_key)

    @property
    def image_retention_days(self) -> int:
        try:
            return max(1, int(self.data.get("image_retention_days", 30)))
        except (TypeError, ValueError):
            return 30

    @property
    def image_poll_timeout_secs(self) -> int:
        try:
            return max(1, int(self.data.get("image_poll_timeout_secs", 120)))
        except (TypeError, ValueError):
            return 120

    @property
    def log_levels(self) -> list[str]:
        levels = self.data.get("log_levels")
        if not isinstance(levels, list):
            return []
        allowed = {"debug", "info", "warning", "error"}
        return [level for item in levels if (level := str(item or "").strip().lower()) in allowed]

    @property
    def sensitive_words(self) -> list[str]:
        words = self.data.get("sensitive_words")
        return [word for item in words if (word := str(item or "").strip())] if isinstance(words, list) else []

    @property
    def ai_review(self) -> dict[str, object]:
        value = self.data.get("ai_review")
        return value if isinstance(value, dict) else {}

    @property
    def global_system_prompt(self) -> str:
        return str(self.data.get("global_system_prompt") or "").strip()

    @property
    def images_dir(self) -> Path:
        path = DATA_DIR / "images"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def image_thumbnails_dir(self) -> Path:
        path = DATA_DIR / "image_thumbnails"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def cleanup_old_images(self) -> int:
        cutoff = time.time() - self.image_retention_days * 86400
        removed = 0
        for path in self.images_dir.rglob("*"):
            if path.is_file() and path.stat().st_mtime < cutoff:
                path.unlink()
                removed += 1
        for path in sorted((p for p in self.images_dir.rglob("*") if p.is_dir()), key=lambda p: len(p.parts), reverse=True):
            try:
                path.rmdir()
            except OSError:
                pass
        return removed

    @property
    def base_url(self) -> str:
        return str(
            _env("PRYSMILO_BASE_URL")
            or self.data.get("base_url")
            or ""
        ).strip().rstrip("/")

    @property
    def app_version(self) -> str:
        try:
            value = VERSION_FILE.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            return "0.0.0"
        return value or "0.0.0"

    def get(self) -> dict[str, object]:
        data = dict(self.data)
        data["upstreams"] = self.list_upstreams()
        data["active_upstream_id"] = self.active_upstream_id
        data["image_retention_days"] = self.image_retention_days
        data["image_poll_timeout_secs"] = self.image_poll_timeout_secs
        data["log_levels"] = self.log_levels
        data["sensitive_words"] = self.sensitive_words
        data["ai_review"] = self.ai_review
        data["global_system_prompt"] = self.global_system_prompt
        data["backup"] = self.get_backup_settings()
        data.pop("upstream_base_url", None)
        data.pop("upstream_api_key", None)
        data.pop("refresh_account_interval_minute", None)
        data.pop("image_account_concurrency", None)
        data.pop("auto_remove_invalid_accounts", None)
        data.pop("auto_remove_rate_limited_accounts", None)
        data.pop("auth-key", None)
        return data

    def get_proxy_settings(self) -> str:
        return str(self.data.get("proxy") or "").strip()

    def update(self, data: dict[str, object]) -> dict[str, object]:
        next_data = dict(self.data)
        next_data.update(dict(data or {}))
        for key in (
            "upstream_base_url",
            "upstream_api_key",
            "refresh_account_interval_minute",
            "image_account_concurrency",
            "auto_remove_invalid_accounts",
            "auto_remove_rate_limited_accounts",
        ):
            next_data.pop(key, None)
        if "upstreams" in next_data:
            next_data["upstreams"] = self._normalize_upstreams(next_data.get("upstreams"), existing=self.data.get("upstreams"))
        if "backup" in next_data:
            next_data["backup"] = _normalize_backup_settings(next_data.get("backup"))
        next_data.pop("backup_state", None)
        self.data = next_data
        self._migrate_upstreams()
        self._save()
        return self.get()

    @staticmethod
    def extract_models(payload: object) -> list[dict[str, object]]:
        if isinstance(payload, dict):
            candidate = payload.get("data")
            if isinstance(candidate, list):
                return _normalize_model_list(candidate)
            candidate = payload.get("models")
            if isinstance(candidate, list):
                return _normalize_model_list(candidate)
        if isinstance(payload, list):
            return _normalize_model_list(payload)
        return []

    def _normalize_upstreams(self, value: object, *, existing: object | None = None) -> list[dict[str, object]]:
        raw_items = value if isinstance(value, list) else []
        existing_map: dict[str, dict[str, object]] = {}
        if isinstance(existing, list):
            for raw in existing:
                normalized = _normalize_upstream(raw)
                if normalized is None:
                    continue
                existing_map[str(normalized.get("id") or "")] = normalized
        items = [
            normalized
            for index, raw in enumerate(raw_items, start=1)
            if (normalized := _normalize_upstream(raw, fallback_name=f"上游 {index}")) is not None
        ]
        seen: set[str] = set()
        result: list[dict[str, object]] = []
        for item in items:
            item_id = str(item.get("id") or "").strip() or _new_id()
            while item_id in seen:
                item_id = _new_id()
            existing_item = existing_map.get(item_id)
            if existing_item:
                item = self._merge_upstream_record(existing_item, item)
            item["id"] = item_id
            seen.add(item_id)
            result.append(item)
        return result

    @staticmethod
    def _merge_upstream_record(existing: dict[str, object], incoming: dict[str, object]) -> dict[str, object]:
        merged = dict(existing)
        merged["name"] = str(incoming.get("name") or merged.get("name") or "上游").strip() or "上游"
        merged["base_url"] = str(incoming.get("base_url") or merged.get("base_url") or "").strip().rstrip("/")
        merged["default_image_model"] = str(
            incoming.get("default_image_model") or merged.get("default_image_model") or "gpt-image-2"
        ).strip() or "gpt-image-2"
        merged["default_text_model"] = str(incoming.get("default_text_model") or merged.get("default_text_model") or "").strip()
        candidate_api_key = str(incoming.get("api_key") or "").strip()
        if candidate_api_key and "*" not in candidate_api_key:
            merged["api_key"] = candidate_api_key
        merged["enabled"] = _normalize_bool(incoming.get("enabled"), bool(merged.get("enabled", True)))
        if "models" in incoming:
            merged["models"] = _normalize_model_list(incoming.get("models"))
        if "models_updated_at" in incoming:
            merged["models_updated_at"] = str(incoming.get("models_updated_at") or "").strip() or None
        if "models_error" in incoming:
            merged["models_error"] = str(incoming.get("models_error") or "").strip() or None
        merged["created_at"] = str(existing.get("created_at") or incoming.get("created_at") or _now_iso())
        merged["updated_at"] = str(incoming.get("updated_at") or _now_iso())
        return merged

    def _migrate_upstreams(self) -> bool:
        changed = False
        upstreams = self._normalize_upstreams(self.data.get("upstreams"))
        legacy_base_url = _normalize_url(self.data.get("upstream_base_url"))
        legacy_api_key = _normalize_auth_key(self.data.get("upstream_api_key"))
        if not upstreams and (legacy_base_url or legacy_api_key):
            upstream = _normalize_upstream({
                "name": "默认上游",
                "base_url": legacy_base_url,
                "api_key": legacy_api_key,
                "default_image_model": "gpt-image-2",
                "enabled": True,
            })
            if upstream:
                upstreams = [upstream]
                self.data["active_upstream_id"] = upstream["id"]
                changed = True
        if upstreams != self.data.get("upstreams"):
            self.data["upstreams"] = upstreams
            changed = True
        for deprecated_key in (
            "upstream_base_url",
            "upstream_api_key",
            "refresh_account_interval_minute",
            "image_account_concurrency",
            "auto_remove_invalid_accounts",
            "auto_remove_rate_limited_accounts",
        ):
            if deprecated_key in self.data:
                self.data.pop(deprecated_key, None)
                changed = True
        active_id = str(self.data.get("active_upstream_id") or "").strip()
        if active_id not in {str(item.get("id")) for item in upstreams}:
            self.data["active_upstream_id"] = str(upstreams[0].get("id")) if upstreams else ""
            changed = True
        return changed

    @property
    def active_upstream_id(self) -> str:
        self._migrate_upstreams()
        return str(self.data.get("active_upstream_id") or "").strip()

    def list_upstreams(self, *, include_secret: bool = False) -> list[dict[str, object]]:
        self._migrate_upstreams()
        items = self._normalize_upstreams(self.data.get("upstreams"))
        public_items: list[dict[str, object]] = []
        for item in items:
            api_key = str(item.get("api_key") or "")
            next_item = dict(item)
            next_item["active"] = str(item.get("id") or "") == self.active_upstream_id
            next_item["has_api_key"] = bool(api_key)
            next_item["model_count"] = len(item.get("models") if isinstance(item.get("models"), list) else [])
            if include_secret:
                next_item["api_key"] = api_key
            else:
                next_item["api_key"] = _mask_secret(api_key)
            public_items.append(next_item)
        return public_items

    def get_upstream_record(self, upstream_id: str | None = None, *, include_disabled: bool = False) -> dict[str, object] | None:
        self._migrate_upstreams()
        target_id = str(upstream_id or "").strip()
        if not target_id:
            return None
        for item in self._normalize_upstreams(self.data.get("upstreams")):
            if str(item.get("id") or "") != target_id:
                continue
            if not include_disabled and not bool(item.get("enabled", True)):
                return None
            if not str(item.get("base_url") or "") or not str(item.get("api_key") or ""):
                return None
            return dict(item)
        return None

    def resolve_upstream(self, upstream_id: str | None = None) -> dict[str, object] | None:
        env_base_url = _normalize_url(_env("PRYSMILO_UPSTREAM_BASE_URL"))
        env_api_key = _normalize_auth_key(_env("PRYSMILO_UPSTREAM_API_KEY"))
        requested_id = str(upstream_id or "").strip()
        if (not requested_id or requested_id == "env") and env_base_url and env_api_key:
            return {
                "id": "env",
                "name": "环境变量上游",
                "base_url": env_base_url,
                "api_key": env_api_key,
                "default_image_model": "gpt-image-2",
                "default_text_model": "",
                "enabled": True,
            }
        target_id = requested_id or self.active_upstream_id
        return self.get_upstream_record(target_id)

    def create_upstream(self, data: dict[str, object]) -> dict[str, object]:
        upstream = _normalize_upstream(data, fallback_name="新上游")
        if upstream is None or not upstream.get("base_url") or not upstream.get("api_key"):
            raise ValueError("Base URL 和 API Key 不能为空")
        upstreams = self._normalize_upstreams(self.data.get("upstreams"))
        upstream["id"] = _new_id()
        upstream["created_at"] = _now_iso()
        upstream["updated_at"] = upstream["created_at"]
        upstreams.append(upstream)
        self.data["upstreams"] = upstreams
        if not self.active_upstream_id:
            self.data["active_upstream_id"] = upstream["id"]
        self._save()
        return self.public_upstream(str(upstream["id"])) or {}

    def update_upstream(self, upstream_id: str, updates: dict[str, object]) -> dict[str, object] | None:
        target_id = str(upstream_id or "").strip()
        upstreams = self._normalize_upstreams(self.data.get("upstreams"))
        for index, item in enumerate(upstreams):
            if str(item.get("id") or "") != target_id:
                continue
            next_item = dict(item)
            if "name" in updates:
                next_item["name"] = str(updates.get("name") or "").strip() or next_item.get("name") or "上游"
            if "base_url" in updates:
                next_item["base_url"] = _normalize_url(updates.get("base_url"))
            if "api_key" in updates:
                candidate = _normalize_auth_key(updates.get("api_key"))
                if candidate and "*" not in candidate:
                    next_item["api_key"] = candidate
            if "default_image_model" in updates:
                next_item["default_image_model"] = str(updates.get("default_image_model") or "gpt-image-2").strip() or "gpt-image-2"
            if "default_text_model" in updates:
                next_item["default_text_model"] = str(updates.get("default_text_model") or "").strip()
            if "enabled" in updates and updates.get("enabled") is not None:
                next_item["enabled"] = _normalize_bool(updates.get("enabled"), True)
            if not str(next_item.get("base_url") or "") or not str(next_item.get("api_key") or ""):
                raise ValueError("Base URL 和 API Key 不能为空")
            next_item["updated_at"] = _now_iso()
            upstreams[index] = next_item
            self.data["upstreams"] = upstreams
            if self.active_upstream_id == target_id and not bool(next_item.get("enabled", True)):
                self.data["active_upstream_id"] = ""
            self._migrate_upstreams()
            self._save()
            return self.public_upstream(target_id)
        return None

    def update_upstream_models(
        self,
        upstream_id: str,
        models: object | None = None,
        *,
        error: str | None = None,
    ) -> dict[str, object] | None:
        target_id = str(upstream_id or "").strip()
        upstreams = self._normalize_upstreams(self.data.get("upstreams"))
        for index, item in enumerate(upstreams):
            if str(item.get("id") or "") != target_id:
                continue
            next_item = dict(item)
            if models is not None:
                next_item["models"] = self.extract_models(models)
                next_item["models_updated_at"] = _now_iso()
            if error is not None:
                next_item["models_error"] = str(error or "").strip() or None
            else:
                next_item["models_error"] = None
            next_item["updated_at"] = _now_iso()
            upstreams[index] = next_item
            self.data["upstreams"] = upstreams
            self._save()
            return self.public_upstream(target_id)
        return None

    def delete_upstream(self, upstream_id: str) -> bool:
        target_id = str(upstream_id or "").strip()
        upstreams = self._normalize_upstreams(self.data.get("upstreams"))
        next_upstreams = [item for item in upstreams if str(item.get("id") or "") != target_id]
        if len(next_upstreams) == len(upstreams):
            return False
        self.data["upstreams"] = next_upstreams
        if self.active_upstream_id == target_id:
            self.data["active_upstream_id"] = str(next_upstreams[0].get("id")) if next_upstreams else ""
        self._save()
        return True

    def activate_upstream(self, upstream_id: str) -> dict[str, object] | None:
        target_id = str(upstream_id or "").strip()
        upstream = self.resolve_upstream(target_id)
        if upstream is None:
            return None
        self.data["active_upstream_id"] = target_id
        self._save()
        return self.public_upstream(target_id)

    def public_upstream(self, upstream_id: str) -> dict[str, object] | None:
        for item in self.list_upstreams():
            if str(item.get("id") or "") == str(upstream_id or "").strip():
                return item
        return None

    def get_backup_settings(self) -> dict[str, object]:
        return _normalize_backup_settings(self.data.get("backup"))

    def get_storage_backend(self) -> StorageBackend:
        """获取存储后端实例（单例）"""
        if self._storage_backend is None:
            from services.storage.factory import create_storage_backend
            self._storage_backend = create_storage_backend(DATA_DIR)
        return self._storage_backend


def load_backup_state() -> dict[str, object]:
    return _normalize_backup_state(_read_json_object(BACKUP_STATE_FILE, name="backup_state.json"))


def save_backup_state(state: dict[str, object]) -> dict[str, object]:
    normalized = _normalize_backup_state(state)
    BACKUP_STATE_FILE.write_text(json.dumps(normalized, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return normalized


config = ConfigStore(CONFIG_FILE)
