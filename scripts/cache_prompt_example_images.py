from __future__ import annotations

import argparse
import mimetypes
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from services.prompt_examples_service import PROMPT_EXAMPLE_IMAGE_CACHE_DIR, prompt_examples_service


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Cache prompt example images into the local promptData directory.")
    parser.add_argument("--refresh", action="store_true", help="Refresh the remote prompt example snapshot before caching.")
    parser.add_argument("--limit", type=int, default=0, help="Only cache the first N examples. Defaults to all.")
    parser.add_argument("--url", action="append", default=[], help="Cache a specific image URL. Can be used multiple times.")
    return parser.parse_args()


def image_suffix(url: str) -> str:
    parsed = urlparse(url)
    suffix = Path(parsed.path).suffix.lower()
    if suffix in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        return ".jpg" if suffix == ".jpeg" else suffix
    guessed = mimetypes.guess_type(parsed.path)[0]
    return {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(guessed or "", ".jpg")


def powershell_download(item: dict) -> tuple[Path, str]:
    image_url = str(item.get("image_url") or "").strip()
    if not image_url:
        raise RuntimeError("missing image_url")
    example_id = str(item.get("id") or "").strip()
    filename = f"prompt-example-{item.get('post_number')}-{item.get('image_index')}-{example_id}{image_suffix(image_url)}"
    PROMPT_EXAMPLE_IMAGE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    target = PROMPT_EXAMPLE_IMAGE_CACHE_DIR / filename
    script = (
        "& {"
        "param($url,$path);"
        "$ErrorActionPreference='Stop';"
        "Invoke-WebRequest -Uri $url -OutFile $path -UseBasicParsing -TimeoutSec 60"
        "}"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", script, image_url, str(target)],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    content_type = mimetypes.guess_type(target.name)[0] or "image/jpeg"
    return target, content_type


def safe_url_filename(url: str) -> str:
    parsed = urlparse(url)
    name = Path(parsed.path).name or "prompt-example-image"
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", name).strip(".-") or "prompt-example-image"
    suffix = image_suffix(url)
    if not name.lower().endswith(suffix):
        name = f"{Path(name).stem}{suffix}"
    return name


def powershell_download_url(url: str) -> tuple[Path, str]:
    image_url = url.strip()
    if not image_url:
        raise RuntimeError("missing url")
    target_dir = PROMPT_EXAMPLE_IMAGE_CACHE_DIR / "manual"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / safe_url_filename(image_url)
    script = (
        "& {"
        "param($url,$path);"
        "$ErrorActionPreference='Stop';"
        "Invoke-WebRequest -Uri $url -OutFile $path -UseBasicParsing -TimeoutSec 60"
        "}"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", script, image_url, str(target)],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    content_type = mimetypes.guess_type(target.name)[0] or "image/jpeg"
    return target, content_type


def main() -> int:
    args = parse_args()
    if args.url:
        ok = 0
        failed = 0
        for url in args.url:
            try:
                path, content_type = powershell_download_url(url)
                ok += 1
                print(f"cached {url} -> {path} ({content_type})")
            except Exception as exc:
                failed += 1
                print(f"failed {url}: {exc}")
        print(f"Done. cached={ok} failed={failed} dir={PROMPT_EXAMPLE_IMAGE_CACHE_DIR / 'manual'}")
        return 0 if failed == 0 else 2

    payload = prompt_examples_service.refresh_from_remote() if args.refresh else prompt_examples_service.list_examples()
    items = payload.get("items") if isinstance(payload, dict) else []
    if not isinstance(items, list) or not items:
        print("No prompt examples found.")
        return 1

    targets = items[: args.limit] if args.limit and args.limit > 0 else items
    ok = 0
    failed = 0
    for index, item in enumerate(targets, start=1):
        if not isinstance(item, dict):
            continue
        example_id = str(item.get("id") or "").strip()
        title = str(item.get("title") or example_id).strip()
        try:
            path, content_type, _filename = prompt_examples_service.cached_image_path(example_id)
            ok += 1
            print(f"[{index}/{len(targets)}] cached {title} -> {path.name} ({content_type})")
        except Exception as exc:
            try:
                path, content_type = powershell_download(item)
                prompt_examples_service._adopt_legacy_cache_entry(item, path)
                ok += 1
                print(f"[{index}/{len(targets)}] cached {title} -> {path.name} ({content_type}, powershell)")
            except Exception as fallback_exc:
                failed += 1
                print(f"[{index}/{len(targets)}] failed {title}: {fallback_exc or exc}")

    print(f"Done. cached={ok} failed={failed} dir={PROMPT_EXAMPLE_IMAGE_CACHE_DIR}")
    return 0 if failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
