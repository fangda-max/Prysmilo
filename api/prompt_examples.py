from __future__ import annotations

from fastapi import APIRouter, Header, Query
from fastapi.responses import Response

from api.support import require_admin, require_identity
from services.prompt_examples_service import prompt_examples_service


def create_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/prompt-examples")
    async def list_prompt_examples(
        authorization: str | None = Header(default=None),
    ):
        require_identity(authorization)
        return prompt_examples_service.list_examples()

    @router.get("/api/prompt-examples/image/{example_id}")
    async def get_prompt_example_image(
        example_id: str,
        source: str = Query(default="auto"),
    ):
        payload, content_type, filename = prompt_examples_service.download_image(example_id, source=source)
        return Response(
            content=payload,
            media_type=content_type,
            headers={"Content-Disposition": f'inline; filename="{filename}"'},
        )

    @router.get("/api/prompt-examples/cache/status")
    async def get_prompt_examples_cache_status(authorization: str | None = Header(default=None)):
        require_identity(authorization)
        return {
            "image_cache": prompt_examples_service.cache_status(),
            "archive_sync": prompt_examples_service.archive_sync_status(),
        }

    @router.post("/api/prompt-examples/cache/run")
    async def run_prompt_examples_cache(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        return {"image_cache": prompt_examples_service.start_image_precache()}

    @router.post("/api/prompt-examples/cache/sync-archive")
    async def sync_prompt_examples_archive(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        return {
            "image_cache": prompt_examples_service.cache_status(),
            "archive_sync": prompt_examples_service.start_archive_sync(),
        }

    return router
