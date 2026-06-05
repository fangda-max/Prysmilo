from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path


ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("PRYSMILO_AUTH_KEY", "script-local-auth-key")

from services.prompt_examples_service import prompt_examples_service


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download and extract the prompt example image archives.")
    parser.add_argument("--url", default="", help="Override the default GitHub Release archive list with one archive URL.")
    parser.add_argument("--sha256", default="", help="SHA256 checksum for the override archive URL.")
    parser.add_argument("--wait", action="store_true", help="Wait until the background sync finishes.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    status = prompt_examples_service.start_archive_sync(archive_url=args.url, sha256=args.sha256)
    print(status)
    if not args.wait:
        return 0
    while True:
        time.sleep(2)
        status = prompt_examples_service.archive_sync_status()
        print(status)
        if not status.get("running"):
            return 0 if status.get("status") == "success" else 2


if __name__ == "__main__":
    raise SystemExit(main())
