from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

from services.config import DATA_DIR


def _now_iso() -> str:
    return datetime.now().isoformat()


def _clean(value: object, default: str = "") -> str:
    return str(value or default).strip()


def _owner_id(identity: dict[str, object]) -> str:
    return _clean(identity.get("id")) or "anonymous"


def _timestamp(value: object) -> float:
    if not isinstance(value, str) or not value.strip():
        return 0.0
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0


def _positive_int(value: object, default: int = 1) -> int:
    try:
        return max(1, int(value))
    except (TypeError, ValueError):
        return default


def _normalize_image(image: object) -> dict[str, Any]:
    source = image if isinstance(image, dict) else {}
    item: dict[str, Any] = {
        "id": _clean(source.get("id")) or f"image-{datetime.now().timestamp()}",
    }
    for key in ("taskId", "b64_json", "url", "revised_prompt", "error"):
        value = source.get(key)
        if isinstance(value, str) and value:
            item[key] = value
    status = _clean(source.get("status"))
    if status in {"loading", "success", "error"}:
        item["status"] = status
    else:
        item["status"] = "success" if item.get("b64_json") or item.get("url") else "loading"
    return item


def _normalize_reference_image(image: object) -> dict[str, str] | None:
    source = image if isinstance(image, dict) else {}
    data_url = _clean(source.get("dataUrl"))
    if not data_url:
        return None
    return {
        "name": _clean(source.get("name"), "reference.png"),
        "type": _clean(source.get("type"), "image/png"),
        "dataUrl": data_url,
    }


def _normalize_turn(turn: object) -> dict[str, Any]:
    source = turn if isinstance(turn, dict) else {}
    images = [_normalize_image(item) for item in source.get("images", [])] if isinstance(source.get("images"), list) else []
    references = [
        item
        for raw in (source.get("referenceImages", []) if isinstance(source.get("referenceImages"), list) else [])
        if (item := _normalize_reference_image(raw)) is not None
    ]
    status = _clean(source.get("status"))
    if status not in {"queued", "generating", "success", "error"}:
        if any(image.get("status") == "loading" for image in images):
            status = "generating"
        elif any(image.get("status") == "error" for image in images):
            status = "error"
        else:
            status = "success"
    item: dict[str, Any] = {
        "id": _clean(source.get("id")) or f"turn-{datetime.now().timestamp()}",
        "prompt": str(source.get("prompt") or ""),
        "model": _clean(source.get("model"), "gpt-image-2"),
        "mode": "edit" if source.get("mode") == "edit" else "generate",
        "referenceImages": references,
        "count": _positive_int(source.get("count"), len(images) or 1),
        "size": _clean(source.get("size")),
        "images": images,
        "createdAt": _clean(source.get("createdAt"), _now_iso()),
        "status": status,
        "promptDeleted": source.get("promptDeleted") is True,
        "resultsDeleted": source.get("resultsDeleted") is True,
    }
    upstream_id = _clean(source.get("upstreamId"))
    if upstream_id:
        item["upstreamId"] = upstream_id
    error = _clean(source.get("error"))
    if error:
        item["error"] = error
    return item


def _normalize_conversation(conversation: object) -> dict[str, Any]:
    source = conversation if isinstance(conversation, dict) else {}
    turns = [_normalize_turn(item) for item in source.get("turns", [])] if isinstance(source.get("turns"), list) else []
    if not turns:
        turns = [
            _normalize_turn(
                {
                    "id": _clean(source.get("id")) or f"turn-{datetime.now().timestamp()}",
                    "prompt": source.get("prompt"),
                    "model": source.get("model"),
                    "mode": source.get("mode"),
                    "referenceImages": source.get("referenceImages"),
                    "count": source.get("count"),
                    "size": source.get("size"),
                    "images": source.get("images"),
                    "createdAt": source.get("createdAt"),
                    "status": source.get("status"),
                    "error": source.get("error"),
                }
            )
        ]
    last_turn = turns[-1] if turns else {}
    created_at = _clean(source.get("createdAt"), _clean(last_turn.get("createdAt"), _now_iso()))
    updated_at = _clean(source.get("updatedAt"), _clean(last_turn.get("createdAt"), created_at))
    return {
        "id": _clean(source.get("id")) or f"conversation-{datetime.now().timestamp()}",
        "title": str(source.get("title") or ""),
        "createdAt": created_at,
        "updatedAt": updated_at,
        "turns": turns,
    }


class ImageConversationsService:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.RLock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def list_conversations(self, identity: dict[str, object]) -> dict[str, Any]:
        owner = _owner_id(identity)
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT data
                FROM image_conversations
                WHERE owner_id = ?
                ORDER BY updated_at DESC
                """,
                (owner,),
            ).fetchall()
        return {"items": [self._row_to_conversation(row["data"]) for row in rows]}

    def save_conversations(self, identity: dict[str, object], conversations: list[object]) -> dict[str, Any]:
        items = [_normalize_conversation(item) for item in conversations]
        with self._lock:
            with self._connect() as conn:
                saved = [self._upsert_locked(conn, identity, item) for item in items]
        saved.sort(key=lambda item: str(item.get("updatedAt") or ""), reverse=True)
        return {"items": saved}

    def save_conversation(self, identity: dict[str, object], conversation: object) -> dict[str, Any]:
        item = _normalize_conversation(conversation)
        with self._lock:
            with self._connect() as conn:
                saved = self._upsert_locked(conn, identity, item)
        return {"item": saved}

    def rename_conversation(self, identity: dict[str, object], conversation_id: str, title: str) -> dict[str, Any]:
        owner = _owner_id(identity)
        clean_id = _clean(conversation_id)
        clean_title = str(title or "").strip()
        if not clean_id:
            raise ValueError("conversation id is required")
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT data FROM image_conversations WHERE owner_id = ? AND id = ?",
                    (owner, clean_id),
                ).fetchone()
                if row is None:
                    raise KeyError(clean_id)
                item = self._row_to_conversation(row["data"])
                item["title"] = clean_title
                item["updatedAt"] = _now_iso()
                self._replace_locked(conn, owner, item)
        return {"item": item}

    def delete_conversation(self, identity: dict[str, object], conversation_id: str) -> dict[str, bool]:
        owner = _owner_id(identity)
        clean_id = _clean(conversation_id)
        if not clean_id:
            raise ValueError("conversation id is required")
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    "DELETE FROM image_conversations WHERE owner_id = ? AND id = ?",
                    (owner, clean_id),
                )
        return {"ok": True}

    def clear_conversations(self, identity: dict[str, object]) -> dict[str, bool]:
        owner = _owner_id(identity)
        with self._lock:
            with self._connect() as conn:
                conn.execute("DELETE FROM image_conversations WHERE owner_id = ?", (owner,))
        return {"ok": True}

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.path), timeout=5)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout = 5000")
        return conn

    def _init_db(self) -> None:
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS image_conversations (
                        owner_id TEXT NOT NULL,
                        id TEXT NOT NULL,
                        title TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        data TEXT NOT NULL,
                        PRIMARY KEY (owner_id, id)
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_image_conversations_owner_updated
                    ON image_conversations(owner_id, updated_at DESC)
                    """
                )

    def _upsert_locked(
        self,
        conn: sqlite3.Connection,
        identity: dict[str, object],
        incoming: dict[str, Any],
    ) -> dict[str, Any]:
        owner = _owner_id(identity)
        row = conn.execute(
            "SELECT data FROM image_conversations WHERE owner_id = ? AND id = ?",
            (owner, incoming["id"]),
        ).fetchone()
        if row is not None:
            current = self._row_to_conversation(row["data"])
            if _timestamp(current.get("updatedAt")) > _timestamp(incoming.get("updatedAt")):
                return current
        self._replace_locked(conn, owner, incoming)
        return incoming

    def _replace_locked(self, conn: sqlite3.Connection, owner: str, item: dict[str, Any]) -> None:
        conn.execute(
            """
            INSERT INTO image_conversations (owner_id, id, title, created_at, updated_at, data)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(owner_id, id) DO UPDATE SET
                title = excluded.title,
                created_at = excluded.created_at,
                updated_at = excluded.updated_at,
                data = excluded.data
            """,
            (
                owner,
                item["id"],
                item["title"],
                item["createdAt"],
                item["updatedAt"],
                json.dumps(item, ensure_ascii=False, separators=(",", ":")),
            ),
        )

    @staticmethod
    def _row_to_conversation(data: object) -> dict[str, Any]:
        try:
            parsed = json.loads(str(data or "{}"))
        except Exception:
            parsed = {}
        return _normalize_conversation(parsed)


image_conversations_service = ImageConversationsService(DATA_DIR / "image_conversations.db")
