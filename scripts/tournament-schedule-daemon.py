#!/usr/bin/env python3
from __future__ import annotations
from zoneinfo import ZoneInfo
"""
tournament-schedule-daemon.py — Daily Venue Tournament Schedule Daemon
====================================================================
Architecture mirrors bravo-live-daemon.py exactly:
  - Persistent StealthySession (camoufox, solve_cloudflare=True)
  - launchd KeepAlive + RunAtLoad + auto-restart on exit
  - CHUNKED PUBLISH: buffers 25 venues (or 5 minutes), then upserts; a stop
    signal saves every finished venue first, and venues are read stalest first
  - Page recycling every 50 venues (memory leak prevention)
  - Sleep/wake detection (wall clock vs monotonic clock)
  - Circuit breaker after 5 consecutive failures
  - Proactive 6h session refresh
  - 90min watchdog hard-exit for launchd restart

5 Sources (per venue, in priority order):
  1. PokerAtlas  — /poker-room/{slug}/tournaments (structured HTML parser)
  2. Bravo       — bravopokerlive.com/poker-rooms/{slug}/
  3. HendonMob   — retired 2026-11-29 (bot challenge; zero rows every cycle)
  4. CardPlayer  — retired 2026-11-29 (lists series; read by poker_series_scraper.py)
  5. Venue site  — website + /tournaments /events /poker + PDF extraction

PDF: pdfplumber auto-discovers and downloads all schedule PDFs per page.

15-Layer Integrity: SHA-256, evidence JSON, batch UUID, HTTP 200, anti-hallucination,
                    scope check, JSON-LD validation, REST-only DB writes (triggers fire).

Source-of-truth: scrape_source + source_url stored per record AND on poker_venues so
                 every future scrape knows exactly where to go back to.

Dedup: global seen-key (date/day + time + buyin + game) across all 5 sources per venue.

Usage:
  # Full daemon (a cycle starts every 24h — see CYCLE_SLEEP):
  .venv/bin/python3 scripts/tournament-schedule-daemon.py

  # Single batch (venues 1-25):
  .venv/bin/python3 scripts/tournament-schedule-daemon.py --batch 1

  # All batches via shell script:
  ./scripts/run-tournament-daemon.sh

  # launchd auto-managed:
  launchctl load ~/Library/LaunchAgents/com.smarter-poker.tournament-schedule-daemon.plist

  # Logs:
  tail -f data/tournament-logs/daemon_$(date +%Y%m%d).log
"""

import argparse, hashlib, html as html_lib, io, json, os, re, sys, time, urllib.request, urllib.parse, urllib.error, uuid
from datetime import date, datetime, timezone, timedelta
import http.client
from pathlib import Path
from scraper_data_truth import (
    QUALITY_INFERRED,
    RUN_FAILED,
    RUN_PARTIAL,
    classify_persisted_run,
    fully_persisted_venue_ids,
    is_poker_tournament_event_text,
)

import os as _bh_os, sys as _bh_sys
_bh_sys.path.insert(0, _bh_os.path.dirname(_bh_os.path.abspath(__file__)))
import pnm_club_calendars
# Browser self-heal — launchd runs this daemon directly, so shell-level healing
# in the launchers never fires. See scripts/browser_heal.py for the 2026-07-26
# incident where a missing chromium revision kept this daemon down for days.
try:
    import browser_heal as _browser_heal
except Exception:  # pragma: no cover - heal is best-effort
    _browser_heal = None

try:
    from pnm_scraper_drift_guard import evaluate_tournament_drift as _evaluate_tournament_drift
except Exception:  # pragma: no cover - drift guard is best-effort when standalone
    _evaluate_tournament_drift = None


def check_schedule_batch_drift(current_state_counts, baseline_state_counts, rows):
    """Run statistical drift guard before publishing a full tournament cycle."""
    if _evaluate_tournament_drift is None:
        return {"ok": True, "anomalies": [], "null_buyin_ratio": 0.0}
    return _evaluate_tournament_drift(current_state_counts, baseline_state_counts, rows)


try:
    import pdfplumber
    PDF_OK = True
except ImportError:
    PDF_OK = False

# ── Config ──────────────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
LOG_DIR      = PROJECT_ROOT / "data" / "tournament-logs"
EVIDENCE_DIR = PROJECT_ROOT / "data" / "scrape-evidence" / "tournament-daemon"
LOG_DIR.mkdir(parents=True, exist_ok=True)
EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)

SUPABASE_URL = "https://kuklfnapbkmacvwxktbh.supabase.co"
def _load_supabase_key():
    """The verified runtime injects its canonical service credential.

    Do not recover credentials from checkout files. A missing injected key is
    a startup failure, not permission to read an unrelated environment file.
    """
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or None

SUPABASE_KEY = _load_supabase_key()
if not SUPABASE_KEY:
    print("FATAL: SUPABASE_SERVICE_ROLE_KEY not supplied by the runtime - "
          "every DB write would silently fail. Exiting.", flush=True)
    raise SystemExit(2)
SB_HDRS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates,return=minimal",
}
# Conflict key columns matching venue_daily_tournaments_upsert_key constraint
ON_CONFLICT = "venue_id,venue_name,day_of_week,event_date,start_time,buy_in,game_type"

CHUNK_SIZE   = 25      # ← PUBLISH TO DB every 25 venues (matches Bravo)
# A partial chunk is also saved once its oldest finished venue has waited this
# long. A venue takes 30-60 s, so 25 venues were up to 20 minutes of reads that
# a restart threw away (2026-11-29 20:56: Bay 101, Texas Card House Houston and
# Soaring Eagle were read and never saved).
CHUNK_MAX_AGE_S = 300
WEBSITE_GUESS_BUDGET_S = 45
# A cycle STARTS every 24h. Was 259200 (72h) while the docstring/banner both
# claimed "24h", so up-to-3-day-old schedules were served as "today's". Until
# 2026-11-30 the 24h was slept AFTER a 4-7 h cycle, so cycles really started
# every 28-31 h; the wait is now the remainder of 24h from the cycle's start.
CYCLE_SLEEP  = 86400   # 24h from one cycle's start to the next
# Dated rows whose date has passed are retired at least this often, during a
# cycle and between cycles. Once per 28-31 h cycle left 108 rows dated
# 2026-11-28 live on the evening of 2026-11-29.
PAST_EVENT_SWEEP_S = 3600
# Wall-clock time the monotonic clock did not count is time the Mac slept.
# More than this between two venues restarts the browser session.
SLEEP_WAKE_GAP_S = 120
VENUE_RATE_S = 2.5     # seconds between venues
PAGE_RECYCLE = 50      # recycle StealthySession every N venues
SESSION_MAX  = 21600   # 6h proactive session refresh
CIRCUIT_MAX  = 5       # consecutive failures → restart session
WATCHDOG_S   = 5400    # 90min no-data watchdog → hard exit

SKIP_TYPES = {
    "charity","charity_event","charity_game","series","poker_series",
    "tour","poker_tour","traveling_tour","regional_tour","tournament_series",
    "home_game",
}
LISTED_ROOM_VERIFIED_OR_NOT_SELF_REGISTERED = "source.is.null,source.neq.self_registration,data_quality.in.(scraped_verified,canonical)"
EXCLUDED_VENUE_IDS = ()


def _configure_scrapling_logger():
    import logging as _py_logging
    class _NoChallengeIsNotAnError(_py_logging.Filter):
        EXPECTED = "No Cloudflare challenge found."
        def filter(self, record):
            return not (record.levelno == _py_logging.ERROR and record.getMessage() == self.EXPECTED)
    scrapling_logger = _py_logging.getLogger("scrapling")
    if not any(getattr(f, "EXPECTED", None) == "No Cloudflare challenge found." for f in scrapling_logger.filters):
        scrapling_logger.addFilter(_NoChallengeIsNotAnError())


_configure_scrapling_logger()


def _runtime_identity() -> dict:
    parent_name = Path(__file__).resolve().parent.parent.name
    loaded_rev = parent_name if re.fullmatch(r"[0-9a-f]{40}", parent_name) else None
    env_rev = os.environ.get("SMARTER_RUNTIME_RELEASE_REVISION") or ""
    rev = loaded_rev or (env_rev if re.fullmatch(r"[0-9a-f]{40}", env_rev) else None)
    sup_sha = os.environ.get("SMARTER_RUNTIME_SUPERVISOR_SHA256") or ""
    run_id = os.environ.get("SMARTER_RUNTIME_RUN_ID") or ""
    out = {}
    if rev:
        out["release_revision"] = rev
    if re.fullmatch(r"[0-9a-f]{64}", sup_sha):
        out["supervisor_sha256"] = sup_sha
    if re.fullmatch(r"[0-9a-f]{32}", run_id):
        out["runtime_run_id"] = run_id
    return out


def _venue_has_pokeratlas_room_url(venue: dict) -> bool:
    for key in ("schedule_scrape_url", "pokeratlas_url", "poker_atlas_url"):
        raw = str(venue.get(key) or "").strip()
        if raw and re.search(r"https?://(?:www\.)?pokeratlas\.com/poker-room/[^/]+", raw, re.IGNORECASE):
            return True
    return False


def _admitted_schedule_venue_type(venue: dict) -> bool:
    vtype = (venue.get("venue_type") or "").strip().lower()
    if venue.get("id") == 1996 or venue.get("is_sandbox") or venue.get("is_suppressed"):
        return False
    if venue.get("id") == 2826:
        return lions_host(venue)
    if venue.get("id") in OHIO_ROOMS:
        return ohio_room(venue)
    if pnm_club_calendars.club_for(venue):
        return True
    if vtype == "charity" and _venue_has_pokeratlas_room_url(venue):
        return True
    return vtype not in SKIP_TYPES

log_path = LOG_DIR / f"daemon_{datetime.now().strftime('%Y%m%d')}.log"

def log(msg: str):
    ts   = datetime.now().strftime("%H:%M:%S")
    line = f"[{ts}] {msg}"
    print(line, flush=True)
    try:
        with open(log_path, "a") as f:
            f.write(line + "\n")
    except Exception:
        pass

ALERT_TOPIC = os.environ.get("SCRAPER_ALERT_TOPIC", "smarter-poker-scrapers")
_ALERT_STREAK = 0

def alert_push(msg: str):
    """Fire-and-forget push alert (same ntfy channel scraper-runner.sh uses).

    In daemon mode the process never exits, so a failing cycle produced no
    non-zero exit for launchd to notice: the 2026-06/07 outage wrote 0 rows every
    night for ~8 weeks while looking healthy. Cycle-level failures now page here.
    Never raises -- alerting must not be able to kill a scrape.
    """
    try:
        req = urllib.request.Request(
            f"https://ntfy.sh/{ALERT_TOPIC}",
            data=str(msg).encode()[:1000],
            headers={"Title": "Smarter.Poker tournament daemon",
                     "Priority": "high", "Tags": "warning,rotating_light"},
            method="POST")
        with urllib.request.urlopen(req, timeout=5) as response:
            response.read()
        return True
    except Exception as exc:
        log(f"  [ALERT ERR] ntfy delivery failed: {str(exc)[:120]}")
        return False


def write_heartbeat(cycle: int, venues_done: int, total_rec: int, batch_id: str,
                    status: str = "running", consecutive_failures: int = 0,
                    records_attempted: int = 0, records_rejected: int = 0,
                    run_status: str | None = None, status_reason: str | None = None,
                    source_errors: int = 0, venue_exceptions: int = 0,
                    metrics_insert_failed: bool = False,
                    failure_causes: dict | None = None,
                    probe_outcomes: dict | None = None):
    """Heartbeat for scraper-watchdog-local.sh.

    status/consecutive_failures are REQUIRED by the watchdog's health logic — a
    fresh heartbeat is not a healthy heartbeat, so a daemon stuck in a connect
    loop must report status='connect_failed'/'no_data' rather than just a new
    timestamp. (The watchdog still has to be pointed at this heartbeat path.)
    """
    try:
        hb_path = LOG_DIR / "heartbeat.json"
        tmp_path = LOG_DIR / f"heartbeat.{os.getpid()}.tmp"
        with open(tmp_path, "w") as f:
            json.dump({"daemon":"tournament-schedule-daemon","cycle":cycle,
                       **_runtime_identity(),
                       "venues_done":venues_done,"records_total":total_rec,
                       "records_saved":total_rec,
                       "records_attempted":int(records_attempted or 0),
                       "records_rejected":int(records_rejected or 0),
                       "source_errors":int(source_errors or 0),
                       "venue_exceptions":int(venue_exceptions or 0),
                       "batch_id":batch_id,"pid":os.getpid(),
                       "status":status,"consecutive_failures":int(consecutive_failures),
                       "run_status":run_status,
                       "status_reason":status_reason,
                       "metrics_insert_failed":bool(metrics_insert_failed),
                       "failure_causes":dict(failure_causes or {}),
                       "probe_outcomes":dict(probe_outcomes or {}),
                       "last_seen":datetime.now(timezone.utc).isoformat()}, f, indent=2)
        os.replace(tmp_path, hb_path)
    except Exception: pass

# ── Helpers ─────────────────────────────────────────────────────────────────
def format_cause_counts(counts: dict | None, limit: int = 12) -> str:
    """``cause:n`` pairs, largest first, for one log line or status_reason."""
    items = sorted((counts or {}).items(), key=lambda kv: (-int(kv[1]), kv[0]))
    return ",".join(f"{k}:{int(v)}" for k, v in items[:limit])


def sha256h(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()

# ─────────────────────────────────────────────────────────────────────────────
# A DAEMON THAT CANNOT MAKE PROGRESS MUST DIE SO launchd CAN RESTART IT.
#
# Found 2026-09-06. This process sat in a connect-failure loop for FOUR DAYS
# AND NINETEEN HOURS - 1,355 consecutive cycles, `venues_done: 0`,
# `records_total: 0` - retrying every five minutes and heartbeating the whole
# time. `venue_daily_tournaments` had not been written since 2026-09-04 and the
# audit volume behind it fell from ~40,000 rows a day to one.
#
# The plist already says `KeepAlive: true`. It never helped, because the loop
# above `continue`s forever and the process never exits: a restart policy
# cannot restart something that refuses to stop. Restarting it by hand
# recovered it INSTANTLY - a fresh process passed the same network check on its
# first try - so whatever the wedge was, it lived in this process and not in
# the machine.
#
# So: after MAX_CONNECT_FAILURES consecutive failures, say so loudly and exit
# non-zero. launchd brings back a clean process, which is the only thing that
# has ever fixed this. Twelve failures is an hour of retrying, which is long
# enough to ride out a real outage and short enough that nobody loses a day.
MAX_CONNECT_FAILURES = 12

def _die_if_wedged(streak: int, what: str) -> None:
    if streak < MAX_CONNECT_FAILURES:
        return
    log("=" * 70)
    log(f"WEDGED: {what} {streak} times in a row (~{streak * 5} minutes).")
    log("Exiting non-zero so launchd (KeepAlive) restarts a clean process.")
    log("A daemon that cannot make progress is worse than one that is down:")
    log("it heartbeats, so everything downstream reads it as healthy.")
    log("=" * 70)
    sys.stdout.flush()
    sys.exit(1)

def network_ok() -> bool:
    """
    Is the network up?

    AN HTTP ERROR IS PROOF THAT IT IS. `urlopen` raises HTTPError for any
    non-2xx, and this used to catch that alongside real connection failures -
    so a 403 from 1.1.1.1, which can only be produced by a server that received
    the request, was read as "no network". Measured 2026-09-06: 1.1.1.1 answers
    403 Forbidden from this machine, every time.

    Only a genuine transport failure (URLError, socket timeout, DNS) means
    down. An HTTPError means a server answered, which is the whole question.
    """
    for url in ("https://www.google.com", "https://supabase.com", "https://1.1.1.1"):
        try:
            urllib.request.urlopen(url, timeout=6)
            return True
        except urllib.error.HTTPError:
            return True          # a server replied - the network is up
        except Exception:
            continue
    return False


# ── Daemon clock, shutdown and progress helpers ──────────────────────────────
def seconds_until_next_cycle(cycle_started_at: float, now: float,
                             period: float = CYCLE_SLEEP) -> float:
    """Seconds left before the next cycle, counted from this cycle's START.

    The daemon used to sleep the full period after a cycle ended, so a 24 h
    schedule with 4-7 h cycles started every 28-31 h. A cycle that ran longer
    than the period starts the next one at once.
    """
    return max(0.0, float(cycle_started_at) + float(period) - float(now))


def sleep_until(deadline: float, *, clock=time.time, sleeper=time.sleep,
                max_step: float = 60.0, between=None) -> None:
    """Sleep until a wall-clock deadline, re-reading the clock every step.

    Short steps keep a Mac sleep or a slow tick from moving the deadline, and
    give ``between`` (the hourly past-event sweep) a chance to run.
    """
    while True:
        remaining = float(deadline) - float(clock())
        if remaining <= 0:
            return
        if between is not None:
            between()
            remaining = float(deadline) - float(clock())
            if remaining <= 0:
                return
        sleeper(min(remaining, max_step))


class SleepWakeDetector:
    """Report a system sleep between two checks.

    The old test compared elapsed time with ``venues * 5.5 s`` while a real
    venue takes 30-60 s, so it "detected" a sleep 12-25 times a day and
    restarted the browser for nothing. A sleep is wall-clock time that the
    monotonic clock did not count (on macOS ``time.monotonic`` stops while the
    machine sleeps), however long each venue takes.
    """

    def __init__(self, wall=time.time, mono=time.monotonic,
                 gap_seconds: float = SLEEP_WAKE_GAP_S):
        self._wall = wall
        self._mono = mono
        self.gap_seconds = float(gap_seconds)
        self.reset()

    def reset(self) -> None:
        self._last_wall = float(self._wall())
        self._last_mono = float(self._mono())

    def slept(self) -> float:
        """Seconds slept since the previous check (0.0 when awake), then re-arm."""
        wall, mono = float(self._wall()), float(self._mono())
        gap = (wall - self._last_wall) - (mono - self._last_mono)
        self._last_wall, self._last_mono = wall, mono
        return gap if gap > self.gap_seconds else 0.0


def chunk_flush_due(buffered: int, oldest_buffered_at: float | None, now: float,
                    size: int = CHUNK_SIZE, max_age: float = CHUNK_MAX_AGE_S) -> bool:
    """Save finished venues every ``size`` venues or once the oldest has waited."""
    if buffered <= 0:
        return False
    if buffered >= size:
        return True
    return oldest_buffered_at is not None and now - oldest_buffered_at >= max_age


class ShutdownRequested(BaseException):
    """SIGTERM/SIGINT: save every venue already read, then stop.

    A BaseException so the per-venue ``except Exception`` handlers cannot
    swallow it. Until 2026-11-30 a restart discarded the unsaved chunk (up to
    25 finished venues) because nothing caught the signal.
    """


class ShutdownGuard:
    """Turn a stop signal into ShutdownRequested, except inside a save."""

    def __init__(self):
        self.signum = None
        self._deferred = 0

    @property
    def requested(self) -> bool:
        return self.signum is not None

    def handler(self, signum, _frame=None):
        if self.signum is None:
            self.signum = signum
        if not self._deferred:
            raise ShutdownRequested(signum)

    def raise_if_requested(self) -> None:
        if self.signum is not None and not self._deferred:
            raise ShutdownRequested(self.signum)

    def deferred(self):
        guard = self

        class _Deferred:
            def __enter__(self_inner):
                guard._deferred += 1
                return guard

            def __exit__(self_inner, exc_type, _exc, _tb):
                guard._deferred -= 1
                if exc_type is None:
                    guard.raise_if_requested()
                return False

        return _Deferred()

    def install(self) -> None:
        import signal as _signal
        _signal.signal(_signal.SIGTERM, self.handler)
        _signal.signal(_signal.SIGINT, self.handler)


class PastEventSweepClock:
    """Run the past-event sweep at most once per ``every`` seconds."""

    def __init__(self, every: float = PAST_EVENT_SWEEP_S, clock=time.time, sweep=None):
        self.every = float(every)
        self._clock = clock
        self._sweep = sweep
        self.last_run = None

    def run_if_due(self, force: bool = False) -> bool:
        now = float(self._clock())
        if not force and self.last_run is not None and now - self.last_run < self.every:
            return False
        self.last_run = now
        sweep = self._sweep or deactivate_past_events
        try:
            sweep()
        except Exception as exc:
            log(f"  [SWEEP ERR] past-event sweep failed: {str(exc)[:120]}")
        return True

def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"[''`]","",s).lower()).strip("-")

MONTHS = {"january":1,"february":2,"march":3,"april":4,"may":5,"june":6,
          "july":7,"august":8,"september":9,"october":10,"november":11,"december":12,
          "jan":1,"feb":2,"mar":3,"apr":4,"jun":6,"jul":7,"aug":8,
          "sep":9,"oct":10,"nov":11,"dec":12}

def parse_date(text: str) -> str | None:
    now = datetime.now(timezone.utc)
    # Use Pacific time (westernmost contiguous US poker zone) as the floor so
    # US evening scrapes (after 00:00 UTC / 7 PM ET) never discard tonight's
    # dated tournaments before per-venue local_today() checks run.
    try:
        min_date = now.astimezone(ZoneInfo("America/Los_Angeles")).date()
    except Exception:
        min_date = (now - timedelta(hours=8)).date()
    m = re.search(r"\b(20\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b", text)
    if m: return m.group(0)
    m2 = re.search(r"\b("+"|".join(MONTHS)+r")\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(20\d\d))?", text, re.I)
    if m2:
        mo,day,yr = MONTHS[m2.group(1).lower()], int(m2.group(2)), int(m2.group(3) or now.year)
        try:
            dt = datetime(yr,mo,day,tzinfo=timezone.utc)
            # A source that omits the year does not authorize projecting a past
            # date into next year.  That turned an Oct 9 live panel into a
            # plausible-looking Oct 9, 2027 event on Oct 10, 2026.
            if dt.date() < min_date:
                return None
            return dt.strftime("%Y-%m-%d")
        except ValueError: pass
    m3 = re.search(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", text)
    if m3:
        mo,day = int(m3.group(1)), int(m3.group(2))
        yr = int(m3.group(3) or now.year)
        if yr < 100: yr += 2000
        if 1<=mo<=12 and 1<=day<=31:
            try:
                dt = datetime(yr,mo,day,tzinfo=timezone.utc)
                if dt.date() < min_date:
                    return None
                return dt.strftime("%Y-%m-%d")
            except ValueError: pass
    return None

DAYS_FULL = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday","Daily"]
DAY_MAP   = {"mon":"Monday","tue":"Tuesday","wed":"Wednesday","thu":"Thursday",
             "fri":"Friday","sat":"Saturday","sun":"Sunday","daily":"Daily",
             "nightly":"Daily","weekday":"Monday","weekend":"Saturday"}

def normalize_day(text: str) -> str:
    tl = text.lower()
    for d in DAYS_FULL:
        if d.lower() in tl: return d
    for k,v in DAY_MAP.items():
        if re.search(rf"\b{k}\b", tl): return v
    return "Daily"

def normalize_time(raw: str) -> str:
    m = re.search(
        r"(\d{1,2}:\d{2}\s*(?:a\.?\s*m\.?|p\.?\s*m\.?|[ap]\b)?|\b(?:1[0-2]|0?[1-9])\s*(?:a\.?\s*m\.?|p\.?\s*m\.?|[ap]\b))",
        str(raw or ""),
        re.I,
    )
    if not m: return ""
    t = re.sub(r"\s+", " ", m.group(1).upper().replace(".", "")).strip()
    t = re.sub(r"\b([AP])\s*M\b", r"\1M", t)
    if t.endswith("A"): t += "M"
    elif t.endswith("P"): t += "M"
    return t


_CANONICAL_TIME_RE = re.compile(
    r"^\s*(1[0-2]|0?[1-9])(?::([0-5][0-9]))?\s*([AaPp])\.?\s*[Mm]\.?\s*$")


def canonical_start_time(raw):
    """One spelling of a clock time: H:MMAM / H:MMPM (2026-12-01).

    start_time is part of the upsert key, so "4PM", "4:00PM" and "6:00 PM"
    from two sources were two rows for one event. Mirrors the database's
    public.pnm_canonical_start_time, which the table's BEFORE trigger applies
    to every write; this copy makes a batch collapse its own duplicates.
    Anything without a meridiem is returned as is (no guessing).
    """
    if raw is None:
        return raw
    m = _CANONICAL_TIME_RE.match(str(raw))
    if not m:
        return raw
    return f"{int(m.group(1))}:{m.group(2) or '00'}{m.group(3).upper()}M"


SCRAPED_TIME_FLOOR_MINUTES = 10 * 60
VERIFIED_MORNING_FLOOR_MINUTES = 8 * 60
POKERATLAS_SCHEDULE_URL_RE = re.compile(
    r"^https://(?:www\.)?pokeratlas\.com/poker-room/[^/?#\s]+/tournaments/?(?:[?#][^\s]*)?$",
    re.IGNORECASE,
)


def parse_start_time_minutes(raw: str | None) -> int:
    """Return local minutes after midnight without guessing a meridiem."""
    text = str(raw or "").strip()
    match = re.fullmatch(
        r"(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*([AP]M)?", text,
        re.IGNORECASE,
    )
    if match:
        hour = int(match.group(1))
        minute = int(match.group(2))
        period = (match.group(3) or "").upper()
        if period:
            if not 1 <= hour <= 12:
                return -1
            if period == "PM" and hour != 12:
                hour += 12
            elif period == "AM" and hour == 12:
                hour = 0
        elif hour > 23:
            return -1
        return hour * 60 + minute

    match = re.fullmatch(r"(\d{1,2})\s*([AP]M)", text, re.IGNORECASE)
    if not match:
        return -1
    hour = int(match.group(1))
    if not 1 <= hour <= 12:
        return -1
    period = match.group(2).upper()
    if period == "PM" and hour != 12:
        hour += 12
    elif period == "AM" and hour == 12:
        hour = 0
    return hour * 60


def has_verified_morning_source_evidence(
    start_time: str | None,
    source_url: str | None,
    source_type: str | None,
    html_hash: str | None,
    batch_id: str | None,
    quality: str | None,
    buy_in: int | None,
    scrape_timestamp: str | None,
) -> bool:
    """Authorize only source-labelled PokerAtlas 8:00-9:59 AM schedules.

    Generic HTML/PDF extraction is intentionally ineligible: that cohort is
    where midnight, CSS, promotion and currency fragments originated.
    """
    minutes = parse_start_time_minutes(start_time)
    if not VERIFIED_MORNING_FLOOR_MINUTES <= minutes < SCRAPED_TIME_FLOOR_MINUTES:
        return False
    if not re.search(r"AM\s*$", str(start_time or ""), re.IGNORECASE):
        return False
    if quality != "scraped_verified" or source_type != "pokeratlas":
        return False
    if not POKERATLAS_SCHEDULE_URL_RE.fullmatch(str(source_url or "").strip()):
        return False
    digest = str(html_hash or "")
    if not re.fullmatch(r"[0-9a-f]{64}", digest, re.IGNORECASE) or digest == "0" * 64:
        return False
    if not re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
        str(batch_id or ""), re.IGNORECASE,
    ):
        return False
    try:
        evidence_time = datetime.fromisoformat(
            str(scrape_timestamp or "").replace("Z", "+00:00")
        )
        if evidence_time.tzinfo is None:
            evidence_time = evidence_time.replace(tzinfo=timezone.utc)
        if evidence_time > datetime.now(timezone.utc):
            return False
    except (TypeError, ValueError):
        return False
    try:
        amount = int(buy_in) if buy_in is not None else 0
    except (TypeError, ValueError):
        return False
    floor = STRUCTURED_BUYIN_MIN if quality == "scraped_verified" else BUYIN_MIN
    return floor <= amount <= BUYIN_MAX


def is_servable_scraped_start_time(
    start_time: str | None,
    source_url: str | None,
    source_type: str | None,
    html_hash: str | None,
    batch_id: str | None,
    quality: str | None,
    buy_in: int | None,
    scrape_timestamp: str | None,
) -> bool:
    """Reject parsed pre-10 times unless exact morning evidence authorizes them."""
    minutes = parse_start_time_minutes(start_time)
    if minutes < 0 or minutes >= SCRAPED_TIME_FLOOR_MINUTES:
        return True
    return has_verified_morning_source_evidence(
        start_time, source_url, source_type, html_hash, batch_id, quality, buy_in,
        scrape_timestamp,
    )

def game_from(text: str) -> str:
    u = text.upper()
    # PokerAtlas uses this exact type for a rotation of two split-pot games;
    # it is neither NLH nor a single Omaha event.  Keep O8 alone out of this
    # combined-game branch.
    if re.search(r"\b(?:O8\s*/\s*S8|S8\s*/\s*O8)\b", u): return "Mixed"
    if "PLO" in u or "OMAHA" in u: return "PLO"
    if "MIXED" in u or "HORSE" in u: return "Mixed"
    if "STUD" in u: return "Stud"
    if "RAZZ" in u: return "Razz"
    if "BIG-O" in u or "BIG O" in u: return "Big-O"
    return "NLH"

def game_full_name(game_type: str) -> str:
    """Convert game type abbreviation to full human-readable name."""
    NAMES = {
        "NLH": "No Limit Hold'em", "PLO": "Pot Limit Omaha",
        "Mixed": "Mixed Game", "Stud": "Seven Card Stud",
        "Razz": "Razz", "Big-O": "Big-O",
        "Limit Holdem": "Limit Hold'em",
    }
    return NAMES.get(game_type, game_type)

def fmt_from(text: str) -> str | None:
    for f,pat in [("Mystery Bounty","mystery.?bounty"),("Progressive KO","progressive|PKO"),
                  ("Bounty","bounty"),("Deep Stack","deep.?stack"),("Turbo","turbo"),
                  ("Rebuy","rebuy"),("Freezeout","freezeout"),("Satellite","satellite")]:
        if re.search(pat, text, re.I): return f
    return None

# ── GTD-vs-BuyIn Discrimination ──────────────────────────────────────────────
# The scraper was capturing guaranteed prize pool amounts ($15K GTD → buy_in=15)
# as buy-in values. These helpers distinguish the two.

# Patterns that indicate a dollar amount is a GUARANTEED amount, not a buy-in
GTD_CONTEXT_RE = re.compile(
    r'\$\d[\d,]*\s*K?\s*(?:GTD|Guaranteed|guarantee|prize\s*pool|first\s*place|1st\s*place)',
    re.IGNORECASE
)
# Pattern: "$15K" (shorthand for $15,000 guaranteed)
DOLLAR_K_RE = re.compile(r'\$(\d{1,3})\s*K\b', re.IGNORECASE)
# Pattern: explicit buy-in label
BUYIN_LABEL_RE = re.compile(
    r'(?:buy[- ]?in|entry(?:\s*fee)?|registration)[:\s]*\$([\d,]+)',
    re.IGNORECASE
)

# Shared buy-in bounds. The old 20–5000 ceiling silently discarded every high
# roller / championship event ($10k, $25k, series main events); daily_venue_scraper.py
# used a different range again, so coverage depended on which scraper ran last.
BUYIN_MIN = 20
# A price PokerAtlas states in its own buy-in field (the dated calendar, the
# labelled weekly schedule) is not a number lifted from page text, so the $20
# floor that keeps blind levels and coupons out of parsed text does not apply.
# Small clubs run real $10 events: House of Kings, El Paso lists only $10
# freerolls and served no tournaments at all until 2026-11-29.
STRUCTURED_BUYIN_MIN = 5
BUYIN_MAX = 100000

# Amounts that appear on venue sites but are NEVER buy-ins:
#   $599  = PokerAtlas annual membership fee
#   $1099 = tech/software pricing artifact
#   $2011..$2026 = year numbers scraped as dollar amounts
#   $387/$229/$241/$202/$4591 = non-poker HTML price artifacts
KNOWN_CORRUPT_AMOUNTS = (
    {599, 1099, 387, 241, 229, 202, 4591}
    | set(range(2011, datetime.now(timezone.utc).year + 3))
)

_GTD_PREFIX_KM_RE = re.compile(
    r'\$\s*(\d+(?:\.\d+)?)\s*([KkMm])(?:\s*\.?\s*(?:GTD|Guaranteed|Guarantee)\b|\b(?=\s*(?:GTD|Guaranteed|Guarantee)\b))',
    re.IGNORECASE,
)
_GTD_PREFIX_NUM_RE = re.compile(
    r'\$\s*(\d{1,3}(?:,\d{3})+|\d{3,8})\s*\.?\s*(?:GTD|Guaranteed|Guarantee)\b',
    re.IGNORECASE,
)
_GTD_SUFFIX_KM_RE = re.compile(
    r'\b(?:GTD|Guaranteed|Guarantee)[\s:=-]{1,12}\$\s*(\d+(?:\.\d+)?)\s*([KkMm])\b',
    re.IGNORECASE,
)
_GTD_SUFFIX_NUM_RE = re.compile(
    r'\b(?:GTD|Guaranteed|Guarantee)[\s:=-]{1,12}\$\s*(\d{1,3}(?:,\d{3})+|\d{3,8})\b',
    re.IGNORECASE,
)


def extract_guaranteed_amount(text: str, buy_in: int | None = None) -> int | None:
    """Extract a guaranteed prize-pool amount without leaking across HTML into buy-in fields."""
    if not text:
        return None
    # Replace tags with ' | ' boundary separators so adjacent elements like
    # <span class="buy-in">$150</span><span>Guaranteed</span> never fuse into "$150 Guaranteed".
    plain = re.sub(r'<[^>]+>', ' | ', str(text))
    plain = re.sub(r'\s+', ' ', plain).strip()
    if not plain:
        return None

    candidate = None
    explicit_prefix = False
    m_pkm = _GTD_PREFIX_KM_RE.search(plain)
    if m_pkm:
        mult = 1_000_000 if m_pkm.group(2).lower() == 'm' else 1_000
        candidate = int(round(float(m_pkm.group(1)) * mult))
        explicit_prefix = True
    if candidate is None:
        m_pnum = _GTD_PREFIX_NUM_RE.search(plain)
        if m_pnum:
            candidate = int(m_pnum.group(1).replace(',', ''))
            explicit_prefix = True
    if candidate is None:
        m_skm = _GTD_SUFFIX_KM_RE.search(plain)
        if m_skm:
            mult = 1_000_000 if m_skm.group(2).lower() == 'm' else 1_000
            candidate = int(round(float(m_skm.group(1)) * mult))
    if candidate is None:
        m_snum = _GTD_SUFFIX_NUM_RE.search(plain)
        if m_snum:
            candidate = int(m_snum.group(1).replace(',', ''))

    if candidate is None or not (100 <= candidate <= 50_000_000):
        return None
    if buy_in is not None and candidate == buy_in and candidate < 500 and not explicit_prefix:
        return None
    return candidate


def extract_buyin_from_block(block: str) -> tuple:
    """Extract (buy_in, guaranteed) from a text block, correctly distinguishing the two.
    Returns (buy_in_int_or_None, guaranteed_int_or_None)."""
    gtd = extract_guaranteed_amount(block)
    buyin = None

    # Fallback: bare "$XK" shorthand when no explicit GTD keyword matched
    if gtd is None:
        km = DOLLAR_K_RE.search(block)
        if km:
            gtd = int(km.group(1)) * 1000

    # Step 2: Look for EXPLICIT buy-in label (strongest signal)
    bm = BUYIN_LABEL_RE.search(block)
    if bm:
        try:
            buyin = int(bm.group(1).replace(',', ''))
        except ValueError:
            pass

    # Step 3: If no explicit label, find dollar amounts that are NOT GTD
    if buyin is None:
        for m in re.finditer(r'\$(\d{1,3}(?:,\d{3})*)', block):
            amt = int(m.group(1).replace(',', ''))
            if amt < BUYIN_MIN or amt > BUYIN_MAX:
                continue

            if amt in KNOWN_CORRUPT_AMOUNTS:
                continue

            # Check if this specific $ amount is followed by K (shorthand for thousands)
            end_pos = m.end()
            after = block[end_pos:end_pos+5].strip()
            if after and after[0].upper() == 'K':
                # This is a "$XK" shorthand (GTD), not a buy-in
                if gtd is None:
                    gtd = amt * 1000
                continue

            # Check if this $ amount is immediately near GTD/Guaranteed context
            context_start = max(0, m.start() - 5)
            context_end = min(len(block), m.end() + 40)
            context = block[context_start:context_end]
            if re.search(r'(?:GTD|Guaranteed|guarantee|prize|pool|1st|first)', context, re.I):
                # This amount is associated with a guarantee — skip as buy-in
                if gtd is None:
                    try:
                        gtd = amt
                    except:
                        pass
                continue

            # This dollar amount is NOT near a GTD keyword — likely a buy-in
            buyin = amt
            break  # Take the first non-GTD amount

    # Sanity check: buy-in should be reasonable for a real tournament.
    # $1-$19 are likely blind levels; above BUYIN_MAX is almost certainly a GTD.
    if buyin is not None and (buyin < BUYIN_MIN or buyin > BUYIN_MAX):
        buyin = None

    return (buyin, gtd)

def sanitize_tournament_name(name: str | None) -> str | None:
    """Remove HTML fragments, CSS selectors, and junk from scraped tournament names."""
    if not name:
        return None
    name = str(name).strip()
    # Bound entity decoding so multiply encoded CSS/JS cannot
    # become a persisted event title before a later consumer decodes it.
    for _ in range(8):
        decoded = html_lib.unescape(name)
        if decoded == name:
            break
        name = decoded
    code_artifact = re.compile(
        r'\b(?:text-decoration|font-(?:size|family|weight)|display|background(?:-color)?|text-align|line-height|z-index)\s*:'
        r'|\bcolor\s*:\s*(?:var\s*\(|rgba?\s*\(|#[\da-f])'
        r'|@(?:media|supports|font-face)\b'
        r'|\b(?:document|window)\.(?:querySelector|addEventListener|__\w+)'
        r'|\bmodule\.exports|[{}]', re.I,
    )
    if code_artifact.search(name):
        return None
    name = re.sub(r"[\u2012-\u2015]", " - ", name)
    name = re.sub(r"\s+", " ", name)
    # Reject names containing HTML tags
    if '<' in name or '>' in name:
        return None
    # Reject CSS/DOM selectors and class names
    JUNK_PATTERNS = [
        r'class=', r'elementor-', r'wix-', r'application/', r'row-unique',
        r'</script>', r'</div>', r'<script', r'type=', r'src=',
        r'data-', r'style=', r'id=', r'href=',
        r'card-kh', r'card-rank', r'card-suit',  # Playing card CSS classes
        r'text-align', r'zn-row', r'simcal-', r'gb-text', r'calendardiv',
        r'aria-hidden', r'tournamententry', r'container ', r'</p>',
        r'wixui-', r'font_2', r'font_7', r'font_8',
        r'social-wall-stream', r'social-wall-', r'sqs-html-content', r'sqs-block-',
        r'webpack', r'module.exports', r'window.__', r'data-hook=',
    ]
    name_lower = name.lower()
    for pat in JUNK_PATTERNS:
        if pat in name_lower:
            return None
    # Reject names that end with backslash (truncated DOM content)
    if name.strip().endswith('\\'):
        return None
    # Reject if name is just a short artifact
    if name.strip().lower() in (
        'image', 'none', 'null', 'undefined', '', 'details', 'date',
        'nlh', 'plo', 'omaha', 'start', 'title', 'description',
        'en-us', 'en_us', 'canonical', 'listitem', 'header', 'slug',
        'mini', 'single_item_id', '_updateddate', 'pro_version_enabled',
        '@context', '@type', '@id', 'false', 'true', 'content', 'comp-jv7a5ybk',
        'color: #ffffff', 'agency_aps_iframe', 'eventattendancemode',
        'at-above-post addthis_tool', 'em texas hold', 'em friday @ 7pm hold',
        'script', "t miss out on the best promotion in town, the big blind",
    ):
        return None
    # A source URL is provenance, never an event title.
    if re.fullmatch(r'https?://\S+', name.strip(), re.I):
        return None
    # Reject names that are just numbers/symbols (e.g. ":315851,")
    if re.match(r'^[:\d,\s]+$', name.strip()):
        return None
    # Reject names starting with '>' (HTML fragment)
    if name.strip().startswith('>'):
        return None
    # Reject names starting with '_' (internal field names)
    if name.strip().startswith('_'):
        return None
    # Reject date strings mistakenly captured as names (e.g. "2026-04-18 14:05:00")
    if re.match(r'^\d{4}-\d{2}-\d{2}', name.strip()):
        return None
    return name.strip()[:200]

def make_default_tournament_name(game_type: str, start_time: str, buy_in, fmt: str = None) -> str:
    """Generate a descriptive default name when no tournament name was scraped.
    Format: 'No Limit Hold'em 2:00 PM $100 Buy In'"""
    full_game = game_full_name(game_type or 'NLH')
    prefix = f"{fmt} " if fmt else ""
    time_str = start_time or ''
    if buy_in:
        return f"{prefix}{full_game} {time_str} ${buy_in} Buy In".strip()
    else:
        return f"{prefix}{full_game} {time_str}".strip()

TOURN_KW = re.compile(
    r"tournament|tourney|buy.?in|\$\d{2,}.*?(?:buy|entry)|bounty|freeroll|"
    r"freezeout|rebuy|deep.?stack|daily poker|poker schedule|nlh|no.limit|"
    r"weekly poker|event schedule|holdem", re.I
)
def has_tourn(html: str) -> bool:
    return bool(TOURN_KW.search(html[:250000]))


def anti_hallucination_ok(records: list) -> bool:
    if len(records) < 3: return True
    # Nearly all-round buy-ins are a sign of a text parser lifting numbers off
    # a page, so only prices a parser GUESSED (scraped_inferred) are judged.
    # A structured source states the price in a field, and high-limit rooms
    # really do price in hundreds: on 2026-11-29 Wynn's 157 PokerAtlas
    # calendar dates ($1,100, $1,600, $600, $800 ...) were 95.5% round and
    # the whole room was dropped, leaving it with no schedule.
    buyins = [r["buy_in"] for r in records
              if r.get("buy_in") and r.get("data_quality") != "scraped_verified"]
    if len(buyins) >= 5 and sum(1 for b in buyins if b%100==0)/len(buyins) > 0.95:
        return False
    slots = [f"{r.get('day_of_week')}-{r.get('event_date')}-{r.get('start_time')}" for r in records]
    if len(slots) > 5 and len(set(slots)) == 1: return False
    
    # Layer 5: Detect fake casino phones leaking into names
    for r in records:
        text = str(r.get('tournament_name', '')).strip()
        if text.endswith('5555') or text.endswith('0000'): return False
    return True

def dedup_key(r: dict) -> str:
    # For recurring templates, the weekday is the schedule identity. Once an
    # occurrence has a real date, the date is authoritative and a generic
    # "Daily" label must not coexist with an exact weekday copy of that event.
    event_date = str(r.get("event_date") or "")
    schedule_identity = (
        event_date if event_date and event_date != "1970-01-01"
        else str(r.get("day_of_week") or "")
    )
    return (f"{schedule_identity}-"
            f"{r.get('start_time')}-{r.get('buy_in')}-{r.get('game_type')}")


def collapse_occurrence_duplicates(records: list[dict]) -> list[dict]:
    """Collapse public-equivalent dates, retaining the broad Daily schedule.

    Keyed on the venue's id, never its display name: one venue is one schedule
    whatever it is called. (The table's upsert key still includes venue_name,
    so a renamed venue's next read inserts new rows; deactivate_stale_rows
    retires the old-name copy after a complete read of the same source.)
    """
    collapsed: list[dict] = []
    positions: dict[tuple, int] = {}

    def preference(row: dict) -> tuple:
        day = str(row.get("day_of_week") or "").strip().lower()
        return (
            bool(row.get("human_verified")),
            row.get("data_quality") == "scraped_verified",
            day == "daily",
            bool(sanitize_tournament_name(row.get("tournament_name"))),
        )

    for row in records:
        key = (
            row.get("venue_id") if row.get("venue_id") is not None
            else ("name", row.get("venue_name")),
            dedup_key(row),
        )
        position = positions.get(key)
        if position is None:
            positions[key] = len(collapsed)
            collapsed.append(row)
        elif preference(row) > preference(collapsed[position]):
            collapsed[position] = row
    return collapsed


STATE_TZ = {
    "AK": "America/Anchorage", "AL": "America/Chicago", "AR": "America/Chicago",
    "AZ": "America/Phoenix",   "CA": "America/Los_Angeles", "CO": "America/Denver",
    "CT": "America/New_York",  "DC": "America/New_York",   "DE": "America/New_York",
    "FL": "America/New_York",  "GA": "America/New_York",   "HI": "Pacific/Honolulu",
    "IA": "America/Chicago",   "ID": "America/Denver",     "IL": "America/Chicago",
    "IN": "America/Indiana/Indianapolis", "KS": "America/Chicago",
    "KY": "America/New_York",  "LA": "America/Chicago",    "MA": "America/New_York",
    "MD": "America/New_York",  "ME": "America/New_York",   "MI": "America/Detroit",
    "MN": "America/Chicago",   "MO": "America/Chicago",    "MS": "America/Chicago",
    "MT": "America/Denver",    "NC": "America/New_York",   "ND": "America/Chicago",
    "NE": "America/Chicago",   "NH": "America/New_York",   "NJ": "America/New_York",
    "NM": "America/Denver",    "NV": "America/Los_Angeles","NY": "America/New_York",
    "OH": "America/New_York",  "OK": "America/Chicago",    "OR": "America/Los_Angeles",
    "PA": "America/New_York",  "RI": "America/New_York",   "SC": "America/New_York",
    "SD": "America/Chicago",   "TN": "America/Chicago",    "TX": "America/Chicago",
    "UT": "America/Denver",    "VA": "America/New_York",   "VT": "America/New_York",
    "WA": "America/Los_Angeles","WI": "America/Chicago",   "WV": "America/New_York",
    "WY": "America/Denver",
}

def parse_age(text: str) -> int | None:
    """Age minimum ONLY when the source text states it explicitly.

    (Replaces infer_age, which guessed 18/21 from the venue's state and was
    stored as if scraped. A state guess is not evidence.)
    """
    t = (text or "").lower()
    if "must be 18" in t or "18+" in t or "18 or older" in t: return 18
    if "must be 21" in t or "21+" in t or "21 or older" in t: return 21
    m = re.search(r"must be (?:at least )?(\d{2})\b", t)
    if m:
        v = int(m.group(1))
        if 18 <= v <= 21: return v
    return None

def completeness_score(row: dict) -> int:
    RICH_FIELDS = ["tournament_name", "starting_stack", "level_duration_minutes",
                   "rebuy_addon", "late_registration", "guaranteed", "format",
                   "max_entries", "bounty_amount", "structure_sheet_url",
                   "payout_levels", "age_requirement", "timezone"]
    BASE_FIELDS = ["buy_in", "game_type", "day_of_week", "start_time", "event_date"]
    rich = sum(1 for f in RICH_FIELDS if row.get(f) not in (None, "", 0))
    base = sum(1 for f in BASE_FIELDS if row.get(f) not in (None, "", 0))
    score = (rich / 13) * 70 + (base / 5) * 30
    return min(100, round(score))

def local_today(tz_name: str | None = None):
    """Today at the venue, using Eastern when its timezone is unknown."""
    name = tz_name or "America/New_York"
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo(name)).date()
    except Exception:
        # No tzdata available — approximate US/Eastern (UTC-5/-4); never UTC.
        return (datetime.now(timezone.utc) - timedelta(hours=5)).date()

def has_source_date(row: dict) -> bool:
    """Weekday text is not evidence of a particular occurrence."""
    return (not row.get("is_recurring")
            and "pnm_recurring_projection" not in (row.get("flags") or [])
            and weekday_label(row.get("event_date")) is not None)


def weekday_label(event_date) -> str | None:
    """Title Case weekday of an ISO date (or date object), None when undated.

    The sentinel 1970-01-01 marks an undated recurring template and has no
    weekday of its own.
    """
    if not event_date:
        return None
    try:
        d = event_date if isinstance(event_date, date) else date.fromisoformat(str(event_date)[:10])
    except (TypeError, ValueError):
        return None
    if d.isoformat() == "1970-01-01":
        return None
    return ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")[d.weekday()]

# ── Record factory  ──────────────────────────────────────────────────────────

def make_rec(venue_name:str, venue_id, batch_id:str, day:str, event_date,
             start_time:str, buy_in:int, game_type:str, fmt, guaranteed,
             tournament_name, source_url:str, source_type:str, html_hash:str,
             starting_stack=None, level_duration_minutes=None, rebuy_addon=None, late_reg=None,
             max_entries=None, min_players=None, bounty=None, sat_to=None,
             payout=None, struct_url=None, age=None, tz=None, n_levels=None, state="",
             quality: str = "scraped_inferred",
             buyin_labelled: bool = False) -> dict | None:
    ts = datetime.now(timezone.utc).isoformat()
    clean_name = sanitize_tournament_name(tournament_name)
    if tournament_name is not None and str(tournament_name).strip() and not clean_name:
        return None
    effective_quality = quality if quality in (
        "scraped_verified", QUALITY_INFERRED,
    ) else QUALITY_INFERRED
    if not is_servable_scraped_start_time(
        start_time, source_url, source_type, html_hash, batch_id,
        effective_quality, buy_in, ts,
    ):
        return None
    # High rollers are valid poker events, so there is no global dollar cap.
    # But heuristic/unverified extraction above $5,000 must carry three local
    # pieces of evidence: an explicit buy-in label, a clean source-provided
    # event name, and a real source URL. This blocks CSS/price/guarantee text
    # from becoming a five-figure entry fee while preserving structured rows.
    if (
        buy_in is not None
        and int(buy_in) > 5000
        and effective_quality == QUALITY_INFERRED
        and (
            not buyin_labelled
            or not clean_name
            or not re.search(r"[A-Za-z]{3}", clean_name)
            or not _normalized_url_host(source_url)
            or not str(source_type or "").strip()
        )
    ):
        return None
    try:
        age_val = int(age) if age not in (None, "", 0) else None
        if age_val is not None and not (18 <= age_val <= 21): age_val = None
    except (TypeError, ValueError):
        age_val = None
    # Defensive guarantee normalization: recover explicit "$XK Gtd" from the
    # event name and reject legacy buy-in echoes (e.g. guaranteed=60 on $60
    # buy-in "$1K Gtd. NLH").
    effective_gtd = guaranteed
    try:
        effective_gtd = int(effective_gtd) if effective_gtd not in (None, "", 0) else None
    except (TypeError, ValueError):
        effective_gtd = None
    name_gtd = extract_guaranteed_amount(clean_name or "", buy_in=buy_in)
    if name_gtd is not None and (
        effective_gtd is None
        or (buy_in is not None and effective_gtd == buy_in and effective_gtd < name_gtd)
    ):
        effective_gtd = name_gtd
    elif (
        effective_gtd is not None
        and buy_in is not None
        and effective_gtd == buy_in
        and effective_gtd < 500
        and name_gtd != effective_gtd
    ):
        effective_gtd = None
    if effective_gtd is not None and not (100 <= effective_gtd <= 50_000_000):
        effective_gtd = None

    r = {
        "venue_id": venue_id,
        "venue_name": venue_name,
        # venue_daily_tournaments.day_of_week is NOT NULL. A dated listing with
        # no day label takes the weekday of its own event_date ("Friday"), the
        # same Title Case label every other dated row carries; only an undated
        # listing with no label is "Daily".
        "day_of_week": day or weekday_label(event_date) or "Daily",
        "event_date": event_date or "1970-01-01",  # sentinel for recurring (NULL breaks upsert key)
        "start_time": start_time,
        "buy_in": buy_in,
        "game_type": game_type,
        "format": fmt,
        "guaranteed": effective_gtd,
        "starting_stack": int(starting_stack) if starting_stack and int(starting_stack) >= 1000 else None,
        # NEVER default to 20 minutes just because a level count was found —
        # that fabricated value was published and inflated completeness_score.
        "level_duration_minutes": int(level_duration_minutes) if level_duration_minutes else None,
        "number_of_levels": int(n_levels) if n_levels else None,
        "rebuy_addon": str(rebuy_addon)[:200] if rebuy_addon else None,
        "late_registration": str(late_reg)[:200] if late_reg else None,
        "max_entries": int(max_entries) if max_entries else None,
        "min_players_to_run": int(min_players) if min_players else None,
        "bounty_amount": int(bounty) if bounty else None,
        "satellite_to": str(sat_to)[:200] if sat_to else None,
        "payout_levels": str(payout)[:200] if payout else None,
        "structure_sheet_url": struct_url,
        "age_requirement": age_val,
        # NULL when the state is unknown — defaulting to Eastern published a
        # 3-hour error for every Nevada/California venue.
        "timezone": tz or STATE_TZ.get((state or "").upper()) or None,
        "tournament_name": clean_name or make_default_tournament_name(game_type, start_time, buy_in, fmt),
        "source_url": source_url,
        "scrape_source": source_type,
        "scrape_html_hash": html_hash,
        "scrape_timestamp": ts,
        "scrape_batch_id": batch_id,
        # Provenance, not a rubber stamp: 'scraped_verified' is reserved for
        # structured extractions (__NEXT_DATA__ JSON, labelled buy-in fields).
        # Regex/heuristic block parses are 'scraped_inferred'.
        "data_quality": effective_quality,
        "human_verified": False,
        # A day label on a specifically dated listing describes that date; it
        # does not make the event a weekly template.  Only undated schedules
        # are recurring. They are metadata, never publishable dates.
        "is_recurring": bool(day and not event_date),
        "is_special_event": False,
        "best_scrape_url": source_url,
        "scrape_fail_count": 0,
        "flags": [],
        "is_active": True,
        "last_scraped": ts,
    }
    r["scrape_completeness_score"] = completeness_score(r)
    return r

# ── Supabase ─────────────────────────────────────────────────────────────────
def sb_get(path: str, params: str = "") -> list:
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/{path}{params}",
            headers={"apikey":SUPABASE_KEY,"Authorization":f"Bearer {SUPABASE_KEY}"}
        )
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read()) or []
    except Exception as e:
        log(f"  [SB_GET ERR] {e}"); return []


def sb_get_checked(path: str, params: str = "") -> list | None:
    """GET rows when an empty result must remain distinct from a read error."""
    global WRITE_FAILURES
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/{path}{params}",
            headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"},
        )
        with urllib.request.urlopen(req, timeout=20) as response:
            body = json.loads(response.read() or b"[]")
        if not isinstance(body, list):
            raise ValueError("expected a JSON row array")
        return body
    except Exception as exc:
        WRITE_FAILURES += 1
        log(f"  [SB_GET ERR] required {path} read failed: {str(exc)[:160]}")
        return None

# Write-failure counters — surfaced in the cycle summary, the heartbeat and the
# process exit code so a run that wrote nothing can never look like a success.
WRITE_FAILURES = 0

_PRESERVABLE_RICH_COLUMNS = (
    "starting_stack",
    "level_duration_minutes",
    "number_of_levels",
    "rebuy_addon",
    "late_registration",
    "max_entries",
    "min_players_to_run",
    "bounty_amount",
    "satellite_to",
    "payout_levels",
    "structure_sheet_url",
)


def merge_pa_next_data_rich_fields(recs: list, next_data_recs: list) -> int:
    """Enrich weekly/calendar PA rows with rich fields parsed from __NEXT_DATA__
    without dropping or replacing the full weekly schedule."""
    if not recs or not next_data_recs:
        return 0
    by_slot = {}
    for nd in next_data_recs:
        if not isinstance(nd, dict):
            continue
        norm_time = str(canonical_start_time(nd.get("start_time")) or nd.get("start_time") or "").strip().lower()
        key = (norm_time, nd.get("buy_in"))
        if key[0]:
            by_slot.setdefault(key, nd)
    enriched = 0
    for r in recs:
        if not isinstance(r, dict):
            continue
        norm_time = str(canonical_start_time(r.get("start_time")) or r.get("start_time") or "").strip().lower()
        key = (norm_time, r.get("buy_in"))
        src = by_slot.get(key)
        if not src:
            continue
        changed = False
        for col in (*_PRESERVABLE_RICH_COLUMNS, "guaranteed"):
            if r.get(col) is None and src.get(col) is not None:
                r[col] = src[col]
                changed = True
        if changed:
            enriched += 1
    return enriched


def sb_upsert(table: str, records: list) -> int:
    """Upsert and return the number of rows PostgREST ACTUALLY persisted.

    Previously returned len(records) (rows SENT) under Prefer: return=minimal,
    so rows dropped by triggers/RLS still counted towards the audit trail.
    """
    global WRITE_FAILURES
    if not records: return 0
    # Prevent NULL-clobbering previously enriched rich tournament columns on
    # daily schedule re-upserts while preserving PostgREST PGRST102 uniform keys
    # per request by grouping batches by their non-null rich-column signature.
    if table == "venue_daily_tournaments":
        groups: dict[tuple, list] = {}
        for rec in records:
            if not isinstance(rec, dict):
                continue
            cleaned = {
                k: v for k, v in rec.items()
                if not (k in _PRESERVABLE_RICH_COLUMNS and v is None)
            }
            sig = tuple(sorted(k for k in _PRESERVABLE_RICH_COLUMNS if k in cleaned))
            groups.setdefault(sig, []).append(cleaned)
        if len(groups) > 1:
            return sum(sb_upsert(table, grp) for grp in groups.values())
        if len(groups) == 1:
            records = next(iter(groups.values()))
    # PostgREST requires EVERY object in a bulk upsert to carry an identical key
    # set; a heterogeneous batch is rejected whole with
    #   PGRST102 "All object keys must match".
    # The record builders emit different keys depending on which source matched
    # (structured JSON vs heuristic parse vs PDF), so real batches were mixed and
    # every one failed -- 0/851 rows written on 2026-08-12 even with a healthy
    # browser session. Normalise to the union of keys, filling gaps with None so
    # a missing key means NULL rather than dropping the row.
    try:
        key_union = set()
        for r in records:
            key_union.update(r.keys())
        if any(len(r) != len(key_union) for r in records):
            records = [{k: r.get(k) for k in key_union} for r in records]
    except Exception as _norm_err:
        log(f"  [UPSERT] key normalisation skipped: {str(_norm_err)[:80]}")
    # Transient-fault retry (2026-08-14): a single SSLV3_ALERT_BAD_RECORD_MAC
    # flake dropped a whole 100-row batch — Commerce parsed 48 correct rows but
    # only the 12 in the surviving batch reached the DB, so the venue published
    # Monday+Sunday only until the next 24h cycle. A one-off network hiccup must
    # never cost a day of coverage. HTTP errors are deterministic and are NOT
    # retried; only network-layer exceptions are.
    _attempts = 3
    for _try in range(_attempts):
        try:
            url = f"{SUPABASE_URL}/rest/v1/{table}?on_conflict={urllib.parse.quote(ON_CONFLICT)}"
            hdrs = {**SB_HDRS, "Prefer": "resolution=merge-duplicates,return=representation"}
            req = urllib.request.Request(
                url, data=json.dumps(records).encode(), method="POST", headers=hdrs
            )
            with urllib.request.urlopen(req, timeout=60) as r:
                if r.status not in (200, 201):
                    WRITE_FAILURES += 1
                    log(f"  [UPSERT ERR] HTTP {r.status} — 0 of {len(records)} rows written")
                    return 0
                try:
                    body = json.loads(r.read() or b"[]")
                    written = len(body) if isinstance(body, list) else 0
                except Exception:
                    written = 0
                if written != len(records):
                    WRITE_FAILURES += 1
                    log(f"  [UPSERT MISMATCH] sent {len(records)} → {written} rows persisted")
                return written
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8","ignore")[:300]
            WRITE_FAILURES += 1
            log(f"  [UPSERT ERR] HTTP {e.code}: {body}"); return 0
        except Exception as e:
            if _try < _attempts - 1:
                log(f"  [UPSERT RETRY {_try+1}/{_attempts-1}] {str(e)[:100]}")
                time.sleep(3 * (_try + 1))
                continue
            WRITE_FAILURES += 1
            log(f"  [UPSERT ERR] {e} (after {_attempts} attempts)"); return 0
    return 0

def sb_patch_venue(vid: int, patch: dict) -> bool:
    """PATCH poker_venues. Returns True only when the write was accepted."""
    global WRITE_FAILURES
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/poker_venues?id=eq.{vid}",
            data=json.dumps(patch).encode(), method="PATCH", headers=SB_HDRS
        )
        with urllib.request.urlopen(req, timeout=20) as r:
            if r.status in (200, 201, 204): return True
            WRITE_FAILURES += 1
            log(f"  [VENUE PATCH ERR] venue {vid} HTTP {r.status}")
            return False
    except urllib.error.HTTPError as e:
        WRITE_FAILURES += 1
        log(f"  [VENUE PATCH ERR] venue {vid} HTTP {e.code}: {e.read().decode('utf-8','ignore')[:200]}")
        return False
    except Exception as e:
        WRITE_FAILURES += 1
        log(f"  [VENUE PATCH ERR] venue {vid}: {str(e)[:120]}")
        return False

def sb_patch_rows(table: str, filter_params: str, patch: dict) -> bool:
    """PATCH arbitrary rows, retrying transient database/transport failures.

    These updates are idempotent.  A brief Postgres statement timeout after a
    large upsert must not turn a completely persisted scrape into a degraded
    cycle, but deterministic contract errors still fail immediately.
    """
    global WRITE_FAILURES
    attempts = 3
    for attempt in range(attempts):
        try:
            req = urllib.request.Request(
                f"{SUPABASE_URL}/rest/v1/{table}{filter_params}",
                data=json.dumps(patch).encode(), method="PATCH", headers=SB_HDRS
            )
            with urllib.request.urlopen(req, timeout=30) as response:
                if response.status in (200, 201, 204):
                    return True
                detail = f"unexpected HTTP {response.status}"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "ignore")[:300]
            transient = exc.code in (500, 502, 503, 504) and any(
                marker in detail.lower()
                for marker in ("57014", "statement timeout", "temporarily unavailable")
            )
            if transient and attempt < attempts - 1:
                log(f"  [PATCH RETRY {attempt + 1}/{attempts - 1}] {table} HTTP {exc.code}: {detail[:160]}")
                time.sleep(2 * (attempt + 1))
                continue
            WRITE_FAILURES += 1
            log(f"  [PATCH ERR] {table} HTTP {exc.code}: {detail[:200]}")
            return False
        except Exception as exc:
            detail = str(exc)[:200]
            if attempt < attempts - 1:
                log(f"  [PATCH RETRY {attempt + 1}/{attempts - 1}] {table}: {detail[:120]}")
                time.sleep(2 * (attempt + 1))
                continue
            WRITE_FAILURES += 1
            log(f"  [PATCH ERR] {table}: {detail[:120]}")
            return False

        WRITE_FAILURES += 1
        log(f"  [PATCH ERR] {table}: {detail}")
        return False
    return False


def sb_patch_exact_row(table: str, row_id: object, patch: dict) -> bool:
    """Patch one pre-read row and verify that exact identity was returned."""
    global WRITE_FAILURES
    expected = str(row_id or "").strip()
    if not expected:
        WRITE_FAILURES += 1
        log(f"  [PATCH ERR] {table}: missing exact row id")
        return False
    encoded = urllib.parse.quote(expected, safe="-")
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/{table}?id=eq.{encoded}",
            data=json.dumps(patch).encode(), method="PATCH",
            headers={**SB_HDRS, "Prefer": "return=representation"},
        )
        with urllib.request.urlopen(req, timeout=30) as response:
            if response.status not in (200, 201):
                raise RuntimeError(f"unexpected HTTP {response.status}")
            returned = json.loads(response.read() or b"[]")
        confirmed = {
            str(row.get("id")) for row in returned
            if isinstance(row, dict) and row.get("id") is not None
        } if isinstance(returned, list) else set()
        if confirmed != {expected} or len(returned) != 1:
            raise RuntimeError(
                f"expected exact id {expected}, confirmed {sorted(confirmed)}"
            )
        return True
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "ignore")[:200]
        log(f"  [PATCH ERR] {table} id={expected} HTTP {exc.code}: {detail}")
    except Exception as exc:
        log(f"  [PATCH ERR] {table} id={expected}: {str(exc)[:200]}")
    WRITE_FAILURES += 1
    return False

def deactivate_stale_rows(vid, batch_id: str, stale_days: int = 14,
                          superseded_sources=()) -> bool:
    """Mark rows for a venue that this run did NOT re-confirm as inactive.

    Only called for venues that actually returned records or whose source
    explicitly confirmed an empty schedule (persist_confirmed_empty_schedules),
    so a fetch failure can never wipe good data. Without this, cancelled tournaments (and rows
    minted from a Cloudflare error page) stayed is_active=true forever.

    ``superseded_sources`` names the ``scrape_source`` values this run read
    COMPLETELY for the venue (see scrape_venue's ``complete_sources``). The
    source has just listed everything it lists, so an active row of that
    source that this batch did not re-confirm is retired now, at any age:
    a cancelled or renamed event, a venue rename's old copy (2967 Island
    Casino, 2026-11-29), or a schedule PokerAtlas now says is empty (1969
    Muskegon and 2973 Owosso kept 20 rows live under "no tournaments"). Rows
    of any other source, and every row after a partial read, keep the
    ``stale_days`` grace.

    Fetch IDs first and patch small exact-ID groups.  A broad filtered PATCH
    repeatedly exhausted PostgREST's statement timeout immediately after a
    successful upsert, even when the filter ultimately matched zero rows.
    """
    if not vid or not batch_id:
        return False

    superseded = {str(source) for source in (superseded_sources or ()) if source}
    cutoff = datetime.now(timezone.utc) - timedelta(days=stale_days)
    stale_ids = []
    superseded_count = 0
    offset = 0
    page_size = 500
    while True:
        params = (
            f"?venue_id=eq.{int(vid)}&is_active=eq.true"
            f"&select=id,scrape_batch_id,last_scraped,scrape_source"
            f"&order=id.asc&limit={page_size}&offset={offset}"
        )
        rows = sb_get_checked("venue_daily_tournaments", params)
        if rows is None:
            return False
        for row in rows:
            if row.get("scrape_batch_id") == batch_id:
                continue
            if row.get("id") is not None and str(row.get("scrape_source") or "") in superseded:
                stale_ids.append(row["id"])
                superseded_count += 1
                continue
            raw_scraped = str(row.get("last_scraped") or "").strip()
            try:
                scraped_at = datetime.fromisoformat(raw_scraped.replace("Z", "+00:00"))
                if scraped_at.tzinfo is None:
                    scraped_at = scraped_at.replace(tzinfo=timezone.utc)
                is_stale = scraped_at < cutoff
            except (TypeError, ValueError):
                is_stale = True
            if is_stale and row.get("id") is not None:
                stale_ids.append(row["id"])
        if len(rows) < page_size:
            break
        offset += page_size

    for index in range(0, len(stale_ids), 50):
        ids = ",".join(
            urllib.parse.quote(str(row_id), safe="-")
            for row_id in stale_ids[index:index + 50]
        )
        if not sb_patch_rows(
            "venue_daily_tournaments",
            f"?id=in.({ids})&is_active=eq.true",
            {"is_active": False},
        ):
            return False
    if stale_ids:
        log(f"  [STALE] Deactivated {len(stale_ids)} old rows for venue {vid}"
            + (f" ({superseded_count} no longer listed by {', '.join(sorted(superseded))})"
               if superseded_count else ""))
    return True

def latest_local_today():
    """The furthest-ahead local date among the US zones this daemon writes."""
    zones = set(STATE_TZ.values()) | {"America/New_York"}
    return max(local_today(zone) for zone in zones)


def row_event_has_passed(row: dict, today_by_zone: dict | None = None) -> bool:
    """True when a dated row's date is before ITS venue's local today.

    One US/Eastern date for every row retired a Pacific venue's tonight event
    at 9 pm Pacific. A row with no zone keeps the US/Eastern anchor.
    """
    raw = str(row.get("event_date") or "")[:10]
    try:
        event_day = date.fromisoformat(raw)
    except ValueError:
        return False
    if event_day.isoformat() == "1970-01-01":
        return False
    zone = str(row.get("timezone") or "").strip() or None
    cache = today_by_zone if today_by_zone is not None else {}
    if zone not in cache:
        cache[zone] = local_today(zone)
    return event_day < cache[zone]


def deactivate_past_events(max_rows: int = 5000) -> bool:
    """Retire dated rows whose event_date has passed in the venue's own zone.

    Runs at least hourly (PastEventSweepClock) during and between cycles. It
    used to run once per 28-31 h cycle, which left 108 rows dated 2026-11-28
    live on the evening of 2026-11-29.

    Excludes the 1970-01-01 sentinel used for undated recurring templates and
    uses bounded exact-ID updates.  The former single UPDATE currently matches
    tens of thousands of historical rows and exceeds PostgREST's statement
    timeout before it can retire any of them. Candidates are read in id order
    by keyset, because a western row dated "yesterday in the East" is kept and
    must not stall the page loop.
    """
    newest_today = latest_local_today().isoformat()
    today_by_zone: dict = {}
    total = 0
    page_size = 50
    after_id = None
    while total < max_rows:
        params = (
            f"?event_date=lt.{newest_today}&event_date=gt.1970-01-01"
            f"&is_active=eq.true&select=id,event_date,timezone"
            f"&order=id.asc&limit={page_size}"
        )
        if after_id is not None:
            params += f"&id=gt.{urllib.parse.quote(str(after_id), safe='-')}"
        rows = sb_get_checked("venue_daily_tournaments", params)
        if rows is None:
            return False
        if not rows:
            break
        ids = [
            row.get("id") for row in rows
            if row.get("id") is not None and row_event_has_passed(row, today_by_zone)
        ][: max_rows - total]
        if ids:
            encoded_ids = ",".join(urllib.parse.quote(str(row_id), safe="-") for row_id in ids)
            if not sb_patch_rows(
                "venue_daily_tournaments",
                f"?id=in.({encoded_ids})&is_active=eq.true",
                {"is_active": False},
            ):
                return False
            total += len(ids)
        after_id = rows[-1].get("id")
        if len(rows) < page_size or after_id is None:
            break

    if total:
        log(f"  [SWEEP] Deactivated {total} rows whose event_date has passed in their own time zone")
    if total >= max_rows:
        log(f"  [SWEEP] Reached the {max_rows}-row safety cap; backlog continues next sweep")
    return True


def deactivate_stale_recurring_projections(stale_days: int = 7, *, generated_only: bool = False) -> bool:
    """Retire legacy generated dates and stale recurring templates.

    Dated source events are not affected. Expanded schedule children carry the
    pnm_recurring_projection flag, while legacy/unexpanded templates carry
    is_recurring=true. A recent weekly read never proves a generated date.
    The writer replaces flags on dated upsert. Repeat the predicate on PATCH
    so a newly confirmed occurrence cannot be retired by a stale candidate ID.
    """
    cutoff = (datetime.now(timezone.utc) - timedelta(days=stale_days)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    projection_json = urllib.parse.quote(
        json.dumps(["pnm_recurring_projection"], separators=(",", ":")), safe=""
    )
    identities = (f"flags=cs.{projection_json}",) if generated_only else (
        "is_recurring=eq.true&event_date=is.null",
        "is_recurring=eq.true&event_date=eq.1970-01-01",
        f"flags=cs.{projection_json}",
    )
    freshness_filters = (
        f"last_scraped=lt.{cutoff}",
        f"last_scraped=is.null&scrape_timestamp=lt.{cutoff}",
        "last_scraped=is.null&scrape_timestamp=is.null",
    )
    for identity in identities:
        filters = ("human_verified=not.is.true",) if identity.startswith("flags=") else freshness_filters
        for freshness in filters:
            predicate = f"is_active=eq.true&{identity}&{freshness}"
            after = ""
            while True:
                params = f"?{predicate}&select=id&order=id.asc&limit=500{after}"
                rows = sb_get_checked("venue_daily_tournaments", params)
                if rows is None:
                    return False
                for start in range(0, len(rows), 50):
                    ids = ",".join(urllib.parse.quote(str(row["id"]), safe="-")
                                   for row in rows[start:start + 50])
                    if not sb_patch_rows(
                        "venue_daily_tournaments", f"?id=in.({ids})&{predicate}",
                        {"is_active": False, "data_quality": "stale"},
                    ):
                        return False
                if len(rows) < 500:
                    break
                after = "&id=gt." + urllib.parse.quote(str(rows[-1]["id"]), safe="-")
    return True

def sb_audit(batch_id:str, venues:int, records:int, notes:str="") -> bool:
    """Write a schema-valid immutable audit row and report whether it landed."""
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/data_audit_log",
            data=json.dumps({"table_name":"venue_daily_tournaments",
                "action":"UPDATE","batch_id":batch_id,
                "agent_id":"DAILY VENUE TOURNAMENT SCRAPER",
                "record_id":f"batch:{batch_id}",
                # `records_affected` and `notes` are NOT columns of this table.
                "new_data":{"records_affected":records,"notes":f"Venues:{venues}. {notes}"},
                "created_at":datetime.now(timezone.utc).isoformat()}).encode(),
            method="POST", headers={**SB_HDRS,"Prefer":"return=minimal"}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            response.read()
        return True
    except Exception as exc:
        log(f"  [AUDIT ERR] data_audit_log write failed: {str(exc)[:160]}")
        return False


def write_scraper_metric(cycle_start: datetime, outcome: dict,
                         venues_scraped: int, venues_with_data: int) -> bool:
    """Persist the tournament daemon's confirmed-output health record."""
    payload = {
        "source": "tournament-schedule-daemon",
        "cycle_start": cycle_start.isoformat(),
        "duration_seconds": max(0, int((datetime.now(timezone.utc) - cycle_start).total_seconds())),
        "venues_scraped": max(0, int(venues_scraped or 0)),
        "venues_with_data": max(0, int(venues_with_data or 0)),
        **outcome,
    }

    def _post(row: dict) -> None:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/scraper_metrics",
            data=json.dumps(row).encode(), method="POST",
            headers={**SB_HDRS, "Prefer":"return=minimal"})
        with urllib.request.urlopen(req, timeout=15) as response:
            response.read()

    try:
        _post(payload)
        return True
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "ignore")[:500]
        if exc.code == 400 and any(name in detail for name in (
                "run_status", "records_attempted", "records_rejected", "status_reason")):
            legacy = {k: payload[k] for k in (
                "source", "cycle_start", "duration_seconds", "venues_scraped",
                "venues_with_data", "errors", "records_saved")}
            try:
                _post(legacy)
                log("  [METRIC ERR] data-truth columns missing; legacy metric written")
                return False
            except Exception as legacy_exc:
                log(f"  [METRIC ERR] legacy retry failed: {str(legacy_exc)[:160]}")
                return False
        log(f"  [METRIC ERR] HTTP {exc.code}: {detail}")
        return False
    except Exception as exc:
        log(f"  [METRIC ERR] {str(exc)[:160]}")
        return False


def outcome_with_metric_failure(outcome: dict) -> dict:
    """Return the fail-closed cycle result after telemetry persistence fails.

    scraper_metrics is part of the release health contract. A successful data
    upsert with a failed metric write is partial, while a valid-empty/progress
    cycle whose metric cannot be persisted is failed. The original counters
    remain intact and the telemetry failure is added as one integrity error.
    """
    prior_reason = str(outcome.get("status_reason") or "").strip()
    reason = ";".join(filter(None, (prior_reason, "scraper_metrics_write_failed")))
    return classify_persisted_run(
        attempted=int(outcome.get("records_attempted") or 0),
        persisted=int(outcome.get("records_saved") or 0),
        rejected=int(outcome.get("records_rejected") or 0),
        errors=int(outcome.get("errors") or 0) + 1,
        status_reason=reason,
    )


def persist_scraper_metric(cycle_start: datetime, outcome: dict,
                           venues_scraped: int,
                           venues_with_data: int) -> tuple[dict, bool]:
    """Write telemetry and return ``(final_outcome, metric_failed)``."""
    global WRITE_FAILURES
    try:
        metric_ok = write_scraper_metric(
            cycle_start, outcome, venues_scraped, venues_with_data,
        )
    except Exception as exc:
        metric_ok = False
        log(f"  [METRIC ERR] unexpected exception: {str(exc)[:160]}")
    if metric_ok:
        return outcome, False
    WRITE_FAILURES += 1
    return outcome_with_metric_failure(outcome), True

def save_evidence(name:str, state:str, data:dict) -> str:
    safe = re.sub(r"[^a-zA-Z0-9]","_",name)[:40]
    path = EVIDENCE_DIR / f"td_{state}_{safe}_{int(time.time())}.json"
    with open(path,"w") as f: json.dump(data,f,indent=2)
    return path.name

# ── Generic HTML extractor ───────────────────────────────────────────────────
TIME_RE = re.compile(r"((?:[01]?\d|2[0-3]):[0-5]\d\s*(?:AM|PM|am|pm|a|p)?|\b[1-9]\d?\s*(?:AM|PM|am|pm|a\.m\.|p\.m\.)\b)")
BUY_RE  = re.compile(r"\$(\d{1,3}(?:,\d{3})*)")
GENERIC_BUYIN_EVIDENCE_RE = re.compile(
    r"(?:buy[\s-]?in|entry(?:\s+fee)?|registration)\s*:?\s*\$[\d,]+|"
    r"\$[\d,]+\s*(?:buy[\s-]?in|entry(?:\s+fee)?)\b",
    re.I,
)
GENERIC_PROMOTION_NOISE_RE = re.compile(
    r"\b(?:mega\s+money\s+wheel|power\s+hours?|high\s+hand|bad\s+beat\s+jackpot|"
    r"promos?|promotions?|giveaways?|drawings?|sweepstakes?|leaderboards?)\b|"
    r"(?:win|award(?:ed)?|pays?|receive)\s+(?:up\s+to\s+)?\$[\d,]+|"
    r"\$[\d,]+\s+every\s+\d+\s+minutes?",
    re.I,
)
GENERIC_EXPLICIT_DATE_EVIDENCE_RE = re.compile(
    r"\b20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b|"
    r"\b(?:" + "|".join(sorted(MONTHS, key=len, reverse=True)) +
    r")\b\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*20\d{2})?\b|"
    r"\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b",
    re.I,
)
GENERIC_EXPLICIT_RECURRING_DAY_RE = re.compile(
    r"\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b|"
    r"\b(?:mon|tue|wed|thu|fri|sat|sun|daily|nightly)\b",
    re.I,
)


def explicit_generic_recurring_day(text: str) -> str | None:
    """Return a recurring day only when the candidate says one explicitly."""
    if not GENERIC_EXPLICIT_RECURRING_DAY_RE.search(str(text or "")):
        return None
    return normalize_day(text)


def generic_event_date_is_current_or_future(event_date: str, tz_name: str | None = None) -> bool:
    """Reject malformed and historical exact dates from current schedules.

    "Today" is the venue's own date (US/Eastern when its zone is unknown), as
    everywhere else in this daemon. It used to be the UTC date, so from 7 pm
    Eastern (4 pm Pacific) a one-off event listed for tonight was discarded.
    """
    try:
        parsed = datetime.strptime(str(event_date), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return False
    return parsed >= local_today(tz_name)


def pdf_source_has_historical_archive_year(source_url: str) -> bool:
    """Identify an explicit past-year directory in a PDF source path."""
    try:
        path = urllib.parse.urlsplit(str(source_url or "")).path
    except ValueError:
        return False
    current_year = datetime.now(timezone.utc).year
    return any(
        int(year) < current_year
        for year in re.findall(r"/(20\d{2})(?=/|$)", path)
    )


def is_generic_tournament_candidate(text: str) -> bool:
    """Accept only candidate-local, explicitly priced tournament listings.

    Venue homepages commonly mix a poker navigation label with cash promotions
    such as "$1,000 every 20 minutes".  A time and a dollar amount are not a
    tournament schedule.  Generic HTML/PDF fallbacks therefore require the
    candidate itself to identify a buy-in or entry fee and contain independent
    poker-tournament evidence.  Structured source parsers keep their stronger,
    source-specific contracts and do not pass through this fallback gate.
    """

    candidate = re.sub(r"\s+", " ", str(text or "")).strip()
    if not candidate or GENERIC_PROMOTION_NOISE_RE.search(candidate):
        return False
    if not GENERIC_BUYIN_EVIDENCE_RE.search(candidate):
        return False
    return is_poker_tournament_event_text(candidate)

def extract_html(html:str, venue_name:str, vid, batch_id:str, source_url:str, src_type:str, state:str="") -> list:
    h    = sha256h(html.encode("utf-8","ignore"))
    venue_tz = STATE_TZ.get((state or "").upper())
    seen, results = set(), []

    def try_block(txt: str):
        if not is_generic_tournament_candidate(txt): return
        tm = TIME_RE.search(txt)
        if not tm: return
        # Use smart GTD-vs-BuyIn extraction instead of grabbing first $ amount
        buyin, gtd = extract_buyin_from_block(txt)
        if buyin is None: return  # No valid buy-in found — skip this block
        st = normalize_time(tm.group(1))
        ed = parse_date(txt)
        if ed and not generic_event_date_is_current_or_future(ed, venue_tz):
            return
        if not ed and GENERIC_EXPLICIT_DATE_EVIDENCE_RE.search(txt):
            # A past or invalid exact date must not silently degrade into a
            # weekly template just because its text also names a weekday.
            return
        day = explicit_generic_recurring_day(txt) if not ed else None
        if not ed and not day:
            # Generic PDF/HTML extraction has no authority to turn an undated
            # event into a Daily schedule. Recurrence must be source evidence.
            return
        if (
            not ed
            and str(src_type or "").lower().startswith("pdf")
            and pdf_source_has_historical_archive_year(source_url)
        ):
            # An old upload directory cannot authorize a current recurrence.
            # A current/future exact date in the PDF remains authoritative even
            # when a venue replaces a file at a stable historical URL.
            return
        stack = None
        sm = re.search(r"(?:stack|chips)[:\s]*([0-9,]+)",txt,re.I)
        if sm:
            try: stack=int(sm.group(1).replace(",",""))
            except: pass
        blvl = None
        blm = re.search(r"(?:blind levels?|levels?)[:\s]*(\d+)\s*min",txt,re.I)
        # int, not "20 minutes": make_rec does int(level_duration_minutes), so the
        # old string raised ValueError and killed extraction for the whole page.
        if blm:
            try:
                v = int(blm.group(1))
                if 5 <= v <= 120: blvl = v
            except ValueError: pass
        late=None
        lrm=re.search(r"late\s*reg[:\s]*([^\n,]{3,30})",txt,re.I)
        if lrm: late=lrm.group(1).strip()[:50]
        rebuy=None
        rm=re.search(r"(?:re.?buy|add.?on)[:\s$]*([^\n,]{3,40})",txt,re.I)
        if rm: rebuy=rm.group(1).strip()[:80]
        tname=None
        nm=re.search(r'(?:"([^"]{4,60})"|\'([^\']{4,60})\')',txt)
        if nm:
            raw_name = (nm.group(1) or nm.group(2))[:100]
            tname = sanitize_tournament_name(raw_name)
            if not tname:
                return
        dk=f"{ed or day}-{st}-{buyin}-{game_from(txt)}"
        if dk in seen: return
        seen.add(dk)
        rec = make_rec(venue_name,vid,batch_id,day,ed,st,buyin,
            game_from(txt),fmt_from(txt),gtd,tname,source_url,src_type,h,stack,blvl,rebuy,late,
            state=state, age=parse_age(txt),
            quality="scraped_inferred",
            buyin_labelled=bool(BUYIN_LABEL_RE.search(txt)))  # regex block parse - never "verified"
        if rec:
            results.append(rec)

    if src_type.startswith("pdf"):
        # PDF extraction is plain text.  Join a small local window so a column
        # header such as "Buy-In" may accompany its row without legitimizing
        # unrelated dollar copy elsewhere in the document.
        lines = [re.sub(r"\s+", " ", line).strip() for line in html.splitlines()]
        lines = [line for line in lines if line]
        for index in range(len(lines)):
            for width in (1, 2, 3):
                block = " ".join(lines[index:index + width])
                if 12 <= len(block) <= 900 and "$" in block:
                    try_block(block)
    else:
        # Do not split or scan flattened page text.  That behavior joined a
        # distant "Tournament" navigation label to ordinary casino promotion
        # amounts and manufactured daily schedules.  Only semantic rows and
        # explicitly named event/schedule/tournament containers are candidates.
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.DOTALL | re.I)
        rows += re.findall(
            r"<li[^>]*class=[\"'][^\"']*\b(?:event|tourn(?:ament)?|schedule)\b[^\"']*[\"'][^>]*>(.*?)</li>",
            html,
            re.DOTALL | re.I,
        )
        rows += re.findall(
            r"<div[^>]*class=[\"'][^\"']*\b(?:event|tourn(?:ament)?|schedule)\b[^\"']*[\"'][^>]*>(.*?)</div>",
            html,
            re.DOTALL | re.I,
        )
        for row in rows:
            if "<th" in row.lower():
                continue
            row_text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", row)).strip()
            if "$" in row_text:
                try_block(row_text)
    return results

# ── PDF helpers ──────────────────────────────────────────────────────────────
# A poker page links many PDFs that are not schedules. On 2026-11-29 every
# "image-only schedule" the daily cycle counted as an error was one of these:
# house rules, payout charts, a cafe menu, wire-transfer instructions, an ID
# requirements sheet and a points-race leaderboard. Only the file name is
# judged: link context on a poker page always says "poker".
NON_SCHEDULE_PDF_RE = re.compile(
    r"(?<![a-z])(?:rules?|menu|payouts?|payout-structure|wiring|instructions?|"
    r"application|donation|forms?[-_ ]of[-_ ]id|points[-_ ]race|leaderboard|"
    r"w-?9|employment|privacy|terms)(?![a-z])",
    re.I,
)


def pdf_is_not_a_schedule(pdf_url: str) -> bool:
    name = urllib.parse.unquote(urllib.parse.urlsplit(str(pdf_url or "")).path.rsplit("/", 1)[-1])
    return bool(NON_SCHEDULE_PDF_RE.search(name))


def official_schedule_links(html: str, base_url: str) -> list[str]:
    """One bounded hop, only from an identity-checked property page."""
    # Rank the destination path and anchor label. A word in the site's
    # hostname or tracking query says nothing about the linked page.
    buckets = ([], [], [])
    for match in re.finditer(r"""<a\b[^>]*?\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>(.*?)</a>""",
                             html, re.I | re.S):
        href = html_lib.unescape(next(v for v in match.groups()[:3] if v))
        try:
            link = urllib.parse.urldefrag(urllib.parse.urljoin(base_url, href))[0]
            target = urllib.parse.urlsplit(link)
        except ValueError:
            continue
        if (target.scheme not in ("https", "http") or target.username is not None
                or not response_preserves_origin(base_url, link) or link == base_url):
            continue
        path = target.path.lower()
        if path.endswith(".pdf") or not path.startswith("/") or path.startswith("//"):
            continue
        label = html_lib.unescape(re.sub("<[^>]+>", " ", match[4])).lower()
        words = re.sub(r"[_/-]+", " ", urllib.parse.unquote(path) + " " + label)
        if "tournament" in words or re.search(r"\b(?:poker|games?)\s+(?:schedule|calendar)\b", words):
            rank = 0
        elif re.search(r"\b(?:schedule|calendar|games)\b", words):
            rank = 1
        elif "poker" in words:
            rank = 2
        else:
            continue
        bucket = buckets[rank]
        if len(bucket) < 3 and link not in bucket:
            bucket.append(link)
        if len(buckets[0]) == 3:
            break
    return list(dict.fromkeys(link for bucket in buckets for link in bucket))[:3]


def find_pdfs(html:str, base_url:str) -> list:
    KW=re.compile(r"tournament|schedule|poker|event|calendar|weekly|nightly|buy.?in",re.I)
    found,seen=[],set()
    for m in re.finditer(r'href=["\']([^"\']+\.pdf)["\']',html,re.I):
        href=m.group(1).strip()
        href = urllib.parse.urljoin(base_url, html_lib.unescape(href))
        if href in seen: continue
        seen.add(href)
        if pdf_is_not_a_schedule(href): continue
        ctx=html[max(0,m.start()-150):m.end()+150]
        if KW.search(ctx) or KW.search(href): found.append(href)
    return found[:5]

def extract_pdf(pdf_url:str, session=None) -> str:
    """Download and parse a schedule PDF without hiding source failures."""
    if not PDF_OK:
        note_source_error(session, "pdf_parser_unavailable")
        log("      [PDF ERR] pdfplumber is unavailable")
        return ""
    try:
        req=urllib.request.Request(pdf_url,headers={
            "User-Agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
            "Accept":"application/pdf,*/*"})
        with urllib.request.urlopen(req,timeout=25) as r: raw=r.read()
        if raw[:4]!=b"%PDF":
            note_source_error(session, "pdf_not_a_pdf")
            log("      [PDF ERR] source returned a non-PDF body")
            return ""
        with pdfplumber.open(io.BytesIO(raw)) as pdf:
            text = "\n".join(p.extract_text() or "" for p in pdf.pages)
        if not text.strip():
            # An image-only (scanned) schedule: the PDF is real, it has no
            # text layer, and no OCR runs here.
            note_source_error(session, "pdf_image_only_no_text")
            log("      [PDF ERR] parser returned no text")
            return ""
        return text
    except Exception as e:
        note_source_error(session, "pdf_download_or_parse_error")
        log(f"      [PDF ERR] {str(e)[:60]}"); return ""

# ── PokerAtlas structured HTML parser ────────────────────────────────────────
_PA_DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]


def _parse_money(s: str, min_val: int = BUYIN_MIN, max_val: int = BUYIN_MAX):
    if not s: return None
    m = re.search(r'[\d,]+', str(s).replace(',', ''))
    if m:
        try:
            v = int(m.group().replace(',', ''))
            # Block known-corrupt amounts (membership fees, year numbers, price artifacts)
            if v in KNOWN_CORRUPT_AMOUNTS:
                return None
            return v if min_val <= v <= max_val else None
        except: pass
    return None

def extract_pa_next_data(html:str, venue_name:str, vid, batch_id:str, url:str, state:str="") -> list:
    """Primary path: extract tournament data from __NEXT_DATA__ JSON (Next.js SPA)."""
    m = re.search(r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.DOTALL)
    if not m:
        m = re.search(r'__NEXT_DATA__\s*=\s*(\{.*?\})\s*;?\s*</script>', html, re.DOTALL)
    if not m: return []
    h = sha256h(html.encode("utf-8","ignore"))
    try: nd = json.loads(m.group(1))
    except: return []

    results, seen = [], set()

    def walk(obj):
        if isinstance(obj, list):
            for item in obj: walk(item)
        elif isinstance(obj, dict):
            if obj.get("buyIn") and obj.get("startTime"):
                try:
                    buyin = _parse_money(obj.get("buyIn") or obj.get("buy_in") or "")
                    if not buyin or buyin < 20:
                        for v in obj.values(): walk(v)
                        return
                    
                    st = normalize_time(str(obj.get("startTime") or ""))
                    raw_tname = str(obj.get("name") or obj.get("title") or "")[:100]
                    tname = sanitize_tournament_name(raw_tname)
                    if raw_tname.strip() and not tname:
                        for v in obj.values(): walk(v)
                        return
                    game = game_from(tname or str(obj.get("gameType", "")))
                    fmt = fmt_from(tname or str(obj.get("format", "")))
                    gtd_raw = str(obj.get("guarantee") or obj.get("guaranteed") or "")
                    gtd = _parse_money(gtd_raw, min_val=100, max_val=50_000_000) or extract_guaranteed_amount(tname or "", buy_in=buyin)
                    
                    stack = obj.get("startingStack") or obj.get("chips")
                    # Validate starting stack (must be >= 1000 to be real chips)
                    if stack:
                        try:
                            stack = int(stack)
                            if stack < 1000: stack = None  # Not a real chip count
                        except (ValueError, TypeError): stack = None
                    level_d = obj.get("levelDuration") or obj.get("minutesPerLevel")
                    n_levels = obj.get("numberOfLevels") or obj.get("levels")
                    late_r = obj.get("lateRegistration") or obj.get("late_reg")
                    rebuy = obj.get("rebuy") or obj.get("rebuy_addon")
                    max_e = obj.get("maxEntries")
                    bounty = _parse_money(str(obj.get("bountyAmount") or obj.get("bounty") or ""))
                    sat_to = obj.get("satelliteTo")
                    struct_url = obj.get("structureUrl")
                    payout = obj.get("payoutSchedule")
                    age = obj.get("ageRequirement")

                    days_raw = obj.get("scheduledDays") or obj.get("days") or []
                    active_days = []
                    if isinstance(days_raw, list):
                        for d in days_raw:
                            day_str = str(d).capitalize() if isinstance(d, str) else ""
                            if day_str in _PA_DAYS: active_days.append(day_str)
                    
                    ev_date = obj.get("eventDate") or obj.get("date") or obj.get("startDate")
                    if isinstance(ev_date, str) and len(ev_date) > 7:
                        ev_date = ev_date[:10]
                    else:
                        ev_date = None
                        
                    if ev_date:
                        active_days = [weekday_label(ev_date)]
                    elif not active_days:
                        active_days = ["Daily"]
                        
                    for day in (active_days or ["Daily"]):
                        dk = f"{ev_date or day}-{st}-{buyin}-{game}"
                        if dk in seen: continue
                        seen.add(dk)
                        rec = make_rec(venue_name, vid, batch_id, day, ev_date, st, buyin, game, fmt, gtd, 
                                     tname or make_default_tournament_name(game, st, buyin, fmt),
                                     url, "pokeratlas", h, starting_stack=stack, level_duration_minutes=level_d,
                                     rebuy_addon=rebuy, late_reg=late_r, max_entries=max_e, bounty=bounty, sat_to=sat_to,
                                     payout=payout, struct_url=struct_url, age=age, n_levels=n_levels, state=state,
                                     quality="scraped_verified", buyin_labelled=True)  # structured __NEXT_DATA__ JSON
                        if rec:
                            results.append(rec)
                except Exception:
                    pass
            for v in obj.values(): walk(v)

    walk(nd)
    return results


def _pa_freeroll_slots(schedule: str, url: str) -> set[tuple[str, str, str]]:
    """Proof for the zero-fee NL Holdem layout, never a source of event dates.

    PokerAtlas uses $0 for tests and placeholders too. Require the room's
    own matching event path, exact weekly title, price, time, game and days.
    No amount in a generic text block or calendar link alone qualifies.
    """
    if not POKERATLAS_SCHEDULE_URL_RE.fullmatch(url or ""):
        return set()
    slug = pokeratlas_room_slug(url)
    if slug == "unknown":
        return set()
    slots = set()
    for link in _PA_CAL_ANCHOR_RE.finditer(schedule):
        body = link.group("body")
        if (_element_texts_with_class(body, "name") != ["Freeroll"]
                or _element_texts_with_class(body, "buy-in") != ["$0"]
                or _element_texts_with_class(body, "type") != ["NL Holdem"]
                or any("exception" in tokens for tokens in _class_tokens(body))
                or re.search(r"\b(?:test|cancelled|canceled|postponed)\b", body, re.I)):
            continue
        hours = _element_texts_with_class(body, "hour")
        if len(hours) != 1 or not re.fullmatch(r"(?:[1-9]|1[012]):[0-5]\d[ap]m", hours[0], re.I):
            continue
        st = normalize_time(hours[0])
        token = hours[0].lower().replace(":", "")
        path = f"/poker-tournament/{slug}-{token}-nl-holdem-freeroll-poker-tournament"
        if not st or _pa_attr(link.group("attrs"), "href") != path:
            continue
        days = re.findall(r'<li\b[^>]*class="([^"]*)"[^>]*>\s*([A-Za-z])\s*</li>', body)
        if "".join(label for _, label in days) != "MTWTFSS":
            continue
        for day, (classes, _) in zip(_PA_DAYS, days):
            if "active" in classes.split():
                slots.add((path, st, day))
    return slots


def parse_pa_html(html:str, venue_name:str, vid, batch_id:str, url:str, state:str="") -> list:
    """Fallback HTML parser — used when __NEXT_DATA__ yields nothing."""
    if "tournament-schedule" not in html and "buy-in" not in html.lower(): return []
    h = sha256h(html.encode("utf-8","ignore"))
    results, seen = [], set()

    section_html = pokeratlas_schedule_section(html)
    if section_html is None: return []
    # The explicit empty marker counts only inside the schedule section; a
    # stray ``no-tournaments`` element elsewhere must not hide real rows.
    if _element_texts_with_class(section_html, "no-tournaments") and not any(
            "tournament" in tokens for tokens in _class_tokens(section_html)):
        return []

    # Split section into per-tournament blocks by splitting on class="tournament" divs
    # Use positive lookahead so we keep the markers
    raw_blocks = re.split(r'(?=<div[^>]*class="[^"]*\btournament\b[^"]*")', section_html)
    blocks = [b for b in raw_blocks if '<div' in b]
    if not blocks:
        return []

    for block in blocks:
        # A weekly schedule with unspecified excluded dates does not establish
        # which future occurrences will run. Keep it out of dated projection;
        # other exception-free definitions on the same page remain eligible.
        if re.search(r'class=["\'][^"\']*\bexception\b[^"\']*["\']', block, re.I):
            continue
        # Time — spans like <span class="hour">7:15pm</span> or 11:15a
        hm = re.search(r'class="hour"[^>]*>([^<]{1,20})', block)
        if not hm: continue
        st = normalize_time(hm.group(1).strip())
        if not st: continue

        # Name
        nm = re.search(r'class="name"[^>]*>\s*<span>([^<]{2,80})', block)
        raw_tname = nm.group(1).strip()[:100] if nm else ""
        tname = sanitize_tournament_name(raw_tname) if raw_tname else None
        # These exact game labels are real titles in the labelled recurring
        # schema (Casino 99 uses 'NLH'). They remain junk in generic extraction;
        # here the real game/time/buy-in supplies the existing descriptive name.
        bare_game_title = raw_tname.lower() in ("nlh", "plo", "omaha")
        if raw_tname and not tname and not bare_game_title:
            continue

        # Buy-in — look for $ amount inside a labelled buy-in span first.
        labelled = True
        bm = re.search(r'class=["\']buy-in[^>]*>\$?([\d,]+)', block)
        if not bm:
            # Broader (heuristic): first $ amount of reasonable size in the block
            labelled = False
            bm = re.search(r'\$([\d,]{2,7})', block)
        try:
            buyin = int(bm.group(1).replace(",","")) if bm else None
        except ValueError:
            buyin = None
        if buyin is None or buyin in KNOWN_CORRUPT_AMOUNTS: continue
        if buyin == 0:
            if not labelled or raw_tname != "Freeroll" or _element_texts_with_class(block, "buy-in") != ["$0"]:
                continue
            freeroll_days = {day for _, time, day in _pa_freeroll_slots(section_html, url) if time == st}
            if not freeroll_days:
                continue
        elif not (STRUCTURED_BUYIN_MIN if labelled else BUYIN_MIN) <= buyin <= BUYIN_MAX:
            continue
        if bare_game_title and not labelled: continue

        # Game type
        gm = re.search(r'class="type"[^>]*>([^<]{1,40})', block)
        game = game_from(gm.group(1).strip() if gm else (tname or (raw_tname if bare_game_title else "NLH")))

        # Days — <li class="active">Mon</li> etc (exact class token so "inactive" never matches)
        # Map captured weekday text rather than positional index so Sun..Sat ordering never shifts days.
        _PA_DAY_MAP = {
            "mon": "Monday", "monday": "Monday",
            "tue": "Tuesday", "tues": "Tuesday", "tuesday": "Tuesday",
            "wed": "Wednesday", "wednesday": "Wednesday",
            "thu": "Thursday", "thur": "Thursday", "thurs": "Thursday", "thursday": "Thursday",
            "fri": "Friday", "friday": "Friday",
            "sat": "Saturday", "saturday": "Saturday",
            "sun": "Sunday", "sunday": "Sunday",
        }
        active = _PA_DAYS[:]
        dm = re.search(r'class="days"[^>]*>(.*?)(?:</ul>|</div>)', block, re.DOTALL)
        if dm:
            items = re.findall(r'<li[^>]*class="([^"]*)"[^>]*>\s*(\w+)\s*</li>', dm.group(1))
            if items:
                active = [
                    _PA_DAY_MAP.get(lbl.strip().lower(), _PA_DAYS[i])
                    for i, (cls, lbl) in enumerate(items)
                    if i < 7 and "active" in cls.split()
                ]
                if not active:
                    continue

        # Guaranteed prize — parse "$XK Gtd" / "$X,XXX GTD" without leaking across
        # HTML tags into the <span class="buy-in"> element.
        gtd = extract_guaranteed_amount(tname or raw_tname or "", buy_in=buyin)
        if gtd is None:
            gtd = extract_guaranteed_amount(block, buy_in=buyin)

        # Inline structure metadata when PokerAtlas renders chips/levels/late-reg
        # inside the tournament block (supports both "20,000 chips" and "20K chips").
        plain_block = re.sub(r'<[^>]+>', ' ', block)
        inline_stack = None
        sm_k = re.search(r'(?:starting\s*(?:stack|chips)[:\s]*(\d+(?:\.\d+)?)\s*k\b|\b(\d+(?:\.\d+)?)\s*k\s*(?:chips|starting\s*stack)\b)', plain_block, re.I)
        if sm_k:
            try:
                sv = int(round(float(sm_k.group(1) or sm_k.group(2)) * 1000))
                if 1000 <= sv <= 500000:
                    inline_stack = sv
            except ValueError:
                pass
        if inline_stack is None:
            sm_inline = re.search(r'(?:starting\s*(?:stack|chips)[:\s]*(\d[\d,]{3,6})|\b(\d{1,3}(?:,\d{3})+)\s*(?:chips|starting\s*stack)\b)', plain_block, re.I)
            if sm_inline:
                try:
                    sv = int((sm_inline.group(1) or sm_inline.group(2)).replace(',', ''))
                    if 1000 <= sv <= 500000:
                        inline_stack = sv
                except ValueError:
                    pass
        inline_level_min = None
        lm_inline = re.search(r'\b(\d{1,3})\s*(?:-|\s)?min(?:ute)?s?\s*(?:levels?|blinds?)\b', plain_block, re.I)
        if lm_inline:
            try:
                lv = int(lm_inline.group(1))
                if 5 <= lv <= 120:
                    inline_level_min = lv
            except ValueError:
                pass
        inline_late_reg = None
        lrm_inline = re.search(r'late\s*reg(?:istration)?[:\s]*((?:until\s+)?\d{1,2}:\d{2}\s*(?:AM|PM)|(?:through\s+|thru\s+|end\s+of\s+)?level\s+\d{1,2})', plain_block, re.I)
        if lrm_inline:
            inline_late_reg = lrm_inline.group(1).strip()[:200]
        inline_struct_url = None
        spdf_m = re.search(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', block, re.I)
        if spdf_m:
            raw_pdf = spdf_m.group(1).strip()
            inline_struct_url = ('https://www.pokeratlas.com' + raw_pdf) if raw_pdf.startswith('/') else raw_pdf
        inline_rebuy = None
        rm_inline = re.search(r'\b(unlimited\s+re-?entries|unlimited\s+rebuys|re-?entry|rebuy(?:\s*&\s*add-?on)?|freezeout)\b', plain_block, re.I)
        if rm_inline:
            inline_rebuy = rm_inline.group(1).strip()[:80]
        inline_bounty = None
        bm_inline = re.search(r'(?:\$(\d{2,5})\s*(?:bounty|ko|knockout|pko)\b|\b(?:bounty|ko|knockout)[:\s]*\$(\d{2,5})\b)', plain_block, re.I)
        if bm_inline:
            try:
                bv = int(bm_inline.group(1) or bm_inline.group(2))
                if 10 <= bv <= 25000:
                    inline_bounty = bv
            except ValueError:
                pass

        for day in active:
            if buyin == 0 and day not in freeroll_days:
                continue
            dk = f"{day}-{st}-{buyin}-{game}"
            if dk in seen: continue
            seen.add(dk)
            rec = make_rec(venue_name, vid, batch_id, day, None, st, buyin, game,
                fmt_from(tname or ""), gtd, tname or make_default_tournament_name(game, st, buyin, fmt_from(tname or "")),
                url, "pokeratlas", h,
                starting_stack=inline_stack,
                level_duration_minutes=inline_level_min,
                late_reg=inline_late_reg,
                struct_url=inline_struct_url,
                rebuy_addon=inline_rebuy,
                bounty=inline_bounty,
                state=state,
                quality="scraped_verified" if labelled else "scraped_inferred",
                buyin_labelled=labelled)
            if rec:
                results.append(rec)
    return results

# ── PokerAtlas tournament calendar (2026-11-29) ──────────────────────────────
# The weekly schedule section is only half of a PokerAtlas room page.
#
# 1. Every weekly block at Foxwoods, Aria, MGM National Harbor, The Orleans,
#    Harrah's Cherokee, Palm Beach Kennel Club and dozens more carries
#    PokerAtlas' "with an exception" marker (some days excluded). parse_pa_html
#    rightly refuses to project those blocks onto dates it cannot know, so the
#    rooms produced zero rows every day.
# 2. Rooms whose schedule section says they run no recurring tournaments
#    (Wynn, The Venetian, Encore Boston Harbor, Thunder Valley, The Bicycle
#    Casino) still list every series event they host. The collector stamped
#    them "no tournaments" while Wynn was running the WPT World Championship.
#
# Both are published, dated, on the same page in section.tournament-calendar:
# one cell per day, the day in an <h2> ("Monday Nov 30, 2026"), one link per
# event with the start time in <b> and the buy-in and game code after it
# ("$600NL"). The page carries the current month only. Next month comes from
# the room's own calendar endpoint, which answers PokerAtlas' XHR with a
# jQuery call; PA_NEXT_MONTH_CALENDAR_JS fetches it inside the already-open,
# already-verified room page and appends the markup in a hidden
# section.pnm-next-month-calendar, so the page HTML the collector reads holds
# both months. Measured 2026-11-29 in a real browser: Wynn 62 + 152 links,
# The Venetian 66 + 87, Foxwoods 30 + 22.
PA_CALENDAR_HORIZON_DAYS = 45
PA_NEXT_MONTH_SECTION_CLASS = "pnm-next-month-calendar"

PA_NEXT_MONTH_CALENDAR_JS = r"""async () => {
  const marker = 'pnm-next-month-calendar';
  if (document.querySelector('section.' + marker)) return 'present';
  const cal = document.querySelector('section.tournament-calendar');
  const next = cal && cal.querySelector('a.next-month-control[href]');
  if (!next) return 'no_calendar';
  const href = next.getAttribute('href') || '';
  if (!/^\/poker-room\/[^/?#]+\/tournaments_calendar\?start_date=\d{4}-\d{2}-\d{2}$/.test(href)) return 'unexpected_href';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  let js;
  try {
    const r = await fetch(href, {credentials: 'same-origin', signal: ctl.signal,
      headers: {'Accept': 'text/javascript, application/javascript', 'X-Requested-With': 'XMLHttpRequest'}});
    if (!r.ok) return 'http_' + r.status;
    js = await r.text();
  } catch (e) { return 'fetch_failed'; } finally { clearTimeout(timer); }
  const open = js.indexOf(".html('");
  if (open < 0) return 'unexpected_body';
  let out = '';
  let closed = false;
  for (let i = open + 7; i < js.length; i++) {
    const c = js[i];
    if (c === '\\') { const n = js[++i]; out += n === 'n' ? '\n' : n === 'r' ? '\r' : n === 't' ? '\t' : n; continue; }
    if (c === "'") { closed = true; break; }
    out += c;
  }
  if (!closed || out.indexOf('simple-calendar') < 0) return 'unexpected_body';
  const tpl = document.createElement('template');
  tpl.innerHTML = out;
  const holder = document.createElement('section');
  holder.className = marker;
  holder.hidden = true;
  holder.setAttribute('data-source', href);
  holder.appendChild(tpl.content);
  document.body.appendChild(holder);
  return 'appended';
}"""


async def pa_calendar_page_action(page):
    """Scrapling page_action: add next month's calendar to the room page.

    Best effort. Any failure leaves the page exactly as loaded, so the current
    month and the weekly schedule are read as before. Returns the page because
    older Scrapling releases assign the action's return value back to it.
    """
    try:
        await page.evaluate(PA_NEXT_MONTH_CALENDAR_JS)
    except Exception:
        pass
    return page


_PA_CALENDAR_SECTION_OPEN_RE = re.compile(
    r"<section\b[^>]*\bclass=[\"'](?:[^\"']*\s)?(?:tournament-calendar|"
    + PA_NEXT_MONTH_SECTION_CLASS + r")(?:\s[^\"']*)?[\"'][^>]*>",
    re.I,
)
_PA_CAL_DATE_RE = re.compile(
    r"<h2\b[^>]*>\s*(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\s+"
    r"(?P<mon>Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+"
    r"(?P<day>\d{1,2}),\s*(?P<year>\d{4})\s*</h2\s*>",
    re.I,
)
_PA_CAL_ANCHOR_RE = re.compile(r"<a\b(?P<attrs>[^>]*)>(?P<body>.*?)</a\s*>", re.I | re.S)
_PA_CAL_BODY_RE = re.compile(
    r"<b\b[^>]*>\s*(?P<time>[^<]{1,12}?)\s*</b>\s*\$?\s*(?P<amount>[\d,]+)\s*(?P<code>[A-Za-z]{0,3})",
    re.I,
)
_PA_MONTHS = {m: i for i, m in enumerate(
    ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), 1)}
_PA_LIMIT_CODES = {"nl", "pl", "fl", "ml", "sl"}
# PokerAtlas' own game codes, as they appear after the limit code in an event
# URL ("nl-holdem", "fl-torse", "pl-5card", "ml-ha").
_PA_GAME_WORDS = {"holdem", "omaha", "omaha8", "m", "mixed", "stud", "stud8", "razz",
                  "badugi", "draw", "torse", "horse", "beast", "heros", "drawhi",
                  "drawmaha", "5card", "ha", "db"}
_PA_ACRONYMS = {"nlh", "plo", "plo8", "nl", "pl", "fl", "ml", "gtd", "wpt", "wsop", "wsopc",
                "pko", "ko", "hr", "mspt", "rgps", "horse", "torse", "ft", "usa", "dsc",
                "bpo", "tch", "nhl", "ppc", "ept", "wpo", "rrpo", "gpi", "hor", "pgt", "dse",
                "am", "pm", "rgp", "msp", "lips", "napt", "wsope", "nlhe", "plo5", "ii",
                "iii", "iv", "vi", "vii", "viii", "ix", "xi", "xii", "xiii", "xiv", "xv"}
_PA_WORD_FORMS = {"betmgm": "BetMGM", "1day": "1-Day", "2day": "2-Day", "deepstack": "DeepStack",
                  "pokerstars": "PokerStars", "rungood": "RunGood"}
_PA_MONTH_WORDS = {"january", "february", "march", "april", "may", "june", "july", "august",
                   "september", "october", "oktober", "november", "december"}
_PA_UUID_TAIL_RE = re.compile(r"-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
_PA_TIME_TOKEN_RE = re.compile(r"^\d{3,4}(?:am|pm)$", re.I)
_PA_MONEY_TOKEN_RE = re.compile(r"^\d+(?:\.\d+)?[km]$", re.I)


def _pa_calendar_sections(html_text: str) -> list[str]:
    """Inner HTML of every PokerAtlas calendar section, balanced by nesting."""
    page = str(html_text or "")
    sections = []
    for opened in _PA_CALENDAR_SECTION_OPEN_RE.finditer(page):
        depth = 1
        for tag in _SECTION_TAG_RE.finditer(page, opened.end()):
            depth += -1 if tag.group(1) else 1
            if depth == 0:
                sections.append(page[opened.end():tag.start()])
                break
    return sections


def _pa_attr(attrs: str, name: str) -> str:
    match = re.search(r"\b" + name + r"\s*=\s*([\"'])(.*?)\1", attrs or "", re.I | re.S)
    return html_lib.unescape(match.group(2)) if match else ""


def _pa_take_amount(tokens: list[str], start: int) -> tuple[int | None, int]:
    """Read '1-100' / '25-000' / '600' at ``start``; return (value, tokens used)."""
    if start >= len(tokens) or not re.fullmatch(r"\d{1,6}", tokens[start]):
        return None, 0
    digits, used = tokens[start], 1
    while start + used < len(tokens) and re.fullmatch(r"\d{3}", tokens[start + used]) \
            and len(digits) <= 3:
        digits += tokens[start + used]
        used += 1
    return int(digits), used


def _pa_money_value(token: str) -> int | None:
    match = re.fullmatch(r"(\d+(?:\.\d+)?)([km])", token or "", re.I)
    if not match:
        return None
    return int(float(match.group(1)) * (1000 if match.group(2).lower() == "k" else 1_000_000))


def _pa_humanize(tokens: list[str]) -> tuple[str, int | None]:
    """Readable title from slug tokens, plus a money guarantee when it names one."""
    words: list[str] = []
    guaranteed = None
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        low = tok.lower()
        amount, used = _pa_take_amount(tokens, i)
        if used and (used > 1 or amount >= 20):
            following = tokens[i + used].lower() if i + used < len(tokens) else ""
            previous = tokens[i - 1].lower() if i else ""
            if following == "gtd" and amount >= 1000:
                guaranteed = guaranteed or amount
            if used == 1 and 1990 <= amount <= 2099 and following != "gtd":
                words.append(str(amount))  # a year inside a series title
            elif previous in _PA_MONTH_WORDS and amount <= 31:
                words.append(str(amount))  # "November 26 Monster"
            elif amount in (50, 55, 60, 65) and any(
                    w.lower() in ("seniors", "senior", "older") for w in tokens[:i]):
                words.append(f"{amount}+")
            elif following in ("max", "card", "seats", "prizes", "handed"):
                words.append(str(amount))
            else:
                words.append(f"${amount:,}")
            i += used
            continue
        money = _pa_money_value(low)
        if money:
            following = tokens[i + 1].lower() if i + 1 < len(tokens) else ""
            if following == "gtd":
                guaranteed = guaranteed or money
            words.append("$" + low[:-1].upper() + low[-1].upper())
            i += 1
            continue
        if low == "re" and i + 1 < len(tokens) and tokens[i + 1].lower() in ("entry", "entries"):
            words.append("Re-" + tokens[i + 1].capitalize())
            i += 2
            continue
        if low == "w":
            words.append("w/")
            i += 1
            continue
        if len(low) == 1 and i + 1 < len(tokens) and len(tokens[i + 1]) == 1 \
                and (low.isdigit() or tokens[i + 1].isdigit()):
            words.append(f"{low.upper()}-{tokens[i + 1].upper()}")
            i += 2
            continue
        if low.isdigit() and i + 1 < len(tokens) and tokens[i + 1].lower() in ("max", "card"):
            words.append(f"{low}-{tokens[i + 1].capitalize()}")
            i += 2
            continue
        # A game code spelled out letter by letter ("t-o-r-s-e") is an acronym.
        run = 0
        while i + run < len(tokens) and re.fullmatch(r"[a-z]", tokens[i + run].lower()):
            run += 1
        if run >= 3:
            words.append("".join(t.upper() for t in tokens[i:i + run]))
            i += run
            continue
        if low in _PA_WORD_FORMS:
            words.append(_PA_WORD_FORMS[low])
        elif low in _PA_ACRONYMS or re.fullmatch(r"\d+[a-h]", low):
            words.append(low.upper())
        else:
            words.append(low.capitalize())
        i += 1
    title = " ".join(words).replace("w/ ", "w/")
    return title, guaranteed


def _pa_split_descriptor(tokens: list[str]) -> tuple[list[str], list[str]]:
    """Split PokerAtlas' game descriptor ('nl-holdem', 'fl-m', 'horse') off the front."""
    if len(tokens) >= 3 and tokens[0].lower() in _PA_LIMIT_CODES \
            and [t.lower() for t in tokens[1:3]] == ["big", "o"]:
        return tokens[:3], tokens[3:]
    if len(tokens) >= 2 and tokens[0].lower() in _PA_LIMIT_CODES \
            and tokens[1].lower() in _PA_GAME_WORDS:
        return tokens[:2], tokens[2:]
    if tokens and tokens[0].lower() in ("horse", "mixed", "torse"):
        return tokens[:1], tokens[1:]
    return [], tokens


def pa_calendar_event_details(href: str, room_slug: str, buy_in: int | None) -> dict:
    """Name, series context, guarantee and test flag from a calendar event link.

    PokerAtlas builds every event URL from the event's own fields:
      recurring: <room-slug>-<buyin>-<time>-<game>-<title>-poker-tournament[-id]
      series:    <year>-<year>-<series>-event-<n>-<buyin>-<game>-<title>-<venue>
    """
    path = urllib.parse.urlsplit(str(href or "")).path
    slug = path.rsplit("/poker-tournament/", 1)[-1].strip("/").lower()
    slug = _PA_UUID_TAIL_RE.sub("", slug)
    tokens = [t for t in slug.split("-") if t]
    details = {"name": None, "series_name": None, "event_number": None,
               "guaranteed": None, "is_test": "test" in tokens, "descriptor": "",
               "is_series": False}
    room_tokens = [t for t in str(room_slug or "").lower().split("-") if t]
    tail = re.search(r"-poker-tournament(?:-\d+)?$", slug)
    if room_tokens and tokens[:len(room_tokens)] == room_tokens and tail:
        body = slug[len("-".join(room_tokens)) + 1:tail.start()].split("-")
        body = [t for t in body if t]
        if body and re.fullmatch(r"\d{1,6}", body[0]):
            body = body[1:]
        if body and _PA_TIME_TOKEN_RE.fullmatch(body[0]):
            body = body[1:]
        descriptor, rest = _pa_split_descriptor(body)
        details["descriptor"] = " ".join(descriptor)
        details["name"], details["guaranteed"] = _pa_humanize(rest)
        return details

    # Leading season ("2026-2026", "2026-27") and trailing venue name plus
    # PokerAtlas' numeric id ("...-harrahs-cherokee-301271").
    stripped_year = False
    while tokens and re.fullmatch(r"\d{4}", tokens[0]):
        tokens = tokens[1:]
        stripped_year = True
    if stripped_year and tokens and re.fullmatch(r"\d{2}", tokens[0]):
        tokens = tokens[1:]
    while tokens and ((room_tokens and tokens[-1] in room_tokens)
                      or re.fullmatch(r"\d{4,}", tokens[-1])):
        tokens = tokens[:-1]
    details["is_series"] = True
    if "event" in tokens:
        at = tokens.index("event")
        prefix, rest = tokens[:at], tokens[at + 1:]
        if rest and re.fullmatch(r"\d{1,3}", rest[0]):
            details["event_number"] = str(int(rest[0]))
            rest = rest[1:]
    else:
        # The series title ends where the event's own buy-in begins; a number
        # inside the title ("November 26 Monster") is not a buy-in.
        at = next((k for k, t in enumerate(tokens)
                   if buy_in and re.fullmatch(r"\d{2,6}", t) and int(t) == int(buy_in)), None)
        if at is None:
            at = next((k for k, t in enumerate(tokens) if re.fullmatch(r"\d{2,6}", t)), len(tokens))
        prefix, rest = tokens[:at], tokens[at:]
    if rest and re.fullmatch(r"\d{1,6}", rest[0]):
        rest = rest[1:]
    descriptor, rest = _pa_split_descriptor(rest)
    details["descriptor"] = " ".join(descriptor)
    # Titles often restate the series code and number ("wpt-fall-04-...",
    # "dse-iv-2026-01-..."): drop through that repeat of the event number.
    if details["event_number"]:
        repeat = next((k for k, t in enumerate(rest[:4])
                       if k >= 1 and re.fullmatch(r"\d{1,3}", t)
                       and int(t) == int(details["event_number"]) and k + 1 < len(rest)
                       and all(re.fullmatch(r"[a-z]+|\d{4}", w) for w in rest[:k])), None)
        if repeat is not None:
            rest = rest[repeat + 1:]
    series_title, _ = _pa_humanize(prefix)
    event_title, details["guaranteed"] = _pa_humanize(rest)
    details["series_name"] = series_title or None
    label = series_title
    if details["event_number"]:
        label = f"{label} Event #{details['event_number']}".strip()
    if label and event_title and event_title.lower() != label.lower():
        details["name"] = f"{label}: {event_title}"
    else:
        details["name"] = label or event_title or None
    return details


def _pa_calendar_game(code: str, descriptor: str, name: str) -> str:
    """Map a calendar event onto the published game vocabulary.

    The public readers know NLH, PLO, Big-O and Mixed. Fixed-limit and
    mixed-limit events (Limit Omaha 8, TORSE, Triple Draw) are the mixed-game
    bucket on every tournament schedule, so they read as Mixed rather than
    being forced into a no-limit or pot-limit label.
    """
    text = f"{descriptor} {name}"
    code = (code or "").upper()
    if re.search(r"\bbig[ -]?o\b", text, re.I):
        return "Big-O"
    if code in ("FL", "ML", "SL"):
        return "Mixed"
    if not code and re.search(r"\b(?:m|mixed|horse|torse|draw|badugi|stud|razz)\b", text, re.I):
        return "Mixed"
    return game_from(text)


def parse_pa_calendar(html: str, venue_name: str, vid, batch_id: str, url: str,
                      state: str = "", recurring: list | None = None,
                      today: date | None = None, detail_urls: dict | None = None) -> list:
    """Dated rows from PokerAtlas' tournament calendar (current and next month).

    Only calendar cells establish dates, including regular weekly events.
    An omitted week must stay absent even when the weekly block has no warning.
    """
    sections = _pa_calendar_sections(html)
    if not sections:
        return []
    h = sha256h(str(html).encode("utf-8", "ignore"))
    tz = STATE_TZ.get((state or "").upper())
    today = today or local_today(tz)
    horizon = today + timedelta(days=PA_CALENDAR_HORIZON_DAYS)
    room_slug = pokeratlas_room_slug(url)

    # Use weekly block names only as metadata for a dated entry.
    # Each weekly block is one <a href="/poker-tournament/..."> wrapping its
    # name, days and the exception marker, so split on those links (the day
    # list inside a block has <li> of its own).
    blocks = {}
    schedule = pokeratlas_schedule_section(html) or ""
    freerolls = _pa_freeroll_slots(schedule, url) if "freeroll" in schedule.lower() else set()
    for block in re.split(r'(?=<a\b[^>]*\bhref=["\']/poker-tournament/)', schedule):
        link = re.search(r'<a\b[^>]*\bhref=(["\'])(?P<h>/poker-tournament/[^"\']+)\1', block, re.I)
        if not link:
            continue
        name_m = re.search(r'class="name"[^>]*>\s*<span>([^<]{2,80})', block)
        if name_m:
            blocks[urllib.parse.urlsplit(html_lib.unescape(link.group("h"))).path] = name_m.group(1).strip()

    chosen: dict = {}
    for section in sections:
        for cell in re.split(r"(?=<td\b)", section):
            dm = _PA_CAL_DATE_RE.search(cell)
            if not dm:
                continue
            try:
                ev_date = date(int(dm.group("year")), _PA_MONTHS[dm.group("mon").lower()[:3]],
                               int(dm.group("day")))
            except ValueError:
                continue
            if not today <= ev_date <= horizon:
                continue
            for am in _PA_CAL_ANCHOR_RE.finditer(cell):
                attrs = am.group("attrs")
                if not re.search(r"\btournament-link\b", _pa_attr(attrs, "class")):
                    continue
                href = _pa_attr(attrs, "href")
                if not href.startswith("/poker-tournament/"):
                    continue
                bm = _PA_CAL_BODY_RE.search(am.group("body"))
                if not bm:
                    continue
                st = normalize_time(bm.group("time"))
                try:
                    buyin = int(bm.group("amount").replace(",", ""))
                except ValueError:
                    continue
                if not st or buyin in KNOWN_CORRUPT_AMOUNTS:
                    continue
                path = urllib.parse.urlsplit(href).path
                if buyin == 0:
                    # The visible price must be exactly $0, never $0.99, an
                    # empty field, a default code, or a mismatched occurrence.
                    if ((path, st, weekday_label(ev_date)) not in freerolls
                            or not re.fullmatch(r"<b>\s*[^<]{1,12}\s*</b>\s*\$0NL", am.group("body").strip(), re.I)
                            or not re.fullmatch(re.escape(path) + r"\?topid=[1-9]\d*-" + ev_date.isoformat(), href)):
                        continue
                elif not STRUCTURED_BUYIN_MIN <= buyin <= BUYIN_MAX:
                    continue
                block = blocks.get(path)
                info = pa_calendar_event_details(href, room_slug, buyin)
                if info["is_test"]:
                    continue
                raw_name = block or info["name"] or ""
                tname = sanitize_tournament_name(raw_name) if raw_name else None
                game = _pa_calendar_game(bm.group("code"), info["descriptor"], raw_name)
                weekday = weekday_label(ev_date)
                fmt = fmt_from(raw_name)
                rec = make_rec(venue_name, vid, batch_id, weekday, ev_date.isoformat(), st, buyin,
                               game, fmt, info["guaranteed"], tname, url, "pokeratlas", h,
                               state=state, quality="scraped_verified", buyin_labelled=True)
                if not rec:
                    continue
                rec["flags"] = list(rec.get("flags") or []) + ["pa_calendar"]
                if buyin == 0:
                    rec["flags"].append("pa_verified_freeroll")
                if info["is_series"]:
                    rec["is_special_event"] = True
                    rec["series_name"] = info["series_name"]
                    rec["series_event_number"] = info["event_number"]
                key = upsert_key(rec)
                held = chosen.get(key)
                # Two events can share date, time, buy-in and game (a Day 2 and
                # a satellite at 2:00 PM); the table keys on those, so keep one
                # and prefer the event over its satellite.
                if held and not re.search(r"satellite", held.get("tournament_name") or "", re.I):
                    continue
                chosen[key] = rec
                if detail_urls is not None:
                    detail_urls[key] = href
    return list(chosen.values())

# ── Global source fetchers ───────────────────────────────────────────────────
def note_source_error(session, cause: str = "unclassified") -> None:
    """Record a caught parser/source failure on sessions that support metrics."""
    callback = getattr(session, "note_source_error", None)
    if callable(callback):
        callback()
    record = getattr(session, "record_failure_cause", None)
    if callable(record):
        record(cause)


def note_source_error_once(session, prior_count: int | None = None,
                           cause: str = "unclassified") -> None:
    """Record one source failure unless the fetch layer already recorded it."""
    current = getattr(session, "source_errors", None)
    if prior_count is None or current is None or int(current) <= int(prior_count):
        note_source_error(session, cause)


def note_probe_outcome(session, kind: str) -> None:
    """Record a valid negative answer: the source replied, the page is not ours.

    A guessed PokerAtlas slug that returns 404, or a guessed site path that
    turns out to be another page, is the probe working. Counting it as a source
    error made every cycle "degraded" on ~1,800 non-failures and buried the
    real ones.
    """
    callback = getattr(session, "record_probe_outcome", None)
    if callable(callback):
        callback(kind)


def last_fetch_status(session) -> int:
    """The HTTP status of the session's last fetch, 0 when unknown."""
    value = getattr(session, "last_fetch_status", 0)
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


# Bounded, in-request retry for failures that are usually gone seconds later.
TRANSIENT_FETCH_RETRIES = 1
TRANSIENT_HTTP_STATUSES = frozenset({0, 429, 500, 502, 503, 504})


def is_transient_fetch_exception(message: str) -> bool:
    msg = str(message or "").lower()
    return any(token in msg for token in (
        "timeout", "timed out", "net::err_connection_reset", "net::err_connection_closed",
        "net::err_timed_out", "net::err_network_changed", "net::err_empty_response",
        "econnreset", "connection reset",
    ))


def transient_fetch_backoff_seconds(status: int) -> float:
    return 5.0 if int(status or 0) == 429 else 2.0


def http_status_cause(status: int) -> str:
    code = int(status or 0)
    if code == 0:
        return "http_status_0"
    if code in (401, 403):
        return f"http_{code}_blocked"
    if code == 429:
        return "http_429_rate_limited"
    if 500 <= code <= 599:
        return "http_5xx"
    return f"http_{code}"


# fetch_exception_cause() values that mean the host did not answer at all, as
# opposed to answering 404 or a page about another room.
UNREACHABLE_FETCH_CAUSES = frozenset({"timeout", "dns_dead_host", "tls_error", "network_error"})


def fetch_exception_cause(message: str) -> str:
    msg = str(message or "").lower()
    if "has been closed" in msg or "target page" in msg:
        return "browser_closed"
    if "timeout" in msg or "timed out" in msg:
        return "timeout"
    if "net::err_name_not_resolved" in msg or "getaddrinfo" in msg:
        return "dns_dead_host"
    if "net::err_cert" in msg or "ssl" in msg:
        return "tls_error"
    if "net::err_" in msg or "connection" in msg:
        return "network_error"
    return "fetch_exception"


def source_confirms_valid_empty(html: str) -> bool:
    """Recognize an explicit source-owned empty schedule, not parser silence."""
    return bool(re.search(
        r'class=["\'][^"\']*\bno-tournaments\b[^"\']*["\']',
        str(html or ""),
        re.I,
    ))


_PA_SCHEDULE_SECTION_OPEN_RE = re.compile(
    r"<section\b[^>]*\bclass=[\"'](?:[^\"']*\s)?tournament-schedule(?:\s[^\"']*)?[\"'][^>]*>", re.I,
)
_SECTION_TAG_RE = re.compile(r"<(/?)section\b[^>]*>", re.I)
_PA_EMPTY_SENTENCE_RE = re.compile(
    r"\bwe are told that\s+(?P<room>.+?)\s+does not currently run any poker tournaments\b",
    re.I | re.S,
)
_PA_NO_RECURRING_SENTENCE_RE = re.compile(
    r"\balthough\s+(?P<room>.+?)\s+does not have a daily\s*\(recurring\)\s*tournament schedule\b",
    re.I | re.S,
)


def pokeratlas_schedule_section(html_text: str) -> str | None:
    """Inner HTML of PokerAtlas' ``section.tournament-schedule``, or None.

    Matched by balanced ``<section>`` nesting. The old non-greedy
    ``(.*?)</section>`` stopped at the first nested close, so a schedule that
    grouped its rows in inner sections was cut after the first group.
    """
    page = str(html_text or "")
    opened = _PA_SCHEDULE_SECTION_OPEN_RE.search(page)
    if not opened:
        return None
    depth = 1
    for tag in _SECTION_TAG_RE.finditer(page, opened.end()):
        depth += -1 if tag.group(1) else 1
        if depth == 0:
            return page[opened.end():tag.start()]
    # Unbalanced markup: fall back to the first close, never the whole page.
    close = re.search(r"</section>", page[opened.end():], re.I)
    return page[opened.end():opened.end() + close.start()] if close else None


def _class_tokens(fragment: str) -> list[set[str]]:
    return [set(value.split()) for _q, value in re.findall(
        r"\bclass=([\"'])(.*?)\1", str(fragment or ""), re.I | re.S,
    )]


def _element_texts_with_class(fragment: str, class_name: str) -> list[str]:
    """Visible text of each element carrying ``class_name`` (one nesting level)."""
    texts = []
    for match in re.finditer(
        r"<(\w+)\b[^>]*\bclass=([\"'])(?:(?!\2).)*\b" + re.escape(class_name)
        + r"\b(?:(?!\2).)*\2[^>]*>(.*?)</\1\s*>",
        str(fragment or ""), re.I | re.S,
    ):
        text = re.sub(r"<[^>]+>", " ", match.group(3))
        texts.append(re.sub(r"\s+", " ", html_lib.unescape(text)).strip())
    return texts


def pokeratlas_schedule_shape(html_text: str) -> dict:
    """Counts describing the schedule section, for per-room evidence."""
    section = pokeratlas_schedule_section(html_text)
    if section is None:
        return {"schedule_section": False, "schedule_blocks": 0, "exception_blocks": 0}
    blocks = sum(1 for tokens in _class_tokens(section) if "tournament" in tokens)
    exceptions = sum(1 for tokens in _class_tokens(section) if "exception" in tokens)
    return {"schedule_section": True, "schedule_blocks": blocks, "exception_blocks": exceptions}


def _pa_page_room_names(html_text: str) -> list[str]:
    page = str(html_text or "")
    names = _element_texts_with_class(page, "current-name")
    heading = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.I | re.S)
    if heading:
        names.append(re.sub(r"<[^>]+>", " ", heading.group(1)))
    return names


def pokeratlas_schedule_confirms_empty(html_text: str, venue_name: str) -> tuple[bool, str]:
    """True only for PokerAtlas' own "this room runs no tournaments" statement.

    The old test matched a ``no-tournaments`` class anywhere on the page. The
    rule now: the marker sits inside the room's ``section.tournament-schedule``,
    that section holds no tournament rows, and the marker is PokerAtlas'
    sentence "We are told that <room> does not currently run any poker
    tournaments" naming this room (a token of the venue or of the page's own
    room name). Saved evidence (Lodge Austin, venue 1828) has exactly that
    shape. A block page, a redirect to a generic or different page, or a stray
    empty widget elsewhere on a populated page never qualifies. The page's
    slug, final URL, canonical and JSON-LD identity are proven before this is
    asked (pokeratlas_schedule_response_identity, pokeratlas_room_page_identity).
    """
    section = pokeratlas_schedule_section(html_text)
    if section is None:
        return False, "schedule_section_missing"
    if any("tournament" in tokens for tokens in _class_tokens(section)):
        return False, "schedule_section_has_tournaments"
    markers = _element_texts_with_class(section, "no-tournaments")
    if not markers:
        return False, "empty_marker_missing"
    expected = _name_tokens(venue_name)
    own_names = [venue_name, *_pa_page_room_names(html_text)]
    for room_name in _pa_page_room_names(html_text):
        expected |= _name_tokens(room_name)
    own_initials = {
        "".join(word[0] for word in re.findall(r"[a-z0-9]+", str(name or "").lower()))
        for name in own_names if name
    }
    own_initials = {abbr for abbr in own_initials if len(abbr) >= 3}
    for text in markers:
        sentence = _PA_EMPTY_SENTENCE_RE.search(text)
        match_kind = "matched"
        if not sentence:
            sentence = _PA_NO_RECURRING_SENTENCE_RE.search(text)
            match_kind = "matched_no_recurring"
        if not sentence:
            continue
        named = _name_tokens(sentence.group("room"))
        if named and expected and named & expected:
            return True, match_kind
        named_key = normalized_venue_key(sentence.group("room"))
        if named_key and len(named_key) >= 3 and named_key in own_initials:
            return True, match_kind
        if not named:
            # A room named only in common words ("The D") leaves no token to
            # compare, which used to read as "names another room": The D was
            # never stamped empty. Compare the whole normalized name with the
            # venue's and the page's own room names instead.
            own_keys = {normalized_venue_key(name) for name in own_names}
            if named_key and any(
                key == named_key or key.startswith(named_key + " ") for key in own_keys if key
            ):
                return True, "matched_full_name"
        return False, "empty_marker_names_another_room"
    return False, "empty_marker_text_unrecognized"


def page_marker_confirms_empty(html_text: str) -> bool:
    """A non-PokerAtlas page's own empty marker that says so in words.

    The element must carry a ``no-tournaments`` class and its own text must
    say there are no tournaments. The class alone (a theme's hidden template,
    an empty filter result) is not a statement about the room.
    """
    for text in _element_texts_with_class(html_text, "no-tournaments"):
        if re.search(
            r"\b(?:no|not|n't|zero)\b[^.]{0,80}\btournaments?\b|\btournaments?\b[^.]{0,40}\b(?:none|not)\b",
            text, re.I,
        ):
            return True
    return False


def pokeratlas_read_is_complete(html_text: str, *, schedule_rows: int, calendar_rows: int,
                                fallback_rows: int, confirmed_empty: bool) -> bool:
    """True when this identity-checked PokerAtlas page was read in full.

    Complete means the room's own statement that it runs no tournaments (and
    nothing else on the page listed one), or the weekly schedule section plus
    both calendar months, read by the structured parsers. Rows lifted by the
    NEXT_DATA or generic text fallbacks, or a page whose next-month calendar
    did not load, are partial: the rows they did not repeat may still exist.
    """
    if confirmed_empty and not (schedule_rows or calendar_rows or fallback_rows):
        return True
    if fallback_rows or not calendar_rows:
        return False   # a fallback guess, or parser silence, proves nothing
    page = str(html_text or "")
    shape = pokeratlas_schedule_shape(page)
    non_exception_blocks = max(0, int(shape.get("schedule_blocks") or 0) - int(shape.get("exception_blocks") or 0))
    if non_exception_blocks and not schedule_rows:
        return False   # non-exception weekly blocks are there but were not read
    return (
        pokeratlas_schedule_section(page) is not None
        and bool(_pa_calendar_sections(page))
        and PA_NEXT_MONTH_SECTION_CLASS in page
    )


def pa_zero_row_cause(shape: dict, empty_reason: str) -> str:
    """Why an identity-checked PokerAtlas page produced no rows."""
    shape = shape or {}
    if not shape.get("schedule_section"):
        return "schedule_section_missing"
    if int(shape.get("schedule_blocks") or 0) > 0:
        return f"schedule_blocks_unparsed:{int(shape.get('schedule_blocks') or 0)}"
    return f"empty_section_{empty_reason or 'unexplained'}"


def _count_map(value) -> dict:
    return dict(value) if isinstance(value, dict) else {}


def venue_read_causes(session, causes_before: dict, probes_before: dict) -> dict:
    """Source-error causes and negative probe answers recorded for one venue."""
    out: dict[str, int] = {}
    for before, now in ((causes_before, getattr(session, "failure_causes", None)),
                        (probes_before, getattr(session, "probe_outcomes", None))):
        for cause, count in _count_map(now).items():
            delta = int(count or 0) - int((before or {}).get(cause) or 0)
            if delta > 0:
                out[cause] = out.get(cause, 0) + delta
    return out


# PokerAtlas pairs the room's hidden weekly schedule with the Hours link
# next to Poker Tables. "Open Now (All Day)" alone covers only today.
PA_HOUR_DAYS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
PA_HOUR_CLOCK = r"(1[0-2]|[1-9]):([0-5]\d)(am|pm)"
PA_HOUR_SPAN = re.compile(PA_HOUR_CLOCK + r" - " + PA_HOUR_CLOCK)


def pokeratlas_room_hours(html: str) -> dict:
    """Read only the linked, room-local seven-day definition list. Fail closed on drift."""
    headers = re.findall(r'<dl class="tables-hours-age">(.{1,2500}?)</dl>', html, re.S)
    if len(headers) != 1 or '<dt class="tables">Poker Tables:</dt>' not in headers[0]:
        return {}
    links = re.findall(r'<dt class="hours">Hours:</dt>\s*<dd>\s*<a href="#" id="venue-open-hours-(\d+)">',
                       headers[0])
    if len(links) != 1:
        return {}
    token = f'<dl class="venue-open-hours-popper-{links[0]} venue-hours">'
    if html.count(token) != 1:
        return {}
    block, end, _ = html.partition(token)[2][:3000].partition("</dl>")
    if not end:
        return {}
    cells = re.fullmatch(r'(?:\s*<dt class="(?:today)?">[A-Za-z]+</dt>\s*'
                         r'<dd class="(?:today)?">[^<>]{1,80}</dd>){7}\s*', block)
    if not cells:
        return {}
    pairs = re.findall(r'<dt [^>]*>([^<]+)</dt>\s*<dd [^>]*>([^<]+)</dd>', block)
    if tuple(day for day, _ in pairs) != PA_HOUR_DAYS:
        return {}
    # Some rooms publish door times but let the last game decide closing.
    # Require all seven cells to explicitly agree on this convention or be
    # closed. A missing/malformed end in an otherwise timed week stays unknown.
    door_times = {}
    for day, raw in pairs:
        door = re.fullmatch(PA_HOUR_CLOCK + r" - TBD", " ".join(raw.split()))
        if door:
            hour, minute, meridian = door.groups()
            door_times[day] = "opens " + hour + (":" + minute if minute != "00" else "") + meridian
    opening_only = bool(door_times) and all(day in door_times or raw.strip() == "Closed" for day, raw in pairs)
    days = {}
    for day, value in pairs:
        if opening_only and day in door_times:
            days[day] = door_times[day]
            continue
        value = " ".join(value.split())
        if value in ("All Day", "Closed"):
            days[day] = "24 hours" if value == "All Day" else value
            continue
        span = PA_HOUR_SPAN.fullmatch(value)
        if not span:
            continue  # TBD, unknown end time, or malformed clock
        clocks = []
        minutes = []
        for h, m, suffix in (span.groups()[:3], span.groups()[3:]):
            minutes.append((int(h) % 12 + (12 if suffix == "pm" else 0)) * 60 + int(m))
            clocks.append(h + (":" + m if m != "00" else "") + suffix)
        if (minutes[1] - minutes[0]) % 1440 >= 180:
            days[day] = "-".join(clocks)

    # Keep incomplete readings for diagnosis without publishing them as a week.
    proof = {"days": days, "basis": "venue_local", "room_key": links[0]}
    if len(days) != 7 or all(value == "Closed" for value in days.values()):
        return proof
    runs = []
    for day, value in days.items():
        if runs and runs[-1][2] == value:
            runs[-1][1] = day[:3]
        else:
            runs.append([day[:3], day[:3], value])
    if len(runs) == 1:
        hours = "24/7" if runs[0][2] == "24 hours" else "Daily " + runs[0][2]
    else:
        hours = ", ".join((a if a == b else f"{a}-{b}") + " " + value for a, b, value in runs)
    if opening_only:
        hours += " (call for closing)"
        proof["opening_only"] = True
    if len(hours) <= 80:  # reliableVenueHours rejects longer labels
        proof["hours"] = hours
    return proof


# Keep exactly aligned with src/lib/poker-near-me/venueHours.mjs.
# Every other spelling or combination may be a meaningful room edit.
BULK_ROOM_HOURS = (
    ("10:00am - 2:00am", "10:00am - 4:00am"),
    ("24/7", None),
)


def missing_room_hours(row):
    pair = row.get("hours_weekday"), row.get("hours_weekend")
    return row.get("hours") is None and (pair == (None, None) or pair in BULK_ROOM_HOURS)


def same_hours_publisher(vid, old, proof):
    """Only revise a room's own last machine-authored weekly schedule.

    Load at most once per sweep using the indexed creation clock. A missing,
    ambiguous or incomplete history is never permission to replace a listing.
    """
    global _hours_publishers
    if not old.get("hours") or old.get("hours_weekday") is not None or old.get("hours_weekend") is not None:
        return False
    if not proof.get("room_key") or not proof.get("html_hash"):
        return False
    if _hours_publishers is None:
        _hours_publishers = {}
        # This is the first deployment of room-hour ingestion. Earlier generic
        # defaults are not evidence. Fetch only field-changing audit receipts.
        receipts = _sb_get_all_checked("data_audit_log",
            "?select=record_id,agent_id,created_at,new_data,scrape_proof"
            "&table_name=eq.poker_venues&action=eq.UPDATE&new_data->>hours=not.is.null"
            "&created_at=gte.2026-12-29T06:00:00Z&order=created_at.desc,id.desc")
        if receipts is None:
            log("  [ROOM HOURS] audit unavailable; keeping existing schedules")
            return False
        for receipt in receipts:
            key = receipt.get("record_id")
            last = _hours_publishers.setdefault(key, receipt)
            if last is not receipt and last.get("created_at") == receipt.get("created_at"):
                _hours_publishers[key] = {"created_at":last.get("created_at")}
    prior = _hours_publishers.get(f"poker_venues:{vid}") or {}
    previous = prior.get("scrape_proof") or {}
    return (prior.get("agent_id") == "DAILY VENUE TOURNAMENT SCRAPER"
            and isinstance(previous, dict)
            and (not proof.get("opening_only") or previous.get("opening_only") is True)
            and prior.get("new_data", {}).get("hours") == old["hours"] == previous.get("hours")
            and previous.get("room_key") == proof["room_key"]
            and previous.get("slug") == proof["slug"]
            and previous.get("source_url") == proof.get("source_url")
            and bool(previous.get("html_hash")))


_hours_publishers = None


def persist_verified_room_hours(results: list, batch_id: str):
    """Fill missing or refresh collector-owned hours. Claims and concurrent edits win."""
    global WRITE_FAILURES
    for result in results:
        proof = result.get("room_hours") or {}
        hours = proof.get("hours")
        vid = result.get("vid")
        slug = proof.get("slug")
        if not hours or not isinstance(vid, int) or vid <= 0 or not re.fullmatch(r"[a-z0-9-]+", slug or ""):
            continue
        old = result.get("original_room_hours", {"hours": None})
        if hours == old.get("hours") or len(proof.get("days") or {}) != 7:
            continue
        if not missing_room_hours(old) and not same_hours_publisher(vid, old, proof):
            log(f"  [ROOM HOURS] venue {vid}: differing source; keeping independent listing")
            continue
        patch = {"hours": hours}
        if old.get("hours_weekday") is not None:
            patch.update(hours_weekday=None, hours_weekend=None)
        audit = {
            "table_name": "poker_venues", "batch_id": batch_id,
            "agent_id": "DAILY VENUE TOURNAMENT SCRAPER", "record_id": f"poker_venues:{vid}",
            "old_data": old, "scrape_proof": proof,
        }
        try:
            # Retain the prior pair and verified observation before clearing
            # either field. A race can leave an observation but no UPDATE.
            if old.get("hours_weekday") is not None and not sb_insert_audit_rows([
                    {**audit, "action": "OBSERVE", "new_data": None}]):
                raise ValueError("observation audit rejected")
            guards = urllib.parse.urlencode({
                key: "is.null" if old.get(key) is None else "eq." + old[key]
                for key in ("hours", "hours_weekday", "hours_weekend")
            })
            params = (f"?select=id,{','.join(patch)}&id=eq.{vid}&pokeratlas_slug=eq.{slug}&{guards}"
                      "&venue_type=in.(casino,poker_club,poker_room)&is_active=eq.true"
                      "&is_suppressed=eq.false&canonical_venue_id=is.null&retired_at=is.null"
                      "&is_claimed=eq.false&commander_enabled=eq.false&is_sandbox=eq.false")
            req = urllib.request.Request(
                f"{SUPABASE_URL}/rest/v1/poker_venues{params}",
                data=json.dumps(patch).encode(), method="PATCH",
                headers={**SB_HDRS, "Prefer": "return=representation"},
            )
            with urllib.request.urlopen(req, timeout=20) as response:
                if response.status != 200:
                    raise ValueError("unconfirmed status")
                rows = json.loads(response.read())
            if rows == []:
                continue  # guarded update lost a race
            if rows != [{"id": vid, **patch}]:
                raise ValueError("unconfirmed write")
            if not sb_insert_audit_rows([{**audit, "action": "UPDATE", "new_data": patch}]):
                raise ValueError("audit rejected")
        except Exception as exc:
            WRITE_FAILURES += 1
            log(f"  [ROOM HOURS ERR] venue {vid}: {type(exc).__name__}")


def pokeratlas_room_slug(url: str) -> str:
    match = re.search(r"/poker-room/([a-z0-9]+(?:-[a-z0-9]+)*)", str(url or ""), re.I)
    return match.group(1).lower() if match else "unknown"


def pokeratlas_candidate_urls(venue: dict) -> list[tuple[str, bool]]:
    """PokerAtlas schedule URLs to try for a venue, as ``(url, configured)``.

    Configured URLs come first, in order of how they were proven:
    ``schedule_scrape_url`` and ``scrape_url`` are written by this daemon from
    the final URL of an identity-checked read; ``pokeratlas_url`` and
    ``poker_atlas_url`` are catalog links; ``pokeratlas_slug`` is a seeded
    guess (82 cohort venues carried a slug such as
    ``foxwoods-resort-casino-mashantucket`` that PokerAtlas does not have,
    beside a correct ``foxwoods-mashantucket`` URL). Until 2026-11-28 the slug
    was tried first, so those rooms began every day with a 404 counted as a
    source error. Generated guesses follow, marked unconfigured.
    """
    out: list[tuple[str, bool]] = []
    seen: set[str] = set()

    def push(slug: str, configured: bool):
        slug = str(slug or "").strip().strip("/").lower()
        if not slug or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            return
        url = f"https://www.pokeratlas.com/poker-room/{slug}/tournaments"
        if url in seen:
            return
        seen.add(url)
        out.append((url, configured))

    for field in ("schedule_scrape_url", "scrape_url", "pokeratlas_url", "poker_atlas_url"):
        value = str(venue.get(field) or "")
        if "pokeratlas.com/poker-room/" in value:
            push(value.split("/poker-room/")[-1].split("/")[0].split("?")[0], True)
    push(venue.get("pokeratlas_slug") or "", True)

    name = venue.get("name", "") or ""
    city = venue.get("city", "") or ""
    base = slugify(name)
    base_city = slugify(name + '-' + city) if city else base
    # Strip common suffixes that PA often omits
    strip_suffixes = ["-casino","-resort","-poker-room","-card-club","-card-room",
                      "-social-club","-poker-club","-poker-house","-card-house",
                      "-poker","-social","-gaming","-hotel","-spa","-casino-resort",
                      "-jai-alai-casino","-greyhound-park","-card-parlour"]
    stripped = base
    for sfx in sorted(strip_suffixes, key=len, reverse=True):
        if base.endswith(sfx):
            stripped = base[:len(base)-len(sfx)]
            break
    city_slug = slugify(city) if city else ""
    for guess in (
        base_city,                                      # full-name-city
        base,                                           # full-name
        f"{stripped}-{city_slug}" if city_slug else "", # stripped-city
        stripped,                                       # stripped
        f"{base}-poker-room",                           # name-poker-room
        f"{stripped}-poker-room",                       # stripped-poker-room
        f"{stripped}-{city_slug}-poker" if city_slug else "",  # stripped-city-poker
    ):
        push(guess, False)
    return out


SNAPSHOT_MAX_BYTES = 2_000_000  # HendonMob serves ~0.8 MB; gzip keeps it near 100 KB


def save_html_snapshot(key: str, html_text: str) -> str | None:
    """Keep the latest page for one source key, gzipped, overwritten in place.

    A page the parser could not read was hashed and thrown away, so a parser
    that went silent (HendonMob and CardPlayer return 0 rows every day; 76
    identity-checked PokerAtlas rooms return 0 rows with no empty marker) left
    no fixture to fix it from. One file per key bounds the disk use.
    """
    try:
        import gzip
        safe = re.sub(r"[^a-z0-9_-]", "_", str(key or "unknown").lower())[:90]
        directory = EVIDENCE_DIR / "snapshots"
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{safe}.html.gz"
        tmp = directory / f".{safe}.{os.getpid()}.tmp"
        body = str(html_text or "").encode("utf-8", "ignore")[:SNAPSHOT_MAX_BYTES]
        with gzip.open(tmp, "wb") as handle:
            handle.write(body)
        os.replace(tmp, path)
        return path.name
    except Exception as exc:
        log(f"      [SNAPSHOT ERR] {str(exc)[:80]}")
        return None


def _normalized_url_host(url: str) -> str:
    """Return a comparable HTTP(S) host, ignoring only a leading ``www``."""
    try:
        parsed = urllib.parse.urlsplit(str(url or ""))
        if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
            return ""
        host = parsed.hostname.rstrip(".").lower()
        return host[4:] if host.startswith("www.") else host
    except (TypeError, ValueError):
        return ""


def response_preserves_origin(requested_url: str, final_url: str) -> bool:
    """Require the fetched response to remain on the requested web origin."""
    requested_host = _normalized_url_host(requested_url)
    final_host = _normalized_url_host(final_url)
    return bool(requested_host and final_host and requested_host == final_host)


def pokeratlas_schedule_response_identity(requested_url: str, html_text: str,
                                           final_url: str) -> tuple[bool, str]:
    """Prove that a response is the exact requested PokerAtlas room schedule.

    PokerAtlas can redirect a guessed room slug to a different valid room. A
    matching name/state in the response body is therefore necessary but not
    sufficient: the requested URL, browser-observed final URL, and any
    source-owned canonical/``og:url`` declaration must all identify the same
    room slug. Missing final-URL evidence fails closed.
    """

    def room_paths(url: str) -> tuple[str, str] | None:
        try:
            parsed = urllib.parse.urlsplit(str(url or ""))
            if parsed.scheme.lower() != "https" or parsed.username or parsed.password:
                return None
            # Accessing ``port`` also rejects malformed/out-of-range ports.
            if parsed.port not in (None, 443):
                return None
            host = (parsed.hostname or "").rstrip(".").lower()
            if host.startswith("www."):
                host = host[4:]
            if host != "pokeratlas.com":
                return None
            path = parsed.path.rstrip("/")
            match = re.fullmatch(r"/poker-room/([a-z0-9]+(?:-[a-z0-9]+)*)/tournaments", path)
            if not match:
                return None
            return path, f"/poker-room/{match.group(1)}"
        except (TypeError, ValueError):
            return None

    requested_identity = room_paths(requested_url)
    if not requested_identity:
        return False, "requested_room_path_mismatch"
    expected_path, expected_room_path = requested_identity

    final_identity = room_paths(final_url)
    if not final_identity:
        return False, "final_room_path_missing_or_invalid"
    if final_identity[0] != expected_path:
        return False, "final_room_path_mismatch"

    page = str(html_text or "")
    canonical_urls = []
    for tag in re.findall(r"<(?:link|meta)\b[^>]*>", page, re.I):
        attrs = {
            key.lower(): html_lib.unescape(value).strip()
            for key, _quote, value in re.findall(
                r"([:\w-]+)\s*=\s*(['\"])(.*?)\2", tag, re.I | re.DOTALL,
            )
        }
        rel = attrs.get("rel", "").lower().split()
        prop = attrs.get("property", "").lower()
        if "canonical" in rel and attrs.get("href"):
            canonical_urls.append(attrs["href"])
        if prop == "og:url" and attrs.get("content"):
            canonical_urls.append(attrs["content"])

    for canonical in canonical_urls:
        resolved = urllib.parse.urljoin(requested_url, canonical)
        try:
            parsed = urllib.parse.urlsplit(resolved)
            if parsed.scheme.lower() != "https" or parsed.username or parsed.password:
                return False, "canonical_room_path_mismatch"
            if parsed.port not in (None, 443):
                return False, "canonical_room_path_mismatch"
            host = (parsed.hostname or "").rstrip(".").lower()
            if host.startswith("www."):
                host = host[4:]
            path = parsed.path.rstrip("/")
        except (TypeError, ValueError):
            return False, "canonical_room_path_mismatch"
        if host != "pokeratlas.com" or path not in (expected_path, expected_room_path):
            return False, "canonical_room_path_mismatch"

    return True, "matched"


def aggregator_page_identity(html_text: str, requested_url: str,
                             final_url: str, source: str) -> tuple[bool, str]:
    """Validate a fixed global endpoint before its rows can be attributed.

    A nonempty HTTP-200 body is not proof that the intended source answered.
    Hosts frequently redirect to a generic homepage, consent page, or unrelated
    property. Require an origin-preserving final URL plus source-owned branding
    and tournament context. Explicit source-owned empty markers are accepted.
    """
    if not final_url:
        return False, "final_url_missing"
    if not response_preserves_origin(requested_url, final_url):
        return False, "redirect_origin_mismatch"
    text = re.sub(r"<[^>]+>", " ", str(html_text or ""))
    text = re.sub(r"\s+", " ", html_lib.unescape(text)).strip()
    if source == "hendonmob":
        source_owned = bool(re.search(r"\b(?:the\s+hendon\s+mob|hendon\s+mob|pokerdb)\b", text, re.I))
    elif source == "cardplayer":
        source_owned = bool(re.search(r"\bcard\s*player\b", text, re.I))
    else:
        return False, "unknown_aggregator"
    if not source_owned:
        return False, "source_identity_missing"
    if source_confirms_valid_empty(html_text):
        return True, "explicit_valid_empty"
    if not re.search(r"\b(?:poker\s+tournaments?|tournament\s+schedule|buy[ -]?in)\b", text, re.I):
        return False, "tournament_schema_missing"
    return True, "matched"


def fetch_hendonmob(session) -> dict:
    """Fetch HendonMob USA, today + 10 weeks. Returns {venue_key: [event_dicts]}."""
    now = datetime.now(timezone.utc)
    url = (f"https://pokerdb.thehendonmob.com/event.php"
           f"?a=l&d={now.day:02d}&m={now.month:02d}&y={now.year}"
           f"&weeks=10&l=&t=&buyin_cur=USD&buyin_crit=l&buyin_l="
           f"&location=country&c=USA&city_distance=0&city=")
    log(f"  [HendonMob] {url}")

    try:
        # via fetch_page so Cloudflare interstitials are retried and fetch
        # failures are counted towards session-death detection.
        prior_errors = int(getattr(session, "source_errors", 0) or 0)
        html = session.fetch_page(url, google_search=True, timeout=45000, wait_until="networkidle")
        if not html:
            note_source_error_once(session, prior_errors, "hendonmob_fetch_failed")
            status = getattr(session, "last_fetch_status", 0)
            log(f"  [HendonMob] fetch failed - HTTP {status or 'unknown'}, no HTML")
            return {}
        identity_ok, identity_reason = aggregator_page_identity(
            html, url, str(getattr(session, "last_fetch_final_url", "") or ""),
            "hendonmob",
        )
        if not identity_ok:
            note_source_error_once(session, prior_errors, "hendonmob_identity_rejected")
            log(f"  [HendonMob] identity/schema reject: {identity_reason}")
            return {}
        h = sha256h(html.encode('utf-8', 'ignore'))

        # Save evidence
        ev = EVIDENCE_DIR / f"hm_global_{int(time.time())}.json"
        with open(ev,"w") as f:
            json.dump({"url":url,"hash":h,"bytes":len(html),
                       "ts":now.isoformat(),"preview":html[:800]},f,indent=2)
        result = {}
        # Try structured table rows first
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.DOTALL|re.I)
        for row in rows:
            cells=[re.sub(r"<[^>]+>"," ",c).strip()
                   for c in re.findall(r"<td[^>]*>(.*?)</td>",row,re.DOTALL|re.I)]
            if len(cells)<3: continue
            text=" ".join(cells)
            ed=parse_date(text)
            if not ed: continue
            bi=re.search(r"\$(\d{1,3}(?:,\d{3})*)",text)
            if not bi: continue
            buyin=int(bi.group(1).replace(",",""))
            if not BUYIN_MIN<=buyin<=BUYIN_MAX: continue
            vname=max((c for c in cells if "$" not in c and len(c)>5),key=len,default="")
            if not vname: continue
            vkey=vname.strip().lower()
            tname=next((c[:100] for c in cells if len(c)>10 and "$" not in c and c!=vname),None)
            tm=re.search(r"(\d{1,2}:\d{2}\s*(?:AM|PM))",text,re.I)
            result.setdefault(vkey,[]).append({
                # No invented noon: an unparsed time stays None and the record is dropped.
                "event_date":ed,"start_time":normalize_time(tm.group(1)) if tm else None,
                "buy_in":buyin,"game_type":game_from(text),"format":fmt_from(text),
                "guaranteed":None,"tournament_name":tname,"source_url":url,"html_hash":h,
                "aggregator_venue":vname.strip()[:80],"raw_text":text[:200],
                "buyin_labelled":bool(BUYIN_LABEL_RE.search(text)),
                "source_states":sorted(event_source_states(text)),
            })
        # If table parse yields nothing, try generic block parsing
        if not result:
            for block in re.split(r'(?=\$\d)', re.sub(r'<[^>]+>',' ',html)):
                ed=parse_date(block)
                if not ed: continue
                bi=re.search(r'\$(\d{1,3}(?:,\d{3})*)',block)
                if not bi: continue
                buyin=int(bi.group(1).replace(',',''))
                if not BUYIN_MIN<=buyin<=BUYIN_MAX: continue
                # venue name heuristic: longest text chunk without $
                parts=[p.strip() for p in block.split() if '$' not in p and len(p)>4]
                if not parts: continue
                vname=' '.join(parts[:4])
                vkey=vname.lower()
                tmb=re.search(r"(\d{1,2}:\d{2}\s*(?:AM|PM))",block,re.I)
                result.setdefault(vkey,[]).append({
                    "event_date":ed,"start_time":normalize_time(tmb.group(1)) if tmb else None,
                    "buy_in":buyin,"game_type":game_from(block),"format":fmt_from(block),
                    "guaranteed":None,"tournament_name":None,"source_url":url,"html_hash":h,
                    "aggregator_venue":vname[:80],"raw_text":block[:200],
                    "buyin_labelled":bool(BUYIN_LABEL_RE.search(block)),
                    "source_states":sorted(event_source_states(block)),
                })
        if not result and identity_reason != "explicit_valid_empty":
            note_source_error_once(session, prior_errors, "hendonmob_parser_zero_rows")
            save_html_snapshot("hendonmob_global", html)
            log("  [HendonMob] parser returned zero rows without explicit empty evidence")
        log(f"  [HendonMob] {len(result)} venues, {sum(len(v) for v in result.values())} events")
        return result
    except Exception as e:
        note_source_error(session, "hendonmob_exception")
        log(f"  [HendonMob] ERR: {str(e)[:80]}"); return {}

def fetch_cardplayer(session) -> dict:
    """Fetch CardPlayer tournament listing. Returns {venue_key: [event_dicts]}."""
    url = "https://www.cardplayer.com/poker-tournaments"
    log(f"  [CardPlayer] {url}")

    try:
        prior_errors = int(getattr(session, "source_errors", 0) or 0)
        html = session.fetch_page(url, google_search=False, timeout=45000, wait_until="networkidle")
        if not html:
            note_source_error_once(session, prior_errors, "cardplayer_fetch_failed")
            status = getattr(session, "last_fetch_status", 0)
            log(f"  [CardPlayer] fetch failed - HTTP {status or 'unknown'}, no HTML")
            return {}
        identity_ok, identity_reason = aggregator_page_identity(
            html, url, str(getattr(session, "last_fetch_final_url", "") or ""),
            "cardplayer",
        )
        if not identity_ok:
            note_source_error_once(session, prior_errors, "cardplayer_identity_rejected")
            log(f"  [CardPlayer] identity/schema reject: {identity_reason}")
            return {}
        h = sha256h(html.encode('utf-8', 'ignore'))

        ev   = EVIDENCE_DIR / f"cp_global_{int(time.time())}.json"
        with open(ev,"w") as f:
            json.dump({"url":url,"hash":h,"bytes":len(html),
                       "ts":datetime.now(timezone.utc).isoformat(),"preview":html[:800]},f,indent=2)
        result = {}
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.DOTALL|re.I)
        for row in rows:
            cells=[re.sub(r"<[^>]+>"," ",c).strip()
                   for c in re.findall(r"<td[^>]*>(.*?)</td>",row,re.DOTALL|re.I)]
            if len(cells)<3: continue
            text=" ".join(cells)
            bi=re.search(r"\$(\d{1,3}(?:,\d{3})*)",text)
            if not bi: continue
            buyin=int(bi.group(1).replace(",",""))
            if not BUYIN_MIN<=buyin<=BUYIN_MAX: continue
            vname=max((c for c in cells if "$" not in c and len(c)>5),key=len,default="")
            if not vname: continue
            vkey=vname.strip().lower()
            ed=parse_date(text)
            tname=next((c[:100] for c in cells if len(c)>10 and "$" not in c and c!=vname),None)
            # CardPlayer listings carry a start time in the row text; when it is
            # absent the event is dropped rather than stamped with a fake noon.
            tm=re.search(r"(\d{1,2}:\d{2}\s*(?:AM|PM))",text,re.I)
            result.setdefault(vkey,[]).append({
                "event_date":ed,"start_time":normalize_time(tm.group(1)) if tm else None,
                "buy_in":buyin,
                "game_type":game_from(text),"format":fmt_from(text),
                "guaranteed":None,"tournament_name":tname,"source_url":url,"html_hash":h,
                "aggregator_venue":vname.strip()[:80],"raw_text":text[:200],
                "buyin_labelled":bool(BUYIN_LABEL_RE.search(text)),
                "source_states":sorted(event_source_states(text)),
            })
        if not result and identity_reason != "explicit_valid_empty":
            note_source_error_once(session, prior_errors, "cardplayer_parser_zero_rows")
            save_html_snapshot("cardplayer_global", html)
            log("  [CardPlayer] parser returned zero rows without explicit empty evidence")
        log(f"  [CardPlayer] {len(result)} venues, {sum(len(v) for v in result.values())} events")
        return result
    except Exception as e:
        note_source_error(session, "cardplayer_exception")
        log(f"  [CardPlayer] ERR: {str(e)[:80]}"); return {}

MATCH_STOP_WORDS = {"the","and","casino","poker","room","club","card","house",
                    "hotel","resort","at","in","of"}
US_STATE_CODES = set(STATE_TZ.keys())

# code → spelled-out name, so a JSON-LD addressRegion can be compared exactly.
# (The old substring test matched venue state 'MI' against region 'MISSISSIPPI'.)
STATE_NAMES = {
    "AK":"ALASKA","AL":"ALABAMA","AR":"ARKANSAS","AZ":"ARIZONA","CA":"CALIFORNIA",
    "CO":"COLORADO","CT":"CONNECTICUT","DC":"DISTRICT OF COLUMBIA","DE":"DELAWARE",
    "FL":"FLORIDA","GA":"GEORGIA","HI":"HAWAII","IA":"IOWA","ID":"IDAHO",
    "IL":"ILLINOIS","IN":"INDIANA","KS":"KANSAS","KY":"KENTUCKY","LA":"LOUISIANA",
    "MA":"MASSACHUSETTS","MD":"MARYLAND","ME":"MAINE","MI":"MICHIGAN","MN":"MINNESOTA",
    "MO":"MISSOURI","MS":"MISSISSIPPI","MT":"MONTANA","NC":"NORTH CAROLINA",
    "ND":"NORTH DAKOTA","NE":"NEBRASKA","NH":"NEW HAMPSHIRE","NJ":"NEW JERSEY",
    "NM":"NEW MEXICO","NV":"NEVADA","NY":"NEW YORK","OH":"OHIO","OK":"OKLAHOMA",
    "OR":"OREGON","PA":"PENNSYLVANIA","RI":"RHODE ISLAND","SC":"SOUTH CAROLINA",
    "SD":"SOUTH DAKOTA","TN":"TENNESSEE","TX":"TEXAS","UT":"UTAH","VA":"VIRGINIA",
    "VT":"VERMONT","WA":"WASHINGTON","WI":"WISCONSIN","WV":"WEST VIRGINIA","WY":"WYOMING",
}
NAME_TO_STATE = {v: k for k, v in STATE_NAMES.items()}

def normalize_state(s: str) -> str:
    """Return the 2-letter code for a state code or spelled-out name ('' if unknown)."""
    v = re.sub(r"\s+", " ", (s or "").strip().upper())
    if v in US_STATE_CODES: return v
    return NAME_TO_STATE.get(v, "")

def same_state(a: str, b: str) -> bool:
    """True when both strings resolve to the same state (unknowns are not a match)."""
    na, nb = normalize_state(a), normalize_state(b)
    return bool(na) and na == nb

def _name_tokens(name:str) -> set:
    # Numeric venue names such as Casino 99 carry their distinguishing identity
    # in a short number. Keep that complete token without accepting generic
    # words, substrings, one-character noise, or dropping the state/URL checks.
    # Unescape HTML entities first so "Harrah&#39;s" and "Binion&#39;s" become
    # "harrahs" and "binions" rather than splitting on "39".
    text = html_lib.unescape(str(name or "")).lower()
    text = re.sub(r"['\u2018\u2019`]", "", text)
    return {w for w in re.sub(r"[^a-z0-9 ]"," ",text).split()
            if len(w) >= 3 or (w.isdigit() and len(w) >= 2)} - MATCH_STOP_WORDS


def _place_tokens(place: str) -> set:
    """Words of a city name, for comparing a room's city with a page's."""
    text = html_lib.unescape(str(place or "")).lower()
    text = re.sub(r"['\u2018\u2019`.]", "", text)
    return {w for w in re.sub(r"[^a-z0-9 ]", " ", text).split() if w}


def street_number(address: str) -> str:
    """The leading house number of a street address ("13400 San Pedro Ave" -> "13400")."""
    match = re.match(r"\s*(\d{1,6})\b", str(address or ""))
    return match.group(1) if match else ""


def same_city(expected: str, candidate: str) -> bool:
    """True when one city's words contain the other's ("Dania" / "Dania Beach")."""
    mine, theirs = _place_tokens(expected), _place_tokens(candidate)
    return bool(mine and theirs and (mine <= theirs or theirs <= mine))


def normalized_venue_key(name: str) -> str:
    """Return the exact catalog key used to detect same-name state collisions."""
    return re.sub(r"\s+", " ", re.sub(
        r"[^a-z0-9 ]", " ", str(name or "").lower(),
    )).strip()


def catalog_venue_name_states(venues: list[dict]) -> dict[str, set[str]]:
    """Map each exact normalized venue name to every catalog state it owns."""
    result: dict[str, set[str]] = {}
    for venue in venues or []:
        key = normalized_venue_key(venue.get("name") or "")
        state = normalize_state(str(venue.get("state") or ""))
        if key and state:
            result.setdefault(key, set()).add(state)
    return result


def event_source_states(text: str) -> set[str]:
    """Extract explicit US state codes/names from one source-owned event row."""
    raw = str(text or "")
    found = {
        token for token in re.findall(r"\b([A-Z]{2})\b", raw)
        if token in US_STATE_CODES
    }
    upper = re.sub(r"[^A-Z ]", " ", raw.upper())
    upper = re.sub(r"\s+", " ", upper)
    for state_name, code in NAME_TO_STATE.items():
        if re.search(rf"\b{re.escape(state_name)}\b", upper):
            found.add(code)
    return found


def pokeratlas_room_page_identity(html_text: str, venue_name: str, state: str,
                                  city: str = "", configured: bool = False,
                                  street_address: str = "") -> tuple:
    """Return ``(matches, external_origins, reason)`` for a PA room page.

    A matching state and one generic word are not enough.  That legacy rule
    attached Bellagio to Del Lago, Rivers Philadelphia to Harrah's, and other
    real schedules to the wrong room.  PokerAtlas JSON-LD must carry the
    expected state, and a candidate-local room name/title must cover at least
    75% of the venue's significant identity tokens (two tokens when available).

    ``configured`` marks the room's own stored PokerAtlas URL rather than a
    guessed slug. Such a page may also prove itself by place: its JSON-LD
    address is in the room's state AND city. Seven rooms whose names are only
    common words (The Casino, Poker 1, The D, Mr. B's Poker Room ...) and
    rooms PokerAtlas lists under a shorter name (Peppermill Resort Spa Casino
    as "Peppermill Casino") were refused on their own stored page every day
    and served no tournaments. A guessed slug never gets this route, and a
    stored page in another city is still refused.
    """

    expected_state = normalize_state(state)
    expected_tokens = _name_tokens(venue_name)
    if not expected_state:
        return False, [], "venue_state_unverified"
    if not expected_tokens and not (configured and city):
        return False, [], "venue_name_has_no_identity_tokens"

    matching_state_names = []
    matching_state_cities = []
    external_origins = []

    def walk(value):
        if isinstance(value, list):
            for item in value:
                yield from walk(item)
        elif isinstance(value, dict):
            yield value
            for item in value.values():
                if isinstance(item, (dict, list)):
                    yield from walk(item)

    for raw_json in re.findall(
        r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>',
        html_text,
        re.DOTALL | re.I,
    ):
        try:
            payload = json.loads(raw_json)
        except (TypeError, ValueError, json.JSONDecodeError):
            continue
        for entity in walk(payload):
            canonical = str(entity.get("url") or entity.get("@id") or "")
            if canonical.startswith("http") and "pokeratlas" not in canonical.lower():
                parsed = urllib.parse.urlsplit(canonical)
                if parsed.scheme and parsed.netloc:
                    external_origins.append(f"{parsed.scheme}://{parsed.netloc}")

            address = entity.get("address")
            if not isinstance(address, dict):
                continue
            if normalize_state(str(address.get("addressRegion") or "")) != expected_state:
                continue
            candidate_name = str(entity.get("name") or "").strip()
            if candidate_name:
                matching_state_names.append(candidate_name)
            locality = str(address.get("addressLocality") or "").strip()
            if locality:
                matching_state_cities.append(
                    (locality, street_number(str(address.get("streetAddress") or ""))))

    if not matching_state_names:
        return False, list(dict.fromkeys(external_origins)), "json_ld_state_or_name_missing"

    my_number = street_number(street_address)
    same_place = any(
        same_city(city, locality) and not (my_number and number and my_number != number)
        for locality, number in matching_state_cities
    )
    if configured and city and same_place:
        # Place alone cannot tell two rooms in one city apart (Rivers and
        # Harrah's, Philadelphia), so the names must not contradict: either
        # the room's name has no distinctive word at all, or one of its words
        # other than the city appears in the page's room name.
        city_words = _place_tokens(city)
        distinctive = expected_tokens - city_words
        if not distinctive or any(
            distinctive & (_name_tokens(candidate) - city_words)
            for candidate in matching_state_names
        ):
            return True, list(dict.fromkeys(external_origins)), "matched_configured_place"
    if not expected_tokens:
        return False, list(dict.fromkeys(external_origins)), "venue_name_has_no_identity_tokens"

    title_match = re.search(r"<title[^>]*>(.*?)</title>", html_text, re.I | re.DOTALL)
    if title_match:
        matching_state_names.append(re.sub(r"<[^>]+>", " ", title_match.group(1)))
    heading_match = re.search(r"<h1[^>]*>(.*?)</h1>", html_text, re.I | re.DOTALL)
    if heading_match:
        matching_state_names.append(re.sub(r"<[^>]+>", " ", heading_match.group(1)))

    required = 1 if len(expected_tokens) == 1 else max(
        2, (len(expected_tokens) * 3 + 3) // 4,
    )
    for candidate_name in matching_state_names:
        candidate_tokens = _name_tokens(candidate_name)
        if len(expected_tokens & candidate_tokens) >= required:
            return True, list(dict.fromkeys(external_origins)), "matched"

    return False, list(dict.fromkeys(external_origins)), "room_name_identity_mismatch"


def bravo_room_page_identity(html_text: str, venue_name: str, state: str) -> tuple:
    """Return ``(matches, reason)`` for a Bravo room page.

    Bravo slugs are guessed when a venue has no configured URL, so HTTP 200 is
    not identity evidence. Restrict matching to page-local title, heading,
    social metadata, or JSON-LD names. If structured location data names a
    state, it must also agree with the venue.
    """
    expected_tokens = _name_tokens(venue_name)
    expected_state = normalize_state(state)
    if not expected_tokens:
        return False, "venue_name_has_no_identity_tokens"

    candidates = []
    structured_states = set()
    for tag_name in ("title", "h1"):
        for match in re.finditer(
            rf"<{tag_name}[^>]*>(.*?)</{tag_name}>",
            html_text,
            re.I | re.DOTALL,
        ):
            candidates.append(re.sub(r"<[^>]+>", " ", match.group(1)))

    for meta_tag in re.findall(r"<meta\b[^>]*>", html_text, re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r"([:\w-]+)\s*=\s*(['\"])(.*?)\2", meta_tag, re.I | re.DOTALL,
            )
        }
        if attrs.get("property", "").lower() in ("og:title", "twitter:title") \
                or attrs.get("name", "").lower() in ("og:title", "twitter:title"):
            if attrs.get("content"):
                candidates.append(attrs["content"])

    def walk(value):
        if isinstance(value, list):
            for item in value:
                yield from walk(item)
        elif isinstance(value, dict):
            yield value
            for item in value.values():
                if isinstance(item, (dict, list)):
                    yield from walk(item)

    for raw_json in re.findall(
        r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>',
        html_text,
        re.DOTALL | re.I,
    ):
        try:
            payload = json.loads(raw_json)
        except (TypeError, ValueError, json.JSONDecodeError):
            continue
        for entity in walk(payload):
            if entity.get("name"):
                candidates.append(str(entity["name"]))
            address = entity.get("address")
            if isinstance(address, dict):
                region = normalize_state(str(address.get("addressRegion") or ""))
                if region:
                    structured_states.add(region)

    if expected_state and structured_states and expected_state not in structured_states:
        return False, "structured_state_mismatch"

    required = 1 if len(expected_tokens) == 1 else max(
        2, (len(expected_tokens) * 3 + 3) // 4,
    )
    for candidate in candidates:
        if len(expected_tokens & _name_tokens(candidate)) >= required:
            return True, "matched"
    return False, "room_name_identity_mismatch"


def official_website_page_identity(html_text: str, venue_name: str, state: str,
                                   requested_url: str, final_url: str) -> tuple:
    """Validate redirect scope and venue identity for Source 5 pages."""
    if not final_url:
        return False, "final_url_missing"
    if not response_preserves_origin(requested_url, final_url):
        return False, "redirect_origin_mismatch"
    identity_ok, identity_reason = bravo_room_page_identity(
        html_text, venue_name, state,
    )
    if not identity_ok:
        return False, identity_reason
    return True, "matched"

def match_global(venue_name:str, gmap:dict, state:str="",
                 name_states:dict[str, set[str]] | None=None) -> list:
    """Match a venue against a HendonMob/CardPlayer listing map.

    A single shared token ('grand', 'river', 'lucky') used to be enough, so real
    tournaments were attributed to the wrong casino and were indistinguishable
    from correct rows. Now every significant token of the venue name must be
    present (token-set ratio >= 0.8, minimum 2 matched tokens), and an explicit
    conflicting state in the aggregator row rejects the match outright.
    """
    tokens = _name_tokens(venue_name)
    if not tokens: return []
    need = max(2, int(round(len(tokens) * 0.8))) if len(tokens) > 1 else 1
    best, best_score = [], 0
    for key, events in gmap.items():
        key_tokens = _name_tokens(key)
        if not key_tokens: continue
        score = sum(1 for t in tokens if t in key_tokens)
        if score < need: continue
        # Guard against a long aggregator key swallowing a short venue name
        if score / max(len(tokens), 1) < 0.8: continue
        if score > best_score:
            best, best_score = events, score
    target_state = normalize_state(state)
    if not best or not target_state:
        return best

    catalog_states = set((name_states or {}).get(
        normalized_venue_key(venue_name), set(),
    ))
    ambiguous_catalog_identity = len(catalog_states) > 1
    compatible = []
    rejected = 0
    for event in best:
        source_states = set(event.get("source_states") or ())
        if not source_states:
            source_states = event_source_states(event.get("raw_text") or "")
        if source_states and target_state not in source_states:
            rejected += 1
            continue
        if not source_states and ambiguous_catalog_identity:
            # A state-less global row cannot choose between two catalog venues
            # with the same exact identity. Copying it to both rooms creates two
            # plausible-looking false facts, so keep it unassigned.
            rejected += 1
            continue
        compatible.append(event)
    if rejected:
        log(
            f"      [GLOBAL] Rejected {rejected} cross-state row(s) for "
            f"{venue_name}, {target_state}"
        )
    return compatible

# A rotating organizer is not a location. These directory rows identify one
# physical address apiece. No directory-wide or guessed fallback can prove it.
ROTATING_IL = {
    # Moved from Country Club Hills to Lincoln Oaks Golf Course, December 2026.
    2803: ("windy-city-poker-crete", "395 e richton rd crete il"),
    3479: ("ccg-poker-willowbrook", "7800 kingery hwy willowbrook il"),
    3480: ("chicagoland-poker-schaumburg", "700 national pkwy schaumburg il"),
}
CCG_EVENTS = "https://www.chicagocharitablegames.com/events/"
RCG_SITE = "https://rcgpoker.com/"
RCG_CALENDAR = "pil7r8c3512ioo2tq33rqcbhpo%40group.calendar.google.com"
RCG_ICS = f"https://calendar.google.com/calendar/ical/{RCG_CALENDAR}/public/basic.ics"
WINDY_CALENDAR = "https://windycity.poker/calendar"


def event_copy(html):
    text = re.sub(r"<(script|style|noscript|head)\b[^>]*>.*?</\1>", " ", html, flags=re.I|re.S)
    return " ".join(html_lib.unescape(re.sub("<[^>]*>", " ", text)).split())


def location_words(value):
    tokens = re.findall("[a-z0-9]+", str(value or "").lower())
    forms = {"street":"st", "parkway":"pkwy", "highway":"hwy", "west":"w", "illinois":"il"}
    return " ".join(forms.get(token,token) for token in tokens)


def rotating_address(venue, address):
    slug, expected = ROTATING_IL[venue["id"]]
    stored = " ".join(str(venue.get(key) or "") for key in ("address","city","state"))
    return (venue.get("pokeratlas_slug") == slug and location_words(stored) == expected
            and f" {expected} " in f" {location_words(address)} ")


def exact_event_page(session, url, **kwargs):
    html = session.fetch_page(url, timeout=12000, wait_until="domcontentloaded", **kwargs)
    final = str(getattr(session, "last_fetch_final_url", "") or "")
    if not html or not response_preserves_origin(url, final):
        return ""
    expected, actual = urllib.parse.urlsplit(url), urllib.parse.urlsplit(final)
    if (actual.scheme != "https" or actual.path.rstrip("/") != expected.path.rstrip("/")
            or expected.query != actual.query):
        return ""
    return html


def rotating_record(venue, batch_id, day, clock, amount, game, name, url, digest, today):
    if not today <= day <= today + timedelta(days=PA_CALENDAR_HORIZON_DAYS):
        return None
    if not _CANONICAL_TIME_RE.fullmatch(clock) or amount in KNOWN_CORRUPT_AMOUNTS:
        return None
    return make_rec(venue["name"], venue["id"], batch_id, weekday_label(day), day.isoformat(),
                    canonical_start_time(clock), amount, game, fmt_from(name or ""), None, name,
                    url, "website", digest, state="IL", buyin_labelled=True)


def ccg_calendar_document(rendered):
    """EventON moves data-sc into JS and empties the DOM attribute on load."""
    if not re.search(r"""class=["']evo_cal_data["']\s+data-sc=(?:""|'')""", rendered):
        return rendered
    # Only use a complete response from the fixed original URL. Never splice
    # filter settings from one snapshot into event cards from another.
    request = urllib.request.Request(CCG_EVENTS, headers={"User-Agent":"PokerNearMe/1.0 (+https://smarter.poker)"})
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            if response.status == 200 and response.url == CCG_EVENTS:
                body = response.read(2000001)
                if len(body) <= 2000000:
                    return body.decode("utf-8")
    except (OSError, ValueError):
        pass
    return ""


def ccg_other_hosts_window(venue, page, today):
    """Recognize only the unfiltered EventON list with every card accounted for."""
    settings = re.findall(r"""<div\b[^>]*\bclass=["']evo_cal_data["'][^>]*>""", page, re.I)
    if len(settings) != 1 or not rotating_address(venue, ROTATING_IL[3479][1]):
        return None
    try:
        cfg = json.loads(_pa_attr(settings[0], "data-sc"))
        if (cfg["calendar_type"] != "list" or cfg["event_count"] != 0 or cfg["show_limit"] != "no"
                or cfg["event_location"] != "all" or cfg["event_type"] != "all"
                or cfg["event_organizer"] != "all" or cfg["event_status"] != "all"
                or cfg["search"] or cfg["x_ids"] or cfg["only_ft"] != "no"
                or date(*[int(cfg["fixed_"+part]) for part in ("year","month","day")]) != today):
            return None
        zone = ZoneInfo("America/Chicago")
        start, end = [datetime.fromtimestamp(int(cfg["focus_"+k+"_date_range"]),zone).date()
                      for k in ("start","end")]
        links = [_pa_attr(m["attrs"],"href") for m in _PA_CAL_ANCHOR_RE.finditer(page)
                 if "evcal_list_a" in _pa_attr(m["attrs"],"class").split()]
        if not links or len(set(links)) != len(links) or not start <= today <= end:
            return None
        days = []
        targets = []
        for raw in re.findall(r"""<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>""",page,re.S|re.I):
            item = json.loads(raw)
            if not isinstance(item,dict) or item.get("@type") != "Event":
                continue
            if (not re.fullmatch(re.escape(CCG_EVENTS)+r"[a-z0-9-]+/",item["url"])
                    or item["eventStatus"] != "https://schema.org/EventScheduled"):
                return None
            targets.append(item["url"])
            if re.match(r"^No Poker Event\b",item["name"],re.I) and "No Charity Poker will be held" in item["description"]:
                continue
            place, = item["location"]
            address = place["address"]["streetAddress"]
            words = location_words(address)
            if (not re.fullmatch(r"\d\w* .+ il \d{5}",words)
                    or not location_words(item["description"]).startswith("event location "+words+" ")
                    or "willowbrook" in location_words(str(item)).split() or "kingery" in words.split()):
                return None
            stamp = datetime.strptime(item["startDate"],"%Y-%m-%dT%H:%M%z")
            if stamp.utcoffset() != stamp.astimezone(zone).utcoffset() or not start <= stamp.date() <= end:
                return None
            if today <= stamp.date() <= today + timedelta(days=PA_CALENDAR_HORIZON_DAYS):
                days.append(stamp.date())
        if sorted(links) == sorted(targets) and days:
            return today, max(days)
    except (KeyError, TypeError, ValueError, OverflowError, OSError):
        return None


def ccg_event_rows(venue, batch_id, page, url, today):
    # EventON prints other rooms and cash hours elsewhere on this page.
    events = []
    for raw in re.findall(r"""<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>""",page,re.S|re.I):
        try:
            entity = json.loads(raw)
        except ValueError:
            continue
        if isinstance(entity,dict) and entity.get("@type") == "Event":
            events.append(entity)
    if len(events) != 1:
        return []
    event = events[0]
    if event.get("url") != url or event.get("eventStatus") != "https://schema.org/EventScheduled":
        return []
    try:
        location, = event["location"]
        street = location["address"]["streetAddress"]
        # EventON emits non-padded days (2026-12-5T14:00-06:00).
        start = datetime.strptime(event["startDate"], "%Y-%m-%dT%H:%M%z")
    except (KeyError, TypeError, ValueError):
        return []
    if not rotating_address(venue,street) or start.date()!=start.astimezone(ZoneInfo("America/Chicago")).date():
        return []
    block = re.search(r'<div class="eventon_desc_in"[^>]*>(.*?)</div>',page,re.S)
    if not block or not rotating_address(venue,event_copy(block[1])[:140]):
        return []
    schedule = block[1].partition("MULTI-TABLE TOURNAMENT SCHEDULE:")[2]
    if not schedule or re.search(r"\bcancel(?:l?ed|lation)\b",event_copy(block[1]),re.I):
        return []
    rows = []
    for line in re.findall(r"<p>\s*<strong>(.*?)(?:</strong>|<br\s*/?>)",schedule,re.S|re.I):
        match = re.fullmatch(r"(\d{1,2}:\d{2}\s*[AP]M):?\s*\$(\d{1,5})\s+(.{2,100})",event_copy(line),re.I)
        if not match:
            continue
        clock, price, title = match.groups()
        if not re.search(r"NLH|HOLD.?EM|PLO|OMAHA|MIXED|BIG.?O",title,re.I) and "All tournaments are No-Limit Holdem" not in schedule:
            continue
        row = rotating_record(venue,batch_id,start.date(),clock,int(price),
                              game_from(title),title,url,sha256h(page.encode()),today)
        if row:
            rows.append(row)
    return rows


def rcg_calendar_rows(venue, batch_id, home, calendar, today, result=None):
    # Descriptions repeat offers across different towns. Only the primary
    # LOCATION and SUMMARY together establish the day's physical room.
    if "X-WR-TIMEZONE:America/Chicago" not in calendar or not calendar.rstrip().endswith("END:VCALENDAR"):
        return []
    intro = event_copy(home).partition("Upcoming NLH Tournaments")[2][:400]
    if not intro:
        return []
    slots = {}
    conflicts = set()
    host_only = set()
    for block in calendar.replace("\r\n","\n").replace("\n ","").split("BEGIN:VEVENT\n")[1:]:
        fields = dict(line.split(":",1) for line in block.partition("END:VEVENT")[0].splitlines() if ":" in line)
        try:
            day = datetime.strptime(fields["DTSTART;VALUE=DATE"],"%Y%m%d").date()
        except (KeyError,ValueError):
            continue
        if not today <= day <= today + timedelta(days=PA_CALENDAR_HORIZON_DAYS):
            continue
        if (fields.get("STATUS")!="CONFIRMED" or "RRULE" in fields
                or fields.get("DTEND;VALUE=DATE") != (day+timedelta(days=1)).strftime("%Y%m%d")
                or not all(rotating_address(venue,fields.get(k)) for k in ("SUMMARY","LOCATION"))):
            conflicts.add(day)
            continue
        # RCG publishes confirmed host dates first, then adds individual
        # tournaments. Never turn a general weekly offer into an occurrence.
        if day in host_only or day in slots:
            conflicts.add(day)
        if ("DESCRIPTION" not in fields and "RECURRENCE-ID" not in block
                and not re.search("cancel|postpone|reschedul|closed", fields["SUMMARY"], re.I)):
            host_only.add(day)
            continue
        description = event_copy(fields.get("DESCRIPTION","").replace("\\,",","))
        offers = description.partition("Tournaments ")[2].split("----")[0]
        if not offers or re.search(r"\bcancel(?:l?ed|lation)\b",description,re.I) or day in slots:
            conflicts.add(day)
        slots[day] = (offers,sha256h((block.partition("END:VEVENT")[0]+intro).encode()))
    rows = []
    for day,(offers,digest) in slots.items():
        if day in conflicts:
            continue
        # Agree on price, day and start with the organizer's NLH page.
        # Late registration times may disagree, so do not copy them.
        for pattern, site, weekdays in [
            (r"\$(\d+) buy-in at (\d+:\d\d[ap]m) late entry \d+:\d\d[ap]m offered daily",
             r"[$]{amount} buy in offered at {clock} daily",range(7)),
            (r"\$(\d+) buy-in at (\d+:\d\d[ap]m) every Mon, Wed and Saturday",
             r"[$]{amount} buy-in MTT offered every Monday & Wednesday and Saturday at {clock}",(0,2,5))
        ]:
            match = re.search(pattern,offers,re.I)
            if not match or day.weekday() not in weekdays:
                continue
            amount,clock = match.groups()
            if not re.search(site.format(amount=amount,clock=clock)+r"\b",intro,re.I):
                continue
            row = rotating_record(venue,batch_id,day,clock,int(amount),"NLH",None,RCG_SITE,digest,today)
            if row:
                rows.append(row)
    if not rows and result is not None and host_only - conflicts and not slots:
        dates = sorted(day.isoformat() for day in host_only - conflicts)
        result["scope_check"] = dict(reason="rcg_host_dates_only", url=RCG_SITE,
            start=today.isoformat(), end=dates[-1], host_dates=dates,
            html_hash=sha256h(calendar.encode()))
    return rows


def rcg_public_calendar(home):
    # Only the public calendar actually embedded by this organizer.
    if ("/poker-room/chicagoland-poker-schaumburg" not in home
            or not re.search(r'<iframe\b[^>]*src="https://calendar\.google\.com/calendar/[^"]*?src='
                             + re.escape(RCG_CALENDAR) + r'&',home)):
        return ""
    with urllib.request.urlopen(RCG_ICS, timeout=15) as response:
        if response.status != 200 or response.geturl() != RCG_ICS:
            return ""
        limit = 32 * 1024 * 1024
        body = response.read(limit + 1)
        if len(body)>limit or not body.rstrip().endswith(b"END:VCALENDAR"):
            return ""
        return body.decode("utf-8")


def windy_empty_window(url, payload, today):
    # FullCalendar shows its empty state even before the network reply.
    # The actual tournament feed must explicitly confirm this exact window.
    if not url.startswith("https://windycity.poker/index.php?") or not isinstance(payload,dict):
        return None
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query, keep_blank_values=True)
    end = today + timedelta(days=30)
    expected = {"option":"com_dpcalendar", "view":"events", "format":"raw", "limit":"0",
                "list[start-date]":today.isoformat()+"T00:00:00",
                "list[end-date]":end.isoformat()+"T00:00:00",
                "filter[search]":"", "filter[location]":"", "filter[created_by]":""}
    if (any(q.get(k) != [v] for k,v in expected.items())
            or "g-28" not in q.get("filter[calendars][]",[])
            or any(k.startswith("filter[") and k not in expected
                   and k not in {"filter[calendars][]","filter[radius]","filter[length-type]"} for k in q)
            or payload.get("success") is not True or payload.get("messages") or payload.get("message")
            or not isinstance(payload.get("data"),dict) or payload["data"].get("events") != []
            or payload["data"].get("location")):
        return None
    return today, end - timedelta(days=1)


async def windy_calendar_page_action(page, observation=None):
    try:
        await page.wait_for_selector('a[href*="/calendar/g-28-"]', state="attached", timeout=3500)
    except Exception:
        if observation is not None:
            try:
                # Read the browser's own completed request. Never infer
                # coverage from a timeout, placeholder or blocked calendar.
                import asyncio
                requests = [r for r in await page.requests()
                            if r.url.startswith("https://windycity.poker/index.php?option=com_dpcalendar&view=events&")]
                if len(requests) == 1:
                    response = await asyncio.wait_for(requests[0].response(), timeout=4)
                    if response and response.status == 200 and response.url == requests[0].url:
                        payload = await asyncio.wait_for(response.json(), timeout=2)
                        observation["window"] = windy_empty_window(response.url, payload, local_today("America/Chicago"))
            except Exception:
                observation.clear()
    return page


def windy_event_row(venue,batch_id,html,url,today,session=None):
    # The dated detail, not the calendar month, establishes the year and fee.
    text = event_copy(html)
    details = re.search(
        r"\bDate\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+(\d{1,2}:\d\d\s*[ap]m)"
        r".{0,45}?\bLocation\s+(.{10,180}?)\s+Description\b",text,re.I)
    if not details or "Windy City Poker" not in text:
        note_probe_outcome(session, "windy_official_missing_fields")
        return None
    if not rotating_address(venue, details[3]):
        note_probe_outcome(session, "windy_official_address_mismatch")
        return None
    if re.search(r"\bcancell?ed\b",text,re.I):
        note_probe_outcome(session, "windy_official_cancelled")
        return None
    try:
        day = datetime.strptime(details[1],"%m.%d.%Y").date()
    except ValueError:
        note_probe_outcome(session, "windy_official_invalid_date")
        return None
    start = datetime.strptime(day.isoformat()+canonical_start_time(details[2]),"%Y-%m-%d%I:%M%p")
    key = start.replace(tzinfo=ZoneInfo("America/Chicago")).astimezone(timezone.utc).strftime("%Y%m%d%H%M")
    if not re.fullmatch(r"https://(?:www\.)?windycity\.poker/calendar/g-28-[a-z0-9]+_"+key,url):
        note_probe_outcome(session, "windy_official_slot_mismatch")
        return None
    body = text[details.end():][:1400]
    fees = re.findall(r"\bBuy[- ]in:\s*\$(\d{1,5})\b",body,re.I)
    games = re.findall(r"\b(?:NLH|No[- ]Limit Hold.?em|PLO|Pot Limit Omaha)\b",body,re.I)
    if len(fees)!=1 or len({game_from(g) for g in games})!=1:
        note_probe_outcome(session, "windy_official_ambiguous_fee_or_game")
        return None
    row = rotating_record(venue,batch_id,day,details[2],int(fees[0]),game_from(games[0]),None,
                           url,sha256h(html.encode()),today)
    if not row:
        note_probe_outcome(session, "windy_official_ineligible")
    return row


def pa_windy_occurrences(venue,batch_id,session,today):
    # The organizer's former-town page can still hold its calendar. It supplies
    # candidate links only. No cross-room redirect is accepted as evidence.
    for slug in (venue["pokeratlas_slug"],"windy-city-poker-country-club-hills"):
        url = f"https://www.pokeratlas.com/poker-room/{slug}/tournaments"
        html = exact_event_page(session,url,page_action=pa_calendar_page_action)
        if not html or not pokeratlas_schedule_response_identity(url,html,session.last_fetch_final_url)[0]:
            note_probe_outcome(session, "windy_pa_unverified_calendar")
            continue
        if not pokeratlas_room_page_identity(html,venue["name"],"IL")[0]:
            note_probe_outcome(session, "windy_pa_room_mismatch")
            continue
        urls = {}
        rows = parse_pa_calendar(html,venue["name"],venue["id"],batch_id,url,"IL",
                                 today=today,detail_urls=urls)
        if not rows:
            note_probe_outcome(session, "windy_pa_no_candidates")
        verified = []
        for row in sorted(rows,key=lambda r:r["event_date"])[:18]:
            href = urls.get(upsert_key(row),"")
            if not re.fullmatch(r"/poker-tournament/windy-city-poker-[a-z0-9-]+\?topid=\d+-"+row["event_date"],href):
                note_probe_outcome(session, "windy_pa_invalid_link")
                continue
            detail = "https://www.pokeratlas.com"+href
            page = exact_event_page(session,detail)
            if not page:
                note_probe_outcome(session, "windy_pa_detail_unavailable")
                if last_fetch_status(session) in (403,429):
                    break
                continue
            day = date.fromisoformat(row["event_date"])
            text = event_copy(page)
            when = day.strftime("%A, %B ")+str(day.day)
            slot = (re.escape(when)+r"(?:st|nd|rd|th)?\s+"+str(day.year)+r"\s+"
                    +re.escape(row["start_time"][:-2])+r"\s*"+row["start_time"][-2:])
            event = re.search(slot+r".{0,90}?\$"+str(row["buy_in"])+r"\s+(.{1,60}?)\s+Windy City Poker Championship\s+(.{1,115})",text,re.I)
            if not event:
                note_probe_outcome(session, "windy_pa_slot_mismatch")
                continue
            if not rotating_address(venue, event[2]):
                note_probe_outcome(session, "windy_pa_address_mismatch")
                continue
            if (not re.search(r"Hold.?em|Omaha", event[1], re.I)
                    or game_from(event[1]) != row["game_type"]):
                note_probe_outcome(session, "windy_pa_game_mismatch")
                continue
            if re.search(r"\bcancell?ed\b", text, re.I):
                note_probe_outcome(session, "windy_pa_cancelled")
                continue
            row.update(source_url=detail,best_scrape_url=detail,scrape_html_hash=sha256h(page.encode()))
            verified.append(row)
        if verified:
            return verified
    return []


def rotating_schedule(venue,session,batch_id,result=None):
    vid = venue["id"]
    today = local_today("America/Chicago")
    url = {2803:WINDY_CALENDAR,3479:CCG_EVENTS,3480:RCG_SITE}[vid]
    if not response_preserves_origin(venue.get("website"),url):
        return [], url
    observation = {}
    if vid == 2803:
        async def read_calendar(browser):
            observation.clear()
            return await windy_calendar_page_action(browser, observation)
        page = exact_event_page(session, url, page_action=read_calendar)
    else:
        page = exact_event_page(session, url)
    if vid==3480:
        return rcg_calendar_rows(venue,batch_id,page,rcg_public_calendar(page),today,result),url
    rows = []
    seen = set()
    for link in _PA_CAL_ANCHOR_RE.finditer(page):
        target = urllib.parse.urljoin(url,_pa_attr(link["attrs"],"href"))
        if vid==3479:
            if not re.fullmatch(re.escape(CCG_EVENTS)+r"[a-z0-9-]+/",target):
                continue
            if not rotating_address(venue,event_copy(link["body"])) and "willowbrook" not in target:
                continue
        elif not re.fullmatch(r"https://(?:www\.)?windycity\.poker/calendar/g-28-[a-z0-9]+_\d{12}",target):
            continue
        if len(seen)>=12:
            break
        if target in seen:
            continue
        seen.add(target)
        detail = exact_event_page(session,target)
        if vid==3479:
            rows.extend(ccg_event_rows(venue,batch_id,detail,target,today))
        else:
            if not detail:
                note_probe_outcome(session, "windy_official_detail_unavailable")
                continue
            row = windy_event_row(venue,batch_id,detail,target,today,session)
            if row:
                rows.append(row)
    if vid==2803 and not rows:
        if not seen:
            note_probe_outcome(session, "windy_official_no_links" if page else "windy_official_unavailable")
        rows = pa_windy_occurrences(venue,batch_id,session,today)
        if rows:
            return rows,rows[0]["source_url"]
    if not rows and not seen and page and result is not None:
        window = None
        if vid == 3479:
            page = ccg_calendar_document(page)
            window = ccg_other_hosts_window(venue,page,today)
        elif (observation.get("window") and rotating_address(venue, ROTATING_IL[2803][1])
                and "Windy City Poker - Tournaments" in page and 'class="fc-list-empty-cushion">No event found.' in page
                and "/calendar/g-28-" not in page):
            window = observation["window"]
        if window:
            result["scope_check"] = {"url":url, "start":window[0].isoformat(), "end":window[1].isoformat(),
                                     "reason":"ccg_other_hosts" if vid == 3479 else "windy_empty_tournament_window",
                                     "html_hash":sha256h(page.encode())}
    return rows,url



# A secondary directory can identify a cash-only room. It cannot replace
# an organizer's feed, retire any dates, or certify a week-only message.
CASH_ROOM_LISTINGS = {
    2928: ("PrymeTyme Poker House", "Canton", "17445 FM 17",
           "17445 FM 17, Canton, TX 75103", "cash games only (no tournaments)"),
    2939: ("The Office Card House", "San Antonio", "23535 W I-10, Suite 3002",
           "23535 I-10 West Suite 3002, San Antonio, TX 78257", "A cash-game-only card house"),
}


def cash_room_page(venue, session, url):
    vid = venue["id"]
    name, city, street, address, statement = CASH_ROOM_LISTINGS[vid]
    if (venue.get("venue_type") != "poker_club"
            or any(venue.get(k) for k in ("is_claimed", "commander_enabled", "is_sandbox", "is_suppressed"))
            or (venue.get("name"), venue.get("city"), venue.get("address")) != (name, city, street)):
        return ""
    page = room_index_page(url) if vid == 2928 else exact_event_page(session, url)
    copy = event_copy(page).replace("’", "'")
    headings = re.findall(r"<h1\b[^>]*>(.*?)</h1>", page, re.I | re.S)
    if len(headings) != 1 or event_copy(headings[0]) != name + (
            " Poker Room" if vid == 2928 else ": San Antonio") or address not in copy:
        return ""
    marker = statement if vid == 2928 else "There's no tournament schedule"
    if statement not in copy or marker not in copy or re.search(
            r"tournament|tourney|buy.in event|freeroll|permanently closed|formerly cash|no longer",
            copy.replace(marker, "", 1), re.I):
        return ""
    return page


# ── Per-venue scraper (returns records, does NOT upsert) ─────────────────────
# These sources cover a bounded window. They cannot authorize occurrence
# retirement, synthetic future dates, or a permanent no_tournaments flag.
TX_DAY = "https://www.pokeratlas.com/poker-tournaments/texas/upcoming/"
ROOM_INDEX = "https://pokerlog.app/poker-rooms/texas/"
OFFICE_GAMES = "https://pokerattheoffice.com/san-antonio-poker-room-cash-games/"
WINDOW_SOURCES = {
    2803: ("windy_empty_tournament_window", WINDY_CALENDAR),
    3479: ("ccg_other_hosts", CCG_EVENTS),
    3480: ("rcg_host_dates_only", RCG_SITE),
    2930: ("rustlers_this_week", "https://rustlersclub.cardopz.com/"),
    2945: ("speakeasy_month", "https://thespeakeasycardroom.com/schedule/"),
    2939: ("office_cash", "https://texangambler.com/clubs/the-office-card-house-san-antonio/"),
    2928: ("prymetyme_cash", ROOM_INDEX + "prymetyme-poker-house-poker-room"),
}
# The statewide feed alone never establishes whether a room runs tournaments.
TX_ROOMS = {
    2908: ("Broadway Social Club", "Richmond", "640 Crabb River Road", "broadway"),
    2932: ("Sportsbook Bishop Arts", "Dallas", "233 W 7th St #100", "sportsbook|bishop arts"),
    2934: ("Texas Double Deuce Social Club", "Burleson", "309 W Hidden Creek Pkwy", "double deuce|double 2"),
    2948: ("The White Rabbit", "San Antonio", "20626 Stone Oak Pkwy", "white rabbit|winpoker|stone oak"),
}
WINDOW_SOURCES.update({vid: ("texas_public_day", TX_DAY) for vid in TX_ROOMS})


# The ChipGuide identity is separate from the poker profile. Neither a
# directory's Open label nor an empty ticketing channel proves game availability.
ROOM_DIRECTORIES = {
    2908: ("TXRIBR", "Broadway Poker Club", "640 Crabb River Road Richmond Texas 77469",
           "640 Crabb River Rd Richmond TX 77469"),
    2932: ("TXBUAH", "Sportsbook Bishop Arts", "233 W 7th St 100 Dallas Texas 75208",
           "233 W 7th St 100 Dallas TX 75208"),
    2934: ("TXBUDD", "Texas Double Deuce", "309 W Hidden Creek Pkwy Suite 3101 Burleson Texas 76028",
           "309 W Hidden Creek Pkwy Suite 3101 Burleson TX 76028"),
    2948: ("TXSAW1", "White Rabbit, The", "20626 Stone Oak Pkwy 103 San Antonio Texas 78258",
           "20626 Stone Oak Pkwy 104 San Antonio TX 78258"),
}
ROOM_CHANNELS = {
    2932: {"operator":"https://www.sportsbookba.com/",
           "calendar":"https://www.eventbrite.com/o/sportsbook-bishop-arts-112797698221"},
    2934: {"operator":"https://www.txdoubledeuce.com/",
           "calendar":"https://www.prekindle.com/events/texas-double-deuce",
           "announcements":"https://www.restaurants10.com/US/Burleson/118853187892805/Texas-Double-Deuce"},
    2948: {"operator":"https://thewhiterabbitsa.com/",
           "other_operator":"https://www.supremesocialclub.com/"},
}
CHIPGUIDE = "https://chipguide.themogh.org/cg_chip2.php?id="


def room_documents(vid):
    urls = dict(ROOM_CHANNELS.get(vid, {}))
    urls["directory"] = CHIPGUIDE + ROOM_DIRECTORIES[vid][0]
    urls["profile"] = ROOM_INDEX + TX_ROOMS[vid][0].lower().replace(" ", "-") + "-poker-room"
    return urls


def room_document(url):
    # Only code-owned URLs. No scraped links, cookies, login, or redirects.
    class Direct(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None
    req = urllib.request.Request(url, headers={"User-Agent":"PokerNearMe/1.0 (+https://smarter.poker)"})
    with urllib.request.build_opener(Direct).open(req, timeout=10) as reply:
        if reply.status == 200 and reply.url == url and reply.headers.get_content_type() == "text/html":
            data = reply.read(2000001)
            if len(data) <= 2000000:
                return data.decode(reply.headers.get_content_charset() or "utf-8", errors="replace")
    return ""


def directory_status(vid, text):
    _, name, street, _ = ROOM_DIRECTORIES[vid]
    identity = location_words(name + " " + street)
    words = location_words(text.replace("Image Needed", ""))
    match = re.search(r"\b" + re.escape(identity) +
                      r" (?:map )?type card room (?:\d+ ){0,4}status (open|closed)\b", words)
    return match[1] if match else "unverified"


def organizer_events(venue, batch_id, page, url, today):
    """Ticket prices alone aren't buy-ins. Require a dated, scheduled poker event at the exact room."""
    vid = venue["id"]
    if not url or ROOM_CHANNELS.get(vid, {}).get("calendar") != url:
        return []
    rows = []
    zone = ZoneInfo("America/Chicago")
    for raw in re.findall(r"""<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>""",page,re.S|re.I):
        try:
            obj = json.loads(raw)
        except ValueError:
            continue
        items = obj.get("@graph",[obj]) if isinstance(obj,dict) else obj
        if not isinstance(items,list):
            continue
        for item in items:
            if not isinstance(item,dict) or item.get("@type") not in ("Event","SportsEvent"):
                continue
            try:
                place = item["location"]
                address = place["address"]
                if (item["eventStatus"] != "https://schema.org/EventScheduled"
                        or location_words(place["name"]) not in (location_words(venue["name"]),
                                                                 location_words(ROOM_DIRECTORIES[vid][1]))
                        or location_words(address["streetAddress"]) != location_words(venue["address"])
                        or address["addressLocality"].casefold() != venue["city"].casefold()
                        or address["addressRegion"] not in ("TX","Texas")):
                    continue
                start = datetime.fromisoformat(item["startDate"])
                if (not start.tzinfo or start.utcoffset() != start.astimezone(zone).utcoffset()
                        or not today <= start.date() <= today+timedelta(days=PA_CALENDAR_HORIZON_DAYS)):
                    continue
                title = item["name"]
                copy = title + " " + event_copy(item["description"])
                if (not re.search(r"\bpoker\b",copy,re.I) or not re.search(r"\btournament\b",copy,re.I)
                        or re.search(r"cancel|postpon|reschedul|sold out|satellite|qualifier|freeroll",copy,re.I)):
                    continue
                prices = re.findall(r"\bbuy[ -]?in\s*:?\s*\$(\d{1,5})(?![\d,.+])",copy,re.I)
                variants = re.findall(r"\b(NLH|NLHE|PLO)\b",copy,re.I)
                if len(prices)!=1 or not variants or len(set(v.upper() for v in variants)) != 1:
                    continue
                game = "PLO" if variants[0].upper()=="PLO" else "NLH"
                row = make_rec(venue["name"],vid,batch_id,weekday_label(start.date()),start.date().isoformat(),
                               canonical_start_time(start.strftime("%I:%M%p")),int(prices[0]),game,fmt_from(title),
                               None,title,url,"website",sha256h(page.encode()),state="TX",buyin_labelled=True)
                if row:
                    rows.append(row)
            except (KeyError,TypeError,ValueError,AttributeError,OverflowError):
                continue
    return rows


def check_room_sources(venue,batch_id,result):
    vid = venue["id"]
    name,city,street,_ = TX_ROOMS[vid]
    if (venue.get("state") != "TX" or venue.get("venue_type") != "poker_club"
            or any(venue.get(key) for key in ("is_claimed","commander_enabled","is_sandbox","is_suppressed"))
            or (venue.get("name"),venue.get("city"),venue.get("address")) != (name,city,street)):
        return []
    today = local_today("America/Chicago")
    proof = {"checked_at":datetime.now(timezone.utc).isoformat(),"sources":{},
             "directory_status":"unverified","profile_match":False,"tournament_evidence":"unverified"}
    pages = {}
    for key,url in room_documents(vid).items():
        try:
            page = room_document(url)
        except (OSError,ValueError,LookupError,http.client.HTTPException):
            page = ""
        pages[key] = page
        proof["sources"][key] = {"url":url,"html_hash":sha256h(page.encode()) if page else None}
    result["room_check"] = proof
    profile = location_words(event_copy(pages["profile"]))
    proof["profile_match"] = (location_words(name) in profile
                              and location_words(ROOM_DIRECTORIES[vid][3]) in profile)
    listing = event_copy(pages["directory"])
    proof["directory_status"] = directory_status(vid,listing)
    operator = location_words(event_copy(pages.get("operator","")))
    calendar = event_copy(pages.get("calendar",""))
    if vid == 2908:
        proof["review"] = "alternate_name_and_phone"
    if vid == 2948:
        proof["review"] = "conflicting_suite_numbers"
        proof["other_operator_temp_closed"] = "san antonio monday sunday temp closed" in location_words(
            event_copy(pages["other_operator"]))
        proof["operator_match"] = "20626 stone oak pkwy san antonio tx 78258" in operator
    if vid == 2932:
        proof["operator_match"] = "233 w 7th st 100 dallas texas 75208 214 831 6110" in operator
        proof["hours_match"] = "monday thursday friday sunday 3 pm 2 am 11 am 2 am" in operator
        if ("Sportsbook Bishop Arts" in calendar and "Upcoming Past" in calendar
                and today.strftime("%B %Y") in calendar and "Nothing planned right now" in calendar):
            proof["calendar"] = "organizer_lists_no_upcoming_events"
    if vid == 2934:
        proof["operator_match"] = "309 w hidden creek pkwy burleson tx 76028" in operator
        if ("Texas Double Deuce 309 W. Hidden Creek Pkwy 3rd Floor Burleson TX 76028" in calendar
                and "There are no upcoming events in this category" in calendar):
            proof["calendar"] = "no_upcoming_in_category"
        posts = event_copy(pages["announcements"])
        if (proof["directory_status"] == "open" and "Omaha tournaments and cash games" in listing
                and "Texas Double Deuce" in posts and "817-717-2222" in posts):
            # A post date is never a start date, even if the schedule says "tomorrow".
            mentions = []
            for stamp in re.findall(r"(\d{2}/\d{2}/\d{4}) [^/]{0,150}POKER NIGHT[^/]{0,150}(?:FREE ROLL|FREEROLL)",posts,re.I):
                try:
                    published = datetime.strptime(stamp,"%m/%d/%Y").date()
                except ValueError:
                    continue
                if published <= today:
                    mentions.append(published)
            if mentions:
                proof["last_freeroll_post"] = max(mentions).isoformat()
                proof["tournament_evidence"] = "historical_announcement"
    if (not proof["profile_match"] or proof["directory_status"] != "open"
            or not proof.get("operator_match") or not calendar or proof.get("calendar")):
        return []
    rows = organizer_events(venue,batch_id,pages["calendar"],ROOM_CHANNELS[vid]["calendar"],today)
    if rows:
        proof["tournament_evidence"] = "dated_organizer_listing"
    return rows


def persist_room_checks(results,batch_id):
    """Keep room evidence even when a calendar fails. Never stamp schedule freshness here."""
    global WRITE_FAILURES
    receipts = []
    for vr in results:
        proof = vr.get("room_check")
        if not proof or vr.get("vid") not in TX_ROOMS:
            continue
        receipts.append(dict(table_name="poker_venues",action="OBSERVE",batch_id=batch_id,
            agent_id="PNM ROOM SOURCE REVIEW",record_id=f"poker_venues:{vr['vid']}",
            new_data={"room_check":proof},created_at=proof["checked_at"]))
    if not receipts:
        return
    if not sb_insert_audit_rows(receipts):
        WRITE_FAILURES += 1
        log("  [ROOM SOURCE REVIEW] audit write failed")
        return
    for receipt in receipts:
        proof = receipt["new_data"]["room_check"]
        unavailable = [k for k,v in proof["sources"].items() if not v["html_hash"]]
        log(f"  [ROOM SOURCE REVIEW] {receipt['record_id']} directory={proof['directory_status']} "
            f"profile={proof['profile_match']} tournament={proof['tournament_evidence']} "
            f"unavailable={','.join(unavailable) or 'none'}")


def room_index_page(url):
    if not re.fullmatch(re.escape(ROOM_INDEX) + "[a-z0-9-]+-poker-room", url):
        return ""
    request = urllib.request.Request(url, headers={"User-Agent":"PokerNearMe/1.0 (+https://smarter.poker)"})
    with urllib.request.urlopen(request, timeout=12) as response:
        if response.status == 200 and response.url == url:
            return response.read(2000000).decode("utf-8")
    return ""


async def load_texas_day(page):
    for _ in range(10):
        if await page.locator("section.paginated-upcoming-tournaments-list:not(.today)").count():
            return
        await page.evaluate("window.scrollTo(0,document.body.scrollHeight)")
        await page.wait_for_timeout(1800)


def texas_day_count(page, today, aliases):
    if ('rel="canonical" href="' + TX_DAY + '"' not in page
            or "Texas Upcoming Tournaments" not in event_copy(page)):
        return 0
    sections = re.findall(r'<section id="upcoming-tournaments-list-(\d+)" class="([^"]+)">\s*'
                          r'<h2 id="header-([\d-]+)"[^>]*>(.*?)</section>', page, re.S)
    if len(sections) != page.count('<section id="upcoming-tournaments-list-'):
        return 0
    total = 0
    for index, classes, day, body in sections:
        if int(index) != total // 25:
            return 0
        if "today" not in classes.split():
            return total if day == (today + timedelta(days=1)).isoformat() else 0
        items = re.findall(r'<li class="tournament-item[^"]*">(.*?)</li>', body, re.S)
        if (day != today.isoformat() or total % 25 or not 1 <= len(items) <= 25
                or len(items) != body.count('<li class="tournament-item')):
            return 0
        for item in items:
            names = re.findall(r'<h2 class="venue-name">(.*?)</h2>', item, re.S)
            if (len(names) != 1 or not event_copy(names[0]) or 'class="venue" href="/poker-tournament/' not in item
                    or re.search(aliases, location_words(item))):
                return 0
        total += len(items)
    return 0


def schedule_window(venue, session, batch_id, result):
    vid = venue["id"]
    reason, url = WINDOW_SOURCES[vid]
    today = local_today("America/Chicago")
    end = today
    extra = {}
    if venue.get("state") != "TX":
        return
    elif vid in TX_ROOMS:
        name, city, address, aliases = TX_ROOMS[vid]
        if any(location_words(venue.get(k)) != location_words(v)
               for k,v in zip(("name","city","address"), (name,city,address))):
            return
        proof = result.get("room_check") or {}
        if not proof.get("profile_match"):
            return
        profile = proof["sources"]["profile"]
        cache = getattr(session, "_texas_day", None)
        page = cache[2] if cache and cache[:2] == (batch_id,today) else exact_event_page(
            session, url, page_action=load_texas_day)
        count = texas_day_count(page, today, aliases)
        if not count:
            return
        session._texas_day = (batch_id,today,page)
        extra.update(regional_count=count, profile_url=profile["url"], profile_hash=profile["html_hash"],
                     directory_status=proof["directory_status"])
    elif vid == 2930:
        info = result.get("official_site") or {}
        if info.get("observation") != "no_tournaments_this_week" or info.get("url") != url:
            return
        page = None
    elif vid in CASH_ROOM_LISTINGS:
        if result.get("undated_only"):
            return
        page = cash_room_page(venue, session, url)
        if not page:
            return
        if vid == 2939:
            games = exact_event_page(session, OFFICE_GAMES)
            copy = event_copy(games)
            if "23535 I-10 West Suite 3002, San Antonio" not in copy or "tournament" in copy.lower():
                return
            extra.update(games_url=OFFICE_GAMES, games_hash=sha256h(games.encode()))
    elif vid == 2945:
        page = exact_event_page(session, url)
        if ("76500 I-20, Gordon, TX" not in event_copy(page)
                or re.findall(r'<p id="evcal_cur"[^>]*>\s*([^<]+)</p>',page) != [today.strftime("%B %Y")]
                or page.count('class="eventon_list_event') != 1
                or not re.search(r'class="eventon_list_event no_events"[^>]*>\s*<p class="no_events">No Events</p>',page)
                or re.search(r'"@type"\s*:\s*"\w*Event"',page)):
            return
        end = (today.replace(day=1)+timedelta(days=32)).replace(day=1)-timedelta(days=1)
    else:
        return
    result["scope_check"] = dict(reason=reason, url=url, start=today.isoformat(), end=end.isoformat(),
        html_hash=sha256h(page.encode()) if page else info["html_hash"], **extra)


def verified_window(vr):
    check = vr.get("scope_check")
    vid = vr.get("vid")
    if (not isinstance(check,dict) or vr.get("found") or vr.get("records") or vr.get("valid_empty")
            or vr.get("venue_exception") or vid not in WINDOW_SOURCES
            or WINDOW_SOURCES[vid] != (check.get("reason"),check.get("url"))
            or not re.fullmatch("[0-9a-f]{64}",str(check.get("html_hash")))):
        return False
    today = local_today("America/Chicago")
    try:
        if vid == 3480:
            dates = check.get("host_dates")
            if (not isinstance(dates, list) or not dates or check["end"] != dates[-1]
                    or any(not today <= date.fromisoformat(day) <= today + timedelta(days=PA_CALENDAR_HORIZON_DAYS)
                           for day in dates)):
                return False
        return date.fromisoformat(check["start"]) <= today <= date.fromisoformat(check["end"])
    except (KeyError,ValueError,TypeError):
        return False


def flush_after_read(vr, buffered, oldest, now):
    return verified_window(vr) or chunk_flush_due(buffered, oldest, now)


def persist_schedule_windows(results, batch_id):
    global WRITE_FAILURES
    for vr in results:
        if not verified_window(vr):
            continue
        ts = datetime.now(timezone.utc).isoformat()
        vid = vr["vid"]
        regional = vid in TX_ROOMS
        patch = {"scrape_status":"regional_checked" if regional else "window_checked"}
        if not regional and vid != 3480:
            patch.update(schedule_last_scraped_at=ts)
        audit = dict(table_name="poker_venues", action="UPDATE", batch_id=batch_id,
            agent_id="DAILY VENUE TOURNAMENT SCRAPER", record_id=f"poker_venues:{vid}",
            old_data={"scrape_status":vr.get("scrape_status")},
            new_data=dict(schedule_window=vr["scope_check"], checked_at=ts, **patch), created_at=ts)
        if not sb_insert_audit_rows([audit]) or not sb_patch_venue(vid, patch):
            WRITE_FAILURES += 1
            log(f"  [WINDOW WRITE FAILED] venue {vid}")
        else:
            log(f"  [WINDOW] venue {vid} {vr['scope_check']['reason']}")



PETES_ROOM = "https://dirtystackpoker.com/rooms/petes-881-club"
PETES_OPERATOR = "https://petes881club.com/pages/poker-room"


# Charity is normally an organizer, not a physical room. These operators publish
# single-site calendars. Never extend their admission to guessed room URLs.
OHIO_ROOMS = {
    2806: ("Shark Tank Poker Club", "Columbus", "1510 Bethel Road", "https://sharktankpokerclub.com"),
    2809: ("River Room Players Club", "Akron", "2303 MANCHESTER ROAD", "https://riverroompoker.net/"),
}
SHARK_CALENDAR = "https://sharktank.cardopz.com/"


def ohio_room(venue):
    expected = OHIO_ROOMS.get(venue.get("id"))
    return (expected is not None and venue.get("state") == "OH" and venue.get("venue_type") == "charity"
            and not any(venue.get(k) for k in ("is_suppressed", "is_sandbox", "is_claimed", "commander_enabled"))
            and tuple(venue.get(k) for k in ("name", "city", "address", "website")) == expected)


def shark_slots(page, today):
    text = event_copy(page)
    if ("Shark Tank Poker Club" not in text or "1508 Bethel Rd., Columbus, OH 43220" not in text
            or "(614) 459-2678" not in text):
        return
    # The site's local Today/Tomorrow reference must match the current calendar.
    groups = re.split(r'<div class="ll-day-group(?: collapse tournament-collapse)?\s*">', page)
    anchored = False
    dates = [today + timedelta(days=i) for i in range(32)]
    for group in groups[1:]:
        header = event_copy(group.partition("<ul")[0])
        for i, day in enumerate(dates):
            label = ["Today", "Tomorrow"][i] if i < 2 else weekday_label(day)
            if header == f"{label}, {day:%b} {day.day}":
                break
        else:
            continue
        if i <= 1:
            anchored = True
        if not anchored:
            continue
        for card in re.findall(r'<li class="ll-schedule-card(?: collapse tournament-collapse)?\s*">(.*?)</li>', group, re.S):
            if 'll-live-tag--upcoming' not in card or re.search("cancel|postpone|reschedule",card,re.I):
                continue
            name = re.search(r'class="ll-schedule-card__name">([^<>]+)</div>', card)
            clock = re.search(r'class="ll-schedule-card__time">((?:1[0-2]|[1-9]):[0-5]\d [AP]M)</span>',card)
            fee = re.search(r'<strong>\$([\d,]+)</strong> Buy-in</span>',card)
            if name and clock and fee and re.fullmatch(r'\d{1,4}|\d,\d{3}',fee[1]):
                yield day, event_copy(name[1]), clock[1], int(fee[1].replace(",",""))


def river_slots(page, today):
    text = event_copy(page)
    if "River Room Players Club" not in text or "2303 Manchester Rd, Akron OH" not in text:
        return
    section = text.partition("Upcoming Tournaments ♦")[2].partition("View All Tournaments")[0]
    for card in section.split("REGISTER NOW"):
        # Nothing is projected from the weekly table. Require a named upcoming
        # tournament and match both month/day and weekday within three weeks.
        match = re.search(r"\b(\w+) SUPER STACK super\s?stack Date (\w+), (\w+ \d{1,2})"
                          r"(?:st|nd|rd|th) Start Time ((?:1[0-2]|[1-9]):[0-5]\d [AP]M) "
                          r"Buy-In \$(\d{1,4}) Starting Chips ",card,re.I)
        if not match or re.search(r"cancel|postpone|reschedule|no game",card,re.I):
            continue
        for i in range(22):
            day = today + timedelta(days=i)
            if (match[1].lower() == match[2].lower() == weekday_label(day).lower()
                    and match[3].lower() == f"{day:%B} {day.day}".lower()):
                fee = re.search(r"\$(\d+) Club Fee", card)
                title = "Super Stack" + (f" (+${fee[1]} club fee)" if fee else "")
                yield day, title, match[4], int(match[5])


def ohio_schedule(venue, session, batch_id):
    if not ohio_room(venue):
        return [], ""
    url = venue["website"]
    page = exact_event_page(session,url)
    slots = river_slots
    if venue["id"] == 2806:
        if ("Shark Tank Poker Club" not in event_copy(page) or SHARK_CALENDAR not in page
                or venue.get("phone") != "(614) 459-2678"):
            return [], url
        url = SHARK_CALENDAR
        page = exact_event_page(session,url)
        slots = shark_slots
    records = {}
    for day, title, clock, price in slots(page, local_today("America/New_York")):
        game = game_from(title) if re.search(r"\b(PLO|Omaha|NLH|Hold.em|Stud|Razz|Mixed)\b",title,re.I) else None
        row = make_rec(venue["name"],venue["id"],batch_id,weekday_label(day),day.isoformat(),
                       canonical_start_time(clock),price,game,None,None,title,url,"website",
                       sha256h(page.encode()),state="OH",buyin_labelled=True,quality="scraped_verified")
        if row:
            records[dedup_key(row)] = row
    return list(records.values()), url



LIONS_PAGE = "https://lionspoker.org/tournament-details/"


def lions_host(venue):
    return (venue.get("id") == 2826 and venue.get("name") == "Westfield Lions Club Poker"
            and venue.get("venue_type") == "charity" and venue.get("state") == "IN"
            and venue.get("city") == "Noblesville" and venue.get("address") == "2000 Pleasant St."
            and venue.get("website") == "https://lionspoker.org"
            and not any(venue.get(k) for k in ("is_claimed","commander_enabled","is_sandbox","is_suppressed")))


def lions_schedule(venue, session, batch_id):
    """Only publish walk-in qualifiers. The championship is invitation-only."""
    if not lions_host(venue):
        return [], LIONS_PAGE
    page = exact_event_page(session, LIONS_PAGE)
    text = event_copy(page)
    schedule = text.partition("DATES AND LOCATION")[2].partition("Download the Full Rules")[0]
    # Ignore old banners. Check the dated location, map marker, every session
    # and the full walk-in price independently of reservation discounts.
    location = re.search(r"\bheld ([A-Za-z]+) (\d{1,2})(?:st|nd|rd|th)? & (\d{1,2})(?:st|nd|rd|th)?, "
                         r"(20\d\d)\. Hamilton County Fairgrounds 2000 Pleasant St\., Noblesville, IN",schedule)
    price = re.search(r"Those without a seat reservation may walk-in and play by paying \$(\d+) at the door",text)
    if (not location or not price or "walk-in, it is $" + price[1] + " at the door" not in text
            or "!3d40.0381801!4d-85.9994159!" not in page or "Westfield Lions" not in text
            or re.search(r"\b(cancel(?:led|ed)|postponed|rescheduled)\b",text,re.I)):
        return [], LIONS_PAGE
    try:
        days = [datetime.strptime(f"{location[1]} {n} {location[4]}","%B %d %Y").date()
                for n in (location[2],location[3])]
    except ValueError:
        return [], LIONS_PAGE
    today = local_today("America/Indiana/Indianapolis")
    if days[1] != days[0] + timedelta(days=1) or not today <= days[1] <= today + timedelta(days=180):
        return [], LIONS_PAGE
    sessions = re.findall(r"Qualifying Session ([123]) [—-] (\w{3}) (\w{3}),? (\d{1,2})(?:st|nd|rd|th)?, "
                          r"(20\d\d) at ((?:1[0-2]|[1-9])(?::[0-5]\d)? [AP]M) ",schedule)
    if [item[0] for item in sessions] != ["1","2","3"]:
        return [], LIONS_PAGE
    rows = {}
    for number,weekday,month,dom,year,clock in sessions:
        day = days[0 if number in ("1","2") else 1]
        if (weekday,month,int(dom),int(year)) != (day.strftime("%a"),day.strftime("%b"),day.day,day.year):
            return [], LIONS_PAGE
        if day < today:
            continue
        row = make_rec(venue["name"],2826,batch_id,weekday_label(day),day.isoformat(),
                       canonical_start_time(clock),int(price[1]),None,None,None,
                       f"Lions Poker Qualifier {number} (walk-in price)",LIONS_PAGE,"website",
                       sha256h(page.encode()),state="IN",quality="scraped_verified",buyin_labelled=True)
        if not row or dedup_key(row) in rows:
            return [], LIONS_PAGE
        rows[dedup_key(row)] = row
    return list(rows.values()), LIONS_PAGE


def petes_dated_events(venue, session, batch_id):
    """Join dated event pages to the operator timetable, never project a weekly listing."""
    if (venue.get("id"), venue.get("name"), venue.get("address"), venue.get("city"),
        venue.get("state"), venue.get("website")) != (
            2883, "Pete's 881 Club", "721 Lincoln Avenue", "San Rafael", "CA",
            "https://petes881club.com/"):
        return []
    operator = event_copy(exact_event_page(session, PETES_OPERATOR))
    # The aggregator has advertised a different Sunday start. Require agreement
    # on the specific weekday, time, game and price before showing any date.
    if "(415) 453-5888" not in operator:
        return []
    slots = set()
    for day, clock, amount in re.findall(
            r"\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) Hours: "
            r"[\d:apm –-]{4,32} Tournament: (\d{1,2}(?::\d{2})?[ap]m) "
            r"No[- ]Limit Hold['’]em Entry: \$(\d{2,4})\b", operator):
        slots.add((day, canonical_start_time(clock), int(amount)))
    if not slots:
        return []
    listing = exact_event_page(session, PETES_ROOM)
    if "Pete's 881 Club 721 Lincoln Ave, San Rafael, CA" not in event_copy(listing):
        return []
    today = local_today("America/Los_Angeles")
    records = {}
    links = re.findall(r'<a\b[^>]*\bhref="(/tournaments/[a-f0-9-]{36}/(\d{2,4})-nl)"[^>]*>(.*?)</a>',
                       listing, re.I | re.S)
    for path, price, card in links[:12]:
        summary = event_copy(card)
        match = re.fullmatch(r"(\d{1,2} [A-Z][a-z]{2}) \$" + price +
                             r" NL NL Hold['’]em · \$" + price + r" buy-in (\d{1,2}:\d{2} [AP]M)", summary)
        if not match:
            continue
        clock = canonical_start_time(match[2])
        if not any(slot[1:] == (clock, int(price)) for slot in slots):
            continue
        url = "https://dirtystackpoker.com" + path
        page = exact_event_page(session, url)
        if not page:
            if last_fetch_status(session) in (403, 429):
                break
            continue
        copy = event_copy(page)
        if (re.search(r"\b(cancel(?:l?ed)?|postponed|rescheduled)\b", copy, re.I)
                or "Room Pete's 881 Club 721 Lincoln Ave, San Rafael, CA" not in copy
                or f"Overview Buy-in ${price} buy-in" not in copy):
            continue
        date_match = re.search(r"\$" + price + r" NL ([A-Za-z]+), ([A-Za-z]+ \d{1,2}, \d{4}) at "
                               + re.escape(match[2]) + r" Pete's 881 Club · San Rafael, CA\b", copy)
        if not date_match:
            continue
        try:
            start = datetime.strptime(date_match[2], "%B %d, %Y").date()
        except ValueError:
            continue
        if (not today <= start <= today + timedelta(days=60)
                or start.strftime("%A") != date_match[1]
                or start.strftime("%d %b").lstrip("0") != match[1].lstrip("0")
                or (date_match[1], clock, int(price)) not in slots):
            continue
        row = make_rec(venue["name"], venue["id"], batch_id, weekday_label(start),
                       start.isoformat(), clock, int(price), "NLH", None, None,
                       "No Limit Hold'em", url, "dirtystack", sha256h(page.encode()),
                       state="CA", buyin_labelled=True, quality="scraped_verified")
        if row:
            records[dedup_key(row)] = row
    return list(records.values())



def club_document(url: str) -> str:
    """One of the addresses written in pnm_club_calendars, read as published."""
    class Direct(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None
    request = urllib.request.Request(url, headers={"User-Agent":"PokerNearMe/1.0 (+https://smarter.poker)"})
    with urllib.request.build_opener(Direct).open(request, timeout=15) as reply:
        body = reply.read(4000001)
        if reply.status == 200 and reply.url == url and len(body) <= 4000000:
            return body.decode("utf-8", errors="replace")
    return ""


def club_schedule(venue, batch_id):
    """Dated rows from the club's own calendar: (rows, url, complete, lists_none)."""
    club = pnm_club_calendars.club_for(venue)
    today = local_today(club["zone"])
    urls = pnm_club_calendars.feed_urls(club, today)
    bodies = [club_document(url) for url in urls]
    events, complete, lists_none = pnm_club_calendars.read_club(club, bodies, today)
    digest = sha256h("\n".join(bodies).encode())
    records = {}
    for event in events:
        title = event["title"]
        game = game_from(title) if re.search(r"\b(PLO|Omaha|NLHE?|Hold.?em|Stud|Razz|Mixed)\b",title,re.I) else None
        row = make_rec(venue["name"],venue["id"],batch_id,weekday_label(event["day"]),event["day"].isoformat(),
                       canonical_start_time(event["clock"]),event["buy_in"],game,fmt_from(title),
                       event.get("guaranteed"),title,urls[0],"website",digest,
                       starting_stack=event.get("starting_stack"),
                       level_duration_minutes=event.get("level_duration_minutes"),
                       late_reg=event.get("late_reg"),state=venue.get("state") or "",
                       buyin_labelled=True,quality="scraped_verified")
        if row:
            records[dedup_key(row)] = row
    # A row we refused ourselves is a tournament the club still lists.
    return list(records.values()), urls[0], complete and len(records) == len(events), lists_none


def scrape_venue(venue:dict, session, batch_id:str, hm_map:dict, cp_map:dict,
                 name_states:dict[str, set[str]] | None=None) -> dict:
    """
    Scrape one venue across 5 sources. Returns dict with all collected records.
    DOES NOT upsert — caller buffers 25 venues then flushes.
    """
    name  = venue.get("name","Unknown")
    state = venue.get("state","")
    city  = venue.get("city","")
    vid   = venue.get("id")
    result=dict(name=name,vid=vid,state=state,found=False,records=[],primary_url="",source="",
                valid_empty=False,complete_sources=[],
                last_success_at=venue.get("schedule_last_scraped_at"))
    seen_keys:set=set()
    causes_before = _count_map(getattr(session, "failure_causes", None))
    probes_before = _count_map(getattr(session, "probe_outcomes", None))

    def add(recs:list, label:str, src_url:str):
        new=[]
        for r in recs:
            if not has_source_date(r):
                continue
            dk=dedup_key(r)
            if dk not in seen_keys:
                seen_keys.add(dk)
                # Keep the URL the row was ACTUALLY scraped from. Overwriting it
                # unconditionally replaced the precise page make_rec recorded
                # (e.g. the dated HendonMob listing query) with the generic
                # source landing page, so the row no longer cited its own
                # evidence. Only fill in when the record has none.
                r["source_url"] = r.get("source_url") or src_url
                r["best_scrape_url"] = r.get("best_scrape_url") or r["source_url"]
                # Every stored row must also say WHEN it was read.
                if not r.get("scrape_timestamp"):
                    ts = datetime.now(timezone.utc).isoformat()
                    r["scrape_timestamp"] = ts
                    r.setdefault("last_scraped", ts)
                new.append(r)
        if new:
            result["records"].extend(new)
            log(f"      ✅ +{len(new)} [{label}]")
            if not result["found"]:
                result.update(found=True,primary_url=src_url,source=label)

    def mark_valid_empty(label: str, src_url: str):
        """Retain the identity-checked source that explicitly proved no rows."""
        result["valid_empty"] = True
        if not result["primary_url"]:
            result.update(primary_url=src_url, source=label)

    if vid in ROTATING_IL or vid in OHIO_ROOMS or vid == 2826:
        try:
            if vid == 2826:
                rows, url = lions_schedule(venue,session,batch_id)
            elif vid in OHIO_ROOMS:
                rows, url = ohio_schedule(venue,session,batch_id)
            else:
                rows, url = rotating_schedule(venue,session,batch_id,result)
            if rows and anti_hallucination_ok(rows):
                add(rows,rows[0]["scrape_source"],url)
            else:
                note_probe_outcome(session,"no_exact_rotating_occurrence")
        except Exception as exc:
            note_source_error(session,"rotating_calendar_unavailable")
            log(f"      [ROTATING] venue {vid}: {type(exc).__name__}")
        result["scrape_status"] = venue.get("scrape_status")
        result["read_causes"] = venue_read_causes(session,causes_before,probes_before)
        save_evidence(name,state,{**result,"scrape_batch_id":batch_id,
                                  "timestamp":datetime.now(timezone.utc).isoformat()})
        return result

    if pnm_club_calendars.club_for(venue):
        # The club's own calendar is the authority. Guessing PokerAtlas slugs
        # for a club that is not there cost eight fetches and logged a failure.
        try:
            rows, url, complete, lists_none = club_schedule(venue,batch_id)
            if rows and anti_hallucination_ok(rows):
                add(rows,"website",url)
                if complete:
                    result["complete_sources"].append("website")
            elif lists_none:
                mark_valid_empty("website",url)
                result["complete_sources"].append("website")
            else:
                note_probe_outcome(session,"club_calendar_no_dated_event")
        except Exception as exc:
            note_source_error(session,"club_calendar_unavailable")
            log(f"      [CLUB CALENDAR] venue {vid}: {type(exc).__name__}")
        result["scrape_status"] = venue.get("scrape_status")
        result["read_causes"] = venue_read_causes(session,causes_before,probes_before)
        save_evidence(name,state,{**result,"scrape_batch_id":batch_id,
                                  "timestamp":datetime.now(timezone.utc).isoformat()})
        return result

    # ── Source 1: PokerAtlas ─────────────────────────────────────────────────
    for pa_url, configured in pokeratlas_candidate_urls(venue):
        try:
            prior_errors = int(getattr(session, "source_errors", 0) or 0)
            html = session.fetch_page(pa_url, timeout=25000, wait_until="networkidle",
                                      page_action=pa_calendar_page_action)
            if not html:
                if last_fetch_status(session) in (404, 410):
                    # PokerAtlas answered: there is no room at this slug. For
                    # a guessed slug that is the probe working; for a stored
                    # one it is a catalog defect worth seeing, not an outage.
                    if configured:
                        note_probe_outcome(session, "pa_configured_url_not_found")
                        log(f"      PA CONFIGURED URL NOT FOUND: {pa_url}")
                    else:
                        note_probe_outcome(session, "pa_guessed_slug_not_found")
                else:
                    note_source_error_once(session, prior_errors, "pa_fetch_failed")
                continue

            final_url = str(getattr(session, "last_fetch_final_url", "") or "")
            response_ok, response_reason = pokeratlas_schedule_response_identity(
                pa_url, html, final_url,
            )
            if not response_ok:
                if configured:
                    note_source_error_once(
                        session, prior_errors, f"pa_configured_url_{response_reason}",
                    )
                else:
                    note_probe_outcome(session, f"pa_guessed_slug_{response_reason}")
                log(
                    f"      PA RESPONSE IDENTITY REJECT [{response_reason}]: "
                    f"{pa_url} -> {final_url or 'unknown'}"
                )
                continue

            identity_ok, external_origins, identity_reason = pokeratlas_room_page_identity(
                html, name, state, city=str(venue.get("city") or ""), configured=configured,
                street_address=str(venue.get("address") or ""),
            )
            if not identity_ok:
                if configured:
                    note_source_error_once(
                        session, prior_errors, f"pa_configured_url_{identity_reason}",
                    )
                else:
                    note_probe_outcome(session, f"pa_guessed_slug_{identity_reason}")
                log(f"      PA IDENTITY REJECT [{identity_reason}]: {pa_url}")
                continue
            room_hours = {}
            slug = pokeratlas_room_slug(final_url)
            if (configured and slug == venue.get("pokeratlas_slug")
                    and venue.get("venue_type") in ("casino", "poker_club", "poker_room")
                    and (missing_room_hours(venue) or (venue.get("hours")
                         and venue.get("hours_weekday") is None and venue.get("hours_weekend") is None))
                    and not any(venue.get(k) for k in ("is_claimed", "commander_enabled", "is_sandbox"))):
                room_hours = pokeratlas_room_hours(html)
                if room_hours:
                    room_hours.update(slug=slug, source_url=f"https://www.pokeratlas.com/poker-room/{slug}/tournaments",
                                      observed_at=datetime.now(timezone.utc).isoformat(),
                                      html_hash=sha256h(html.encode("utf-8", "ignore")))
                    result["original_room_hours"] = {
                        key: venue.get(key) for key in ("hours", "hours_weekday", "hours_weekend")
                    }
                    result["room_hours"] = room_hours
            for origin in external_origins:
                venue.setdefault("_extra_origins", []).append(origin)
            recurring_schedule_empty, empty_reason = pokeratlas_schedule_confirms_empty(
                html, name,
            )
            if recurring_schedule_empty:
                mark_valid_empty("pokeratlas", final_url)

            # A weekly block can explain a calendar entry, never supply a date.
            schedule_count = len(parse_pa_html(html, name, vid, batch_id, final_url, state))
            cal_recs = parse_pa_calendar(html, name, vid, batch_id, final_url, state)
            recs = list(cal_recs)
            fallback_count = 0
            nd_rich = extract_pa_next_data(html, name, vid, batch_id, final_url, state)
            if recs:
                merge_pa_next_data_rich_fields(recs, nd_rich)
            else:
                recs = [r for r in nd_rich if has_source_date(r)]
                fallback_count = len(recs)
            if schedule_count and not recs:
                # An undated schedule is neither a dated read nor proof of cancellation.
                note_probe_outcome(session, "schedule_without_dates")
                result["undated_only"] = True
            # FALLBACK: generic extractor
            # A source-owned ``no-tournaments`` marker applies to the recurring
            # schedule section.  Do not let unrelated live/calendar copy on the
            # same page fall through the generic heuristic and become a made-up
            # daily row.  Structured dated data remains eligible above.
            if not recs and not schedule_count and not recurring_schedule_empty and has_tourn(html):
                recs = extract_html(html, name, vid, batch_id, final_url, "pokeratlas", state)
                fallback_count = len(recs)
            add(recs, "pokeratlas", final_url)
            if pokeratlas_read_is_complete(
                html, schedule_rows=schedule_count, calendar_rows=len(cal_recs),
                fallback_rows=fallback_count, confirmed_empty=recurring_schedule_empty,
            ):
                result["complete_sources"].append("pokeratlas")

            # evidence drop: what the schedule section held, so a zero-row
            # room can be told apart (empty marker, exceptions only, or markup
            # the parser does not read) from the evidence alone.
            shape = pokeratlas_schedule_shape(html)
            save_evidence(name, "pokeratlas", {
                "url": final_url, "records_found": len(recs),
                "calendar_records": len(cal_recs),
                "room_hours": room_hours,
                "next_month_calendar": PA_NEXT_MONTH_SECTION_CLASS in html,
                "html_hash": sha256h(html.encode('utf-8','ignore')),
                "configured_url": bool(configured),
                "empty_marker": bool(recurring_schedule_empty),
                "empty_reason": empty_reason,
                **shape,
            })
            if not recs and not recurring_schedule_empty:
                # Parser silence on an identity-checked room page is the case
                # nobody could diagnose (Foxwoods, Aria, Orleans: 0 rows, no
                # empty marker, every day). Keep the latest page per room,
                # and say so in the log: until 2026-11-30 the venue's block
                # was simply empty (500 Club, 7 Cedars, Ameristar Vicksburg).
                log(f"      PA ZERO ROWS: venue {vid} {final_url} "
                    f"[{pa_zero_row_cause(shape, empty_reason)}] - identity-checked "
                    f"page, no rows and no 'no tournaments' statement")
                save_html_snapshot(f"pokeratlas_{pokeratlas_room_slug(final_url)}", html)

            # PDF discovery on PA page
            for pdf_url in find_pdfs(html, final_url):
                pdf_text=extract_pdf(pdf_url, session)
                if pdf_text and has_tourn(pdf_text):
                    pdf_h=sha256h(pdf_text.encode("utf-8","ignore"))
                    precs=extract_html(pdf_text,name,vid,batch_id,pdf_url,"pdf_pokeratlas",state)
                    for r in precs: r["scrape_html_hash"]=pdf_h
                    add(precs,"pdf_pa",pdf_url)
                    log(f"      [PDF] {pdf_url[:60]}")
            # This page IS the room (requested slug, final URL, canonical,
            # JSON-LD state and name all agree). Any other slug is either
            # another room or a 404, so stop. The loop used to keep going
            # whenever the room listed nothing, which cost every empty room
            # up to six more 25-second fetches and six counted "errors".
            break
        except Exception as e:
            note_source_error(session, "pa_page_exception")
            log(f"      [PA] {str(e)[:60]}")
        time.sleep(0.5)

    if vid == 2883 and not result["found"] and not result["valid_empty"]:
        try:
            add(petes_dated_events(venue, session, batch_id), "dirtystack", PETES_ROOM)
        except Exception as exc:
            note_source_error(session, "dated_listing_unavailable")
            log(f"  [CALENDAR] venue {vid}: {type(exc).__name__}")

    # ── Source 2: Bravo Poker Live ───────────────────────────────────────────
    city_slug = slugify(city) if city else ""
    bravo_slugs = []
    if venue.get("bravo_slug"):
        bravo_slugs.append(venue["bravo_slug"])
    if venue.get("bravo_url"):
        bravo_slugs.append(venue["bravo_url"].split("/poker-rooms/")[-1].strip("/"))
    # Auto-generated variants
    bravo_base = re.sub(r"-(casino|poker|room|club|house|social|resort)$","",slugify(name))
    bravo_slugs += [bravo_base, slugify(name), f"{bravo_base}-{city_slug}" if city_slug else ""]
    bravo_slugs = list(dict.fromkeys(s for s in bravo_slugs if s))

    for bs in bravo_slugs[:4]:
        bravo_url = f"https://www.bravopokerlive.com/poker-rooms/{bs}/"
        try:
            html = session.fetch_page(bravo_url, timeout=12000, wait_until="domcontentloaded")
            if not html or len(html) < 500: continue
            identity_ok, identity_reason = bravo_room_page_identity(html, name, state)
            if not identity_ok:
                log(f"      BRAVO IDENTITY REJECT [{identity_reason}]: {bravo_url}")
                continue
            if page_marker_confirms_empty(html):
                mark_valid_empty("bravo", bravo_url)
            save_evidence(name, "bravo", {"url": bravo_url, "html_hash": sha256h(html.encode("utf-8","ignore"))})

            if has_tourn(html):
                recs=extract_html(html,name,vid,batch_id,bravo_url,"bravo",state)
                add(recs,"bravo",bravo_url)
                break  # found on this slug — stop trying
        except Exception as e:
            note_source_error(session, "bravo_page_exception")
            log(f"      [Bravo] {str(e)[:60]}")
        time.sleep(0.5)

    # ── Sources 3 & 4: aggregator listings (global maps) ────────────────────
    def global_recs(evts: list, src: str, default_url: str) -> list:
        """Build records from aggregator events.

        Events with no scraped start time are DROPPED (they used to be stamped
        '12:00 PM'), and the aggregator's own venue string is kept in flags so a
        mis-attribution can be audited after the fact.
        """
        out, skipped = [], 0
        for e in evts:
            if not e.get("buy_in"): continue
            if not e.get("start_time"):
                skipped += 1
                continue
            rec = make_rec(name, vid, batch_id, "Daily", e.get("event_date"),
                           e["start_time"], e["buy_in"], e.get("game_type","NLH"),
                           e.get("format"), e.get("guaranteed"), e.get("tournament_name"),
                           e.get("source_url", default_url), src, e.get("html_hash",""),
                           state=state, quality="scraped_inferred",
                           buyin_labelled=bool(e.get("buyin_labelled")))
            if not rec:
                skipped += 1
                continue
            agg = e.get("aggregator_venue")
            if agg: rec["flags"] = [f"{src}_listing:{str(agg)[:60]}"]
            out.append(rec)
        if skipped:
            log(f"      [{src}] {skipped} events dropped — no start time on the listing")
        return out

    hm_evts=match_global(name,hm_map,state,name_states)
    if hm_evts:
        add(global_recs(hm_evts,"hendonmob","https://pokerdb.thehendonmob.com/event.php"),
            "hendonmob","https://pokerdb.thehendonmob.com/event.php")

    cp_evts=match_global(name,cp_map,state,name_states)
    if cp_evts:
        add(global_recs(cp_evts,"cardplayer","https://www.cardplayer.com/poker-tournaments"),
            "cardplayer","https://www.cardplayer.com/poker-tournaments")

    # ── Source 5: Venue website + PDFs ──────────────────────────────────────
    # Preserve the property path on sites shared by multiple casinos.
    SCRAPER_DOMAINS = {
        "pokeratlas.com", "bravopokerlive.com", "cardplayer.com",
        "thehendonmob.com", "pokernews.com", "hendonmob.com", "dirtystackpoker.com",
    }
    def url_to_origin(u: str) -> str | None:
        """Extract scheme+host from any URL. Returns None if invalid or a scraper domain."""
        try:
            if not u: return None
            if not u.startswith("http"): u=f"https://{u}"
            parts=u.split("//",1)
            if len(parts)<2: return None
            host=parts[1].split("/")[0].strip()
            if "." not in host or len(host)<5: return None
            # Reject known scraper domains — they're already covered by Sources 1-4
            clean_host = host.lower().replace("www.","")
            if any(clean_host==d or clean_host.endswith("."+d) for d in SCRAPER_DOMAINS):
                return None
            return parts[0]+"//"+host  # e.g. https://example.com
        except: return None

    origins_seen: set = set()
    candidate_origins: list = []

    # Primary website field
    ws = (venue.get("website") or "").strip()
    if ws:
        o = url_to_origin(ws)
        if o and o not in origins_seen:
            origins_seen.add(o); candidate_origins.append(o)

    # JSON-LD discovered origins (already origin-only from PA)
    for orig in (venue.get("_extra_origins") or []):
        o = url_to_origin(orig)
        if o and o not in origins_seen:
            origins_seen.add(o); candidate_origins.append(o)

    WEBSITE_PATHS = [
        "/poker/tournaments", "/poker-room/tournaments", "/gaming/poker/tournaments",
        "/tournaments", "/events", "/poker", "/poker-room", ""
    ]
    for origin in candidate_origins[:3]:
        paths = list(WEBSITE_PATHS)
        if ws and origin == url_to_origin(ws):
            exact = urllib.parse.urlsplit(ws if "://" in ws else "https://" + ws)
            base = exact.path.rstrip("/")
            if "." in base.rsplit("/", 1)[-1]:
                base = base.rsplit("/", 1)[0]
            # Read the actual property URL before probing conventional paths.
            # Never replace a nested property with the parent brand's homepage.
            paths = [exact.path + ("?" + exact.query if exact.query else "")]
            paths.extend(base + path for path in WEBSITE_PATHS if path or not base)
        confirmed_paths = set()
        # Keep a known, same-site schedule deep link even if the home page
        # omits it. Aggregator links are handled by their own parsers.
        for field in ("schedule_scrape_url", "scrape_url"):
            known = str(venue.get(field) or "").strip()
            if known and url_to_origin(known) == origin:
                target = urllib.parse.urlsplit(known)
                if target.path and not target.path.lower().endswith(".pdf"):
                    known_path = target.path + ("?" + target.query if target.query else "")
                    confirmed_paths.add(known_path)
                    paths.insert(1, known_path)
        paths = list(dict.fromkeys(paths))
        # A single slow property used to cost a full browser retry sequence
        # per guessed path, blocking all subsequent rooms. Bound speculation
        # per origin, never the actual property or confirmed calendar links.
        guess_deadline = time.monotonic() + WEBSITE_GUESS_BUDGET_S
        deferred_guesses = 0
        found_date = False
        for index, path in enumerate(paths):
            # One teaser on the property page does not exhaust its calendar.
            # Once dates are found skip guesses, never explicit schedule links.
            if found_date and path not in confirmed_paths:
                continue
            if index and path not in confirmed_paths and time.monotonic() >= guess_deadline:
                deferred_guesses += 1
                continue
            wurl = origin + path
            try:
                recs = []
                prior_errors = int(getattr(session, "source_errors", 0) or 0)
                html = session.fetch_page(wurl, timeout=12000, wait_until="domcontentloaded")
                if index == 0 and ws and origin == url_to_origin(ws):
                    result["official_site"] = {"url": wurl, "status": last_fetch_status(session),
                                               "identified": False, "body_received": bool(html)}
                unreachable = getattr(session, "last_fetch_cause", "") in UNREACHABLE_FETCH_CAUSES
                if not html and unreachable:
                    # The host itself did not answer. Every other guessed
                    # path is on the same host: each costs the same timeout
                    # and retries (about 75 s), and on 2026-11-29 one dead
                    # bowling-alley site held the whole cycle for ten minutes.
                    log(f"      [Web] {origin} did not answer "
                        f"({session.last_fetch_cause}); skipping its other paths")
                    break
                if html:
                    final_url = str(getattr(session, "last_fetch_final_url", "") or "")
                    if vid == 2930 and _normalized_url_host(final_url) == "rustlersclub.cardopz.com":
                        # CardOpz reports only the current week. Keep this as
                        # scoped evidence, never a full calendar cancellation.
                        copy = event_copy(html)
                        if (response_preserves_origin(wurl, final_url)
                                and "Rustlers Club San Antonio, TX" in copy
                                and "6436 NW Loop 410, San Antonio, TX" in copy
                                and "No tournaments scheduled this week." in copy):
                            result["official_site"] = {
                                "url":final_url, "identified":True,
                                "observation":"no_tournaments_this_week",
                                "observed_at":datetime.now(timezone.utc).isoformat(),
                                "html_hash":sha256h(html.encode()),
                            }
                            note_probe_outcome(session,"official_empty_this_week_only")
                            break
                    identity_ok, identity_reason = official_website_page_identity(
                        html, name, state, wurl, final_url,
                    )
                    if not identity_ok:
                        # Every Source 5 URL must belong to the room's
                        # site. A page that is not this room's (a shared
                        # parent-brand page, a redirect to a new domain) is a
                        # negative answer, not a failed read.
                        note_probe_outcome(session, f"website_{identity_reason}")
                        log(
                            f"      WEBSITE IDENTITY REJECT [{identity_reason}]: "
                            f"{wurl} -> {final_url or 'unknown'}"
                        )
                        continue
                    if index == 0:
                        if ws and origin == url_to_origin(ws):
                            result["official_site"]["identified"] = True
                        # Prefer a property's real schedule links to guessed paths.
                        preferred = []
                        for link in official_schedule_links(html, final_url):
                            parsed = urllib.parse.urlsplit(link)
                            rel = parsed.path + ("?" + parsed.query if parsed.query else "")
                            confirmed_paths.add(rel)
                            if rel != path:
                                preferred.append(rel)
                        # Preserve rank, including links already among the guesses.
                        paths[1:] = list(dict.fromkeys(preferred + paths[1:]))
                    if page_marker_confirms_empty(html):
                        mark_valid_empty(f"website{path or '/'}", final_url)
                    if has_tourn(html):
                        recs = extract_html(html, name, vid, batch_id, final_url, "website", state)
                    add(recs, f"website{path or '/'}", final_url)
                    for pdf_url in find_pdfs(html, final_url):
                        if not response_preserves_origin(final_url, pdf_url):
                            log(f"      PDF ORIGIN REJECT: {pdf_url[:100]}")
                            continue
                        pdf_text = extract_pdf(pdf_url, session)
                        if pdf_text and has_tourn(pdf_text):
                            pdf_h = sha256h(pdf_text.encode("utf-8","ignore"))
                            precs = extract_html(pdf_text, name, vid, batch_id, pdf_url, "pdf_website", state)
                            for r in precs: r["scrape_html_hash"] = pdf_h
                            add(precs, "pdf_site", pdf_url)
                            log(f"      [PDF] {pdf_url[:60]}")
                found_date = found_date or any(has_source_date(row) for row in recs)
            except Exception as e:
                note_source_error(session, "website_page_exception")
                log(f"      [Web {path}] {str(e)[:60]}")
            time.sleep(0.3)

        if deferred_guesses:
            note_probe_outcome(session, "website_guess_budget")
            log(f"      [Web] {origin}: skipped {deferred_guesses} speculative paths after slow reads")

    if vid in TX_ROOMS:
        organizer_rows = check_room_sources(venue,batch_id,result)
        if organizer_rows and not result["records"]:
            add(organizer_rows,"website",ROOM_CHANNELS[vid]["calendar"])

    # Anti-hallucination guard
    if result["records"] and not anti_hallucination_ok(result["records"]):
        log(f"      ⛔ Anti-hallucination FAIL — dropping {name}")
        note_source_error(session, "anti_hallucination_drop")
        result["records"]=[]
        result["found"]=False
        result["complete_sources"]=[]
        result["scrape_status"] = venue.get("scrape_status")
        result["read_causes"] = venue_read_causes(session, causes_before, probes_before)
        return result

    if result["found"] or result.get("undated_only"):
        result["valid_empty"] = False
    if vid in WINDOW_SOURCES and not result["found"] and not result["valid_empty"]:
        try:
            schedule_window(venue, session, batch_id, result)
        except Exception as exc:
            note_source_error(session, "window_unavailable")
            log(f"  [WINDOW] venue {vid}: {type(exc).__name__}")
    result["source_unresolvable"] = (
        vid not in WINDOW_SOURCES and
        not result["found"] and not result["valid_empty"]
        and venue_has_no_configured_source(venue)
    )
    result["scrape_status"] = venue.get("scrape_status")
    result["read_causes"] = venue_read_causes(session, causes_before, probes_before)

    # Save evidence (even if no records — documents the attempt)
    ev_name=save_evidence(name,state,{
        "venue_name":name,"state":state,"city":city,"venue_id":vid,
        "batch_id":batch_id,"found":result["found"],"record_count":len(result["records"]),
        "valid_empty":result["valid_empty"],
        "primary_source":result["source"],"primary_url":result["primary_url"],
        "scope_check":result.get("scope_check"),
        "room_check":result.get("room_check"),
        "official_site":result.get("official_site"),
        "records":result["records"],
        "timestamp":datetime.now(timezone.utc).isoformat(),
    })
    return result

# ── Chunk flush: upsert 25-venue buffer ─────────────────────────────────────
def upsert_key(r: dict) -> tuple:
    """The venue_daily_tournaments_upsert_key columns, in order."""
    return (r.get("venue_id"), r.get("venue_name"), r.get("day_of_week"),
            r.get("event_date"), r.get("start_time"), r.get("buy_in"), r.get("game_type"))

def flush_chunk(chunk_results: list, batch_id: str) -> dict:
    """Persist a chunk and freshen only venues whose every row was confirmed."""
    all_recs = []
    for vr in chunk_results:
        for rec in vr.get("records", []):
            if not has_source_date(rec):
                continue
            rec["start_time"] = canonical_start_time(rec.get("start_time"))
            rec["scrape_completeness_score"] = completeness_score(rec)
            all_recs.append(rec)

    deduped = collapse_occurrence_duplicates(all_recs)
    dropped = len(all_recs) - len(deduped)
    if dropped:
        log(f"  [FLUSH] {dropped} duplicate rows collapsed before upsert")
    all_recs = deduped

    expected_keys_by_venue = {}
    for row in all_recs:
        venue_id = row.get("venue_id")
        if venue_id:
            expected_keys_by_venue.setdefault(venue_id, set()).add(upsert_key(row))

    # Source-confirmed empty schedules are persisted before (and independently
    # of) the row upsert. See persist_confirmed_empty_schedules.
    persist_verified_room_hours(chunk_results, batch_id)
    persist_room_checks(chunk_results, batch_id)
    persist_schedule_windows(chunk_results, batch_id)
    confirmed_empty = persist_confirmed_empty_schedules(chunk_results, batch_id)
    persist_unresolvable_sources(chunk_results)
    persist_failed_reads(chunk_results, batch_id)

    if not all_recs:
        log(f"  [FLUSH] Chunk: 0 records — nothing to upsert"
            f" ({confirmed_empty} confirmed-empty venues stamped)")
        return {"attempted": 0, "persisted": 0, "rejected": 0,
                "freshened_venues": 0, "failed_batches": 0,
                "confirmed_empty_venues": confirmed_empty}

    total = 0
    failed_batches = 0
    persisted_keys = set()
    for i in range(0, len(all_recs), 100):
        batch = all_recs[i:i+100]
        n = sb_upsert("venue_daily_tournaments", batch)
        total += n
        if n == len(batch):
            persisted_keys.update(upsert_key(row) for row in batch)
        else:
            # A count without row identities cannot prove which rows landed.
            # Treat the whole batch as freshness-unknown even when n > 0.
            failed_batches += 1

    # Venue provenance is stamped ONLY after rows were actually accepted —
    # has_tournaments=true with a fresh timestamp used to be written even when
    # every upsert had failed, which hid the outage from the coverage math.
    complete_venue_ids = fully_persisted_venue_ids(expected_keys_by_venue, persisted_keys)
    if complete_venue_ids:
        for vr in chunk_results:
            if not (vr.get("vid") and vr.get("found")): continue
            if vr["vid"] not in complete_venue_ids: continue
            ts = datetime.now(timezone.utc).isoformat()
            if sb_patch_venue(vr["vid"], {
                "has_tournaments": True,
                "scrape_url": vr.get("primary_url",""),
                "schedule_scrape_url": vr.get("primary_url",""),
                "scrape_source": vr.get("source",""),
                "schedule_last_scraped_at": ts,
                "last_scraped_at": ts,
                # scrape_status was only ever stamped at seed time
                # (seed-venues-from-json.js: 'ready'/'no_url'), so venues the
                # daemon successfully scrapes via pokeratlas_slug candidates
                # stayed labelled 'no_url'/'pending' forever and the coverage
                # dashboards under-counted working venues by ~140.
                "scrape_status": "complete",
            }):
                # Only venues that returned data get their old rows retired.
                deactivate_stale_rows(
                    vr["vid"], batch_id,
                    superseded_sources=vr.get("complete_sources") or (),
                )

    found_count=sum(1 for vr in chunk_results if vr.get("found"))
    status = "OK" if failed_batches == 0 else f"{failed_batches} FAILED BATCHES"
    log(f"  [FLUSH] {len(chunk_results)} venues → "
        f"{found_count} with data → {total}/{len(all_recs)} records upserted → "
        f"{len(complete_venue_ids)} venues freshened [{status}]")
    return {
        "attempted": len(all_recs),
        "persisted": total,
        "rejected": max(0, len(all_recs) - total),
        "freshened_venues": len(complete_venue_ids),
        "failed_batches": failed_batches,
        "confirmed_empty_venues": confirmed_empty,
    }


def persist_confirmed_empty_schedules(chunk_results: list, batch_id: str) -> int:
    """Record that an identity-checked source explicitly lists no tournaments.

    Until 2026-11-28 a ``valid_empty`` venue result was counted for the cycle
    metric and then dropped: flush_chunk only stamped venues that produced
    rows. PokerAtlas tells us every day that rooms such as Lodge Austin (venue
    1828) "do not currently run any poker tournaments", yet the venue kept the
    timestamp of the last day it had rows (2026-09-06) and the public page kept
    saying its schedule was "being collected". 222 of 446 venues in the
    2026-11-27 cycle were in that state.

    A confirmed empty read IS a successful, current read, so it stamps the same
    freshness columns a populated read does, with ``scrape_status`` set to the
    existing ``no_tournaments`` value so the page can tell "verified empty"
    from "never read". ``has_tournaments`` is deliberately left alone: it
    selects the daily cohort, and a room that lists nothing today must keep
    being read daily so a new schedule appears the day the source publishes it.

    Only a venue whose every source produced no rows and at least one source
    owned the empty marker qualifies (scrape_venue resets valid_empty when any
    source found rows). A fetch failure never sets valid_empty, so a failure
    still cannot stamp freshness or retire rows.
    """
    stamped = 0
    for vr in chunk_results or []:
        vid = vr.get("vid")
        if not vid or vr.get("found") or vr.get("records"):
            continue
        if not vr.get("valid_empty"):
            continue
        primary_url = vr.get("primary_url") or ""
        ts = datetime.now(timezone.utc).isoformat()
        patch = {
            "schedule_last_scraped_at": ts,
            "last_scraped_at": ts,
            "scrape_source": vr.get("source", "") or "",
            "scrape_status": "no_tournaments",
        }
        if primary_url:
            patch["scrape_url"] = primary_url
            patch["schedule_scrape_url"] = primary_url
        if sb_patch_venue(vid, patch):
            stamped += 1
            # The source says there is nothing to list, so rows this run did
            # not re-confirm retire under the same 14-day grace as a populated
            # venue. Rows from a source that still lists them were re-confirmed
            # in this batch only if that source found rows, in which case this
            # branch is not reached. The source that stated the empty schedule
            # read completely, so its own rows retire now, not in 14 days
            # (1969 Muskegon and 2973 Owosso kept 20 rows live for days under
            # PokerAtlas' "does not currently run any poker tournaments").
            deactivate_stale_rows(
                vid, batch_id, superseded_sources=vr.get("complete_sources") or (),
            )
    if stamped:
        log(f"  [FLUSH] {stamped} venues stamped as source-confirmed empty")
    return stamped

def venue_has_no_configured_source(venue: dict) -> bool:
    """True when the catalog gives this venue nothing to read but guesses.

    No PokerAtlas URL or slug, no website, no Bravo link. Such a row (for
    example a member-submitted room named after a person) is read daily from
    guessed slugs only, and until 2026-11-28 it stayed ``scrape_status =
    'pending'`` forever, which reads as "queued" when the truth is "no source".
    """
    for field in ("pokeratlas_slug", "pokeratlas_url", "poker_atlas_url",
                  "scrape_url", "schedule_scrape_url", "website",
                  "bravo_slug", "bravo_url"):
        if str(venue.get(field) or "").strip():
            return False
    return True


def persist_unresolvable_sources(chunk_results: list) -> int:
    """Label a never-resolved, source-less venue with the existing ``no_url``.

    Only ``scrape_status`` changes, and only from ``pending`` (or unset). No
    freshness column is stamped: nothing was verified, and the public page
    keeps saying no schedule is available yet.
    """
    labelled = 0
    for vr in chunk_results or []:
        vid = vr.get("vid")
        if not vid or not vr.get("source_unresolvable"):
            continue
        if vr.get("found") or vr.get("records") or vr.get("valid_empty"):
            continue
        if (vr.get("scrape_status") or "pending") != "pending":
            continue
        if sb_patch_venue(vid, {"scrape_status": "no_url"}):
            labelled += 1
    if labelled:
        log(f"  [FLUSH] {labelled} source-less venues labelled no_url")
    return labelled


def venue_read_failed(vr: dict) -> bool:
    """A venue we have a source for, read this cycle, with nothing usable.

    No rows and no source-confirmed empty schedule: a stored PokerAtlas
    address that now 404s, a page refused by the identity checks, a dead
    website, a parser crash. A venue the catalog gives no source at all is
    labelled ``no_url`` instead (persist_unresolvable_sources).
    """
    return bool(
        vr.get("vid")
        and not vr.get("found") and not vr.get("records")
        and not vr.get("valid_empty")
        and not verified_window(vr)
        and not vr.get("source_unresolvable")
    )


def persist_failed_reads(chunk_results: list, batch_id: str) -> int:
    """Record that this cycle's read of a venue failed, and when.

    Until 2026-11-30 a failed read wrote nothing, so a venue whose stored
    PokerAtlas address had 404'd since September still read
    ``scrape_status = 'complete'`` from its last good day. The venue now says
    ``error``. Its success stamps (``schedule_last_scraped_at``,
    ``last_scraped_at``) are left exactly as they were: nothing was read, and
    the public page keeps dating the schedule from the last good read.

    A venue whose last good read was PokerAtlas' own "no tournaments"
    statement keeps ``no_tournaments``: the public page reads that value
    together with the read's date (and calls it out of date after 7 days),
    and one failed read does not make the earlier statement untrue.

    ``poker_venues`` has no column for an attempt time that is not a success
    claim, so the time and the causes go into one immutable
    ``data_audit_log`` row per venue, written in one request per chunk.
    """
    global WRITE_FAILURES
    failed = [vr for vr in chunk_results or [] if venue_read_failed(vr)]
    if not failed:
        return 0
    ts = datetime.now(timezone.utc).isoformat()
    audit_rows = []
    marked = 0
    for vr in failed:
        if vr.get("scrape_status") != "no_tournaments":
            if sb_patch_venue(vr["vid"], {"scrape_status": "error"}):
                marked += 1
        causes = dict(vr.get("read_causes") or {})
        if vr.get("venue_exception"):
            causes["venue_exception"] = causes.get("venue_exception", 0) + 1
        audit_rows.append({
            "table_name": "poker_venues",
            "action": "UPDATE",
            "batch_id": batch_id,
            "agent_id": "DAILY VENUE TOURNAMENT SCRAPER",
            "record_id": f"poker_venues:{vr['vid']}",
            "old_data": {"scrape_status": vr.get("scrape_status")},
            "new_data": {
                "scrape_status": ("no_tournaments" if vr.get("scrape_status") == "no_tournaments"
                                  else "error"),
                "schedule_read_failed_at": ts,
                "causes": causes,
                "schedule_last_scraped_at": vr.get("last_success_at"),
            },
            "created_at": ts,
        })
        log(f"  [READ FAILED] venue {vr['vid']} {vr.get('name', '')}: "
            f"{format_cause_counts(causes, limit=6) or 'no source answered with a schedule'}")
    if not sb_insert_audit_rows(audit_rows):
        WRITE_FAILURES += 1
    log(f"  [FLUSH] {marked} venues marked scrape_status=error (read failed this cycle)")
    return marked


def sb_insert_audit_rows(rows: list) -> bool:
    """Insert immutable data_audit_log rows in one request."""
    if not rows:
        return True
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/data_audit_log",
            data=json.dumps(rows).encode(), method="POST",
            headers={**SB_HDRS, "Prefer": "return=minimal"},
        )
        with urllib.request.urlopen(req, timeout=20) as response:
            response.read()
        return True
    except Exception as exc:
        log(f"  [AUDIT ERR] {len(rows)} audit row(s) not written: {str(exc)[:160]}")
        return False


def _sb_get_all_checked(table: str, base_params: str, page_size: int = 1000, max_rows: int = 10000) -> list | None:
    rows = []
    for offset in range(0, max_rows, page_size):
        page = sb_get_checked(table, f"{base_params}&limit={page_size}&offset={offset}")
        if page is None:
            return None
        rows.extend(page)
        if len(page) < page_size:
            return rows
    return None


# ── Load venues ───────────────────────────────────────────────────────────────
# public.poker_venues has no bravo_slug or bravo_url. Selecting a missing
# field rejects every room, including those with a valid official website.
SCHEDULE_VENUE_FIELDS = (
    "id,name,state,city,address,venue_type,website,phone,poker_atlas_url,"
    "pokeratlas_url,pokeratlas_slug,hours,hours_weekday,hours_weekend,is_claimed,commander_enabled,is_sandbox,"
    "scrape_url,schedule_scrape_url,schedule_last_scraped_at,has_tournaments,is_suppressed,scrape_status"
)


def load_venues(batch_num: int = 0) -> list | None:
    excluded_clause = f"&id=not.in.({','.join(str(x) for x in EXCLUDED_VENUE_IDS)})" if EXCLUDED_VENUE_IDS else ""
    params=(
        f"?select={SCHEDULE_VENUE_FIELDS}"
        "&is_active=eq.true"
        "&is_suppressed=eq.false"
        "&canonical_venue_id=is.null"
        f"{excluded_clause}"
        f"&or=({LISTED_ROOM_VERIFIED_OR_NOT_SELF_REGISTERED})"
        "&has_tournaments=eq.true"
        "&order=schedule_last_scraped_at.asc.nullsfirst,id.asc"
    )
    rows=_sb_get_all_checked("poker_venues",params)
    if rows is None:
        log("  [VENUE LOAD ERR] primary venue cohort read failed")
        return None

    # ── COVERAGE RATCHET FIX (2026-08-14) ────────────────────────────────
    # has_tournaments is a one-way flag: it is only ever set True, and only
    # AFTER a first successful scrape. Filtering on it meant a venue that had
    # never yielded data could never be attempted again — a closed loop that
    # permanently locked out 103 venues (WinStar, Choctaw, River Spirit,
    # Live! Philadelphia…). Unproven venues now get a retry every
    # RETRY_UNPROVEN_DAYS instead of never.
    # Every eligible room with a directory feed or official site is in every daily cycle,
    # including rooms whose site yielded no dated tournament last time.
    RETRY_UNPROVEN_DAYS = 5
    # NB: strftime-Z, not isoformat() — the "+00:00" offset breaks the raw
    # PostgREST querystring ("+" decodes to a space → HTTP 400).
    cutoff = (datetime.now(timezone.utc) - timedelta(days=RETRY_UNPROVEN_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    retry_params=(
        f"?select={SCHEDULE_VENUE_FIELDS}"
        "&is_active=eq.true"
        "&is_suppressed=eq.false"
        "&canonical_venue_id=is.null"
        f"{excluded_clause}"
        f"&and=(or({LISTED_ROOM_VERIFIED_OR_NOT_SELF_REGISTERED}),"
        f"or(website.not.is.null,pokeratlas_slug.not.is.null,pokeratlas_url.not.is.null,poker_atlas_url.not.is.null,scrape_url.not.is.null,schedule_scrape_url.not.is.null,schedule_last_scraped_at.is.null,schedule_last_scraped_at.lt.{cutoff},scrape_status.eq.no_tournaments))"
        "&has_tournaments=not.is.true"
        "&order=schedule_last_scraped_at.asc.nullsfirst,id.asc"
    )
    retry_rows=_sb_get_all_checked("poker_venues",retry_params)
    if retry_rows is None:
        log("  [VENUE LOAD ERR] unproven venue retry cohort read failed")
        return None
    seen={v["id"] for v in rows}
    retry_rows=[v for v in retry_rows if v["id"] not in seen]
    if retry_rows:
        log(f"  +{len(retry_rows)} unproven venues due for daily discovery or retry")
    rows=rows+retry_rows

    before=len(rows)
    rows=[v for v in rows if _admitted_schedule_venue_type(v)]
    log(f"  {before} venues loaded → {len(rows)} card rooms ({before-len(rows)} tour/series/no-tournament excluded)")
    if batch_num > 0:
        # Batches slice a fixed id order so --batch 1, 2, 3 ... cover the
        # cohort once each, however the freshness stamps move between them.
        rows=sorted(rows, key=lambda v: v.get("id") or 0)
        start=(batch_num-1)*CHUNK_SIZE
        rows=rows[start:start+CHUNK_SIZE]
        log(f"  Batch {batch_num}: venues {start+1}–{start+len(rows)}")
    else:
        rows=order_stalest_first(rows)
        if rows:
            log(f"  Stalest first: [1] {rows[0].get('name')} last read "
                f"{rows[0].get('schedule_last_scraped_at') or 'never'}")
    return rows


def order_stalest_first(rows: list) -> list:
    """Never-read venues, then the oldest successful read first, ties by id.

    The daemon walked venues in id order and a restart started again at
    venue 1, so with several restarts a day the late-id venues went days
    without a read while the early ones were read over and over. In this
    order a restart resumes with whatever is most out of date.
    """
    def key(venue: dict):
        stamp = str(venue.get("schedule_last_scraped_at") or "")
        try:
            parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00")) if stamp else None
            if parsed is not None and parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            rank = parsed.timestamp() if parsed is not None else float("-inf")
        except ValueError:
            rank = float("-inf")
        return (rank, venue.get("id") or 0)
    return sorted(rows or [], key=key)

def load_missing_venues(venue_ids: list = None) -> list | None:
    """Load venues that have NO tournament data yet. Ignores has_tournaments filter."""
    excluded_clause = f"&id=not.in.({','.join(str(x) for x in EXCLUDED_VENUE_IDS)})" if EXCLUDED_VENUE_IDS else ""
    params=(
        f"?select={SCHEDULE_VENUE_FIELDS}"
        "&is_active=eq.true"
        "&is_suppressed=eq.false"
        "&canonical_venue_id=is.null"
        f"{excluded_clause}"
        f"&or=({LISTED_ROOM_VERIFIED_OR_NOT_SELF_REGISTERED})"
        "&order=id.asc"
    )
    rows=_sb_get_all_checked("poker_venues",params)
    if rows is None:
        log("  [VENUE LOAD ERR] targeted venue cohort read failed")
        return None
    before=len(rows)
    rows=[v for v in rows if _admitted_schedule_venue_type(v)]
    log(f"  {before} venues loaded → {len(rows)} after type filter")

    if venue_ids:
        id_set = set(venue_ids)
        rows = [v for v in rows if v["id"] in id_set]
        log(f"  Filtered to {len(rows)} specified venue IDs")
    else:
        # Auto-detect: find venue_ids that already have active tournament data
        existing_vids = set()
        offset = 0
        while True:
            batch = sb_get_checked("venue_daily_tournaments",
                f"?select=venue_id&is_active=eq.true&order=id.asc&limit=1000&offset={offset}")
            if batch is None:
                log(f"  [VENUE LOAD ERR] existing tournament page failed at offset {offset}")
                return None
            if not batch: break
            for r in batch:
                if r.get("venue_id"): existing_vids.add(r["venue_id"])
            if len(batch) < 1000: break
            offset += 1000
        rows = [v for v in rows if v["id"] not in existing_vids]
        log(f"  {len(existing_vids)} venues already have data → {len(rows)} missing venues to scrape")
    return rows

# ── Session factory ───────────────────────────────────────────────────────────

import subprocess, threading

def _network_available():
    try:
        req = urllib.request.Request('https://www.google.com', method='HEAD')
        urllib.request.urlopen(req, timeout=5)
        return True
    except Exception: return False

def _kill_zombie_browsers():
    my_pid = os.getpid()
    def _kill_tree(parent_pid):
        try:
            res = subprocess.run(['pgrep', '-P', str(parent_pid)], capture_output=True, text=True, timeout=5)
            if res.stdout.strip():
                for c in res.stdout.strip().split():
                    _kill_tree(c)
            subprocess.run(['kill', '-9', str(parent_pid)], capture_output=True, timeout=2)
        except: pass
    try:
        res = subprocess.run(['pgrep', '-P', str(my_pid)], capture_output=True, text=True, timeout=5)
        if res.stdout.strip():
            for child in res.stdout.strip().split():
                try:
                    ps = subprocess.run(['ps', '-o', 'command=', '-p', child], capture_output=True, text=True, timeout=3)
                    if 'chromedriver' in ps.stdout.lower() or 'chromium' in ps.stdout.lower() or 'camoufox' in ps.stdout.lower():
                        _kill_tree(child)
                except: pass
    except: pass

# A SLOW BROWSER START IS RETRIED, NOT A CRASH (2026-11-13).
#
# At 15:44 Central on 2026-11-13 a mid-cycle reconnect (venue 368/447, after
# three timed-out fetches) and then the relaunched process's first connect both
# died with exit 1 and no log line: LocalScraperRuntimeFailure daemon_exited_1.
# connect() armed this hard-kill timer at 90s AND bounded the start itself at
# 90s. Two clocks with one deadline race: when the timer thread won, a slow
# Chromium start killed the whole process silently, abandoning the cycle; when
# the start's own TimeoutError won (the third launch, 15:52), the daemon logged
# "Browser session failed to start", waited five minutes and recovered on the
# next try. The start's own timeout is the real limit, and the existing
# MAX_CONNECT_FAILURES streak still exits a daemon that never recovers. The
# hard kill is now a backstop that fires only if that timeout itself failed to
# return, and it says why before it exits.
CONNECT_TIMEOUT_SECONDS = 90
CONNECT_HARD_KILL_GRACE_SECONDS = 60


def _hard_kill_on_hang(msg):
    try:
        log(f"HARD KILL: {msg}. Exiting non-zero so launchd restarts a clean process.")
        sys.stdout.flush()
        _kill_zombie_browsers()
    finally:
        os._exit(1)

class DaemonSessionManager:
    def __init__(self):
        self.session = None
        self._session_dead = False
        self.consecutive_fetch_failures = 0
        self.last_connect_time = None
        self._loop = None
        self._loop_thread = None
        # Cycle-lifetime counters survive browser reconnects. A run that saves
        # some rows while source requests fail must be reported as partial.
        self.fetch_attempts = 0
        self.source_errors = 0
        self.last_fetch_status = 0
        self.last_fetch_final_url = ""
        # Cause of the most recent failed fetch_page() ("" after a good read).
        self.last_fetch_cause = ""
        # Why each source error happened, and which reads were valid negative
        # answers (a guessed URL that does not exist, a guessed page that is
        # another room). Until 2026-11-28 the cycle reported one number,
        # ~2,460 "source errors" a day, with no cause anywhere in the log,
        # and roughly three quarters of it was not a failure at all.
        self.failure_causes: dict[str, int] = {}
        self.probe_outcomes: dict[str, int] = {}

    def note_source_error(self):
        self.source_errors += 1

    def record_failure_cause(self, cause: str):
        key = str(cause or "unclassified")
        self.failure_causes[key] = self.failure_causes.get(key, 0) + 1

    def record_probe_outcome(self, kind: str):
        key = str(kind or "unclassified")
        self.probe_outcomes[key] = self.probe_outcomes.get(key, 0) + 1

    # ── Private asyncio loop, its own thread ──
    # AsyncStealthySession uses async Playwright. Driving it from a dedicated loop
    # thread means the daemon's main (sync) thread never has a running loop, so the
    # old "Playwright Sync API inside the asyncio loop" failure cannot recur. This
    # replaces the per-cycle loop-nulling guard, which failed whenever a loop was
    # left running and left the daemon heartbeating with records_total=0.
    def _ensure_loop(self):
        import asyncio
        if self._loop is not None and self._loop.is_running():
            return
        self._loop = asyncio.new_event_loop()
        def _run_loop():
            asyncio.set_event_loop(self._loop)
            self._loop.run_forever()
        self._loop_thread = threading.Thread(target=_run_loop, daemon=True)
        self._loop_thread.start()

    def _await(self, coro, timeout=120):
        import asyncio
        self._ensure_loop()
        fut = asyncio.run_coroutine_threadsafe(coro, self._loop)
        try:
            return fut.result(timeout=timeout)
        except TimeoutError:
            # Stop the abandoned coroutine so a timed-out start cannot finish
            # later and leak a browser the next connect() does not own.
            fut.cancel()
            raise

    def connect(self):
        # Self-heal a missing Playwright browser before launching a session.
        # Cheap when present (a path probe); downloads only when genuinely absent.
        if _browser_heal is not None:
            _browser_heal.ensure_browser(log=log)

        from scrapling.fetchers import AsyncStealthySession
        self.disconnect()
        _kill_zombie_browsers()
        if not _network_available():
            log("  [SESSION] connect() aborted — no network")
            return False
        # cancel() cannot recall a dispatched callback. Completion and expiry
        # claim the same state so a delayed timer cannot kill a later operation.
        deadline_lock = threading.Lock()
        deadline_active = True
        def expire():
            nonlocal deadline_active
            with deadline_lock:
                if not deadline_active:
                    return
                deadline_active = False
            _hard_kill_on_hang(
                f"connect() did not return {CONNECT_TIMEOUT_SECONDS + CONNECT_HARD_KILL_GRACE_SECONDS}s after it started")
        wd = threading.Timer(CONNECT_TIMEOUT_SECONDS + CONNECT_HARD_KILL_GRACE_SECONDS, expire)
        wd.daemon = True; wd.start()
        try:
            try:
                async def _start():
                    s = AsyncStealthySession(headless=True, solve_cloudflare=True)
                    await s.start()
                    return s
                self.session = self._await(_start(), timeout=CONNECT_TIMEOUT_SECONDS)
                self.last_connect_time = datetime.now(timezone.utc)
                self._session_dead = False
                self.consecutive_fetch_failures = 0
                return True
            finally:
                # Retire before failure cleanup, which has its own await bound.
                with deadline_lock:
                    deadline_active = False
                wd.cancel()
        except Exception as e:
            reason = str(e)[:120] or type(e).__name__
            if isinstance(e, TimeoutError):
                reason = f"no session within {CONNECT_TIMEOUT_SECONDS}s"
            log(f"  [SESSION] AsyncStealthySession start failed: {reason}")
            self.disconnect()
            _kill_zombie_browsers()
            return False

    def ensure_connected(self):
        if not self.session or self._session_dead or self.consecutive_fetch_failures >= 3:
            return self.connect()
        if self.last_connect_time and (datetime.now(timezone.utc) - self.last_connect_time).total_seconds() > 3600:
            return self.connect()
        return True

    def disconnect(self):
        try:
            if self.session: self._await(self.session.close(), timeout=30)
        except: pass
        finally:
            self.session = None; self._session_dead = False

    @staticmethod
    def _response_html(response) -> str:
        html = getattr(response, "html_content", "") or ""
        if html:
            return html.decode("utf-8", "ignore") if isinstance(html, bytes) else str(html)
        body = getattr(response, "body", b"") or b""
        return body.decode("utf-8", "ignore") if isinstance(body, bytes) else str(body)

    @staticmethod
    def _is_access_challenge(html: str) -> bool:
        # ``/cdn-cgi/challenge-platform/...`` is also injected into complete,
        # readable Cloudflare-protected pages.  It is not challenge evidence by
        # itself; retain the explicit interstitial text and cf-chl DOM markers.
        return bool(re.search(
            r"just a moment|security verification|checking your browser|"
            r"cf-chl-|cloudflare ray id|"
            r"enable javascript and cookies to continue",
            str(html or ""),
            re.I,
        ))

    def _record_fetch_error(self, cause: str = "unclassified"):
        self.last_fetch_cause = str(cause or "unclassified")
        self.consecutive_fetch_failures += 1
        self.note_source_error()
        self.record_failure_cause(cause)

    def _fetch_once(self, url, kwargs):
        resp = self._await(self.session.fetch(url, **kwargs), timeout=120)
        status = int(getattr(resp, 'status', 0) or 0)
        final_url = str(getattr(resp, 'url', '') or '')
        self.last_fetch_status = status
        self.last_fetch_final_url = final_url
        return resp, status, self._response_html(resp)

    def fetch_page(self, url, html_only=True, **kwargs):
        if 'google_search' not in kwargs: kwargs['google_search'] = False
        self.fetch_attempts += 1
        self.last_fetch_status = 0
        self.last_fetch_final_url = ""
        self.last_fetch_cause = ""
        if not self.session:
            # Never let a dead session masquerade as an empty page.
            self._session_dead = True
            self._record_fetch_error("no_session")
            log(f"      [FETCH] No live browser session for {url[:60]}")
            return '' if html_only else None
        retries_left = TRANSIENT_FETCH_RETRIES
        while True:
            try:
                resp, status, html = self._fetch_once(url, kwargs)
            except Exception as e:
                msg = str(e).lower()
                closed = 'has been closed' in msg or 'target page' in msg
                if not closed and retries_left > 0 and is_transient_fetch_exception(msg):
                    # Same request, once more, after a short pause: a page
                    # that timed out or reset once is usually readable a few
                    # seconds later, and losing it costs the venue its day.
                    retries_left -= 1
                    self.fetch_attempts += 1
                    time.sleep(transient_fetch_backoff_seconds(0))
                    continue
                self._record_fetch_error(fetch_exception_cause(msg))
                if closed or ('timeout' in msg and self.consecutive_fetch_failures >= 3):
                    self._session_dead = True
                return ''
            if status in TRANSIENT_HTTP_STATUSES and retries_left > 0:
                retries_left -= 1
                self.fetch_attempts += 1
                time.sleep(transient_fetch_backoff_seconds(status))
                continue
            break
        try:
            challenge = self._is_access_challenge(html)

            # Challenge pages are frequently served as HTTP 200. Treat their
            # bodies as failed source reads, then make one fresh-session retry.
            if challenge:
                self._record_fetch_error("access_challenge")
                kwargs['google_search'] = True
                if not self.connect():
                    return '' if html_only else None
                self.fetch_attempts += 1
                resp, status, html = self._fetch_once(url, kwargs)
                challenge = self._is_access_challenge(html)

            if status != 200:
                # Guessed source URLs commonly return a real 404/410; that is a
                # valid negative probe, not a degraded source. Access blocks,
                # rate limits, server failures, and status=0 are failures.
                if status not in (404, 410):
                    self._record_fetch_error(http_status_cause(status))
                return '' if html_only else None
            if challenge or not html.strip():
                # A 200 interstitial or empty body contains no source evidence.
                self._record_fetch_error("access_challenge" if challenge else "empty_body")
                return '' if html_only else None
            self.consecutive_fetch_failures = 0
            if html_only:
                return html
            return resp
        except Exception as e:
            msg = str(e).lower()
            self._record_fetch_error(fetch_exception_cause(msg))
            if 'has been closed' in msg or 'target page' in msg or ('timeout' in msg and self.consecutive_fetch_failures >= 3):
                self._session_dead = True
            return ''

# ── PokerAtlas Detail Page Enrichment Parser ─────────────────────────────────

def extract_pa_detail_rich(html: str) -> dict:
    """
    Extract rich fields from a PokerAtlas tournament DETAIL page.
    Returns a dict of enrichment fields to patch onto existing records.
    """
    enrichment = {}

    # ── Late Registration ────────────────────────────────────────────────
    late = re.search(r'Late\s*Reg(?:istration)?[:\s]*(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)', html, re.I)
    if late:
        enrichment["late_registration"] = f"Until {late.group(1).strip()}"
    else:
        late_lvl = re.search(r'Late\s*Reg(?:istration)?[:\s]*((?:Through|End\s+of|Until|Start\s+of)\s+Level\s+\d+)', html, re.I)
        if late_lvl:
            enrichment["late_registration"] = late_lvl.group(1).strip()

    # ── Blind Level Structure Table ──────────────────────────────────────
    # Rows like: <tr><td>Level N</td><td>20</td><td>100</td><td>200</td><td>200</td></tr>
    table_rows = re.findall(r'<tr[^>]*>(.*?)</tr>', html, re.DOTALL | re.I)
    level_rows = []
    for row in table_rows:
        cells = re.findall(r'<td[^>]*>(.*?)</td>', row, re.DOTALL | re.I)
        clean = [re.sub(r'<[^>]+>', '', c).strip() for c in cells]
        if any('Level' in c for c in clean) and len(clean) >= 3:
            level_rows.append(clean)

    if level_rows:
        enrichment["number_of_levels"] = len(level_rows)
        # Level duration is the second column (minutes)
        durations = []
        for lr in level_rows:
            if len(lr) >= 2:
                try:
                    d = int(re.sub(r'[^0-9]', '', lr[1]))
                    if 5 <= d <= 120:
                        durations.append(d)
                except:
                    pass
        if durations:
            enrichment["level_duration_minutes"] = max(set(durations), key=durations.count)
    if "level_duration_minutes" not in enrichment:
        lvl_txt = re.search(r'(?:(\d{1,2})\s*-?\s*min(?:ute)?s?\s*(?:blind\s*)?levels?|levels?[:\s]+(\d{1,2})\s*min)', html, re.I)
        if lvl_txt:
            try:
                d = int(lvl_txt.group(1) or lvl_txt.group(2))
                if 5 <= d <= 120:
                    enrichment["level_duration_minutes"] = d
            except Exception:
                pass

    # ── Starting Stack / Chips ───────────────────────────────────────────
    # Look for patterns like "Starting Chips: 20,000", "25K starting stack", or "20000 chips"
    stack = re.search(r'(?:starting\s*(?:stack|chips)|initial\s*chips)[:\s]*([0-9,]+(?:\.\d+)?)\s*([kK])?', html, re.I)
    if not stack:
        stack = re.search(r'\b(\d{1,3}(?:\.\d+)?)\s*([kK])\s*(?:starting\s*)?chips\b', html, re.I)
    if stack:
        try:
            raw_num = float(stack.group(1).replace(',', ''))
            val = int(round(raw_num * 1000)) if stack.group(2) else int(round(raw_num))
            if 1000 <= val <= 500000:
                enrichment["starting_stack"] = val
        except Exception:
            pass
    # Also check chips container on PA detail pages
    if "starting_stack" not in enrichment:
        chips_vals = re.findall(r'class="[^"]*chip[^"]*"[^>]*>\s*([0-9,]+)', html, re.I)
        if chips_vals:
            try:
                v = int(chips_vals[0].replace(',', ''))
                if 1000 <= v <= 500000:
                    enrichment["starting_stack"] = v
            except:
                pass

    # ── Guaranteed Prize ─────────────────────────────────────────────────
    gtd_val = extract_guaranteed_amount(html)
    if gtd_val is not None:
        enrichment["guaranteed"] = gtd_val

    # ── Bounty Amount ────────────────────────────────────────────────────
    bounty = re.search(r'(?:bounty|bounties)[:\s]*\$\s*([0-9,]+)', html, re.I)
    if bounty:
        try:
            enrichment["bounty_amount"] = int(bounty.group(1).replace(',', ''))
        except:
            pass

    # ── Rebuy / Addon ────────────────────────────────────────────────────
    rebuy = re.search(r'(?:re-?buy|add-?on)[:\s]*\$?\s*([^\n<]{3,60})', html, re.I)
    if rebuy:
        enrichment["rebuy_addon"] = rebuy.group(1).strip()[:200]

    # ── Max Entries / Field Cap ──────────────────────────────────────────
    maxe = re.search(r'(?:max\s*entr|field\s*cap|max\s*player|cap)[:\s]*(\d+)', html, re.I)
    if maxe:
        try:
            v = int(maxe.group(1))
            if 10 <= v <= 10000:
                enrichment["max_entries"] = v
        except:
            pass

    # ── Payout Table ─────────────────────────────────────────────────────
    payout_rows = re.findall(r'(\d+)\w{0,2}\s+\$([0-9,]+)', html)
    if payout_rows and len(payout_rows) >= 2:
        payouts = [f"{p[0]}: ${p[1]}" for p in payout_rows[:10]]
        enrichment["payout_levels"] = "; ".join(payouts)

    # ── Structure Sheet URL (PDF) ────────────────────────────────────────
    pdf_links = re.findall(r'href="([^"]+\.pdf[^"]*)"', html, re.I)
    struct_pdfs = [u for u in pdf_links if any(kw in u.lower() for kw in ['structure', 'blind', 'tournament', 'schedule'])]
    if struct_pdfs:
        url = struct_pdfs[0]
        if url.startswith('/'): url = 'https://www.pokeratlas.com' + url
        enrichment["structure_sheet_url"] = url

    # ── Format inference from title/name ─────────────────────────────────
    full_text = re.sub(r'<[^>]+>', ' ', html[:5000])
    fmt = fmt_from(full_text)
    if fmt:
        enrichment["format"] = fmt

    return enrichment


def _url_identity(url: str) -> tuple[str, str]:
    """Normalize a URL to host/path for exact source identity comparisons."""
    try:
        parsed = urllib.parse.urlsplit(str(url or ""))
        host = (parsed.hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        return host, parsed.path.rstrip("/").lower()
    except (TypeError, ValueError):
        return "", ""


def select_record_for_pa_detail(detail_html: str, detail_url: str,
                                records: list[dict]) -> dict | None:
    """Bind one PokerAtlas detail page to one exact tournament record.

    Venue-wide enrichment is prohibited: a stack or late-registration value on
    one event page cannot be fanned out to every tournament at that room. The
    detail URL must retain its PokerAtlas event route, and either an existing
    record owns that exact URL or date, buy-in, and source-owned event name all
    identify one unique row.
    """
    detail_identity = _url_identity(detail_url)
    if (detail_identity[0] != "pokeratlas.com"
            or not detail_identity[1].startswith("/poker-tournament/")):
        return None

    page = str(detail_html or "")
    canonical = ""
    for tag in re.findall(r"<link\b[^>]*>", page, re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r"([:\w-]+)\s*=\s*(['\"])(.*?)\2", tag, re.I | re.DOTALL,
            )
        }
        if "canonical" in attrs.get("rel", "").lower():
            canonical = urllib.parse.urljoin(detail_url, attrs.get("href", ""))
            break
    if canonical and _url_identity(canonical) != detail_identity:
        return None

    labels = []
    for tag_name in ("title", "h1", "h2"):
        labels.extend(
            re.sub(r"<[^>]+>", " ", match.group(1))
            for match in re.finditer(
                rf"<{tag_name}[^>]*>(.*?)</{tag_name}>",
                page, re.I | re.DOTALL,
            )
        )
    source_label = re.sub(
        r"\s+", " ", html_lib.unescape(" ".join(labels)),
    ).strip()
    visible = re.sub(r"\s+", " ", html_lib.unescape(
        re.sub(r"<[^>]+>", " ", page),
    )).strip()
    buy_in, _guaranteed = extract_buyin_from_block(visible)
    event_date = parse_date(source_label + " " + visible[:5000])
    time_match = TIME_RE.search(source_label + " " + visible[:5000])
    start_time = normalize_time(time_match.group(1)) if time_match else ""

    def name_matches(record: dict) -> bool:
        expected = _name_tokens(str(record.get("tournament_name") or ""))
        observed = _name_tokens(source_label)
        if not expected or not observed:
            return False
        needed = 1 if len(expected) == 1 else max(
            2, (len(expected) * 3 + 3) // 4,
        )
        return len(expected & observed) >= needed

    matches = []
    for record in records or []:
        record_urls = {
            _url_identity(record.get(field) or "")
            for field in ("source_url", "best_scrape_url")
            if record.get(field)
        }
        exact_url = detail_identity in record_urls
        content_name = name_matches(record)
        content_buyin = bool(
            buy_in is not None and record.get("buy_in") is not None
            and int(record.get("buy_in")) == int(buy_in)
        )
        content_date = bool(
            event_date and str(record.get("event_date") or "")[:10] == event_date
        )
        record_time = normalize_time(str(record.get("start_time") or ""))
        time_conflict = bool(start_time and record_time and start_time != record_time)
        if time_conflict:
            continue
        if exact_url and (content_name or content_buyin or content_date):
            matches.append(record)
        elif content_name and content_buyin and content_date:
            matches.append(record)
    return matches[0] if len(matches) == 1 else None


def enrich_record_from_pa_detail(record: dict, session, dry_run: bool = False) -> dict:
    """
    Given a tournament record, attempt to fetch its PokerAtlas detail page
    and extract rich fields. Returns dict of fields to patch.
    """
    source_url = record.get("best_scrape_url") or record.get("source_url") or ""
    if "pokeratlas.com" not in source_url:
        return {}

    # Convert listing URL to detail URL by finding detail links on the listing page
    listing_url = source_url
    try:
        html = session.fetch_page(listing_url, timeout=20000, wait_until="domcontentloaded")
        if not html:
            return {}

        # Find detail links on listing page
        detail_links = re.findall(r'href="(/poker-tournament/[^"]+)"', html)
        if not detail_links:
            return {}

        # Deduplicate and limit
        seen = set()
        unique_links = []
        for dl in detail_links:
            base = dl.split('?')[0]
            if base not in seen:
                seen.add(base)
                unique_links.append(dl)

        # Fetch up to 3 unique detail pages to extract rich fields
        all_enrichments = {}
        for dl in unique_links[:3]:
            detail_url = f"https://www.pokeratlas.com{dl}"
            try:
                dhtml = session.fetch_page(detail_url, timeout=15000, wait_until="domcontentloaded")
                if dhtml:
                    enrichment = extract_pa_detail_rich(dhtml)
                    if enrichment:
                        # Merge (first non-null wins for each field)
                        for k, v in enrichment.items():
                            if k not in all_enrichments:
                                all_enrichments[k] = v
                        log(f"        [ENRICH] {detail_url[:80]} → {list(enrichment.keys())}")
            except Exception as e:
                log(f"        [ENRICH ERR] {str(e)[:60]}")
            time.sleep(0.5)

        return all_enrichments

    except Exception as e:
        log(f"      [ENRICH ERR] {str(e)[:60]}")
        return {}


# ── Enrichment Pass Entry Point ──────────────────────────────────────────────

def run_enrichment_pass(dry_run: bool = False) -> bool:
    """
    Enrichment pass: queries DB for venues with low completeness scores,
    fetches PokerAtlas detail pages for rich field extraction, and patches
    incomplete records.

    Usage: .venv/bin/python3 scripts/tournament-schedule-daemon.py --enrich
    """
    log("=" * 70)
    log("ENRICHMENT PASS — Targeting venues with scrape_completeness_score < 60")
    log(f"  PID:      {os.getpid()}")
    log(f"  DB:       {'DRY RUN' if dry_run else 'LIVE'}")
    log("=" * 70)

    # ── Step 1: Query incomplete venues from DB ──────────────────────────
    log("\n[1/5] Querying incomplete venues...")
    base_params = (
        "?select=venue_name,venue_id,best_scrape_url,source_url,scrape_fail_count,"
        "scrape_completeness_score,flags,tournament_name,buy_in,game_type,day_of_week,"
        "event_date,start_time,format,guaranteed,starting_stack,level_duration_minutes,"
        "number_of_levels,late_registration,rebuy_addon,max_entries,bounty_amount,"
        "payout_levels,structure_sheet_url,is_recurring,parent_tournament_id,timezone,"
        "id,min_players_to_run,registration_opens,online_registration_url,series_name,"
        "series_event_number,is_special_event,human_verified"
        "&is_active=eq.true"
        "&scrape_completeness_score=lt.60"
        "&human_verified=eq.false"
        "&order=scrape_completeness_score.asc,id.asc"
    )
    incomplete = []
    enrich_offset = 0
    MAX_ENRICH_COHORT = 2000
    while len(incomplete) < MAX_ENRICH_COHORT:
        page = sb_get_checked("venue_daily_tournaments", f"{base_params}&limit=500&offset={enrich_offset}")
        if page is None:
            log("  [ENRICH READ ERR] incomplete-record cohort could not be verified")
            return False
        if not page:
            break
        incomplete.extend(page)
        if len(page) < 500:
            break
        enrich_offset += 500
    incomplete = incomplete[:MAX_ENRICH_COHORT]
    log(f"  Found {len(incomplete)} records with score < 60")

    if not incomplete:
        log("  Nothing to enrich — all records above threshold!")
        return True

    # ── Step 2: Group by venue and log NULL fields ───────────────────────
    log("\n[2/5] Analyzing NULL fields per venue...")
    RICH_FIELDS = [
        "tournament_name", "starting_stack", "level_duration_minutes",
        "rebuy_addon", "late_registration", "guaranteed", "format",
        "max_entries", "bounty_amount", "structure_sheet_url",
        "payout_levels", "timezone"
    ]
    BASE_FIELDS = ["buy_in", "game_type", "day_of_week", "start_time", "event_date"]

    venue_groups = {}
    for rec in incomplete:
        vname = rec.get("venue_name", "Unknown")
        venue_groups.setdefault(vname, []).append(rec)

    for vname, recs in sorted(venue_groups.items()):
        null_fields = set()
        for rec in recs:
            for f in RICH_FIELDS + BASE_FIELDS:
                if rec.get(f) in (None, "", 0):
                    null_fields.add(f)
        log(f"  {vname} ({len(recs)} records): missing {sorted(null_fields)}")

    # ── Step 3: Check for permanently ungettable venues ──────────────────
    log("\n[3/5] Checking for permanently ungettable venues...")
    perm_flagged = 0
    for vname, recs in venue_groups.items():
        fail_counts = [r.get("scrape_fail_count", 0) for r in recs]
        max_fails = max(fail_counts) if fail_counts else 0
        if max_fails >= 5:
            log(f"  ⛔ {vname}: {max_fails} consecutive failures → flagging permanently_ungettable")
            perm_flagged += 1
            if not dry_run:
                for rec in recs:
                    flags = rec.get("flags") or []
                    if "permanently_ungettable" not in flags:
                        flags.append("permanently_ungettable")
                        sb_patch_exact_row(
                            "venue_daily_tournaments", rec.get("id"),
                            {"flags": flags},
                        )
    log(f"  Flagged {perm_flagged} venues as permanently_ungettable")

    # Filter out permanently ungettable for enrichment
    enrichable = {
        vname: recs for vname, recs in venue_groups.items()
        if max(r.get("scrape_fail_count", 0) for r in recs) < 5
    }
    log(f"  {len(enrichable)} venues eligible for enrichment")

    if not enrichable:
        log("  No enrichable venues remaining.")
        return WRITE_FAILURES == 0

    # ── Step 4: Fetch PA detail pages and enrich ─────────────────────────
    log("\n[4/5] Launching enrichment scraper (PokerAtlas detail pages)...")

    session_mgr = DaemonSessionManager()
    if not session_mgr.connect():
        log("  ❌ Failed to start session")
        return False

    enriched_count = 0
    total_fields_filled = 0
    enrichment_failed = False

    for i, (vname, recs) in enumerate(enrichable.items()):
        log(f"\n[{i+1}/{len(enrichable)}] Enriching: {vname} ({len(recs)} records)")

        # Get the best scrape URL to use for this venue
        pa_urls = set()
        for rec in recs:
            for field in ("best_scrape_url", "source_url"):
                url = rec.get(field) or ""
                if "pokeratlas.com" in url:
                    pa_urls.add(url)

        if not pa_urls:
            log(f"  ⚠️ No PokerAtlas URL available — skipping")
            # Increment fail count
            if not dry_run:
                for rec in recs:
                    new_count = (rec.get("scrape_fail_count") or 0) + 1
                    sb_patch_exact_row(
                        "venue_daily_tournaments", rec.get("id"),
                        {"scrape_fail_count": new_count},
                    )
            continue

        if not session_mgr.ensure_connected():
            log("  [SESSION] Browser session unavailable — aborting enrichment pass")
            enrichment_failed = True
            break

        # Fetch the listing page and find detail links
        listing_url = list(pa_urls)[0]
        try:
            list_html = session_mgr.fetch_page(listing_url, timeout=20000, wait_until="domcontentloaded")
            if not list_html:
                log(f"  Listing page fetch failed: {listing_url[:80]}")
                enrichment_failed = True
                if not dry_run:
                    for rec in recs:
                        sb_patch_exact_row(
                            "venue_daily_tournaments", rec.get("id"),
                            {"scrape_fail_count": (
                                rec.get("scrape_fail_count") or 0
                            ) + 1},
                        )
                continue

            # Find unique detail links
            detail_links = re.findall(r'href="(/poker-tournament/[^"]+)"', list_html)
            seen_bases = set()
            unique_details = []
            for dl in detail_links:
                base = dl.split('?')[0]
                if base not in seen_bases:
                    seen_bases.add(base)
                    unique_details.append(dl)

            log(f"  Found {len(unique_details)} unique detail links")

            # Each detail page may enrich only the single exact tournament it
            # identifies. Never merge multiple events into a venue-wide patch.
            for dl in unique_details[:25]:
                detail_url = f"https://www.pokeratlas.com{dl}"
                try:
                    dhtml = session_mgr.fetch_page(detail_url, timeout=15000, wait_until="domcontentloaded")
                    if dhtml:
                        final_detail_url = str(
                            getattr(session_mgr, "last_fetch_final_url", "") or detail_url
                        )
                        matched_rec = select_record_for_pa_detail(
                            dhtml, final_detail_url, recs,
                        )
                        if not matched_rec:
                            log(
                                "    Detail page identity did not select one exact "
                                f"record: {final_detail_url[:80]}"
                            )
                            continue
                        fields = extract_pa_detail_rich(dhtml)
                        if fields:
                            family_id = matched_rec.get("parent_tournament_id") or matched_rec.get("id")
                            target_recs = [matched_rec]
                            if family_id:
                                for sib in recs:
                                    if (
                                        sib.get("id") != matched_rec.get("id")
                                        and (
                                            sib.get("id") == family_id
                                            or sib.get("parent_tournament_id") == family_id
                                        )
                                    ):
                                        target_recs.append(sib)
                            for target_rec in target_recs:
                                patch = {
                                    key: value for key, value in fields.items()
                                    if target_rec.get(key) in (None, "", 0)
                                }
                                if not patch:
                                    continue
                                enrichment_field_count = len(patch)
                                merged = {**target_rec, **patch}
                                patch["scrape_completeness_score"] = completeness_score(merged)
                                patch["scrape_fail_count"] = 0
                                if dry_run:
                                    log(
                                        f"    [DRY RUN] Would patch exact record "
                                        f"{target_rec.get('id')}: {list(patch.keys())}"
                                    )
                                    enriched_count += 1
                                    total_fields_filled += enrichment_field_count
                                elif sb_patch_exact_row(
                                    "venue_daily_tournaments",
                                    target_rec.get("id"), patch,
                                ):
                                    enriched_count += 1
                                    total_fields_filled += enrichment_field_count
                                log(
                                    f"    Detail page matched record {target_rec.get('id')} "
                                    f"with {len(patch)} patch field(s)"
                                )
                except Exception as e:
                    log(f"    [DETAIL ERR] {str(e)[:60]}")
                time.sleep(0.5)

        except Exception as e:
            enrichment_failed = True
            log(f"  [ENRICHMENT ERR] {str(e)[:80]}")

        time.sleep(VENUE_RATE_S)

    try:
        session_mgr.disconnect()
    except:
        pass

    log(f"\n{'='*70}")
    log(f"ENRICHMENT PASS COMPLETE")
    log(f"  Records enriched:    {enriched_count}")
    log(f"  Total fields filled: {total_fields_filled}")
    log(f"  Perm. flagged:       {perm_flagged}")
    log(f"{'='*70}\n")
    return WRITE_FAILURES == 0 and not enrichment_failed


# ── Main ─────────────────────────────────────────────────────────────────────
def classify_dry_run_cycle(*, records_observed: int, venues_processed: int,
                           valid_empty_venues: int, source_errors: int,
                           venue_exceptions: int, session_unavailable: bool = False):
    """Classify source evidence for a dry run without pretending it was saved."""
    errors = int(source_errors or 0) + int(venue_exceptions or 0) + int(bool(session_unavailable))
    valid_empty = (
        int(records_observed or 0) == 0
        and int(venues_processed or 0) > 0
        and int(valid_empty_venues or 0) == int(venues_processed or 0)
        and errors == 0
    )
    if session_unavailable:
        reason = "browser_session_unavailable"
    elif source_errors or venue_exceptions:
        reason = f"source_errors={int(source_errors or 0)};venue_exceptions={int(venue_exceptions or 0)}"
    elif records_observed <= 0 and not valid_empty:
        reason = "dry_run_zero_source_evidence"
    elif valid_empty:
        reason = "all_venues_explicitly_report_no_tournaments"
    else:
        reason = "dry_run_source_evidence_confirmed"
    return classify_persisted_run(
        attempted=int(records_observed or 0),
        persisted=int(records_observed or 0),
        rejected=0,
        errors=errors,
        valid_empty=valid_empty,
        status_reason=reason,
    )


STARTUP_BANNER = (
    "DAILY VENUE TOURNAMENT SCRAPER - sources: PokerAtlas, Bravo, venue websites "
    "and their PDFs (HendonMob and CardPlayer retired 2026-11-29)"
)

# Failures that are this repository's to fix: a parser or page handler that
# raised, the browser session itself gone. Every other recorded cause (dead
# DNS, network, TLS, timeouts, 403s, access challenges, image-only PDFs, a
# stored address PokerAtlas no longer serves) is a third-party site's state:
# counted and reported every cycle, never a failed cycle on its own.
OWN_FAULT_CAUSES = frozenset({
    "pa_page_exception", "bravo_page_exception", "website_page_exception",
    "hendonmob_exception", "cardplayer_exception",
    "no_session", "browser_closed", "pdf_parser_unavailable",
})
# ...unless so many venues fail that the cause cannot be the sites: a block of
# PokerAtlas, a parser broken by new markup, a network outage.
VENUE_FAILURE_SHARE_LIMIT = 0.5
VENUE_FAILURE_SHARE_MIN_VENUES = 20


def split_failure_causes(causes: dict | None) -> tuple[dict, dict]:
    """(our faults, third-party site errors) from a cause -> count map."""
    own, world = {}, {}
    for cause, count in (causes or {}).items():
        target = own if cause in OWN_FAULT_CAUSES else world
        target[cause] = target.get(cause, 0) + int(count or 0)
    return own, world


def classify_tournament_cycle(*, attempted: int, persisted: int, rejected: int,
                              write_failures: int, venue_exceptions: int,
                              failure_causes: dict | None, venues_processed: int,
                              venues_failed: int, valid_empty_venues: int = 0,
                              session_unavailable: bool = False,
                              cohort_read_failed: bool = False,
                              no_venues_loaded: bool = False) -> dict:
    """FAIL ON OUR FAULTS, REPORT THE WORLD'S.

    Every full cycle from 2026-11-17 to 11-28 ended "degraded" and paged
    "cycle FAILED" because third-party sites failed (319 to 2,517 "source
    errors" a cycle, nearly all dead hosts, blocks and timeouts), so the page
    meant nothing. A cycle is now partial or failed only for a database write
    or metric failure, a parser crash, a lost browser session, an unreadable
    venue cohort, a credential failure (no venues load), or more than half of
    the venues read failing. Third-party errors stay in status_reason.
    """
    own, world = split_failure_causes(failure_causes)
    own_count = sum(own.values())
    world_count = sum(world.values())
    processed = int(venues_processed or 0)
    failed = int(venues_failed or 0)
    share_failed = (processed >= VENUE_FAILURE_SHARE_MIN_VENUES
                    and failed > processed * VENUE_FAILURE_SHARE_LIMIT)

    reasons = []
    if session_unavailable:
        reasons.append("browser_session_unavailable")
    if cohort_read_failed:
        reasons.append("venue_cohort_read_failed")
    if no_venues_loaded:
        reasons.append("no_venues_loaded")
    if write_failures:
        reasons.append(f"write_failures={int(write_failures)}")
    if venue_exceptions:
        reasons.append(f"venue_exceptions={int(venue_exceptions)}")
    if own_count:
        reasons.append(f"own_faults={own_count};own_causes={format_cause_counts(own, limit=8)}")
    if share_failed:
        reasons.append(f"venues_failed={failed}/{processed}")

    errors = (int(write_failures or 0) + int(venue_exceptions or 0) + own_count
              + int(bool(session_unavailable)) + int(bool(cohort_read_failed))
              + int(bool(no_venues_loaded)) + int(share_failed))
    attempted = int(attempted or 0)
    persisted = int(persisted or 0)
    valid_empty = (attempted == 0 and processed > 0
                   and int(valid_empty_venues or 0) == processed and errors == 0)
    if valid_empty:
        outcome = classify_persisted_run(
            attempted=0, persisted=0, rejected=0, errors=0, valid_empty=True,
            status_reason="all_venues_explicitly_report_no_tournaments")
    else:
        outcome = classify_persisted_run(
            attempted=attempted, persisted=persisted,
            rejected=max(int(rejected or 0), attempted - persisted),
            errors=errors, status_reason=";".join(reasons))
    if world_count:
        outcome["status_reason"] = ";".join(filter(None, (
            outcome.get("status_reason"),
            f"third_party_source_errors={world_count}",
            f"third_party_causes={format_cause_counts(world, limit=8)}",
        )))
    return outcome


def main():
    global WRITE_FAILURES
    p=argparse.ArgumentParser(description="Daily venue tournament schedule daemon")
    p.add_argument("--batch", type=int, default=0,
                   help="Run single batch N (25 venues) and exit. 0=daemon mode (all venues, loops).")
    p.add_argument("--dry-run", action="store_true", help="No DB writes")
    p.add_argument("--enrich", action="store_true", help="Run enrichment pass on incomplete records")
    p.add_argument("--missing", action="store_true",
                   help="Scrape only venues that have NO tournament data yet (single pass, then exit)")
    p.add_argument("--venue-ids", type=str, default="",
                   help="Comma-separated venue IDs to scrape (overrides normal loading)")
    args=p.parse_args()

    if args.enrich:
        WRITE_FAILURES = 0
        sys.exit(0 if run_enrichment_pass(args.dry_run) else 1)

    daemon_mode = bool(not args.venue_ids and not args.missing and not args.batch)

    log("="*70)
    log(STARTUP_BANNER)
    log(f"  PID:      {os.getpid()}")
    log(f"  Mode:     {'Batch ' + str(args.batch) if args.batch else ('Daemon (a cycle starts every 24h, stalest venues first)' if daemon_mode else 'Targeted single pass')}")
    log(f"  Chunk:    {CHUNK_SIZE} venues or {CHUNK_MAX_AGE_S // 60} min → flush to DB")
    log(f"  PDF:      {'✅ pdfplumber' if PDF_OK else '⚠️  missing — pip install pdfplumber'}")
    log(f"  DB:       {'DRY RUN' if args.dry_run else 'LIVE'}")
    log("="*70)

    guard = ShutdownGuard()
    guard.install()
    past_sweep = PastEventSweepClock() if (daemon_mode and not args.dry_run) else None

    try:
        _run_cycles(args, guard, past_sweep, daemon_mode)
    except ShutdownRequested:
        # Raised outside a venue loop (connecting, between cycles): there is
        # no unsaved read to keep.
        log("Stop signal received with nothing unsaved — exiting.")
        sys.exit(0)


def _run_cycles(args, guard: ShutdownGuard, past_sweep, daemon_mode: bool):
    global WRITE_FAILURES, _ALERT_STREAK
    cycle=0
    connect_failures=0
    while True:
        global _hours_publishers
        _hours_publishers = None
        cycle+=1
        batch_id=str(uuid.uuid4())
        cycle_started_at=datetime.now(timezone.utc)
        cycle_started_wall=time.time()
        WRITE_FAILURES=0  # per-cycle write-failure count

        if not network_ok():
            connect_failures+=1
            log(f"Network unavailable (streak {connect_failures}) — retry in 5 min")
            outcome=classify_persisted_run(
                attempted=0,persisted=0,errors=1,status_reason="network_unavailable")
            outcome, metrics_failed = persist_scraper_metric(
                cycle_started_at, outcome, 0, 0,
            )
            write_heartbeat(cycle,0,0,batch_id,status="connect_failed",
                            consecutive_failures=connect_failures,
                            source_errors=1,
                            run_status=outcome["run_status"],
                            status_reason=outcome["status_reason"],
                            metrics_insert_failed=metrics_failed)
            _die_if_wedged(connect_failures, "network_ok() has failed")
            if not daemon_mode:
                log("Single-pass mode - exiting non-zero so the caller sees the failure.")
                sys.exit(1)
            time.sleep(300); continue

        log(f"\n{'='*70}\nCYCLE {cycle}  batch_id={batch_id}\n{'='*70}")

        session_mgr = DaemonSessionManager()
        # A failed connect used to be ignored: the daemon then walked all ~700
        # venues raising AttributeError per fetch and reported a clean cycle with
        # 0 records. Never start a cycle without a live browser session.
        if not session_mgr.connect():
            connect_failures+=1
            log(f"Browser session failed to start (streak {connect_failures}) — retry in 5 min")
            outcome=classify_persisted_run(
                attempted=0,persisted=0,errors=1,status_reason="browser_session_connect_failed")
            outcome, metrics_failed = persist_scraper_metric(
                cycle_started_at, outcome, 0, 0,
            )
            write_heartbeat(cycle,0,0,batch_id,status="connect_failed",
                            consecutive_failures=connect_failures,
                            source_errors=1,
                            run_status=outcome["run_status"],
                            status_reason=outcome["status_reason"],
                            metrics_insert_failed=metrics_failed)
            _die_if_wedged(connect_failures, "the browser session has failed to start")
            if not daemon_mode:
                log("Single-pass mode - exiting non-zero so the caller sees the failure.")
                sys.exit(1)
            time.sleep(300); continue
        connect_failures=0
        session_start=time.time()
        watchdog_last=time.time()
        consecutive_fails=0
        cycle_records=0
        cycle_attempted=0
        cycle_rejected=0
        cycle_venues=0
        cycle_venues_with_data=0
        cycle_venues_failed=0
        cycle_venue_exceptions=0
        cycle_observed_records=0
        cycle_valid_empty_venues=0
        chunk_buf: list=[]
        chunk_oldest_at=None
        session_unavailable=False
        venue_cohort_read_failed=False
        stopped_by_signal=False

        # Publish ownership immediately. A national pass can spend several
        # minutes in global-source discovery before the first 25-row flush;
        # carrying forward the prior PID/status during that window lets a stale
        # failed heartbeat misrepresent the live process.
        write_heartbeat(
            cycle, cycle_venues, cycle_records, batch_id,
            status="running", consecutive_failures=consecutive_fails,
            records_attempted=cycle_attempted,
            records_rejected=cycle_rejected,
            source_errors=session_mgr.source_errors,
            venue_exceptions=cycle_venue_exceptions,
            run_status="progress",
        )

        # HendonMob and CardPlayer were retired as daily-tournament sources on
        # 2026-11-29. Both returned zero rows on every cycle and each miss was
        # counted as a source error, so every cycle reported itself degraded.
        # HendonMob sits behind an interactive bot challenge. CardPlayer lists
        # tournament SERIES, not daily tournaments; the series collector
        # (poker_series_scraper.py) now reads those schedules properly.
        hm_map: dict = {}
        cp_map: dict = {}

        if args.missing or args.venue_ids:
            vid_list = [int(x) for x in args.venue_ids.split(',') if x.strip()] if args.venue_ids else None
            venues=load_missing_venues(vid_list)
        else:
            venues=load_venues(args.batch)
        if venues is None:
            venue_cohort_read_failed=True
            venues=[]
        venue_name_states = catalog_venue_name_states(venues)
        write_heartbeat(
            cycle, cycle_venues, cycle_records, batch_id,
            status="running", consecutive_failures=consecutive_fails,
            records_attempted=cycle_attempted,
            records_rejected=cycle_rejected,
            source_errors=session_mgr.source_errors,
            venue_exceptions=cycle_venue_exceptions,
            run_status="progress",
        )
        if past_sweep is not None:
            with guard.deferred():
                past_sweep.run_if_due()
        # A release can interrupt a many-hour pass. Never require a full
        # cycle to retire known generated rows. This does not infer cancellations
        # from missing pages or touch real dates, templates or manual records.
        if daemon_mode and not args.dry_run and venues:
            if not deactivate_stale_recurring_projections(generated_only=True):
                log("  [SWEEP] Generated date retirement failed; retry at cycle end")
                WRITE_FAILURES += 1
            else:
                log("  [SWEEP] Processed legacy generated dates before venue reads")
        log(f"\n  Processing {len(venues)} venues in chunks of {CHUNK_SIZE}\n")
        drift = SleepWakeDetector()

        def flush_buffer():
            nonlocal chunk_buf, chunk_oldest_at, cycle_records, cycle_attempted, cycle_rejected
            if not chunk_buf:
                return
            with guard.deferred():
                if not args.dry_run:
                    flush=flush_chunk(chunk_buf,batch_id)
                    cycle_records+=flush["persisted"]
                    cycle_attempted+=flush["attempted"]
                    cycle_rejected+=flush["rejected"]
                else:
                    n=sum(len(vr.get("records",[])) for vr in chunk_buf)
                    log(f"  [DRY RUN] Would upsert {n} records from {len(chunk_buf)} venues")
                chunk_buf=[]
                chunk_oldest_at=None
                if past_sweep is not None:
                    past_sweep.run_if_due()

        try:
            for i,venue in enumerate(venues):
                guard.raise_if_requested()
                name=venue.get("name","Unknown")
                log(f"\n[{i+1}/{len(venues)}] {name} ({venue.get('city','')}, {venue.get('state','')})")
                write_heartbeat(
                    cycle, cycle_venues, cycle_records, batch_id,
                    status="running", consecutive_failures=consecutive_fails,
                    records_attempted=cycle_attempted,
                    records_rejected=cycle_rejected,
                    source_errors=session_mgr.source_errors,
                    venue_exceptions=cycle_venue_exceptions,
                    run_status="progress",
                )

                # Watchdog — flush what we have and shut the browser down before
                # exiting. `os.exit(1)` did not exist (AttributeError), so the tail
                # chunk, the session and the heartbeat were all abandoned.
                if time.time()-watchdog_last>WATCHDOG_S and cycle_records==0 and not args.batch:
                    log("90min watchdog — no data — hard exit")
                    if chunk_buf and not args.dry_run:
                        try:
                            flush_buffer()
                        except Exception as e: log(f"  [WATCHDOG FLUSH ERR] {str(e)[:120]}")
                        chunk_buf=[]
                    try: session_mgr.disconnect()
                    except Exception: pass
                    metrics_failed=False
                    outcome=None
                    if not args.dry_run:
                        if not sb_audit(batch_id, cycle_venues, cycle_records, "watchdog_no_data_exit"):
                            WRITE_FAILURES += 1
                        outcome=classify_persisted_run(
                            attempted=cycle_attempted,persisted=cycle_records,
                            rejected=cycle_rejected,
                            errors=max(1, WRITE_FAILURES + session_mgr.source_errors
                                       + cycle_venue_exceptions),
                            status_reason="watchdog_no_persisted_output")
                        outcome, metrics_failed = persist_scraper_metric(
                            cycle_started_at,outcome,cycle_venues,cycle_venues_with_data)
                    write_heartbeat(cycle,cycle_venues,cycle_records,batch_id,
                                    status="no_data",consecutive_failures=consecutive_fails,
                                    records_attempted=cycle_attempted,
                                    records_rejected=cycle_rejected,
                                    source_errors=session_mgr.source_errors,
                                    venue_exceptions=cycle_venue_exceptions,
                                    run_status=outcome["run_status"] if outcome else None,
                                    status_reason=outcome["status_reason"] if outcome else None,
                                    metrics_insert_failed=metrics_failed)
                    os._exit(1)

                # Sleep/wake detection: wall-clock time the monotonic clock did
                # not count means the machine slept and the browser is suspect.
                if not args.batch:
                    slept = drift.slept()
                    if slept:
                        log(f"  Sleep/wake: the machine slept {int(slept)}s — restarting session")
                        try: session_mgr.disconnect()
                        except Exception: pass
                        time.sleep(2)
                        session_mgr.connect(); session_start=time.time()
                        consecutive_fails=0
                        drift.reset()

                # Proactive session refresh (6h)
                if time.time()-session_start>SESSION_MAX:
                    log("  6h session refresh")
                    try: session_mgr.disconnect()
                    except Exception: pass
                    time.sleep(2)
                    session_mgr.connect(); session_start=time.time()

                # Page recycle every 50 venues
                if i>0 and i%PAGE_RECYCLE==0:
                    log(f"  Page recycle at #{i}")
                    try: session_mgr.disconnect()
                    except Exception: pass
                    time.sleep(2)
                    session_mgr.connect(); session_start=time.time()
                    consecutive_fails=0
                guard.raise_if_requested()

                try:
                    if not session_mgr.ensure_connected():
                        # No browser → every source below would silently return
                        # nothing. Abort the venue loop instead of burning the cycle.
                        log("  Browser session unrecoverable — aborting venue loop")
                        session_unavailable=True
                        break
                    vr=scrape_venue(
                        venue, session_mgr, batch_id, hm_map, cp_map,
                        venue_name_states,
                    )

                    chunk_buf.append(vr)
                    cycle_observed_records += len(vr.get("records") or [])
                    if vr.get("valid_empty") and not vr.get("records"):
                        cycle_valid_empty_venues += 1
                    if vr["found"]:
                        consecutive_fails=0; watchdog_last=time.time()
                        cycle_venues_with_data+=1
                    elif verified_window(vr) or vr.get("valid_empty"):
                        consecutive_fails=0
                    else: consecutive_fails+=1
                except Exception as e:
                    log(f"    VENUE EXCEPTION: {e}")
                    vr = {"name":name,"vid":venue.get("id"),"found":False,"records":[],
                          "venue_exception":True,
                          "scrape_status":venue.get("scrape_status"),
                          "last_success_at":venue.get("schedule_last_scraped_at")}
                    chunk_buf.append(vr)
                    # Do not stamp schedule_last_scraped_at on an exception. That
                    # timestamp is successful persisted output, not an attempt log.
                    cycle_venue_exceptions+=1
                    consecutive_fails+=1
                if venue_read_failed(vr):
                    cycle_venues_failed+=1
                if chunk_oldest_at is None:
                    chunk_oldest_at=time.time()

                cycle_venues+=1
                write_heartbeat(
                    cycle, cycle_venues, cycle_records, batch_id,
                    status="running", consecutive_failures=consecutive_fails,
                    records_attempted=cycle_attempted,
                    records_rejected=cycle_rejected,
                    source_errors=session_mgr.source_errors,
                    venue_exceptions=cycle_venue_exceptions,
                    run_status="progress",
                )

                # A scoped check can be followed by a slow unrelated venue.
                # Persist it before more network work, with the same writer guards.
                if flush_after_read(vr, len(chunk_buf), chunk_oldest_at, time.time()):
                    flush_buffer()
                    write_heartbeat(cycle,cycle_venues,cycle_records,batch_id,
                                    status="running",consecutive_failures=consecutive_fails,
                                    records_attempted=cycle_attempted,
                                    records_rejected=cycle_rejected,
                                    source_errors=session_mgr.source_errors,
                                    venue_exceptions=cycle_venue_exceptions,
                                    run_status="progress")

                # Circuit breaker
                if consecutive_fails>=CIRCUIT_MAX:
                    log(f"  Circuit breaker ({consecutive_fails} fails) — restarting session")
                    try: session_mgr.disconnect()
                    except Exception: pass
                    time.sleep(4)
                    session_mgr.connect(); session_start=time.time()
                    consecutive_fails=0
                    drift.reset()

                time.sleep(VENUE_RATE_S)
        except ShutdownRequested:
            stopped_by_signal=True
            log(f"\n  Stop signal received at venue {cycle_venues + 1}/{len(venues)} — "
                f"saving the {len(chunk_buf)} finished venue(s) not yet saved")

        # Flush remaining (tail chunk, or the finished venues before a stop)
        flush_buffer()

        # Disconnect the cycle's browser session BEFORE launching post-cycle
        # enrichment so two StealthySession/Playwright browsers never run
        # concurrently (prevents OOM and browser profile lock contention).
        try: session_mgr.disconnect()
        except Exception: pass

        # Run a bounded post-cycle PokerAtlas detail-page enrichment pass so
        # starting_stack, level_duration_minutes, late_registration, and
        # structure_sheet_url populate automatically without manual --enrich runs.
        if not stopped_by_signal and daemon_mode and not getattr(args, "dry_run", False) and not getattr(args, "venue_id", None):
            try:
                log("  Starting automatic post-cycle tournament detail enrichment pass...")
                run_enrichment_pass(dry_run=False)
            except Exception as enrich_err:
                log(f"  [ENRICH WARN] post-cycle enrichment skipped: {enrich_err}")

        if stopped_by_signal:
            write_heartbeat(cycle,cycle_venues,cycle_records,batch_id,
                            status="stopped",consecutive_failures=0,
                            records_attempted=cycle_attempted,
                            records_rejected=cycle_rejected,
                            source_errors=session_mgr.source_errors,
                            venue_exceptions=cycle_venue_exceptions,
                            run_status="progress",
                            status_reason="stopped_by_signal_after_saving_finished_venues",
                            failure_causes=session_mgr.failure_causes,
                            probe_outcomes=session_mgr.probe_outcomes)
            log(f"STOPPED — {cycle_venues} venues read, {cycle_records} records upserted; "
                "the next start resumes with the stalest venues")
            sys.exit(0)

        # Nightly sweep — retire rows whose event_date has already passed, and
        # legacy recurring rows lacking a source read within a week.
        if (not args.dry_run and cycle_records > 0 and daemon_mode):
            if past_sweep is not None:
                past_sweep.run_if_due(force=True)
            if not deactivate_stale_recurring_projections():
                log("  [SWEEP] Could not verify retirement of legacy schedule rows")
                WRITE_FAILURES += 1

        # A cycle that walked a real venue set and produced nothing is a FAILURE,
        # not a quiet success. Same for any batch the DB refused.
        # A cycle that loaded NO venues is a failure, not a quiet success. On
        # 2026-08-13 an expired service-role key made sb_get() return 401, so
        # load_venues() yielded 0 rows; every guard below keyed off cycle_venues
        # being LARGE, so the cycle reported [running] with no alert -- the exact
        # silent-failure shape this alerting exists to catch.
        no_venues_loaded = (cycle_venues == 0 and not args.dry_run)
        metrics_failed = False
        own_causes, world_causes = split_failure_causes(session_mgr.failure_causes)
        if args.dry_run:
            outcome = classify_dry_run_cycle(
                records_observed=cycle_observed_records,
                venues_processed=cycle_venues,
                valid_empty_venues=cycle_valid_empty_venues,
                source_errors=session_mgr.source_errors,
                venue_exceptions=cycle_venue_exceptions,
                session_unavailable=session_unavailable,
            )
            cycle_failed = outcome["run_status"] in (RUN_FAILED, RUN_PARTIAL)
            cycle_status = "dry_run_failed" if cycle_failed else "dry_run_ok"
        else:
            if not sb_audit(batch_id,cycle_venues,cycle_records,
                            f"Cycle={cycle},Batch={args.batch or 'all'},"
                            f"Sources=pokeratlas+bravo+website,"
                            f"PDFs={'yes' if PDF_OK else 'no'},write_failures={WRITE_FAILURES}"):
                WRITE_FAILURES += 1

            outcome = classify_tournament_cycle(
                attempted=cycle_attempted,
                persisted=cycle_records,
                rejected=cycle_rejected,
                write_failures=WRITE_FAILURES,
                venue_exceptions=cycle_venue_exceptions,
                failure_causes=session_mgr.failure_causes,
                venues_processed=cycle_venues,
                venues_failed=cycle_venues_failed,
                valid_empty_venues=cycle_valid_empty_venues,
                session_unavailable=session_unavailable,
                cohort_read_failed=venue_cohort_read_failed,
                no_venues_loaded=no_venues_loaded,
            )
            cycle_failed = outcome["run_status"] in (RUN_FAILED, RUN_PARTIAL)
            if session_unavailable:
                cycle_status = "connect_failed"
            elif venue_cohort_read_failed:
                cycle_status = "cohort_read_failed"
            elif no_venues_loaded:
                cycle_status = "no_venues_loaded"
            elif outcome["run_status"] == RUN_FAILED:
                cycle_status = "no_data"
            elif outcome["run_status"] == RUN_PARTIAL:
                cycle_status = "degraded"
            else:
                cycle_status = "ok"

            outcome, metrics_failed = persist_scraper_metric(
                cycle_started_at,outcome,cycle_venues,cycle_venues_with_data)
            cycle_failed = outcome["run_status"] in (RUN_FAILED, RUN_PARTIAL)
            if metrics_failed and cycle_status == "ok":
                cycle_status = "degraded"

        write_heartbeat(cycle,cycle_venues,cycle_records,batch_id,
                        status=cycle_status,
                        consecutive_failures=1 if cycle_failed else 0,
                        records_attempted=cycle_attempted,
                        records_rejected=cycle_rejected,
                        source_errors=session_mgr.source_errors,
                        venue_exceptions=cycle_venue_exceptions,
                        run_status=outcome["run_status"] if outcome else None,
                        status_reason=outcome["status_reason"] if outcome else None,
                        metrics_insert_failed=metrics_failed,
                        failure_causes=session_mgr.failure_causes,
                        probe_outcomes=session_mgr.probe_outcomes)

        own_total = sum(own_causes.values()) + cycle_venue_exceptions
        world_total = sum(world_causes.values())
        log(f"\n{'='*70}")
        log(f"CYCLE {cycle} DONE — {cycle_venues} venues processed, "
            f"{cycle_records} records upserted, {WRITE_FAILURES} write failures, "
            f"{own_total} faults of ours, {cycle_venues_failed} venues with a failed read, "
            f"{world_total} third-party source errors (reported, not failures) "
            f"[{cycle_status}]")
        log(f"  Our fault causes: {format_cause_counts(own_causes, limit=40) or 'none'}")
        log(f"  Third-party source error causes: {format_cause_counts(world_causes, limit=40) or 'none'}")
        log(f"  Negative probe answers (not errors): "
            f"{format_cause_counts(session_mgr.probe_outcomes, limit=40) or 'none'}")

        # Escalate: a silent zero-write cycle is exactly how the ~8-week outage
        # hid. Page on every failed cycle and shout louder as the streak grows.
        if cycle_failed and not args.dry_run:
            _ALERT_STREAK += 1
            alert_sent = alert_push(
                f"Tournament daemon cycle {cycle} FAILED ({cycle_status}) — "
                f"{cycle_venues} venues, {cycle_records} rows upserted, "
                f"{WRITE_FAILURES} write failures, "
                f"{own_total} faults of ours, "
                f"{cycle_venues_failed} venues with a failed read. "
                f"Reason: {str(outcome.get('status_reason') or '')[:300]}. "
                f"Consecutive failed cycles: {_ALERT_STREAK}.")
            if alert_sent:
                log(f"  [ALERT] failed cycle delivered to ntfy/{ALERT_TOPIC} (streak {_ALERT_STREAK})")
        elif not args.dry_run:
            if _ALERT_STREAK:
                log(f"  [ALERT] recovered after {_ALERT_STREAK} failed cycle(s)")
            _ALERT_STREAK = 0

        if args.batch:
            log("Batch mode — exiting."); sys.exit(1 if cycle_failed else 0)

        if args.missing or args.venue_ids:
            log("Missing/targeted mode — single pass done, exiting.")
            sys.exit(1 if cycle_failed else 0)

        next_start = cycle_started_wall + CYCLE_SLEEP
        wait = seconds_until_next_cycle(cycle_started_wall, time.time())
        log(f"Next cycle starts {CYCLE_SLEEP//3600}h after this one started, at "
            f"{datetime.fromtimestamp(next_start, timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} "
            f"(sleeping {wait/3600:.1f}h)\n{'='*70}\n")
        sleep_until(next_start,
                    between=past_sweep.run_if_due if past_sweep is not None else None)


if __name__ == "__main__":
    from supervised_runtime import watch_supervisor
    watch_supervisor()
    main()
