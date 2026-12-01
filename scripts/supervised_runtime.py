"""A collector stops when the runtime that started it is gone.

scripts/local_scraper_runtime.py starts each collector in its own session
(start_new_session=True) and forwards SIGTERM/SIGINT to it. When the runner
itself died without forwarding (killed outright), the collector kept running
under launchd: on 2026-11-14 a PokerAtlas collector was orphaned that way,
kept the writer lock for 17 days, and every later release's collector exited
at once with "Another PokerAtlas daemon owns the writer lock" while the
orphan ran the Nov 14 code.

The runner now exports its pid as SMARTER_RUNTIME_SUPERVISOR_PID. A collector
started by it calls watch_supervisor(); once its parent is no longer that pid
it sends itself SIGTERM (its normal graceful stop) and, if it is still alive
after the grace period, exits. Run by hand (no variable), nothing is watched.
"""
from __future__ import annotations

import os
import signal
import threading
import time
from typing import Callable, Optional

SUPERVISOR_ENV = 'SMARTER_RUNTIME_SUPERVISOR_PID'
EXIT_ORPHANED = 75


def supervisor_pid(environ=None) -> Optional[int]:
    raw = str((environ if environ is not None else os.environ).get(SUPERVISOR_ENV) or '').strip()
    return int(raw) if raw.isdigit() and int(raw) > 1 else None


def watch_supervisor(interval: float = 5.0, grace: float = 60.0,
                     getppid: Callable[[], int] = os.getppid,
                     stop: Optional[Callable[[], None]] = None,
                     force_exit: Callable[[int], None] = os._exit,
                     environ=None) -> Optional[threading.Thread]:
    """Start a daemon thread that stops this process once it is orphaned."""
    expected = supervisor_pid(environ)
    if expected is None:
        return None
    request_stop = stop or (lambda: os.kill(os.getpid(), signal.SIGTERM))

    def watch() -> None:
        while True:
            time.sleep(interval)
            if getppid() != expected:
                request_stop()
                time.sleep(grace)
                force_exit(EXIT_ORPHANED)
                return

    thread = threading.Thread(target=watch, name='supervisor-watch', daemon=True)
    thread.start()
    return thread
