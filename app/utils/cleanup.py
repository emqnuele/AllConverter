from __future__ import annotations

import asyncio
import logging
import shutil
import time
from pathlib import Path

logger = logging.getLogger(__name__)


def purge(root: Path, ttl_seconds: float) -> int:
    if not root.exists():
        return 0
    cutoff = time.time() - ttl_seconds
    removed = 0
    for entry in root.iterdir():
        try:
            if entry.stat().st_mtime < cutoff:
                if entry.is_dir():
                    shutil.rmtree(entry, ignore_errors=True)
                else:
                    entry.unlink(missing_ok=True)
                removed += 1
        except FileNotFoundError:
            continue
    return removed


async def cleanup_loop(root: Path, ttl_hours: float, interval_seconds: float) -> None:
    while True:
        try:
            removed = await asyncio.to_thread(purge, root, ttl_hours * 3600)
            if removed:
                logger.info("cleanup removed %d expired job(s)", removed)
        except Exception:
            logger.exception("cleanup failed, will retry")
        await asyncio.sleep(interval_seconds)
