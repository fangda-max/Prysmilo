from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from api.support import require_identity
from services.image_conversations_service import image_conversations_service


def create_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/image-conversations")
    async def list_image_conversations(authorization: str | None = Header(default=None)):
        identity = require_identity(authorization)
        return await run_in_threadpool(image_conversations_service.list_conversations, identity)

    @router.post("/api/image-conversations")
    async def save_image_conversations(
        body: dict[str, Any],
        authorization: str | None = Header(default=None),
    ):
        identity = require_identity(authorization)
        conversations = body.get("conversations") if isinstance(body.get("conversations"), list) else []
        return await run_in_threadpool(image_conversations_service.save_conversations, identity, conversations)

    @router.post("/api/image-conversations/{conversation_id}")
    async def save_or_rename_image_conversation(
        conversation_id: str,
        body: dict[str, Any],
        authorization: str | None = Header(default=None),
    ):
        identity = require_identity(authorization)
        if isinstance(body.get("conversation"), dict):
            conversation = dict(body["conversation"])
            conversation["id"] = str(conversation.get("id") or conversation_id)
            return await run_in_threadpool(image_conversations_service.save_conversation, identity, conversation)
        try:
            return await run_in_threadpool(
                image_conversations_service.rename_conversation,
                identity,
                conversation_id,
                body.get("title", ""),
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail={"error": "conversation not found"}) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"error": str(exc)}) from exc

    @router.delete("/api/image-conversations/{conversation_id}")
    async def delete_image_conversation(
        conversation_id: str,
        authorization: str | None = Header(default=None),
    ):
        identity = require_identity(authorization)
        try:
            return await run_in_threadpool(image_conversations_service.delete_conversation, identity, conversation_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"error": str(exc)}) from exc

    @router.delete("/api/image-conversations")
    async def clear_image_conversations(authorization: str | None = Header(default=None)):
        identity = require_identity(authorization)
        return await run_in_threadpool(image_conversations_service.clear_conversations, identity)

    return router
