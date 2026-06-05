from __future__ import annotations

from typing import Any

from services.image_errors import ImageGenerationError
from services.upstream_openai import get_upstream_client


def handle(body: dict[str, Any]):
    prompt = str(body.get("prompt") or "")
    images = body.get("images") or []
    model = str(body.get("model") or "gpt-image-2")
    n = int(body.get("n") or 1)
    size = body.get("size")
    response_format = str(body.get("response_format") or "b64_json")
    base_url = str(body.get("base_url") or "") or None
    files = [
        ("image", (filename or f"image_{index}.png", data, content_type or "image/png"))
        for index, (data, filename, content_type) in enumerate(images, start=1)
        if data
    ]
    if not files:
        raise ImageGenerationError("image is required")
    form_data = {
        "prompt": prompt,
        "model": model,
        "n": str(n),
        "response_format": response_format,
        "upstream_id": str(body.get("upstream_id") or ""),
    }
    if size:
        form_data["size"] = str(size)
    if body.get("stream") is not None:
        form_data["stream"] = "true" if body.get("stream") else "false"
    return get_upstream_client(str(body.get("upstream_id") or "") or None).edit_images(form_data, files, base_url=base_url)
