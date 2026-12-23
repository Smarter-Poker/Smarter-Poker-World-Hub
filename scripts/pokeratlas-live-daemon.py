#!/usr/bin/env python3
"""
PokerAtlas Live Games — Autonomous Scraper Daemon v3.2
=====================================================
Uses Scrapling + Camoufox StealthySession for Cloudflare bypass.

Scrapes game catalog data from PokerAtlas region pages:
- Venue name, game name, buy-in range, run schedule
- This data COMPLEMENTS Bravo's real-time table counts

Architecture mirrors bravo-live-daemon.py with source='pokeratlas'.

CRITICAL: Requires Python <=3.13. greenlet 3.x has a known infinite
CPU spin bug on Python 3.14+ (check_switch_allowed loop). The venv
MUST be built with python3.13.
"""

import hashlib
import html as html_lib
import fcntl
import os
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import logging
import re
import signal
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import uuid
import subprocess
import threading
from typing import Dict, List, NamedTuple, Optional
from pathlib import Path
from scraper_data_truth import (
    NON_PRODUCTION_POKERATLAS_VENUE_SLUGS,
    NON_US_POKERATLAS_REGION_SLUGS,
    NON_US_POKERATLAS_VENUE_SLUGS,
    OBSERVATION_CATALOG,
    QUALITY_CATALOG,
    RUN_FAILED,
    RUN_MAINTENANCE,
    RUN_PARTIAL,
    RUN_PROGRESS,
    RUN_SUCCESS,
    RUN_VALID_EMPTY,
    US_POKERATLAS_REGION_SLUGS,
    classify_persisted_run,
    is_explicit_pokeratlas_cash_catalog_empty,
    is_observed_bravo_row,
    is_noise_venue_label,
    is_verified_us_location,
    normalize_venue_label,
    pokeratlas_slug_from_url,
    stable_live_row_id,
)

# ── PYTHON RUNTIME COMPATIBILITY GUARD ──
# greenlet 3.x has a known infinite CPU spin bug on Python 3.14+.
# The process will appear to run (PID alive, 80%+ CPU) but produce
# zero output, zero logs, zero data — a silent catastrophic failure.
if sys.version_info >= (3, 14):
    print(
        f'FATAL: Python {sys.version_info.major}.{sys.version_info.minor} detected. '
        f'greenlet has a known CPU spin bug on Python >=3.14. '
        f'Rebuild venv with Python 3.13: '
        f'/opt/homebrew/bin/python3.13 -m venv /Users/smarter.poker/.local/share/smarter-poker-venv'
    )
    sys.exit(1)
from dotenv import load_dotenv

import os as _bh_os, sys as _bh_sys
_bh_sys.path.insert(0, _bh_os.path.dirname(_bh_os.path.abspath(__file__)))
# Browser self-heal — launchd runs this daemon directly, so shell-level healing
# in the launchers never fires. See scripts/browser_heal.py for the 2026-07-26
# incident where a missing chromium revision kept this daemon down for days.
try:
    import browser_heal as _browser_heal
except Exception:  # pragma: no cover - heal is best-effort
    _browser_heal = None


# Resolve the absolute path to the project root and load ALL env files.
# CRITICAL: Load in REVERSE priority order (lowest first) so that higher-priority
# files override lower-priority ones via override=True. This mirrors Next.js env
# resolution: .env < .env.prod < .env.production.local < .env.local
# DO NOT use break — all files must be loaded so missing keys are filled by others.
project_root = Path(__file__).resolve().parent.parent
_env_priority = ['.env', '.env.prod', '.env.production', '.env.production.local', '.env.local']
for env_file in _env_priority:
    env_path = project_root / env_file
    if env_path.exists():
        load_dotenv(dotenv_path=env_path, override=True)
        print(f"Loaded environment from {env_file}")

# ============================================================
# CONFIG
# ============================================================
BASE_DIR = Path(__file__).resolve().parent.parent
def _resolve_supabase_url(default_url):
    """Return a TRUSTWORTHY Supabase URL.

    NEXT_PUBLIC_SUPABASE_URL is read from .env.local, and that file is edited by
    many hands. On 2026-08-01 a second definition -- NEXT_PUBLIC_SUPABASE_URL=
    https://dummy.supabase.co -- was appended below the real one. Dotenv keeps
    the LAST value, so every launchd daemon that read the variable started
    resolving dummy.supabase.co, which does not exist: urllib raised
    "[Errno 8] nodename nor servname provided, or not known", the dedup-index
    load failed, and the daemon's own safety guard then skipped the write
    entirely. venue_live_history and game_live_history took ZERO rows for 11
    days while the scrape itself reported 11/11 regions and 147 venues -- a
    silent outage that starved the cash-games simulator of training data.

    A hostname is not a secret and there is exactly one correct value here, so
    an obviously-wrong override is rejected rather than obeyed.
    """
    raw = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or '').strip().strip('"').strip("'")
    if not raw:
        return default_url
    host = raw.split('//')[-1].split('/')[0].lower()
    if (not host.endswith('.supabase.co')) or host.startswith('dummy') or 'example' in host:
        try:
            log.error(
                'ERROR_SUPABASE: refusing NEXT_PUBLIC_SUPABASE_URL=%r (host %r looks like a '
                'placeholder) - falling back to %s. Fix the duplicate/dummy entry in .env.local.',
                raw, host, default_url)
        except Exception:
            print('FATAL-ish: refusing placeholder NEXT_PUBLIC_SUPABASE_URL=%r; using %s'
                  % (raw, default_url), flush=True)
        return default_url
    return raw


SUPABASE_URL = _resolve_supabase_url('https://kuklfnapbkmacvwxktbh.supabase.co')
_SUPABASE_KEY_ENV = (
    'SUPABASE_KEY' if os.environ.get('SUPABASE_KEY')
    else 'SUPABASE_SERVICE_ROLE_KEY'
)
SUPABASE_KEY = os.environ.get(_SUPABASE_KEY_ENV)

# ── STARTUP CREDENTIAL VALIDATION ──
if not SUPABASE_KEY:
    print(
        'FATAL: SUPABASE_SERVICE_ROLE_KEY not set. Cannot write data.\n'
        'Searched env files (in priority order): ' + ', '.join(_env_priority) + '\n'
        'Found files: ' + ', '.join(str(project_root / f) for f in _env_priority if (project_root / f).exists())
    )
    sys.exit(1)
print(f'Supabase credential present via {_SUPABASE_KEY_ENV}')

# Timing
SCRAPE_INTERVAL = 900  # 15 minutes (offset 7min from Bravo via launchd start)
RATE_LIMIT_DELAY = 1.0  # seconds between region page fetches
MAX_RETRIES = 3
CIRCUIT_BREAKER_THRESHOLD = 5  # Abort cycle + reconnect if this many consecutive regions fail

# A venue that has no cash-games page at all. Across a 710-venue sweep this is
# the single most common response, and it is NOT a failure - it is a definitive
# answer that happens to be "nothing here".
#
# It needs its own sentinel because the cycle used to compare against the
# literal string '404' that NO fetch tier has ever returned (fetch_page returns
# HTML, None or 'REDIRECT'). So every genuine 404 fell through to the `html is
# None` branch, was logged as an error, and incremented
# consecutive_region_failures - five such venues in a row tripped the circuit
# breaker and killed the cycle. It also meant each one paid for a Tier-2
# Playwright launch and a Tier-3 urllib attempt before being counted as a
# failure, which is most of why a cold sweep could not finish inside its
# 15-minute interval.
NO_CASH_PAGE = 'NO_CASH_PAGE'


class RoomIdentityQuarantine(NamedTuple):
    """Source-owned proof that the requested room resolved to another room."""

    expected_slug: str
    expected_name: str
    reason: str
    final_url: str


# A final redirect or canonical URL is controlled by PokerAtlas and is stable
# evidence that the response is not the requested room. Page-title/body
# mismatches are deliberately excluded: a challenge/interstitial can cause
# those transiently, so they must remain retryable transport/parser failures.
SOURCE_OWNED_ROOM_IDENTITY_REASONS = frozenset({
    'final_room_path_mismatch',
    'canonical_room_path_mismatch',
})
ROOM_IDENTITY_QUARANTINE_CONTRACT_VERSION = 1
ROOM_IDENTITY_QUARANTINE_TTL_SECONDS = 7 * 86400

# If more than this fraction of the venues we actually RETRIEVED parse to zero
# games, that is a parser break, not the entire country closing at once - so
# their slugs must not be written into the 7-day no-cash cache. See the commit
# for the outage this prevents.
# How long ONE cycle may spend sweeping before it saves its place and returns.
# The 710-venue sweep cannot finish in a single 15-minute interval - measured
# 2026-08-29 against the live daemon, ~4s per venue means ~47 minutes - so it
# is walked ACROSS cycles from a persisted cursor instead. Comfortably inside
# SCRAPE_INTERVAL so a cycle still ends before the next one is due.
SWEEP_SLICE_BUDGET_MINUTES = 9
NO_CASH_CACHE_CONTRACT_VERSION = 2
SWEEP_STATE_CONTRACT_VERSION = 2
SESSION_REFRESH_MINUTES = 60   # Proactive session refresh (was 90 — too long)
WATCHDOG_MAX_STALE_MINUTES = 30  # Exit process if no successful save in this many minutes (launchd restarts)
WATCHDOG_WARMUP_MINUTES = 5    # Grace period after boot before watchdog can kill (prevents boot-loop deaths)
SLOW_CYCLE_THRESHOLD_MINUTES = 20  # Force reconnect if cycle is running >20min and <50% regions done
CONNECT_TIMEOUT_SECONDS = 60   # Hard kill if connect() hangs longer than this (was 90)
FETCH_TIMEOUT_SECONDS = 240  # One page, including a Cloudflare retry, or the process restarts
MAX_CONSECUTIVE_CONNECT_FAILURES = 10  # After this many, force full venv reimport + session reset

# Directories
LOG_DIR = BASE_DIR / 'data' / 'pokeratlas-logs'
EVIDENCE_DIR = BASE_DIR / 'data' / 'scrape-evidence'
HEARTBEAT_FILE = LOG_DIR / 'heartbeat.json'
DAEMON_LOCK_FILE = LOG_DIR / 'daemon.lock'
# AN EXIT NAMES ITS CAUSE (2026-11-23, production alert 255584). This daemon
# used to exit 0 on two unrelated paths: another process already held the
# writer lock, or a shutdown signal reached it from somewhere other than its
# supervisor. scripts/local_scraper_runtime.py could only report both as
# daemon_exited_0, so the 2026-10-09 and 2026-10-17 faults could never be
# attributed from the store. Each path now has its own exit status, which the
# runner maps to a named failure code. scripts/local_scraper_runtime.py keeps a
# mirror of this value (it is copied alone and imports nothing from here);
# scripts/test_local_scraper_runtime.py fails CI if the two differ.
EXIT_WRITER_LOCK_HELD = 75  # EX_TEMPFAIL
_stop_signal = None

# ============================================================
# LOGGING
# ============================================================
LOG_DIR.mkdir(parents=True, exist_ok=True)
EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)


def _atomic_json_write(path, payload):
    """Durably replace one local checkpoint without exposing partial JSON."""
    path = Path(path)
    tmp = path.with_name(f'.{path.name}.{os.getpid()}.tmp')
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(tmp, 'w') as handle:
            json.dump(payload, handle, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
        directory_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
        return True
    except Exception as exc:
        log.error(f'Atomic checkpoint write FAILED for {path}: {exc}')
        try:
            tmp.unlink(missing_ok=True)
        except Exception:
            pass
        return False


# What the last roster read refused, for the cycle record. Written by
# load_pa_venues: one {'slug', 'venue_id', 'reason'} per listed slug that a
# data-truth rule keeps out of the sweep (a numeric or malformed slug, a slug
# on the non-US or non-production lists, a room with no usable name). Until
# 2026-12-05 the roster was the checked-in slug map and a listed slug it
# lacked was dropped without a count; the directory is now the roster.
ROSTER_EXCLUSIONS = {'refused': []}


def roster_exclusion_reason(quarantined_slugs, refused=0):
    """``cause:n`` pairs for listed slugs this cycle did not collect.

    A listed room held in the room identity quarantine is skipped for seven
    days on a healthy cycle. On 2026-12-02 two listed rooms were quarantined
    (``ccg-poker-burr-ridge``, ``windy-city-poker-mokena``); every cycle after
    the first reported ``success`` and ``all_attempted_rows_persisted``, and
    the count stayed in one WARNING line of ``runtime.log`` for three days.
    The standing count now travels in ``status_reason`` with every cycle
    record (``scraper_metrics``, the heartbeat, the evidence file), which the
    scraper health page shows. It never changes ``run_status``: a redirect
    is PokerAtlas's doing, and the fix is a ``pnm_`` slug migration.
    """
    pairs = []
    quarantined = len(set(quarantined_slugs or ()))
    if quarantined:
        pairs.append(f'listed_slugs_in_identity_quarantine:{quarantined}')
    refused = len(refused) if isinstance(refused, (list, tuple, set)) else max(0, int(refused or 0))
    if refused:
        pairs.append(f'listed_slugs_refused:{refused}')
    return ';'.join(pairs)


# ── FULL-SWEEP COVERAGE (2026-12-05) ────────────────────────────────────────
# A cycle reads one slice of the roster and reports on that slice. A collector
# that kept re-reading the first slice (a checkpoint that never advanced, a
# roster whose fingerprint changed every cycle, a room pinning the cursor)
# reported `success` with saved rows every time while the rest of the country
# went unread. The sweep checkpoint now also carries what each slug of the
# sweep in flight answered and a summary of the last sweep that reached the
# end of the roster; every cycle record states that summary, its age, and
# `overdue` once the age passes FULL_SWEEP_OVERDUE_HOURS. A healthy sweep of
# ~520 slugs takes five or six 25-minute cycles.
FULL_SWEEP_OVERDUE_HOURS = 6
SWEEP_OUTCOME_READ = 'read'                    # page fetched, cash games parsed
SWEEP_OUTCOME_CATALOG_EMPTY = 'catalog_empty'  # page says it has no cash-game info
SWEEP_OUTCOME_NO_PAGE = 'no_cash_page'         # 404/410, now or within 7 days
SWEEP_OUTCOME_QUARANTINED = 'quarantined'      # PokerAtlas answered with another room
RESOLVED_SWEEP_OUTCOMES = frozenset({
    SWEEP_OUTCOME_READ, SWEEP_OUTCOME_CATALOG_EMPTY, SWEEP_OUTCOME_NO_PAGE,
})


def _room_key(venue_id, slug):
    """One listed room, whichever of its slugs is being read."""
    return f'venue:{venue_id}' if venue_id not in (None, '') else f'slug:{slug}'


def _load_sweep_coverage(sweep_state, now):
    """The coverage record kept beside the sweep cursor, repaired to shape.

    It is carried across a new sweep, a changed roster and an invalid cursor:
    those reset the cursor, not the memory of the last full sweep.
    """
    raw = sweep_state.get('coverage') if isinstance(sweep_state, dict) else None
    raw = raw if isinstance(raw, dict) else {}
    coverage = {
        'tracking_since': now.isoformat(),
        'last_completed_sweep': None,
        'in_flight': {'sweep_batch_id': None, 'outcomes': {}},
        'pinned': None,
    }
    try:
        datetime.fromisoformat(str(raw['tracking_since']).replace('Z', '+00:00'))
        coverage['tracking_since'] = str(raw['tracking_since'])
    except (KeyError, ValueError, TypeError):
        pass
    last = raw.get('last_completed_sweep')
    if isinstance(last, dict):
        try:
            datetime.fromisoformat(str(last['completed_at']).replace('Z', '+00:00'))
            coverage['last_completed_sweep'] = last
        except (KeyError, ValueError, TypeError):
            pass
    in_flight = raw.get('in_flight')
    if isinstance(in_flight, dict) and isinstance(in_flight.get('outcomes'), dict):
        coverage['in_flight'] = {
            'sweep_batch_id': in_flight.get('sweep_batch_id'),
            'outcomes': {
                str(slug): str(outcome)
                for slug, outcome in in_flight['outcomes'].items()
            },
        }
    pinned = raw.get('pinned')
    if isinstance(pinned, dict) and pinned.get('slug'):
        coverage['pinned'] = {
            'slug': str(pinned['slug']),
            'since': str(pinned.get('since') or now.isoformat()),
            'cycles': max(1, int(pinned.get('cycles') or 1)),
        }
    return coverage


def _unresolved_rooms(venues, refused, unresolved_slugs):
    """Listed rooms none of whose slugs can be read, as {room_key: cause}.

    A room that carries two slugs is resolved when either is; a room is
    unresolved only when every slug it carries is in ``unresolved_slugs``
    ({slug: cause}) or was refused by the roster.
    """
    rooms = {}
    for venue in venues:
        slug = venue['slug']
        rooms.setdefault(_room_key(venue.get('venue_id'), slug), []).append(
            unresolved_slugs.get(slug)
        )
    for item in refused or ():
        rooms.setdefault(
            _room_key(item.get('venue_id'), item.get('slug')), []
        ).append('refused')
    return {
        key: causes[0] for key, causes in rooms.items() if all(causes)
    }, len(rooms)


def _summarize_completed_sweep(
        venues, refused, outcomes, batch_id, sweep_started_at, completed_at):
    """What a sweep that reached the end of the roster actually covered."""
    unresolved_slugs = {}
    for venue in venues:
        outcome = outcomes.get(venue['slug'])
        if outcome not in RESOLVED_SWEEP_OUTCOMES:
            unresolved_slugs[venue['slug']] = (
                'quarantined' if outcome == SWEEP_OUTCOME_QUARANTINED
                else 'not_reached'
            )
    unresolved, listed_rooms = _unresolved_rooms(venues, refused, unresolved_slugs)
    by_cause = {}
    for cause in unresolved.values():
        by_cause[cause] = by_cause.get(cause, 0) + 1
    counts = {}
    for venue in venues:
        outcome = outcomes.get(venue['slug'], 'not_reached')
        counts[outcome] = counts.get(outcome, 0) + 1
    return {
        'completed_at': completed_at.isoformat(),
        'sweep_batch_id': str(batch_id),
        'sweep_started_at': str(sweep_started_at),
        'listed_slugs': len(venues) + len(refused or ()),
        'listed_rooms': listed_rooms,
        'rooms_checked': listed_rooms - len(unresolved),
        'rooms_unresolved': len(unresolved),
        'rooms_unresolved_by_cause': dict(sorted(by_cause.items())),
        'slugs_by_outcome': dict(sorted(counts.items())),
        'slugs_refused': len(refused or ()),
    }


def full_sweep_report(coverage, now):
    """The full-sweep fields of a cycle record, from the coverage record."""
    last = coverage.get('last_completed_sweep') or None
    reference = last['completed_at'] if last else coverage['tracking_since']
    hours = max(0.0, (
        now - datetime.fromisoformat(str(reference).replace('Z', '+00:00'))
    ).total_seconds() / 3600)
    if hours > FULL_SWEEP_OVERDUE_HOURS:
        status = 'overdue'
    elif last:
        status = 'current'
    else:
        status = 'awaiting_first_full_sweep'
    report = {
        'status': status,
        'overdue_after_hours': FULL_SWEEP_OVERDUE_HOURS,
        'hours_since_last_full_sweep': round(hours, 2),
        'measured_from': 'last_completed_sweep' if last else 'tracking_since',
        'last_completed_at': last['completed_at'] if last else None,
        'tracking_since': coverage['tracking_since'],
    }
    if last:
        report.update({
            key: last.get(key) for key in (
                'sweep_batch_id', 'sweep_started_at', 'listed_slugs',
                'listed_rooms', 'rooms_checked', 'rooms_unresolved',
                'rooms_unresolved_by_cause', 'slugs_by_outcome',
            )
        })
    return report


def _venue_map_fingerprint(venues):
    """Bind a numeric sweep cursor to the exact ordered venue registry."""
    identities = [
        {
            'slug': str(venue.get('slug') or ''),
            'name': normalize_venue_label(venue.get('name')),
            'region': _map_region_slug(venue),
        }
        for venue in venues
    ]
    encoded = json.dumps(identities, sort_keys=True, separators=(',', ':')).encode()
    return hashlib.sha256(encoded).hexdigest()


def _record_room_identity_quarantine(
        path, mismatch, requested_url, batch_id, map_fingerprint):
    """Durably record one source-owned room mismatch before advancing.

    A permanent redirect must not wedge the national sweep, but advancing
    without durable evidence would hide why a room was skipped. An unreadable
    or unwritable quarantine therefore fails closed and leaves the cursor on
    the same venue for retry.
    """
    path = Path(path)
    payload = {
        'version': ROOM_IDENTITY_QUARANTINE_CONTRACT_VERSION,
        'rooms': {},
    }
    if path.exists():
        try:
            loaded = json.loads(path.read_text(encoding='utf-8'))
        except Exception as exc:
            log.error(f'Room identity quarantine is unreadable: {exc}')
            return False
        if (
            loaded.get('version') != ROOM_IDENTITY_QUARANTINE_CONTRACT_VERSION
            or not isinstance(loaded.get('rooms'), dict)
        ):
            log.error('Room identity quarantine has an unsupported contract')
            return False
        payload = loaded

    now = datetime.now(timezone.utc).isoformat()
    existing = payload['rooms'].get(mismatch.expected_slug) or {}
    payload['rooms'][mismatch.expected_slug] = {
        'expected_slug': mismatch.expected_slug,
        'expected_name': mismatch.expected_name,
        'requested_url': str(requested_url),
        'final_url': mismatch.final_url,
        'reason': mismatch.reason,
        'first_seen': existing.get('first_seen') or now,
        'last_seen': now,
        'occurrences': int(existing.get('occurrences') or 0) + 1,
        'sweep_batch_id': str(batch_id),
        'map_fingerprint': str(map_fingerprint),
    }
    return _atomic_json_write(path, payload)


def _load_proven_room_identity_tombstones(
        path, venues, map_fingerprint, now=None):
    """Return only fresh, source-owned tombstones bound to this exact map.

    This keeps a previously proven redirect from degrading every national
    sweep, while a renamed registry entry, map change, expired proof, malformed
    origin/path, or body-only mismatch is fetched again and revalidated.
    """
    path = Path(path)
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding='utf-8'))
    except Exception as exc:
        log.error(f'Room identity quarantine is unreadable: {exc}')
        return {}
    if (
        payload.get('version') != ROOM_IDENTITY_QUARANTINE_CONTRACT_VERSION
        or not isinstance(payload.get('rooms'), dict)
    ):
        log.error('Room identity quarantine has an unsupported contract')
        return {}

    now = now or datetime.now(timezone.utc)
    venue_names = {
        str(venue.get('slug') or ''): normalize_venue_label(venue.get('name'))
        for venue in venues
    }
    proven = {}
    for slug, record in payload['rooms'].items():
        if not isinstance(record, dict) or slug not in venue_names:
            continue
        expected_path = f'/poker-room/{slug}/cash-games'
        requested = urllib.parse.urlparse(str(record.get('requested_url') or ''))
        final = urllib.parse.urlparse(str(record.get('final_url') or ''))
        try:
            last_seen = datetime.fromisoformat(
                str(record.get('last_seen') or '').replace('Z', '+00:00')
            )
            if last_seen.tzinfo is None:
                raise ValueError('timezone required')
            age_seconds = (now - last_seen.astimezone(timezone.utc)).total_seconds()
        except (TypeError, ValueError):
            continue
        if not (0 <= age_seconds <= ROOM_IDENTITY_QUARANTINE_TTL_SECONDS):
            continue
        if (
            record.get('expected_slug') != slug
            or normalize_venue_label(record.get('expected_name')) != venue_names[slug]
            or record.get('reason') not in SOURCE_OWNED_ROOM_IDENTITY_REASONS
            or requested.scheme != 'https'
            or requested.netloc.lower() != 'www.pokeratlas.com'
            or requested.path.rstrip('/') != expected_path
            or final.scheme != 'https'
            or final.netloc.lower() != 'www.pokeratlas.com'
            or not re.fullmatch(r'/poker-room/[^/]+/cash-games', final.path.rstrip('/'))
            or final.path.rstrip('/') == expected_path
        ):
            continue
        proven[slug] = record
    return proven

LOG_FORMATTER = logging.Formatter(
    '[%(asctime)s] %(levelname)s: %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S',
)
logging.basicConfig(
    level=logging.INFO,
    format='[%(asctime)s] %(levelname)s: %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S',
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(LOG_DIR / f'daemon_{datetime.now().strftime("%Y%m%d")}.log'),
    ]
)
log = logging.getLogger('pokeratlas-daemon')

# A PAGE WITHOUT A CHALLENGE IS THE NORMAL CASE, NOT AN ERROR (2026-12-05).
# The session is opened with solve_cloudflare=True, so Scrapling looks for a
# challenge on every page and logs `ERROR: No Cloudflare challenge found.`
# each time there is none (scrapling/engines/_browsers/_stealth.py,
# _cloudflare_solver; 0.4.7 has no setting for it). Scrapling also attaches its
# own StreamHandler while leaving propagate=True, which printed every Fetched
# line twice in runtime.log. Clearing Scrapling's duplicate handler while
# keeping propagation routes every non-suppressed record once through root.
class _NoChallengeIsNotAnError(logging.Filter):
    EXPECTED = 'No Cloudflare challenge found.'

    def filter(self, record):
        return not (record.levelno == logging.ERROR and record.getMessage() == self.EXPECTED)


_SCRAPLING_NO_CHALLENGE_FILTER = _NoChallengeIsNotAnError()


def _configure_scrapling_logger():
    scrapling_logger = logging.getLogger('scrapling')
    if _SCRAPLING_NO_CHALLENGE_FILTER not in scrapling_logger.filters:
        scrapling_logger.addFilter(_SCRAPLING_NO_CHALLENGE_FILTER)
    scrapling_logger.handlers.clear()
    scrapling_logger.propagate = True


_configure_scrapling_logger()


def _loaded_release_revision(path=None):
    """The release this file was loaded from: releases/<full sha>/scripts/."""
    name = Path(path or __file__).resolve().parent.parent.name
    return name if re.fullmatch('[0-9a-f]{40}', name) else None


LOADED_RELEASE_REVISION = _loaded_release_revision()


def _runtime_identity():
    """The release, supervisor and run this process is, for every record it
    writes. `runner.py check` compares the heartbeat's copy with the installed
    release, and a cycle record keeps the code that produced it."""
    return {
        'runtime_run_id': os.environ.get('SMARTER_RUNTIME_RUN_ID') or None,
        'release_revision': LOADED_RELEASE_REVISION,
        'supervisor_sha256': os.environ.get('SMARTER_RUNTIME_SUPERVISOR_SHA256') or None,
    }

# ============================================================
# ERROR CODES
# ============================================================
ERROR_CF_BLOCKED = 'ERROR_CF_BLOCKED'
ERROR_SESSION_DEAD = 'ERROR_SESSION_DEAD'
ERROR_SUPABASE = 'ERROR_SUPABASE'
# Raised when the fetch tiers are healthy but the PARSER is returning nothing -
# the failure mode that must never be cached, only shouted about.
ERROR_PARSE = 'ERROR_PARSE'

# ============================================================
# SUPABASE HELPERS
# ============================================================
SB_HEADERS = {
    'apikey': SUPABASE_KEY,
    'Authorization': f'Bearer {SUPABASE_KEY}',
    'Content-Type': 'application/json',
    'Prefer': 'return=minimal',
}

def sb_upsert(table, data, batch_size=100):
    """Idempotently UPSERT and return deterministic IDs PostgREST confirms."""
    batch_size = max(1, int(batch_size or 100))
    confirmed_ids = set()
    for i in range(0, len(data), batch_size):
        chunk = data[i:i + batch_size]
        body = json.dumps(chunk).encode()
        expected_ids = {int(row['id']) for row in chunk}
        success = False
        for attempt in range(3):
            req = urllib.request.Request(
                f'{SUPABASE_URL}/rest/v1/{table}',
                data=body, method='POST',
                headers={**SB_HEADERS, 'Prefer': 'resolution=merge-duplicates,return=representation'}
            )
            try:
                with urllib.request.urlopen(req, timeout=30) as response:
                    returned = json.loads(response.read() or b'[]')
                returned_ids = {
                    int(row['id']) for row in returned
                    if isinstance(row, dict) and row.get('id') is not None
                } if isinstance(returned, list) else set()
                unexpected_ids = returned_ids - expected_ids
                if not unexpected_ids:
                    confirmed_ids.update(returned_ids)
                if returned_ids == expected_ids:
                    success = True
                    break

                detail = (
                    f'{len(returned_ids & expected_ids)}/{len(expected_ids)} '
                    f'deterministic IDs confirmed; {len(unexpected_ids)} unexpected'
                )
                if attempt < 2:
                    log.warning(
                        f'  Batch {i//batch_size + 1}: retry {attempt + 1} '
                        f'(persistence mismatch: {detail})'
                    )
                    time.sleep(2 ** attempt)
                else:
                    log.error(
                        f'{ERROR_SUPABASE}: Batch {i//batch_size + 1} FAILED after '
                        f'3 retries (persistence mismatch: {detail})'
                    )
            except urllib.error.HTTPError as e:
                try:
                    detail = e.read().decode('utf-8', 'replace')[:500]
                except Exception:
                    detail = str(e)
                if e.code not in (408, 429) and e.code < 500:
                    log.error(
                        f'{ERROR_SUPABASE}: Batch {i//batch_size + 1} permanently rejected '
                        f'(HTTP {e.code}): {detail}')
                    break
                if attempt < 2:
                    log.warning(f'  Batch {i//batch_size + 1}: retry {attempt + 1} (HTTP {e.code})')
                    time.sleep(2 ** attempt)
                else:
                    log.error(f'{ERROR_SUPABASE}: Batch {i//batch_size + 1} FAILED after 3 retries: {detail}')
            except Exception as e:
                if attempt < 2:
                    log.warning(f'  Batch {i//batch_size + 1}: retry {attempt + 1} ({e})')
                    time.sleep(2 ** attempt)
                else:
                    log.error(f'{ERROR_SUPABASE}: Batch {i//batch_size + 1} FAILED after 3 retries: {e}')
        if not success:
            continue
    total_saved = len(confirmed_ids)
    log.info(f'  Upserted {total_saved}/{len(data)} records in {(len(data) + batch_size - 1) // batch_size} batches')
    return total_saved

def sb_delete(table, query):
    """DELETE from Supabase REST API."""
    req = urllib.request.Request(
        f'{SUPABASE_URL}/rest/v1/{table}?{query}',
        method='DELETE', headers=SB_HEADERS
    )
    try:
        urllib.request.urlopen(req, timeout=15)
        return True
    except Exception as e:
        log.error(f'{ERROR_SUPABASE}: DELETE {table}?{query} FAILED: {e}')
        return False


def sb_has_rows(table, query):
    """Return True/False from a bounded verification query, or None on error."""
    req = urllib.request.Request(
        f'{SUPABASE_URL}/rest/v1/{table}?{query}&select=id&limit=1',
        headers=SB_HEADERS,
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            rows = json.loads(response.read() or b'[]')
        return bool(rows) if isinstance(rows, list) else None
    except Exception as exc:
        log.error(f'{ERROR_SUPABASE}: verification GET {table}?{query} FAILED: {exc}')
        return None

# ============================================================
# POKERATLAS REGION REGISTRY
# ============================================================
# PokerAtlas organizes data by region (city/state).
# URL pattern: /poker-cash-games/{region-slug}

# VALIDATED regions that actually return unique data (not 301 → Las Vegas)
# These 11 regions are the ONLY ones that contain unique games data.
# All other slugs redirect to Las Vegas and waste cycle time.
# Major markets (LA, South FL, CT, MI, PA, etc.) 301→LV — verified 2026-04-06.
# Those venues are covered by the orphan venue system or Bravo direct scraping.
PA_VALIDATED_REGIONS = [
    'las-vegas-nevada',
    'texas',
    'montana',
    'portland-oregon',
    'biloxi-mississippi',
    'iowa',
    'atlantic-city-new-jersey',
    'wisconsin',
    'laughlin-nevada',
    'virginia',
    'georgia',
]

def _map_region_slug(venue):
    source = str(venue.get('discovered_from') or '').split('?', 1)[0].rstrip('/')
    return source.rsplit('/', 1)[-1].lower()


# THE DIRECTORY DECIDES WHICH ROOMS ARE COLLECTED (2026-12-01). This used to
# read data/all-venues.json, a checked-in catalog last regenerated 2026-11-11,
# and the map below admitted every US PokerAtlas room whether or not the
# directory listed it. A room the directory retired (Roundtree, closed; its
# PokerAtlas page still up) kept getting fresh live-game rows on
# /api/poker/live-tables. The listed rooms now come from the database view
# public.pnm_listed_room_pokeratlas_slugs, whose WHERE clause is the site's
# listed-room rule (src/lib/poker-near-me/listedRooms.mjs). A room that is not
# listed is not collected, and the end-of-sweep cleanup removes its old rows.
LISTED_ROOM_SLUG_VIEW = 'pnm_listed_room_pokeratlas_slugs'
# A complete read returns several hundred listed rooms; fewer means a
# truncated or failed read, which must not shrink the collected set.
MIN_LISTED_DIRECTORY_SLUGS = 300


def _listed_directory_pokeratlas_slugs():
    """``{slug: venue_id}`` for every PokerAtlas slug of a listed room, or None.

    None means the read failed or looked truncated; the caller then collects
    nothing this cycle rather than collect rooms the directory has retired.
    """
    rooms, offset, page = {}, 0, 1000
    while True:
        req = urllib.request.Request(
            f'{SUPABASE_URL}/rest/v1/{LISTED_ROOM_SLUG_VIEW}'
            f'?select=venue_id,slug&order=slug.asc,venue_id.asc'
            f'&limit={page}&offset={offset}',
            headers=SB_HEADERS,
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                rows = json.loads(response.read() or b'[]')
        except Exception as exc:
            log.error(f'{ERROR_SUPABASE}: listed directory read failed: {exc}')
            return None
        if not isinstance(rows, list):
            log.error(f'{ERROR_SUPABASE}: listed directory read returned no row array')
            return None
        for row in rows:
            slug = str((row or {}).get('slug') or '').strip().lower()
            if slug:
                rooms.setdefault(slug, (row or {}).get('venue_id'))
        if len(rows) < page:
            break
        offset += page
    if len(rooms) < MIN_LISTED_DIRECTORY_SLUGS:
        log.error(
            f'Listed directory read returned {len(rooms)} PokerAtlas rooms '
            f'(minimum {MIN_LISTED_DIRECTORY_SLUGS}); refusing a truncated directory'
        )
        return None
    return rooms


def _listed_directory_room_names(venue_ids):
    """``{venue_id: name}`` as the directory names these rooms, or None.

    Asked only for the listed rooms the slug map has no label for. None means
    the read failed; the caller collects nothing rather than publish rows under
    a name it made up.
    """
    ids = sorted({str(venue_id) for venue_id in venue_ids if venue_id not in (None, '')})
    if any(not re.fullmatch(r'[0-9]+', venue_id) for venue_id in ids):
        log.error(f'{ERROR_SUPABASE}: listed directory returned a non-numeric venue id')
        return None
    names = {}
    for start in range(0, len(ids), 150):
        chunk = ids[start:start + 150]
        req = urllib.request.Request(
            f'{SUPABASE_URL}/rest/v1/poker_venues'
            f'?select=id,name&id=in.({",".join(chunk)})&limit={len(chunk)}',
            headers=SB_HEADERS,
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                rows = json.loads(response.read() or b'[]')
        except Exception as exc:
            log.error(f'{ERROR_SUPABASE}: listed room name read failed: {exc}')
            return None
        if not isinstance(rows, list):
            log.error(f'{ERROR_SUPABASE}: listed room name read returned no row array')
            return None
        for row in rows:
            if isinstance(row, dict) and row.get('id') is not None:
                names[str(row['id'])] = normalize_venue_label(row.get('name'))
    return names


def _slug_map_labels():
    """PokerAtlas's own label and discovery region per slug, where the map has
    a clean one. ``{slug: entry}`` in map order; empty when there is no map.

    The map is a discovery crawl of PokerAtlas region pages (2026-08-29). It
    is labels only: it never decides whether a listed room is read. Its entry
    for a room can be an activity-feed caption captured by that crawl
    (``texas-card-house-dallas`` is "brian7677 favorited Texas Card House
    Dallas about a minute ago"); such an entry is no label, and the room is
    then named as the directory names it.
    """
    slug_map_file = BASE_DIR / 'data' / 'pokeratlas-slug-map.json'
    try:
        with open(slug_map_file) as f:
            entries = json.load(f).get('venues', [])
    except Exception as exc:
        log.warning(
            f'  PokerAtlas slug map not usable ({exc}); every listed room is '
            'named as the directory names it'
        )
        return {}
    labels = {}
    for raw in entries if isinstance(entries, list) else []:
        if not isinstance(raw, dict):
            continue
        slug = str(raw.get('slug') or '').strip().lower()
        name = normalize_venue_label(raw.get('name'))
        if not slug or slug in labels or not name or is_noise_venue_label(name):
            continue
        labels[slug] = {**raw, 'slug': slug, 'name': name}
    return labels


def load_pa_venues():
    """Return one entry per PokerAtlas slug of a listed room: the roster.

    THE DIRECTORY IS THE ROSTER (2026-12-05). Until then a listed room was
    read only if its slug also had an entry in ``data/pokeratlas-slug-map.json``,
    a discovery crawl from 2026-08-29 shipped with each release. On 2026-12-05
    the directory listed 520 slugs and the collector read 471: 46 slugs the
    crawl never saw (Binion's, Sahara, The D, Prime Social, Texas Card House
    Austin, ...) and 3 whose map name was an activity-feed caption (Texas Card
    House Dallas, Encore Boston Harbor, Chasers Salem). None was fetched, none
    was recorded as having no page, and nothing counted them before that day.

    A room's page is ``/poker-room/<slug>/cash-games``: the slug is all a
    fetch needs. What the map supplied beyond that was a display name and a
    discovery region. Both are now optional labels (``_slug_map_labels``); a
    listed slug without one is named as the directory names it. Every listed
    slug is therefore fetched and ends each sweep with an answer: rows, an
    explicit no-cash-games page, a 404/410, or an identity quarantine.

    The data-truth refusals stay: a numeric or malformed slug, a slug on the
    non-production or non-US lists, a map region outside the US. Each refused
    slug is named in ROSTER_EXCLUSIONS and counted in every cycle record.

    Order: slugs the map labels, in map order (unchanged from the map-driven
    sweep), then the rest by slug.
    """
    ROSTER_EXCLUSIONS['refused'] = []
    try:
        listed = _listed_directory_pokeratlas_slugs()
        if listed is None:
            return []
        if not isinstance(listed, dict):
            listed = {slug: None for slug in listed}
        labels = _slug_map_labels()
        refused = []
        admitted = []
        for slug in sorted(listed):
            label = labels.get(slug)
            if (
                not re.fullmatch(r'[a-z0-9][a-z0-9-]*', slug)
                or slug.isdigit()
                or slug in NON_PRODUCTION_POKERATLAS_VENUE_SLUGS
            ):
                reason = 'not_a_room_slug'
            elif (
                slug in NON_US_POKERATLAS_VENUE_SLUGS
                or (label and _map_region_slug(label) in NON_US_POKERATLAS_REGION_SLUGS)
            ):
                reason = 'non_us_room'
            else:
                admitted.append(slug)
                continue
            refused.append({'slug': slug, 'venue_id': listed[slug], 'reason': reason})

        unlabelled = [slug for slug in admitted if slug not in labels]
        directory_names = {}
        if unlabelled:
            directory_names = _listed_directory_room_names(
                [listed[slug] for slug in unlabelled]
            )
            if directory_names is None:
                return []
        admitted_slugs = set(admitted)
        roster = [
            {**labels[slug], 'venue_id': listed[slug], 'roster_source': 'slug_map_label'}
            for slug in labels if slug in admitted_slugs
        ]
        for slug in unlabelled:
            name = directory_names.get(str(listed[slug])) or ''
            if not name or is_noise_venue_label(name):
                refused.append({
                    'slug': slug, 'venue_id': listed[slug],
                    'reason': 'no_directory_name',
                })
                continue
            roster.append({
                'slug': slug, 'name': name, 'venue_id': listed[slug],
                'roster_source': 'directory',
            })
        refused.sort(key=lambda item: item['slug'])
        ROSTER_EXCLUSIONS['refused'] = refused
        if refused:
            log.warning(
                f'  Roster: {len(refused)} listed PokerAtlas slug(s) refused and '
                'not collected: '
                + ', '.join(f"{item['slug']} ({item['reason']})" for item in refused[:20])
            )
        from_directory = sum(1 for room in roster if room['roster_source'] == 'directory')
        log.info(
            f'  Roster: {len(roster)} listed slugs to read '
            f'({len(roster) - from_directory} labelled by the slug map, '
            f'{from_directory} named by the directory)'
        )
        return roster
    except Exception as e:
        log.error(f'🚨 Failed to build the roster from the listed directory: {e}')
        return []

# ============================================================
# DATA EXTRACTION
# ============================================================
def extract_games_from_region(
    html,
    region_slug,
    fallback_venue_name=None,
    fallback_venue_slug=None,
    source_url=None,
):
    """Extract cash game CATALOG data from a PokerAtlas region cash-games page.

    Returns data in the SAME structure as Bravo's extract_live_data():
      - live_games: catalog entries for each game a venue spreads
      - waitlist: games with a published players-waiting count
    This ensures both daemons feed identical schemas into venue_live_tables.

    IMPORTANT — PokerAtlas publishes NO live table count on these pages. The
    'Runs:' descriptor is a prose schedule string ('Always', 'Daily',
    'Weekends'), NOT a count of tables currently running. Every game therefore
    carries tables=None (unknown), which is written to the DB as NULL. Only the
    'Players Waiting' figure is an observed real-time value.

    HTML structure (from production analysis):
    <li class="cash-games-list-item cds-item">
      <a href="/poker-cash-game/venue-slug-game-type-stakes">
        <div class="venue">
          <div class="venue-title">
            <h2 class="venue-name">VenueName</h2>
          </div>
        </div>
        <div class="cash-games-item-overview">
          <div class="uber-row title">
            <ul class="inline-list">
              <li class="inline-list-item">1/3 No Limit Holdem</li>
            </ul>
          </div>
          <div class="uber-row details">
            <ul class="inline-list">
              <li class="inline-list-item">
                <span class="label">Buy-in:</span> $100 to $500
              </li>
              <li class="inline-list-item">
                <span class="label">Runs:</span> Always
              </li>
              <li class="inline-list-item">
                <span class="label">Players Waiting:</span> 5
              </li>
            </ul>
          </div>
        </div>
      </a>
    </li>
    """
    body = html.encode('utf-8')
    rhash = hashlib.sha256(body).hexdigest()
    now = datetime.now(timezone.utc).isoformat()

    venues = {}  # venue_name -> { live_games: [...], waitlist: [...] }

    # Split by cash-games-list-item to process each item
    items = re.split(r'<li\s+class="cash-games-list-item\s+cds-item\s*">', html)

    for item in items[1:]:  # Skip first (before the first item)
        # Extract venue name
        venue_match = re.search(
            r'<h2\s+class="venue-name">(.*?)</h2>',
            item, re.DOTALL | re.IGNORECASE
        )
        
        # A per-room request already has a canonical name/slug from discovery.
        # Prefer it over the page's nested CTA markup, where PokerAtlas uses an
        # h2 labelled "View Live Info + Wait List Registration". Region-page
        # discovery calls have no fallback and continue to use the h2.
        venue_name = normalize_venue_label(fallback_venue_name)
        if not venue_name and venue_match:
            venue_name = normalize_venue_label(re.sub(r'<[^>]+>', '', venue_match.group(1)))
            
        if is_noise_venue_label(venue_name):
            continue

        # Extract game name from "uber-row title"
        game_match = re.search(
            r'<div\s+class="uber-row title">\s*<ul[^>]*>\s*<li[^>]*>(.*?)</li>',
            item, re.DOTALL | re.IGNORECASE
        )
        game_name = ''
        if game_match:
            game_name = normalize_venue_label(
                re.sub(r'<[^>]+>', '', game_match.group(1))
            )

        if not game_name:
            continue

        # Extract buy-in
        buyin_match = re.search(
            r'<span\s+class="label">Buy-in:</span>\s*(.*?)(?:</li>|<)',
            item, re.DOTALL | re.IGNORECASE
        )
        buyin = ''
        if buyin_match:
            buyin = normalize_venue_label(re.sub(r'<[^>]+>', '', buyin_match.group(1)))

        # Extract runs schedule
        runs_match = re.search(
            r'<span\s+class="label">Runs:</span>\s*(.*?)(?:</li>|<)',
            item, re.DOTALL | re.IGNORECASE
        )
        runs = ''
        if runs_match:
            runs = normalize_venue_label(re.sub(r'<[^>]+>', '', runs_match.group(1)))

        # Extract players waiting (if present on the page)
        waiting_match = re.search(
            r'<span\s+class="label">(?:Players\s+)?Wait(?:ing|list)?:?</span>\s*(\d+)',
            item, re.DOTALL | re.IGNORECASE
        )
        players_waiting = None
        if waiting_match:
            players_waiting = int(waiting_match.group(1))

        # Group by venue — using Bravo-compatible live_games + waitlist structure
        if venue_name not in venues:
            venues[venue_name] = {
                'venue_name': venue_name,
                'venue_slug': (
                    str(fallback_venue_slug or '').strip().lower()
                    or re.sub(r'[^a-z0-9]+', '-', venue_name.lower()).strip('-')
                ),
                'region_slug': region_slug,
                'source_url': source_url or f'https://www.pokeratlas.com/poker-cash-games/{region_slug}',
                'scrape_timestamp': now,
                'scrape_html_hash': rhash,
                'live_games': [],
                'waitlist': [],
                '_seen_games': set(),  # Dedup guard for overlapping regions
            }

        # DEDUP: Skip if we already have this game for this venue
        game_key = normalize_venue_label(game_name).lower()
        if game_key in venues[venue_name]['_seen_games']:
            continue
        venues[venue_name]['_seen_games'].add(game_key)

        # CATALOG ENTRY: the page tells us the venue spreads this game and on
        # what schedule ('runs'), but NOT how many tables are running right now.
        # tables=None means "unknown" and is persisted as NULL — never guessed.
        venues[venue_name]['live_games'].append({
            'game': game_name,
            'tables': None,
            'buyin': buyin,
            'runs': runs,
        })

        # Players Waiting IS an observed real-time value when present.
        if players_waiting is not None:
            venues[venue_name]['waitlist'].append({
                'game': game_name,
                'players_waiting': players_waiting,
            })

    # Clean up internal state before returning
    result = []
    for v in venues.values():
        del v['_seen_games']
        result.append(v)

    return result, rhash, now


# NOTE: runs_to_tables() was deleted. It converted the prose 'Runs:' schedule
# descriptor into an invented table count ('Always' -> 3, unknown -> 1) which
# was then published as a live count alongside Bravo's genuine real-time data.
# PokerAtlas region pages do not publish live table counts; there is nothing to
# derive one from. Do not reintroduce it.


# ============================================================
# PAYLOAD BUILDER (mirrors Bravo's build_payload_from_results)
# ============================================================
def build_payload_from_results(venue_results, batch_id):
    """Build Supabase payload from extracted venue data.

    Mirrors Bravo's build_payload_from_results() to ensure consistent
    data structure in venue_live_tables across both sources.

    Logic:
      1. For each catalog game, check waitlist for matching game names
         and attach the observed players_waiting count.
      2. Waitlist-only games (not in live_games) get separate records.
      3. Dedup by game name within each venue.

    PROVENANCE NOTES:
      - tables_running is ALWAYS NULL for source='pokeratlas'. These rows are a
        game catalog (game, buy-in range, run schedule), not a live count.
        Consumers must treat NULL as "unknown", never as zero tables.
      - data_quality='catalog_verified' means the source page was verified but
        the row is catalog availability, not a live table-count observation.
        observation_kind='catalog' makes that distinction machine-readable.
      - The source page URL is not written to the row: venue_live_tables has no
        source_url column and this script must not invent one. It is recorded
        in the per-cycle evidence + snapshot JSON instead.
    """
    records_by_identity = {}
    for venue_data in venue_results:
        venue_name = venue_data['venue_name']
        venue_slug = venue_data.get('venue_slug') or re.sub(r'[^a-z0-9]+', '-', venue_name.lower()).strip('-')

        # Build waitlist lookup: game_name_lower -> players_waiting
        waitlist_map = {}
        for w in venue_data.get('waitlist', []):
            key = normalize_venue_label(w['game']).lower()
            waitlist_map[key] = w.get('players_waiting')

        seen_games = set()

        # 1. Catalog games — merge observed waitlist counts.
        #    tables_running is written as NULL: PokerAtlas publishes no live
        #    table count, so any number here would be fabricated.
        for game in venue_data.get('live_games', []):
            canonical_game_name = normalize_venue_label(game['game'])
            game_key = canonical_game_name.lower()
            if game_key in seen_games:
                continue
            seen_games.add(game_key)

            players_waiting = waitlist_map.pop(game_key, None)
            record = {
                'id': stable_live_row_id('pokeratlas', batch_id, f'pa-{venue_slug}', canonical_game_name),
                'venue_name': venue_name,
                'game_name': canonical_game_name,
                'tables_running': None,
                'players_waiting': players_waiting,
                'scrape_timestamp': venue_data['scrape_timestamp'],
                'scrape_html_hash': venue_data['scrape_html_hash'],
                'scrape_batch_id': batch_id,
                'data_quality': QUALITY_CATALOG,
                'observation_kind': OBSERVATION_CATALOG,
                'source': 'pokeratlas',
                'bravo_slug': f'pa-{venue_slug}',
                'buyin_range': game.get('buyin', ''),
                'runs_schedule': game.get('runs', ''),
            }
            records_by_identity[(f'pa-{venue_slug}', game_key)] = record

        # 2. Waitlist-only games (not already matched to a live game)
        for game_key, players_waiting in waitlist_map.items():
            if game_key in seen_games:
                continue
            seen_games.add(game_key)

            # Find the original game name (preserve casing)
            original_name = game_key
            for w in venue_data.get('waitlist', []):
                if normalize_venue_label(w['game']).lower() == game_key:
                    original_name = normalize_venue_label(w['game'])
                    break

            record = {
                'id': stable_live_row_id('pokeratlas', batch_id, f'pa-{venue_slug}', original_name),
                'venue_name': venue_name,
                'game_name': original_name,
                'tables_running': None,
                'players_waiting': players_waiting,
                'scrape_timestamp': venue_data['scrape_timestamp'],
                'scrape_html_hash': venue_data['scrape_html_hash'],
                'scrape_batch_id': batch_id,
                'data_quality': QUALITY_CATALOG,
                'observation_kind': OBSERVATION_CATALOG,
                'source': 'pokeratlas',
                'bravo_slug': f'pa-{venue_slug}',
                'buyin_range': '',
                'runs_schedule': '',
            }
            records_by_identity[(f'pa-{venue_slug}', game_key)] = record

    return list(records_by_identity.values())


# ============================================================
# HEARTBEAT WRITER
# ============================================================
def write_heartbeat(status, extra=None):
    """Write a heartbeat file so external watchdog can detect stale daemons."""
    try:
        hb = {
            'daemon': 'pokeratlas',
            'status': status,
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'pid': os.getpid(),
        }
        hb.update(_runtime_identity())
        if extra:
            hb.update(extra)
        run_id = os.environ.get('SMARTER_RUNTIME_RUN_ID')
        if run_id and status in ('hard_kill', 'watchdog_exit'):
            # A normal heartbeat can race a timer's shutdown. Keep the last
            # terminal observation independently until the runner reads it.
            terminal = {
                'runtime_run_id': run_id, 'daemon': 'pokeratlas', 'status': status,
                'exit_reason': hb.get('exit_reason'),
            }
            if status == 'watchdog_exit':
                # What the watchdog measured when it gave up; the runner puts
                # these in the alert for this run and no other.
                terminal.update({key: hb.get(key) for key in (
                    'stale_minutes', 'uptime_minutes', 'consecutive_failures')})
            _atomic_json_write(HEARTBEAT_FILE.with_name('last-terminal-heartbeat.json'), terminal)
        tmp_hb = f"{HEARTBEAT_FILE}.{os.getpid()}.tmp"
        with open(tmp_hb, 'w') as f:
            json.dump(hb, f, indent=2)
        os.replace(tmp_hb, HEARTBEAT_FILE)
    except Exception as e:
        # The watchdog reads this file — a silent failure here blinds it.
        log.error(f'Heartbeat write FAILED ({HEARTBEAT_FILE}): {e}')


def write_scraper_metric(cycle_start, outcome, venues_scraped, venues_with_data):
    """Persist a confirmed-output metric, with a pre-migration legacy retry."""
    payload = {
        'source': 'pokeratlas',
        'cycle_start': cycle_start.isoformat(),
        'duration_seconds': int((datetime.now(timezone.utc) - cycle_start).total_seconds()),
        'venues_scraped': max(0, int(venues_scraped or 0)),
        'venues_with_data': max(0, int(venues_with_data or 0)),
        **outcome,
    }

    def _post(row):
        req = urllib.request.Request(
            f'{SUPABASE_URL}/rest/v1/scraper_metrics',
            data=json.dumps(row).encode(), method='POST',
            headers={**SB_HEADERS, 'Prefer': 'return=minimal'},
        )
        urllib.request.urlopen(req, timeout=10)

    try:
        _post(payload)
        return True
    except urllib.error.HTTPError as e:
        try:
            detail = e.read().decode('utf-8', 'replace')[:500]
        except Exception:
            detail = str(e)
        if e.code == 400 and any(name in detail for name in (
                'run_status', 'records_attempted', 'records_rejected', 'status_reason')):
            legacy = {k: payload[k] for k in (
                'source', 'cycle_start', 'duration_seconds', 'venues_scraped',
                'venues_with_data', 'errors', 'records_saved')}
            try:
                _post(legacy)
                log.error('  scraper_metrics schema lacks data-truth columns; legacy metric written')
                return False
            except Exception as legacy_err:
                log.error(f'{ERROR_SUPABASE}: scraper_metrics legacy retry FAILED: {legacy_err}')
                return False
        log.error(f'{ERROR_SUPABASE}: scraper_metrics insert FAILED: HTTP {e.code}: {detail}')
        return False
    except Exception as e:
        log.error(f'{ERROR_SUPABASE}: scraper_metrics insert FAILED: {e}')
        return False


# ============================================================
# FALLBACK FETCHERS
# ============================================================
def _is_las_vegas_region_redirect(requested_url, expected_slug, html, final_url=''):
    """Detect PokerAtlas's region fallback without rejecting Vegas room pages.

    PokerAtlas redirects several unsupported ``/poker-cash-games/<region>``
    routes to its Las Vegas directory. Room pages legitimately include Las
    Vegas in their title, so the historical title-only check must never run for
    ``/poker-room/<room>/cash-games`` requests.
    """
    requested_path = urllib.parse.urlparse(str(requested_url or '')).path.rstrip('/')
    if not requested_path.startswith('/poker-cash-games/'):
        return False
    if expected_slug == 'las-vegas-nevada':
        return False

    final_path = urllib.parse.urlparse(str(final_url or '')).path.rstrip('/')
    if final_path == '/poker-cash-games/las-vegas-nevada':
        return True

    title_match = re.search(r'<title>(.*?)</title>', html or '', re.IGNORECASE | re.DOTALL)
    return bool(title_match and 'las vegas' in title_match.group(1).strip().lower())


def _pokeratlas_room_response_identity(requested_url, expected_slug,
                                        expected_name, html, final_url):
    """Prove that a room response belongs to the exact requested room."""
    if not expected_slug:
        return True, 'not_a_room_identity_probe'
    expected_slug = str(expected_slug).strip().lower()
    requested_path = urllib.parse.urlparse(str(requested_url or '')).path.rstrip('/')
    expected_path = f'/poker-room/{expected_slug}/cash-games'
    if requested_path != expected_path:
        return False, 'requested_room_path_mismatch'
    final_path = urllib.parse.urlparse(str(final_url or '')).path.rstrip('/')
    if final_path != expected_path:
        return False, 'final_room_path_mismatch'

    page = str(html or '')
    canonical_urls = []
    for tag in re.findall(r'<(?:link|meta)\b[^>]*>', page, re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r'([:\w-]+)\s*=\s*([\'\"])(.*?)\2', tag, re.I | re.DOTALL,
            )
        }
        rel = attrs.get('rel', '').lower()
        prop = attrs.get('property', '').lower()
        if 'canonical' in rel and attrs.get('href'):
            canonical_urls.append(attrs['href'])
        if prop == 'og:url' and attrs.get('content'):
            canonical_urls.append(attrs['content'])
    canonical_names_this_page = False
    for canonical in canonical_urls:
        path = urllib.parse.urlparse(
            urllib.parse.urljoin(requested_url, canonical)
        ).path.rstrip('/')
        if path not in (expected_path, f'/poker-room/{expected_slug}'):
            return False, 'canonical_room_path_mismatch'
        canonical_names_this_page = canonical_names_this_page or path == expected_path
    if canonical_names_this_page:
        # PokerAtlas's own statement of which page this is, as source-owned as
        # the redirect evidence the quarantine trusts. A challenge or error
        # page carries no canonical link for a room's cash-games path. Before
        # this, a real page was accepted only if its title or h1 repeated
        # three quarters of the words we hold for the room, and PokerAtlas
        # shortens: /poker-room/offsuit-poker-lounge-houston is titled
        # "Offsuit Houston, TX Cash Game Information" under the h1 "Offsuit
        # Poker Lounge" (fetched 2026-12-05). That room would have failed the
        # wording test on every cycle and held the sweep cursor for good.
        return True, 'canonical_room_path_matched'

    candidates = []
    for tag_name in ('title', 'h1'):
        candidates.extend(
            re.sub(r'<[^>]+>', ' ', match.group(1))
            for match in re.finditer(
                rf'<{tag_name}[^>]*>(.*?)</{tag_name}>', page,
                re.I | re.DOTALL,
            )
        )
    for match in re.finditer(
        r'<h2[^>]*class=[\'\"][^\'\"]*venue-name[^\'\"]*[\'\"][^>]*>(.*?)</h2>',
        page, re.I | re.DOTALL,
    ):
        candidates.append(re.sub(r'<[^>]+>', ' ', match.group(1)))
    for tag in re.findall(r'<meta\b[^>]*>', page, re.I):
        attrs = {
            key.lower(): value
            for key, _quote, value in re.findall(
                r'([:\w-]+)\s*=\s*([\'\"])(.*?)\2', tag, re.I | re.DOTALL,
            )
        }
        if attrs.get('property', '').lower() in ('og:title', 'twitter:title'):
            candidates.append(attrs.get('content', ''))

    # No canonical link: fall back to the page's wording. Two witnesses for
    # "this page is the requested room": the name we hold for it and the
    # words of its PokerAtlas slug. Either is enough. The name
    # used to be the only one, with the slug as a stand-in when it was blank;
    # that was safe while every name was PokerAtlas's own (the slug map). A
    # room read straight from the directory carries the directory's name,
    # which need not be PokerAtlas's wording ("Revo Casino Lebanon" at
    # /poker-room/lebanon-poker-room), and a body-only mismatch pins the
    # sweep cursor on that room for good. The slug is PokerAtlas's own.
    def _identity_tokens(text):
        return {
            token for token in re.sub(r'[^a-z0-9 ]', ' ', str(text or '').lower()).split()
            if len(token) >= 3 and token not in {
                'the', 'and', 'casino', 'poker', 'room', 'hotel', 'resort', 'club',
            }
        }

    witnesses = [
        tokens for tokens in (
            _identity_tokens(expected_name),
            _identity_tokens(expected_slug.replace('-', ' ')),
        ) if tokens
    ]
    for candidate in candidates:
        label = normalize_venue_label(candidate).lower()
        # "Binion's" is `binions` in a slug and `binion s` once punctuation
        # becomes a space; read the page's wording both ways.
        candidate_tokens = set(re.sub(r'[^a-z0-9 ]', ' ', label).split()) | set(
            re.sub(r'[^a-z0-9 ]', ' ', re.sub(r"['\u2019`]", '', label)).split()
        )
        for expected_tokens in witnesses:
            required = 1 if len(expected_tokens) == 1 else max(
                2, (len(expected_tokens) * 3 + 3) // 4,
            )
            if len(expected_tokens & candidate_tokens) >= required:
                return True, 'matched'
    return False, 'page_room_identity_mismatch'


@contextmanager
def _operation_deadline(seconds, reason, exit_reason):
    """Own one deadline until completion; an already-dispatched timer cannot outlive it.

    Timer.cancel() only prevents callbacks that have not started. Under host
    starvation a dispatched callback can resume after the operation returned.
    Completion and expiry therefore claim the same lock-protected state before
    either can retire the operation or kill its process.
    """
    state_lock = threading.Lock()
    active = True

    def expire():
        nonlocal active
        with state_lock:
            if not active:
                return
            active = False
        _hard_kill_on_hang(reason, exit_reason)

    deadline = threading.Timer(seconds, expire)
    deadline.daemon = True
    deadline.start()
    try:
        yield
    finally:
        with state_lock:
            active = False
        deadline.cancel()


def fallback_fetch_playwright(url, expected_slug=None, expected_name=None):
    """Tier 2 has the same whole-operation bound as the persistent browser."""
    with _operation_deadline(
        FETCH_TIMEOUT_SECONDS,
        f'fallback_fetch_playwright() hung for >{FETCH_TIMEOUT_SECONDS}s on {url}',
        'fetch_timeout',
    ):
        return _fallback_fetch_playwright_unguarded(url, expected_slug, expected_name)


def _fallback_fetch_playwright_unguarded(url, expected_slug=None, expected_name=None):
    """Tier 2 fallback: Use Scrapling's PlayWrightFetcher."""
    try:
        from scrapling.fetchers import PlayWrightFetcher
        fetcher = PlayWrightFetcher(headless=True)
        resp = fetcher.fetch(url)
        if resp and resp.status in (404, 410):
            return NO_CASH_PAGE
        if resp and resp.status == 200:
            html = resp.html_content or ''
            if not html:
                html = resp.body.decode('utf-8', errors='ignore') if resp.body else ''
            if html:
                final_url = str(getattr(resp, 'url', '') or '')
                if _is_las_vegas_region_redirect(
                        url, expected_slug, html, final_url):
                    return 'REDIRECT'
                identity_ok, identity_reason = _pokeratlas_room_response_identity(
                    url, expected_slug, expected_name, html, final_url,
                )
                if not identity_ok:
                    log.warning(f'  Tier-2 room identity reject: {identity_reason}')
                    if identity_reason in SOURCE_OWNED_ROOM_IDENTITY_REASONS:
                        return RoomIdentityQuarantine(
                            str(expected_slug or ''),
                            str(expected_name or ''),
                            identity_reason,
                            final_url,
                        )
                    return None
                if 'cash-games-list-item' in html:
                    log.info(f'  \U0001f504 TIER-2 (PlayWrightFetcher) success')
                    return html
    except Exception as e:
        log.debug(f'  Tier-2 failed: {e}')
    return None


def fallback_fetch_urllib(url, expected_slug=None, expected_name=None):
    """Bound the complete transfer, including a slow response body."""
    with _operation_deadline(
        FETCH_TIMEOUT_SECONDS,
        f'fallback_fetch_urllib() hung for >{FETCH_TIMEOUT_SECONDS}s on {url}',
        'fetch_timeout',
    ):
        return _fallback_fetch_urllib_unguarded(url, expected_slug, expected_name)


def _fallback_fetch_urllib_unguarded(url, expected_slug=None, expected_name=None):
    """Tier 3 fallback: Use raw urllib (works when CF isn't blocking)."""
    try:
        req = urllib.request.Request(url, headers={
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
        })
        resp = urllib.request.urlopen(req, timeout=15)
        html = resp.read().decode('utf-8', errors='ignore')
        final_url = str(resp.geturl() or '')
        if _is_las_vegas_region_redirect(url, expected_slug, html, final_url):
            return 'REDIRECT'
        identity_ok, identity_reason = _pokeratlas_room_response_identity(
            url, expected_slug, expected_name, html, final_url,
        )
        if not identity_ok:
            log.warning(f'  Tier-3 room identity reject: {identity_reason}')
            if identity_reason in SOURCE_OWNED_ROOM_IDENTITY_REASONS:
                return RoomIdentityQuarantine(
                    str(expected_slug or ''),
                    str(expected_name or ''),
                    identity_reason,
                    final_url,
                )
            return None
        if 'cash-games-list-item' in html:
            log.info(f'  \U0001f504 TIER-3 (urllib) success')
            return html
    except urllib.error.HTTPError as e:
        if e.code in (404, 410):
            return NO_CASH_PAGE
        log.debug(f'  Tier-3 failed: HTTP {e.code}')
    except Exception as e:
        log.debug(f'  Tier-3 failed: {e}')
    return None


# ============================================================
# PERSISTENT SESSION MANAGER (Scrapling StealthySession)
# ============================================================
class PokerAtlasSessionManager:
    """Manages a persistent Scrapling StealthySession.

    Multi-tier fallback strategy:
      Tier 1: StealthySession.fetch() (primary — full CF bypass)
      Tier 2: PlayWrightFetcher (no CF solve, but fast reconnect)
      Tier 3: Raw urllib (fastest, only works when CF isn't blocking)
    """

    def __init__(self):
        self.session = None
        self.total_cycles = 0
        self.consecutive_failures = 0
        # Cycles that completed but published nothing. NOT reset by cycle
        # completion — drives the retry backoff so a parser break backs off
        # instead of hammering PokerAtlas every few seconds.
        self.empty_cycle_streak = 0
        self.consecutive_fetch_failures = 0
        self.last_connect_time = None
        self._session_dead = False
        self.tier2_failures = 0

    def connect(self):
        """Establish a new StealthySession.
        
        Protected by CONNECT_TIMEOUT_SECONDS hard-kill timer to prevent
        zombie states when StealthySession.start() hangs.
        Includes network pre-check to avoid wasting browser startup when offline.
        """
        # Self-heal a missing Playwright browser before launching a session.
        # Cheap when present (a path probe); downloads only when genuinely absent.
        if _browser_heal is not None:
            _browser_heal.ensure_browser(log=log.warning)

        # Arm before teardown/network/startup: a dead outgoing context used to
        # hang in disconnect() before connect's timer even existed.
        with _operation_deadline(
            CONNECT_TIMEOUT_SECONDS,
            f'connect() hung for >{CONNECT_TIMEOUT_SECONDS}s',
            'connect_timeout',
        ):
            return self._connect_unguarded()

    def _connect_unguarded(self):
        from scrapling.fetchers import StealthySession
        _configure_scrapling_logger()

        self.disconnect()
        _kill_zombie_browsers()

        # Network pre-check — don't waste time on browser if network is down
        if not _network_available():
            log.warning('  ⚠️  Network unavailable — skipping browser launch')
            return False

        log.info('🔌 Establishing new StealthySession...')

        # CRITICAL: Clear asyncio event loop reference before starting Playwright.
        # Playwright Sync API requires NO running event loop in the current thread.
        # threading.Timer callbacks and prior Scrapling calls can leave a dangling
        # loop that triggers "Playwright Sync API inside asyncio loop" errors.
        #
        # Uses new-style asyncio API compatible with Python 3.12+ (no deprecation).
        try:
            import asyncio
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                asyncio.set_event_loop_policy(asyncio.DefaultEventLoopPolicy())
                asyncio.set_event_loop(None)
            else:
                log.error('  Cannot start sync Playwright inside a running event loop')
                return False
        except Exception as e:
            log.debug(f'  Event loop cleanup: {e}')

        try:
            self.session = StealthySession(headless=True, solve_cloudflare=True)
            self.session.start()
            self.last_connect_time = datetime.now(timezone.utc)
            self._session_dead = False
            self.consecutive_fetch_failures = 0
            self.tier2_failures = 0
            log.info('  ✅ Session ready')
            return True
        except Exception as e:
            log.error(f'  {ERROR_SESSION_DEAD}: {e}')
            # Only print full traceback for unexpected errors (not browser launch failures)
            if 'browser' not in str(e).lower() and 'timeout' not in str(e).lower():
                traceback.print_exc()
            self.disconnect()
            return False

    def fetch_page(self, url, expected_slug=None, expected_name=None):
        """Fetch one page on the persistent session, under a hard deadline.

        THE FETCH CANNOT HANG THE DAEMON (2026-10-17). On 2026-10-15 at 22:34
        UTC a cycle began on a session whose Playwright driver had already
        closed ("Connection closed while reading from the driver"). The fetch
        never returned: the process sat at 99% CPU for 46 hours, ignored its
        stop signal, held the writer lock, and PokerAtlas published nothing.
        The stale-data watchdog in main() only runs BETWEEN cycles, so it
        never fired. A fetch now arms the same hard-kill timer connect() has
        always had; the supervisor restarts the process cleanly.
        """
        with _operation_deadline(
            FETCH_TIMEOUT_SECONDS,
            f'fetch_page() hung for >{FETCH_TIMEOUT_SECONDS}s on {url}',
            'fetch_timeout',
        ):
            return self._fetch_page_unguarded(url, expected_slug, expected_name)

    def _fetch_page_unguarded(self, url, expected_slug=None, expected_name=None):
        """Fetch a page using the persistent session.

        Returns HTML string or None on failure.
        Detects 301 redirects that silently return Las Vegas data.
        Auto-reconnects when browser context dies (crash recovery).
        """
        try:
            resp = self.session.fetch(url, google_search=False)

            if resp.status in (404, 410):
                # Definitive: this venue has no cash-games page. Returned as a
                # sentinel rather than None so fetch_with_fallback stops here
                # instead of spending a Playwright launch and a urllib attempt
                # discovering the same thing twice more.
                return NO_CASH_PAGE

            if resp.status != 200:
                log.warning(f'  ❌ HTTP {resp.status} for {url}')
                return None

            # Get HTML content from Scrapling response
            html = resp.html_content or ''
            if not html:
                html = resp.body.decode('utf-8', errors='ignore') if resp.body else ''

            if not html:
                log.warning(f'  ❌ Empty response for {url}')
                return None

            # Check for CF challenge
            if 'Just a moment' in html or 'Performing security verification' in html:
                log.warning(f'  ⚠️  {ERROR_CF_BLOCKED}: CF challenge on {url}')
                if self.connect():
                    resp = self.session.fetch(url, google_search=True)
                    html = resp.html_content or ''
                    if not html:
                        html = resp.body.decode('utf-8', errors='ignore') if resp.body else ''
                    if 'Just a moment' in html:
                        return None
                else:
                    return None

            # Only REGION directory requests use the Las Vegas fallback
            # heuristic. A real Las Vegas room page naturally names the city
            # in its title and must remain parseable.
            if _is_las_vegas_region_redirect(
                    url, expected_slug, html, getattr(resp, 'url', '')):
                return 'REDIRECT'

            identity_ok, identity_reason = _pokeratlas_room_response_identity(
                url, expected_slug, expected_name, html,
                str(getattr(resp, 'url', '') or ''),
            )
            if not identity_ok:
                log.warning(f'  Tier-1 room identity reject: {identity_reason}')
                if identity_reason in SOURCE_OWNED_ROOM_IDENTITY_REASONS:
                    return RoomIdentityQuarantine(
                        str(expected_slug or ''),
                        str(expected_name or ''),
                        identity_reason,
                        str(getattr(resp, 'url', '') or ''),
                    )
                return None

            # Success — reset failure counter
            self.consecutive_fetch_failures = 0
            return html

        except Exception as e:
            err_msg = str(e)
            self.consecutive_fetch_failures += 1

            # CRASH RECOVERY: Detect dead browser context OR persistent timeouts
            # "Connection closed while reading from the driver" is the same
            # death in different words, and it was the one that wedged the
            # next cycle (2026-10-15): the session was never marked dead.
            if (
                'has been closed' in err_msg
                or 'Target page' in err_msg
                or 'Connection closed' in err_msg
                or 'driver' in err_msg.lower()
            ):
                log.warning(f'  🔴 Browser context dead — marking for reconnection')
                self._session_dead = True
            elif ('Timeout' in err_msg or 'timed out' in err_msg.lower()) and self.consecutive_fetch_failures >= CIRCUIT_BREAKER_THRESHOLD:
                log.warning(f'  🔴 {self.consecutive_fetch_failures} consecutive fetch timeouts — browser is zombie, marking dead')
                self._session_dead = True

            log.warning(f'  ❌ Fetch error: {e}')
            return None

    def fetch_with_fallback(self, url, expected_slug=None, expected_name=None):
        """Fetch a page with multi-tier fallback.
        
        Tier 0: Pre-flight reconnect if session is dead
        Tier 1: Primary StealthySession
        Tier 2: PlayWrightFetcher
        Tier 3: Raw urllib
        """
        # === TIER 0: Pre-flight reconnect if session is dead ===
        if self._session_dead or not self.session:
            log.info('  🔄 Session dead — attempting reconnect before fetch')
            if not self.connect():
                # Fall through to Tier 2/3 without a live session
                pass

        # === TIER 1 ===
        if self.session and not self._session_dead:
            result = self.fetch_page(
                url, expected_slug=expected_slug, expected_name=expected_name,
            )
            if result is not None:
                return result

            # A persistent browser can close between the pre-flight check and
            # this fetch. Recover the exact venue in this call: the caller
            # deliberately pins its durable sweep cursor when all tiers fail,
            # so deferring reconnection until the next venue would instead
            # turn one recoverable browser lifecycle event into a partial run.
            # This retry is intentionally bounded to one reconnect and one
            # same-URL fetch; a second failure falls through to the existing
            # independent tiers and ultimately preserves the fail-closed cursor.
            if self._session_dead:
                log.info('  Browser context died during fetch - reconnecting once for the same venue')
                if self.connect():
                    result = self.fetch_page(
                        url, expected_slug=expected_slug,
                        expected_name=expected_name,
                    )
                    if result is not None:
                        return result

        # === TIER 2: PlayWrightFetcher ===
        if self.tier2_failures < 5:
            result = fallback_fetch_playwright(
                url, expected_slug=expected_slug, expected_name=expected_name,
            )
            if result is not None:
                return result
            self.tier2_failures += 1

        # === TIER 3: Raw urllib ===
        result = fallback_fetch_urllib(
            url, expected_slug=expected_slug, expected_name=expected_name,
        )
        if result is not None:
            return result

        return None

    def ensure_connected(self):
        """Ensure the session is alive. Auto-reconnects on dead browser."""
        if not self.session or self._session_dead:
            log.info('🔄 Session dead or missing, reconnecting...')
            return self.connect()

        # If we've had 3+ consecutive fetch failures, force reconnect
        if self.consecutive_fetch_failures >= 3:
            log.warning(f'🔄 {self.consecutive_fetch_failures} consecutive fetch failures — forcing reconnect')
            return self.connect()

        # PROACTIVE SESSION REFRESH
        if self.last_connect_time:
            age_minutes = (datetime.now(timezone.utc) - self.last_connect_time).total_seconds() / 60
            if age_minutes >= SESSION_REFRESH_MINUTES:
                log.info(f'🔄 Proactive session refresh (age: {age_minutes:.0f}min >= {SESSION_REFRESH_MINUTES}min)')
                return self.connect()

        return True

    def disconnect(self):
        """Bound teardown too, including teardown outside a reconnect."""
        if self.session is None:
            self._session_dead = False
            return
        with _operation_deadline(
            CONNECT_TIMEOUT_SECONDS,
            f'disconnect() hung for >{CONNECT_TIMEOUT_SECONDS}s',
            'disconnect_timeout',
        ):
            self._disconnect_unguarded()

    def _disconnect_unguarded(self):
        """Release every resource owned by this session, including a dead context.

        Scrapling closes context, browser and Playwright sequentially. A dead
        context can raise before Playwright.stop(), leaving its sync greenlet's
        event loop active. A partially started session can also skip close()
        entirely. Neither case may strand the next same-venue reconnect.
        """
        session = self.session
        try:
            if session:
                session.close()
        except Exception as exc:
            log.warning(f'  Session close interrupted: {exc}')
        finally:
            # Successful Scrapling teardown clears these attributes. For an
            # interrupted/partial teardown, finish each remaining owned resource
            # once. Do not alter an unrelated asyncio loop or mask stale data.
            for name, method in (('context', 'close'), ('browser', 'close'), ('playwright', 'stop')):
                resource = getattr(session, name, None)
                if resource is not None:
                    try:
                        getattr(resource, method)()
                    except Exception as exc:
                        log.warning(f'  Session {name} cleanup failed: {exc}')
                    finally:
                        setattr(session, name, None)
            self.session = None
            self._session_dead = False


# ============================================================
# CLEANUP: EVIDENCE FILES (keep last 7 days)
# ============================================================
def cleanup_evidence_files():
    """Delete evidence JSON files older than 7 days."""
    try:
        cutoff = time.time() - (7 * 86400)
        count = 0
        for f in EVIDENCE_DIR.glob('*.json'):
            if f.stat().st_mtime < cutoff:
                f.unlink()
                count += 1
        if count:
            log.info(f'  \U0001f9f9 Cleaned up {count} evidence files (>7 days old)')
    except Exception as e:
        log.debug(f'  Evidence cleanup error: {e}')


# ============================================================
# CLEANUP: LOG FILES (keep last 14 days)
# ============================================================
def cleanup_log_files():
    """Delete daemon log files older than 14 days. Truncate launchd stderr/stdout if >5MB."""
    try:
        cutoff = time.time() - (14 * 86400)
        count = 0
        for f in LOG_DIR.glob('daemon_*.log'):
            if f.stat().st_mtime < cutoff:
                f.unlink()
                count += 1
        # Truncate launchd stderr/stdout logs if over 5MB
        for logname in ['launchd-stderr.log', 'launchd-stdout.log']:
            lf = LOG_DIR / logname
            if lf.exists() and lf.stat().st_size > 5 * 1024 * 1024:
                try:
                    lines = lf.read_text().splitlines()[-1000:]
                    lf.write_text('\n'.join(lines) + '\n')
                    count += 1
                except Exception:
                    pass
        if count:
            log.info(f'  \U0001f9f9 Cleaned up {count} log files (>14 days old / truncated)')
    except Exception as e:
        log.debug(f'  Log cleanup error: {e}')


# ============================================================
# HISTORICAL SNAPSHOT: Save per-cycle venue summary for trending
# ============================================================
def save_history_snapshot(batch_id, all_venues, snapshot_time=None):
    """Insert a summary row per venue into venue_live_history for trending.

    Returns True on success, False on failure. Failures are logged at ERROR —
    this table feeds /api/poker/peak-activity and /api/poker/game-trends, so a
    silent loss here quietly empties those surfaces.

    total_tables is NULL for PokerAtlas: the source has no live table count.
    """
    try:
        now = snapshot_time or datetime.now(timezone.utc).isoformat()
        rows_by_id = {}
        for vdata in all_venues:
            explicit_waiting = [
                w.get('players_waiting') for w in vdata.get('waitlist', [])
                if w.get('players_waiting') is not None
            ]
            total_waiting = sum(explicit_waiting) if explicit_waiting else None
            venue_slug = vdata.get('venue_slug') or re.sub(r'[^a-z0-9]+', '-', vdata['venue_name'].lower()).strip('-')
            row_id = stable_live_row_id(
                'pokeratlas-venue-history', batch_id, f'pa-{venue_slug}', 'summary'
            )
            rows_by_id[row_id] = {
                'id': row_id,
                'bravo_slug': f'pa-{venue_slug}',
                'venue_name': vdata['venue_name'],
                'total_tables': None,
                'total_waiting': total_waiting,
                'game_count': len(vdata['live_games']),
                'source': 'pokeratlas',
                'observation_kind': OBSERVATION_CATALOG,
                'snapshot_time': now,
                'batch_id': batch_id,
            }
        rows = list(rows_by_id.values())
        if not rows:
            return True
        if sb_upsert('venue_live_history', rows) == len(rows):
            log.info(f'  \U0001f4ca Saved {len(rows)} history snapshots')
            return True
        log.error(
            f'{ERROR_SUPABASE}: venue_live_history upsert FAILED '
            f'({len(rows)} rows not fully confirmed)'
        )
        return False
    except Exception as e:
        log.error(f'History snapshot error (rows lost): {e}')
        return False


# ============================================================
# GAME-LEVEL HISTORICAL SNAPSHOT: Per-game rows for heatmaps/predictions
# ============================================================
def save_game_history_snapshot(batch_id, all_venues, snapshot_time=None):
    """Insert per-game rows into game_live_history for game-type heatmaps.
    
    This is ADDITIVE — writes to a separate table (game_live_history)
    and never touches venue_live_history.
    Uses same live_games + waitlist structure as Bravo.

    Returns True on success, False on failure (logged at ERROR — this table
    feeds the heatmap/prediction endpoints).

    tables is NULL for PokerAtlas: the source publishes no live table count.
    waiting is taken from the venue's waitlist map so running games no longer
    record a hardcoded 0.
    """
    try:
        now = snapshot_time or datetime.now(timezone.utc).isoformat()
        rows_by_id = {}
        for vdata in all_venues:
            venue_slug = vdata.get('venue_slug') or re.sub(r'[^a-z0-9]+', '-', vdata['venue_name'].lower()).strip('-')
            # Same waitlist map build as build_payload_from_results()
            waitlist_map = {}
            for w in vdata.get('waitlist', []):
                waitlist_map[normalize_venue_label(w['game']).lower()] = w.get('players_waiting')
            for game in vdata['live_games']:
                canonical_game_name = normalize_venue_label(game['game'])
                game_identity = canonical_game_name.lower()
                row_id = stable_live_row_id(
                    'pokeratlas-game-history', batch_id, f'pa-{venue_slug}', game_identity
                )
                rows_by_id[row_id] = {
                    'id': row_id,
                    'bravo_slug': f'pa-{venue_slug}',
                    'venue_name': vdata['venue_name'],
                    'game_type': canonical_game_name,
                    'stakes': game.get('buyin', ''),
                    'tables': None,
                    'waiting': waitlist_map.get(game_identity),
                    'source': 'pokeratlas',
                    'observation_kind': OBSERVATION_CATALOG,
                    'snapshot_time': now,
                    'batch_id': batch_id,
                }
            # Include waitlist-only games (not already in live_games)
            live_names = {
                normalize_venue_label(g['game']).lower()
                for g in vdata['live_games']
            }
            for w in vdata['waitlist']:
                canonical_game_name = normalize_venue_label(w['game'])
                game_identity = canonical_game_name.lower()
                if game_identity not in live_names:
                    row_id = stable_live_row_id(
                        'pokeratlas-game-history', batch_id, f'pa-{venue_slug}', game_identity
                    )
                    rows_by_id[row_id] = {
                        'id': row_id,
                        'bravo_slug': f'pa-{venue_slug}',
                        'venue_name': vdata['venue_name'],
                        'game_type': canonical_game_name,
                        'stakes': '',
                        'tables': None,
                        'waiting': w['players_waiting'],
                        'source': 'pokeratlas',
                        'observation_kind': OBSERVATION_CATALOG,
                        'snapshot_time': now,
                        'batch_id': batch_id,
                    }
        rows = list(rows_by_id.values())
        if not rows:
            return True
        if sb_upsert('game_live_history', rows) == len(rows):
            log.info(f'  📊 Saved {len(rows)} game history rows')
            return True
        log.error(
            f'{ERROR_SUPABASE}: game_live_history upsert FAILED '
            f'({len(rows)} rows not fully confirmed)'
        )
        return False
    except Exception as e:
        log.error(f'Game history snapshot error (rows lost): {e}')
        return False


# ============================================================
# MAIN SCRAPE CYCLE
# ============================================================
def run_scrape_cycle(mgr):
    """Run one full scrape cycle."""
    cycle_start = datetime.now(timezone.utc)

    # Rotate log file handler if day changed
    _maybe_rotate_log()

    # Run periodic cleanup (lightweight, runs at start of each cycle)
    cleanup_evidence_files()
    cleanup_log_files()

    log.info(f'=== SCRAPE CYCLE #{mgr.total_cycles + 1} ===')

    # The roster: every PokerAtlas slug of a listed room (load_pa_venues).
    map_venues = load_pa_venues()
    log.info(f'Loaded {len(map_venues)} listed slugs from the directory...')

    if not map_venues:
        mgr.consecutive_failures += 1
        log.error('The listed directory gave no roster this cycle; nothing is collected')
        write_heartbeat('no_output', {
            'cycle': mgr.total_cycles + 1,
            'records_saved': 0,
            'records_attempted': 0,
            'run_status': RUN_FAILED,
            'status_reason': 'listed_directory_roster_unavailable',
            'consecutive_failures': mgr.consecutive_failures,
        })
        return {'records_saved': 0, 'healthy_progress': False, 'run_status': RUN_FAILED}

    # Fast source-empty cache for explicit 404/410 or PokerAtlas's own
    # "no cash-game information" state. This is catalog absence only; it must
    # never be interpreted as an observed zero-table result.
    cache_file = BASE_DIR / 'data' / 'pokeratlas-nocash-venues.json'
    identity_quarantine_file = (
        BASE_DIR / 'data' / 'pokeratlas-room-identity-quarantine.json'
    )
    import time
    now_ts = time.time()
    nocash_cache = {}
    if cache_file.exists():
        try:
            with open(cache_file) as f:
                raw_cache = json.load(f)
            cache_version = raw_cache.pop('__contract_version__', None)
            if cache_version == NO_CASH_CACHE_CONTRACT_VERSION:
                nocash_cache = {
                    str(slug): float(timestamp)
                    for slug, timestamp in raw_cache.items()
                    if isinstance(timestamp, (int, float))
                }
            else:
                log.warning(
                    'Invalidating legacy PokerAtlas no-cash cache: it may contain '
                    'real Las Vegas rooms misclassified by the old title heuristic'
                )
        except Exception as exc:
            log.warning(f'Ignoring unreadable PokerAtlas no-cash cache: {exc}')

    # ── RESUME CURSOR ─────────────────────────────────────────────────────
    # A full sweep does not fit in one cycle, so it is walked across cycles.
    # Without this the cycle restarted at venue 0 every 15 minutes, was aborted
    # by the slow-cycle watchdog around venue ~250, and never reached the rest
    # of the estate at all - which also meant the no-cash cache it depends on
    # could never finish warming up. Measured on the live daemon 2026-08-29:
    # the old region sweep published 148 venues in 90 seconds; the venue sweep
    # was 7.5 minutes in and still inside California.
    sweep_file = BASE_DIR / 'data' / 'pokeratlas-sweep-state.json'
    map_fingerprint = _venue_map_fingerprint(map_venues)
    proven_identity_tombstones = _load_proven_room_identity_tombstones(
        identity_quarantine_file,
        map_venues,
        map_fingerprint,
        now=cycle_start,
    )
    if proven_identity_tombstones:
        log.warning(
            f'  Room identity quarantine: {len(proven_identity_tombstones)} '
            'fresh source-owned tombstone(s) excluded from this exact map'
        )
    sweep_state = {}
    if sweep_file.exists():
        try:
            with open(sweep_file) as f:
                sweep_state = json.load(f)
        except Exception as exc:
            log.warning(f'Ignoring unreadable PokerAtlas sweep state: {exc}')
            sweep_state = {}

    state_valid = (
        sweep_state.get('version') == SWEEP_STATE_CONTRACT_VERSION
        and sweep_state.get('map_fingerprint') == map_fingerprint
        and sweep_state.get('phase') in ('scan', 'cleanup')
        and all(
            type(sweep_state.get(field)) is bool
            for field in (
                'had_fresh_contract_page',
                'had_explicit_no_page',
                'had_catalog_data',
                'had_persisted_rows',
            )
        )
    )
    if state_valid:
        try:
            batch_id = str(uuid.UUID(str(sweep_state.get('sweep_batch_id'))))
            start_at = int(sweep_state.get('cursor') or 0)
            sweep_started_at = str(sweep_state['sweep_started_at'])
            datetime.fromisoformat(sweep_started_at.replace('Z', '+00:00'))
            if start_at < 0 or start_at >= len(map_venues):
                state_valid = False
        except (KeyError, ValueError, TypeError, AttributeError):
            state_valid = False

    if not state_valid:
        if sweep_state:
            log.warning(
                'Starting a new PokerAtlas sweep because the legacy checkpoint, '
                'map fingerprint, cursor, or batch identity is no longer trustworthy'
            )
        batch_id = str(uuid.uuid4())
        start_at = 0
        sweep_started_at = cycle_start.isoformat()
        sweep_phase = 'scan'
        sweep_had_fresh_contract_page = False
        sweep_had_explicit_no_page = False
        sweep_had_catalog_data = False
        sweep_had_persisted_rows = False
    else:
        sweep_phase = sweep_state['phase']
        sweep_had_fresh_contract_page = sweep_state['had_fresh_contract_page']
        sweep_had_explicit_no_page = sweep_state['had_explicit_no_page']
        sweep_had_catalog_data = sweep_state['had_catalog_data']
        sweep_had_persisted_rows = sweep_state['had_persisted_rows']

    # What this sweep has answered so far, and the last sweep that finished.
    # Carried across a reset cursor; the per-slug answers belong to one batch.
    refused_slugs = list(ROSTER_EXCLUSIONS.get('refused') or ())
    coverage = _load_sweep_coverage(sweep_state, cycle_start)
    if coverage['in_flight'].get('sweep_batch_id') != batch_id:
        coverage['in_flight'] = {'sweep_batch_id': batch_id, 'outcomes': {}}

    # Persist the in-flight identity before any fetch or database mutation.
    # A crash after an upsert then replays the same cursor and deterministic IDs.
    in_flight_state = {
        'version': SWEEP_STATE_CONTRACT_VERSION,
        'map_fingerprint': map_fingerprint,
        'sweep_batch_id': batch_id,
        'sweep_started_at': sweep_started_at,
        'cursor': start_at,
        'phase': sweep_phase,
        'had_fresh_contract_page': sweep_had_fresh_contract_page,
        'had_explicit_no_page': sweep_had_explicit_no_page,
        'had_catalog_data': sweep_had_catalog_data,
        'had_persisted_rows': sweep_had_persisted_rows,
        'updated': cycle_start.isoformat(),
        'coverage': coverage,
    }
    if not _atomic_json_write(sweep_file, in_flight_state):
        mgr.consecutive_failures += 1
        write_heartbeat('save_failed', {
            'cycle': mgr.total_cycles + 1,
            'records_saved': 0,
            'records_attempted': 0,
            'run_status': RUN_FAILED,
            'status_reason': 'sweep_state_not_persisted_before_work',
            'consecutive_failures': mgr.consecutive_failures,
        })
        return {'records_saved': 0, 'healthy_progress': False, 'run_status': RUN_FAILED}

    # A cleanup retry only needs Supabase. Do not let a browser outage prevent
    # retirement of rows from a sweep whose scanning phase already completed.
    if sweep_phase == 'scan' and not mgr.ensure_connected():
        mgr.consecutive_failures += 1
        write_heartbeat('connect_failed', {'consecutive_failures': mgr.consecutive_failures})

        import random
        base_delays = [5, 15, 45, 120, 300]
        idx = min(max(0, mgr.consecutive_failures - 1), len(base_delays) - 1)
        backoff = int(base_delays[idx] * random.uniform(0.9, 1.1))
        log.error(
            f'🚨 {mgr.consecutive_failures} consecutive failures; applying '
            f'stealth backoff ({backoff}s)'
        )
        time.sleep(backoff)
        return {'records_saved': 0, 'healthy_progress': False, 'run_status': RUN_FAILED}

    write_heartbeat('running', {
        'cycle': mgr.total_cycles + 1,
        'phase': 'cleanup' if sweep_phase == 'cleanup' else 'scraping',
        'consecutive_failures': mgr.consecutive_failures,
    })

    log.info(f'Batch: {batch_id[:8]}')

    venues_to_scrape = map_venues
    cached_skips = sum(1 for v in map_venues if now_ts - nocash_cache.get(v['slug'], 0) < 7 * 86400)
    log.info(
        f'{"Cleaning" if sweep_phase == "cleanup" else "Scraping"} '
        f'{len(venues_to_scrape)} venues from #{start_at} '
        f'({cached_skips} currently no-cash cached, {len(venues_to_scrape) - cached_skips} to fetch, '
        f'sweep batch {batch_id[:8]})...'
    )

    all_venues = []
    errors = 0
    skipped = 0
    # fetch_ok MEANS: we retrieved a real venue page and ran the parser over it.
    # It is the guard on the destructive stale-row deletion at the end of this
    # function, so it must NOT count a redirect or a missing page. It used to:
    # `fetch_ok += 1` fired on the REDIRECT branch, which meant a cycle where
    # PokerAtlas redirected all 710 venues reported 710 successful fetches and
    # zero parsed venues - and the cleanup then deleted every PokerAtlas row in
    # venue_live_tables, because the one condition written to prevent exactly
    # that ("cannot distinguish outage from empty") had been satisfied by
    # responses that never contained a venue page at all.
    fetch_ok = 0
    no_page = 0           # definitive 404/410 - an answer, not a page
    catalog_empty = 0     # explicit source copy says it has no catalog info
    parsed_empty = 0
    identity_quarantined = 0
    identity_tombstoned = 0
    # Every listed room the quarantine keeps out of this map, whether or not
    # this cycle's slice of the sweep reached it.
    quarantined_slugs = set(proven_identity_tombstones)
    first_failed_index = None
    # slug -> answer for the slugs this slice got past; merged into the
    # sweep's coverage only when the slice's rows are confirmed written.
    slice_outcomes = {}

    consecutive_region_failures = 0
    # False whenever the loop stops before the END of the venue list. It gates
    # the destructive stale-row delete below: a pass that covered venues 0-250
    # must never delete the rows for 251-709, which it simply has not visited.
    sweep_complete = True
    next_cursor = 0
    scan_slice = [] if sweep_phase == 'cleanup' else venues_to_scrape[start_at:]
    for idx_off, v in enumerate(scan_slice):
        i = start_at + idx_off
        if consecutive_region_failures >= CIRCUIT_BREAKER_THRESHOLD:
            log.error(f'🔴 CIRCUIT BREAKER: {consecutive_region_failures} consecutive failures — aborting cycle, forcing reconnect')
            mgr._session_dead = True
            sweep_complete = False
            next_cursor = i
            break

        # TIME BUDGET: save our place and hand the rest to the next cycle.
        # Checked before the fetch so the cursor always points at a venue that
        # has NOT been done, never at one done twice.
        if (datetime.now(timezone.utc) - cycle_start).total_seconds() / 60 >= SWEEP_SLICE_BUDGET_MINUTES:
            log.info(
                f'⏸️  Slice budget reached at venue {i}/{len(venues_to_scrape)} — '
                f'saving cursor, the next cycle resumes here'
            )
            sweep_complete = False
            next_cursor = i
            break

        elapsed_cycle_min = (datetime.now(timezone.utc) - cycle_start).total_seconds() / 60
        progress_pct = (i / len(venues_to_scrape)) if venues_to_scrape else 1.0
        if elapsed_cycle_min > SLOW_CYCLE_THRESHOLD_MINUTES and progress_pct < 0.5:
            log.warning(
                f'⏱️  SLOW-CYCLE WATCHDOG: {elapsed_cycle_min:.0f}min elapsed, '
                f'only {i}/{len(venues_to_scrape)} venues done ({progress_pct:.0%}). '
                f'Forcing session reconnect.'
            )
            mgr._session_dead = True
            sweep_complete = False
            next_cursor = i
            break
            
        slug = v['slug']

        if slug in proven_identity_tombstones:
            # This exact registry identity has fresh, source-owned redirect or
            # canonical evidence in the durable quarantine. It is not a live
            # zero and contributes no successful-fetch evidence; it is simply
            # excluded until the bounded proof expires or the map changes.
            skipped += 1
            identity_tombstoned += 1
            slice_outcomes[slug] = SWEEP_OUTCOME_QUARANTINED
            continue
        
        # Check cache (expire after 7 days)
        if slug in nocash_cache:
            if now_ts - nocash_cache[slug] < 7 * 86400:
                skipped += 1
                no_page += 1
                slice_outcomes[slug] = SWEEP_OUTCOME_NO_PAGE
                continue
            else:
                del nocash_cache[slug]

        url = f'https://www.pokeratlas.com/poker-room/{slug}/cash-games'
        html = mgr.fetch_with_fallback(
            url, expected_slug=slug, expected_name=v.get('name'),
        )

        if isinstance(html, RoomIdentityQuarantine):
            # A source-owned final/canonical path proves this is another room.
            # Never parse or publish it under the requested venue. Record the
            # quarantine durably, then advance so one retired alias cannot
            # wedge all later US rooms. Transient transport/body failures still
            # return None below and remain pinned to this cursor for retry.
            errors += 1
            if not _record_room_identity_quarantine(
                    identity_quarantine_file, html, url, batch_id,
                    map_fingerprint):
                first_failed_index = i
                sweep_complete = False
                next_cursor = i
                log.error(
                    f'{ERROR_PARSE}: {slug} source-owned room mismatch could not '
                    'be quarantined; retaining cursor for retry'
                )
                break
            identity_quarantined += 1
            quarantined_slugs.add(slug)
            slice_outcomes[slug] = SWEEP_OUTCOME_QUARANTINED
            skipped += 1
            consecutive_region_failures = 0
            log.warning(
                f'{ERROR_PARSE}: quarantined {slug} ({html.reason}; '
                f'final={html.final_url or "unknown"}); advancing without publish'
            )
            continue

        if html == NO_CASH_PAGE:
            # Only an explicit 404/410 is cacheable. A 200 page that fails the
            # parser is ambiguous and must be retried, never converted into a
            # seven-day assertion that the room has no cash games.
            nocash_cache[slug] = now_ts
            skipped += 1
            no_page += 1
            consecutive_region_failures = 0
            slice_outcomes[slug] = SWEEP_OUTCOME_NO_PAGE
            continue

        if html == 'REDIRECT':
            log.error(
                f'{ERROR_PARSE}: unexpected region-redirect sentinel for room page {slug}'
            )
            errors += 1
            first_failed_index = i
            sweep_complete = False
            next_cursor = i
            break

        if html is None:
            log.error(f'  ❌ All tiers failed for {slug}')
            consecutive_region_failures += 1
            errors += 1
            first_failed_index = i
            sweep_complete = False
            next_cursor = i
            break

        fetch_ok += 1
        consecutive_region_failures = 0

        region_slug = _map_region_slug(v) or 'unknown'

        venues, rhash, _ = extract_games_from_region(
            html,
            region_slug,
            fallback_venue_name=v['name'],
            fallback_venue_slug=slug,
            source_url=url,
        )
        
        
        if not venues:
            if is_explicit_pokeratlas_cash_catalog_empty(html):
                nocash_cache[slug] = now_ts
                skipped += 1
                catalog_empty += 1
                consecutive_region_failures = 0
                slice_outcomes[slug] = SWEEP_OUTCOME_CATALOG_EMPTY
                log.info(
                    f'  Catalog empty: {slug} explicitly has no PokerAtlas '
                    'cash-game information; advancing without a live-zero claim'
                )
                continue
            # Ambiguous 200-empty is a contract failure. Stop at this exact
            # venue so the next cycle replays it with the same sweep identity.
            parsed_empty += 1
            errors += 1
            first_failed_index = i
            sweep_complete = False
            next_cursor = i
            log.error(
                f'{ERROR_PARSE}: {slug} returned HTTP 200 but no canonical cash-game '
                'rows; not caching or advancing this venue'
            )
            page_text = re.sub(
                r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html_lib.unescape(html))
            ).strip()
            page_low = page_text.lower()
            marker_at = page_low.find('cash games offered')
            if marker_at < 0:
                marker_at = page_low.find('cash game')
            if marker_at >= 0:
                log.error(
                    f'{ERROR_PARSE}: source-section diagnostic '
                    f'{page_text[marker_at:marker_at + 500]!r}'
                )
            break
        else:
            all_venues.extend(venues)
            slice_outcomes[slug] = SWEEP_OUTCOME_READ
            if slug in nocash_cache:
                del nocash_cache[slug]
                
        time.sleep(RATE_LIMIT_DELAY)
        if (i + 1) % 50 == 0:
            log.info(f'  --- {i+1}/{len(venues_to_scrape)} | {len(all_venues)} venues | {errors} errors ---')

    # ── PERSIST THE CURSOR ────────────────────────────────────────────────
    # Fetch progress is logged here; the cursor itself is persisted only after
    # the database outcome is known below.
    if sweep_phase == 'cleanup':
        log.info(f'🧹 Retrying cleanup for completed sweep {batch_id[:8]}')
    elif sweep_complete and first_failed_index is None:
        log.info(f'✅ Sweep scan COMPLETE: all {len(venues_to_scrape)} venues visited')
    else:
        resume_at = first_failed_index if first_failed_index is not None else next_cursor
        log.info(f'⏸️  Sweep INCOMPLETE: resuming at venue {resume_at}/{len(venues_to_scrape)} next cycle')

    # ── COMMIT THE NO-CASH CACHE ──────────────────────────────────────────
    parser_poisoned = parsed_empty > 0
    cache_payload = {
        '__contract_version__': NO_CASH_CACHE_CONTRACT_VERSION,
        **nocash_cache,
    }
    if not _atomic_json_write(cache_file, cache_payload):
        log.warning('  No-cash cache not saved; next cycle safely re-fetches entries')
        
    # Build Supabase payload — using Bravo-compatible build_payload_from_results()
    log.info(f'💾 Saving {len(all_venues)} venue records to Supabase...')

    # DEDUPLICATION: 3-tier match to catch name variations
    # Tier 1: Exact venue name match
    # Tier 2: Normalized alphanum match  (handles punctuation, spacing)
    # Tier 3: Slug word-overlap >= 70%   (handles "MGM Grand" vs "MGM Grand Las Vegas")
    bravo_names = set()
    bravo_names_normalized = set()
    bravo_slug_wordsets = []  # List of (slug, frozenset_of_words)
    dedup_index_ok = False
    try:
        # PAGINATE to exhaustion. venue_live_tables holds one row per
        # venue+game, so a flat limit=5000 truncated the index to a few hundred
        # venues and silently degraded dedup coverage.
        PAGE = 1000
        MAX_PAGES = 50
        bravo_rows = []
        dedup_index_complete = False
        for page in range(MAX_PAGES):
            req = urllib.request.Request(
                f'{SUPABASE_URL}/rest/v1/venue_live_tables'
                f'?source=eq.bravo&select=venue_name,bravo_slug,observation_kind,scrape_batch_id'
                f'&order=bravo_slug.asc&limit={PAGE}&offset={page * PAGE}',
                headers=SB_HEADERS,
            )
            resp = urllib.request.urlopen(req, timeout=20)
            chunk = json.loads(resp.read())
            bravo_rows.extend(chunk)
            if len(chunk) < PAGE:
                dedup_index_complete = True
                break
        else:
            log.error(
                f'  Dedup: hit {MAX_PAGES * PAGE}-row page ceiling; refusing '
                'to use a partial observed-venue index'
            )
        if not dedup_index_complete:
            raise RuntimeError('observed Bravo dedup index did not reach end of result set')

        # Only genuinely observed Bravo rows suppress PokerAtlas catalog data.
        # Legacy and current simulator rows retain source='bravo' for consumer
        # compatibility, so source alone is not an evidence boundary.
        observed_bravo_rows = [r for r in bravo_rows if is_observed_bravo_row(r)]
        modeled_excluded = len(bravo_rows) - len(observed_bravo_rows)
        bravo_slug_wordsets_seen = set()
        for r in observed_bravo_rows:
            name = normalize_venue_label(r.get('venue_name', '') or '')
            slug = r.get('bravo_slug', '') or ''
            bravo_names.add(name)
            bravo_names_normalized.add(re.sub(r'[^a-z0-9]', '', name.lower()))
            if slug:
                words = frozenset(w for w in slug.replace('-', ' ').split() if len(w) > 2)
                if words and words not in bravo_slug_wordsets_seen:
                    bravo_slug_wordsets_seen.add(words)
                    bravo_slug_wordsets.append(words)
        dedup_index_ok = True
        log.info(
            f'  Dedup: {len(bravo_names)} observed Bravo venues loaded from '
            f'{len(observed_bravo_rows)} rows ({modeled_excluded} modeled rows excluded; '
            f'3-tier match active)'
        )
    except Exception as e:
        # FAIL CLOSED: with an empty index every PokerAtlas venue looks unique,
        # so venues Bravo already covers get published twice and merge into
        # double-counted games downstream. Abort the write instead.
        log.error(f'{ERROR_SUPABASE}: Dedup index load FAILED — skipping upsert this cycle: {e}')

    # Tier 2.5 preparation: Build suffix-stripped variants for each Bravo name
    # PA often appends "Casino", "Resort", "Hotel" to names Bravo keeps short
    _SUFFIX_WORDS = {'casino', 'resort', 'hotel', 'spa', 'club', 'room', 'lounge'}
    bravo_names_stripped = set()
    for bn in bravo_names:
        stripped = re.sub(r'[^a-z0-9 ]', '', bn.lower())
        words = [w for w in stripped.split() if w not in _SUFFIX_WORDS]
        if words:
            bravo_names_stripped.add(''.join(words))

    def _is_bravo_duplicate(venue_name):
        """Check if a PokerAtlas venue is already covered by Bravo (4-tier)."""
        # Tier 1: Exact name
        if venue_name in bravo_names:
            return True, 'exact'
        # Tier 2: Normalized alphanum
        normalized = re.sub(r'[^a-z0-9]', '', venue_name.lower())
        if normalized in bravo_names_normalized:
            return True, 'normalized'
        # Tier 2.5: Suffix-stripped match (PA "Bellagio Casino" → Bravo "Bellagio")
        stripped = re.sub(r'[^a-z0-9 ]', '', venue_name.lower())
        words = [w for w in stripped.split() if w not in _SUFFIX_WORDS]
        if words:
            stripped_key = ''.join(words)
            if stripped_key in bravo_names_stripped:
                return True, 'suffix-stripped'
        # Tier 3: Slug word-overlap >= 70%
        pa_words = frozenset(w for w in re.sub(r'[^a-z0-9 ]', '', venue_name.lower()).split() if len(w) > 2)
        if pa_words and bravo_slug_wordsets:
            for bravo_words in bravo_slug_wordsets:
                if not bravo_words:
                    continue
                overlap = len(pa_words & bravo_words)
                pct = overlap / max(len(pa_words), len(bravo_words))
                if pct >= 0.70:
                    return True, f'slug-overlap({pct:.0%})'
        return False, None

    # Filter out venues that already have Bravo data
    filtered_venues = []
    skipped_dupes = 0
    for venue_data in all_venues:
        is_dupe, match_tier = _is_bravo_duplicate(venue_data['venue_name'])
        if is_dupe:
            skipped_dupes += 1
            if skipped_dupes <= 5:
                log.debug(f'  Dedup: Skipping "{venue_data["venue_name"]}" [{match_tier}]')
            continue
        filtered_venues.append(venue_data)

    if skipped_dupes:
        log.info(f'  Dedup: Skipped {skipped_dupes} venues (already in Bravo)')


    payload = build_payload_from_results(filtered_venues, batch_id)

    saved = 0
    write_blocked = False       # True when we must not touch published rows
    history_failures = 0
    metrics_failed = False
    stale_cleanup_ok = None

    if not dedup_index_ok:
        # Publishing without the Bravo index would duplicate venues that Bravo
        # already covers with real table counts.
        log.error(
            f'{ERROR_SUPABASE}: Skipping venue_live_tables write — Bravo dedup index '
            f'unavailable ({len(all_venues)} venues held back this cycle)'
        )
        write_blocked = True
    elif payload:
        # Publish one whole venue per request. A partial cross-venue transport
        # failure may expose already-confirmed venues, but never half of one
        # venue's newer batch and hide its complete previous snapshot.
        payload_by_venue = {}
        for row in payload:
            payload_by_venue.setdefault(row['bravo_slug'], []).append(row)
        for venue_slug, venue_rows in payload_by_venue.items():
            confirmed = sb_upsert(
                'venue_live_tables', venue_rows, batch_size=len(venue_rows)
            )
            saved += confirmed
            if confirmed != len(venue_rows):
                log.error(
                    f'{ERROR_SUPABASE}: {venue_slug} current snapshot is not fully '
                    f'confirmed ({confirmed}/{len(venue_rows)})'
                )
                write_blocked = True

        if saved == len(payload):
            # Save historical snapshot for trend analysis
            if not save_history_snapshot(
                    batch_id, filtered_venues, snapshot_time=sweep_started_at):
                history_failures += 1
            # Save per-game history for game-type heatmaps
            if not save_game_history_snapshot(
                    batch_id, filtered_venues, snapshot_time=sweep_started_at):
                history_failures += 1
            if history_failures:
                write_blocked = True
        elif saved == 0:
            log.error(
                f'{ERROR_SUPABASE}: venue_live_tables upsert FAILED — '
                f'{len(payload)} records NOT saved; leaving previous batch in place'
            )
            write_blocked = True
        else:
            log.error(
                f'{ERROR_SUPABASE}: venue_live_tables PARTIAL WRITE - '
                f'{saved}/{len(payload)} records confirmed; leaving previous batch in place'
            )
            write_blocked = True
    else:
        log.info(
            f'EMPTY PAYLOAD: {len(all_venues)} venues parsed, {len(filtered_venues)} after dedup, '
            f'0 records to publish (fetch_ok={fetch_ok}, no_page={no_page}, '
            f'catalog_empty={catalog_empty}, parse_alerts={parsed_empty}). '
            f'Stale PokerAtlas rows will be cleared so they are not served as current '
            f'if this sweep completed; a partial pass keeps them.'
        )

    # Merge only a fully persisted slice into sweep-wide evidence. On a write
    # or history failure the checkpoint remains at the slice start and the same
    # deterministic batch is replayed.
    if not write_blocked:
        sweep_had_fresh_contract_page = (
            sweep_had_fresh_contract_page or (fetch_ok - parsed_empty) > 0
        )
        # ``had_explicit_no_page`` is the persisted v2 compatibility key. It
        # represents either transport-level absence or the source's exact
        # no-catalog-information copy, both safe proofs for catalog cleanup.
        sweep_had_explicit_no_page = (
            sweep_had_explicit_no_page or no_page > 0 or catalog_empty > 0
        )
        sweep_had_catalog_data = sweep_had_catalog_data or bool(all_venues)
        sweep_had_persisted_rows = sweep_had_persisted_rows or saved > 0
        coverage['in_flight']['outcomes'].update(slice_outcomes)

    # The room the cursor is held on, and for how many cycles running. A
    # sweep cannot finish while one room keeps failing, so it is named.
    if sweep_phase == 'scan':
        pinned_slug = (
            venues_to_scrape[first_failed_index]['slug']
            if first_failed_index is not None else None
        )
        previous_pin = coverage.get('pinned') or {}
        if pinned_slug is None:
            coverage['pinned'] = None
        elif previous_pin.get('slug') == pinned_slug:
            coverage['pinned'] = {**previous_pin, 'cycles': previous_pin['cycles'] + 1}
        else:
            coverage['pinned'] = {
                'slug': pinned_slug, 'since': cycle_start.isoformat(), 'cycles': 1,
            }

    sweep_state_write_ok = True
    cleanup_ready = sweep_phase == 'cleanup'
    if sweep_phase == 'scan' and sweep_complete and first_failed_index is None and not write_blocked:
        # The cleanup marker must reach disk before deletion. If the process is
        # killed after DELETE but before reset, the next cycle safely repeats
        # cleanup for the same completed sweep instead of starting a new batch.
        # Reaching the end of the roster with every slice written is the full
        # sweep; its summary is committed in the same write as the marker.
        previous_completed_sweep = coverage['last_completed_sweep']
        coverage['last_completed_sweep'] = _summarize_completed_sweep(
            venues_to_scrape, refused_slugs, coverage['in_flight']['outcomes'],
            batch_id, sweep_started_at, datetime.now(timezone.utc),
        )
        cleanup_ready = _atomic_json_write(sweep_file, {
            'version': SWEEP_STATE_CONTRACT_VERSION,
            'map_fingerprint': map_fingerprint,
            'sweep_batch_id': batch_id,
            'sweep_started_at': sweep_started_at,
            'cursor': start_at,
            'phase': 'cleanup',
            'had_fresh_contract_page': sweep_had_fresh_contract_page,
            'had_explicit_no_page': sweep_had_explicit_no_page,
            'had_catalog_data': sweep_had_catalog_data,
            'had_persisted_rows': sweep_had_persisted_rows,
            'updated': datetime.now(timezone.utc).isoformat(),
            'coverage': coverage,
        })
        if not cleanup_ready:
            coverage['last_completed_sweep'] = previous_completed_sweep
            sweep_state_write_ok = False
            write_blocked = True

    # ── STALE-ROW DEACTIVATION ────────────────────────────────────────────
    if cleanup_ready and not write_blocked:
        if not (sweep_had_fresh_contract_page or sweep_had_explicit_no_page):
            log.error(
                f'{ERROR_PARSE}: completed sweep has no fresh contract page or '
                'explicit 404/410 proof; refusing destructive cleanup'
            )
            write_blocked = True
        else:
            stale_query = (
                'source=eq.pokeratlas&or='
                f'(scrape_batch_id.neq.{batch_id},scrape_batch_id.is.null)'
            )
            delete_requested = sb_delete('venue_live_tables', stale_query)
            stale_rows_remain = (
                sb_has_rows('venue_live_tables', stale_query)
                if delete_requested else None
            )
            stale_cleanup_ok = delete_requested and stale_rows_remain is False
            if stale_cleanup_ok:
                log.info('  🧹 Stale PokerAtlas rows cleared after complete sweep')
                next_batch_id = str(uuid.uuid4())
                coverage['in_flight'] = {'sweep_batch_id': next_batch_id, 'outcomes': {}}
                if not _atomic_json_write(sweep_file, {
                    'version': SWEEP_STATE_CONTRACT_VERSION,
                    'map_fingerprint': map_fingerprint,
                    'sweep_batch_id': next_batch_id,
                    'sweep_started_at': datetime.now(timezone.utc).isoformat(),
                    'cursor': 0,
                    'phase': 'scan',
                    'had_fresh_contract_page': False,
                    'had_explicit_no_page': False,
                    'had_catalog_data': False,
                    'had_persisted_rows': False,
                    'updated': datetime.now(timezone.utc).isoformat(),
                    'coverage': coverage,
                }):
                    sweep_state_write_ok = False
                    log.error(
                        '  Completed cleanup but could not initialize the next sweep; '
                        'the cleanup phase will be replayed idempotently'
                    )
            else:
                log.error(
                    f'{ERROR_SUPABASE}: Stale-row cleanup was not verified; cleanup phase '
                    f'{batch_id[:8]} remains checkpointed for retry without re-scraping'
                )
    elif not cleanup_ready:
        if write_blocked:
            checkpoint_cursor = start_at
        elif first_failed_index is not None:
            checkpoint_cursor = first_failed_index
        else:
            checkpoint_cursor = next_cursor
        if not _atomic_json_write(sweep_file, {
            'version': SWEEP_STATE_CONTRACT_VERSION,
            'map_fingerprint': map_fingerprint,
            'sweep_batch_id': batch_id,
            'sweep_started_at': sweep_started_at,
            'cursor': checkpoint_cursor,
            'phase': 'scan',
            'had_fresh_contract_page': sweep_had_fresh_contract_page,
            'had_explicit_no_page': sweep_had_explicit_no_page,
            'had_catalog_data': sweep_had_catalog_data,
            'had_persisted_rows': sweep_had_persisted_rows,
            'updated': datetime.now(timezone.utc).isoformat(),
            'coverage': coverage,
        }):
            sweep_state_write_ok = False
            write_blocked = True

        log.info(
            f'  Stale cleanup deferred: sweep resumes at venue '
            f'{checkpoint_cursor}/{len(venues_to_scrape)}'
        )

    attempted = len(payload)
    rejected = max(0, attempted - saved)
    integrity_errors = errors + history_failures
    if write_blocked:
        integrity_errors += 1
    if stale_cleanup_ok is False:
        integrity_errors += 1
    if not sweep_state_write_ok:
        integrity_errors += 1

    valid_empty_reason = None
    progress_reason = None
    maintenance_reason = None
    if attempted == 0 and integrity_errors == 0:
        if stale_cleanup_ok is True:
            if sweep_had_persisted_rows:
                maintenance_reason = 'completed_sweep_cleanup_confirmed'
            elif sweep_had_catalog_data:
                maintenance_reason = 'completed_sweep_catalog_covered_by_observed_bravo'
            else:
                valid_empty_reason = 'completed_sweep_confirmed_no_catalog_rows'
        elif not sweep_complete or first_failed_index is not None:
            progress_reason = 'sweep_checkpoint_advanced_without_catalog_rows'
        elif all_venues and not filtered_venues:
            progress_reason = 'catalog_rows_covered_by_observed_bravo'
        elif (no_page > 0 or catalog_empty > 0) and parsed_empty == 0:
            progress_reason = 'explicit_empty_cash_catalog_pages_checkpointed'

    outcome = classify_persisted_run(
        attempted=attempted,
        persisted=saved,
        rejected=rejected,
        errors=integrity_errors,
        valid_empty=bool(valid_empty_reason),
        progress=bool(progress_reason),
        maintenance=bool(maintenance_reason),
        status_reason=(valid_empty_reason or progress_reason or maintenance_reason or ''),
    )
    # Coverage of the roster, stated on every cycle record. None of it changes
    # run_status: this cycle's writes are judged above, the sweep here.
    unresolved_now = {slug: 'quarantined' for slug in quarantined_slugs}
    if coverage.get('pinned'):
        unresolved_now.setdefault(coverage['pinned']['slug'], 'erroring')
    unresolved_rooms, listed_rooms = _unresolved_rooms(
        venues_to_scrape, refused_slugs, unresolved_now,
    )
    unresolved_by_cause = {}
    for cause in unresolved_rooms.values():
        unresolved_by_cause[cause] = unresolved_by_cause.get(cause, 0) + 1
    full_sweep = full_sweep_report(coverage, datetime.now(timezone.utc))
    full_sweep['in_flight'] = {
        'sweep_batch_id': coverage['in_flight'].get('sweep_batch_id'),
        'slugs_answered': len(coverage['in_flight']['outcomes']),
        'of_listed_slugs': len(venues_to_scrape),
        'pinned': coverage.get('pinned'),
    }
    coverage_fields = {
        'listed_slugs': len(venues_to_scrape) + len(refused_slugs),
        'listed_rooms': listed_rooms,
        'listed_rooms_unresolved': len(unresolved_rooms),
        'listed_rooms_unresolved_by_cause': dict(sorted(unresolved_by_cause.items())),
        'listed_slugs_refused': refused_slugs,
        'roster_from_directory_only': sum(
            1 for v in venues_to_scrape if v.get('roster_source') == 'directory'
        ),
        'full_sweep': full_sweep,
    }
    coverage_reason = ';'.join(filter(None, (
        roster_exclusion_reason(quarantined_slugs, refused_slugs),
        f'listed_rooms_unresolved:{len(unresolved_rooms)}' if unresolved_rooms else '',
        (
            f"full_sweep_overdue_hours:{int(full_sweep['hours_since_last_full_sweep'])}"
            if full_sweep['status'] == 'overdue' else ''
        ),
    )))
    if coverage_reason:
        outcome['status_reason'] = ';'.join(filter(None, (
            str(outcome.get('status_reason') or '').strip(), coverage_reason,
        )))

    # Save confirmed-output metrics to Supabase for monitoring dashboard.
    try:
        if write_scraper_metric(
                cycle_start, outcome,
                fetch_ok + no_page + errors,
                len(filtered_venues)):
            log.info('  📈 Scraper metrics recorded')
        else:
            metrics_failed = True
    except Exception as e:
        metrics_failed = True
        log.warning(f'{ERROR_SUPABASE}: scraper_metrics insert threw: {e}')

    # Telemetry is part of the persisted health contract. A cycle whose data
    # rows landed but whose monitoring metric did not is partial, never healthy.
    # A progress/maintenance/valid-empty cycle with no durable metric is failed.
    if metrics_failed:
        integrity_errors += 1
        prior_reason = str(outcome.get('status_reason') or '').strip()
        outcome = classify_persisted_run(
            attempted=attempted,
            persisted=saved,
            rejected=rejected,
            errors=integrity_errors,
            status_reason=';'.join(filter(None, (
                prior_reason, 'scraper_metrics_write_failed',
            ))),
        )

    # Save the final, fail-closed outcome as evidence and snapshot metadata.
    evidence = {
        'batch_id': batch_id,
        'scrape_timestamp': cycle_start.isoformat(),
        'source': 'pokeratlas',
        'source_urls': sorted({v.get('source_url') for v in all_venues if v.get('source_url')}),
        'regions_scraped': len(venues_to_scrape),
        'venues_with_data': len(all_venues),
        'regions_skipped': skipped,
        'fetch_ok': fetch_ok,
        'no_page': no_page,
        'catalog_empty': catalog_empty,
        'parse_alerts': parsed_empty,
        'identity_quarantined': identity_quarantined,
        'identity_tombstoned': identity_tombstoned,
        'identity_quarantine_slugs': sorted(quarantined_slugs),
        **coverage_fields,
        'total_records_saved': saved,
        'write_blocked': write_blocked,
        'sweep_state_write_ok': sweep_state_write_ok,
        'stale_cleanup_ok': stale_cleanup_ok,
        'history_insert_failures': history_failures,
        'metrics_insert_failed': metrics_failed,
        'errors': integrity_errors,
        **outcome,
        'duration_seconds': (datetime.now(timezone.utc) - cycle_start).total_seconds(),
    }
    evidence_file = EVIDENCE_DIR / f'pokeratlas_live_{cycle_start.strftime("%Y%m%d_%H%M%S")}.json'
    with open(evidence_file, 'w') as f:
        json.dump(evidence, f, indent=2)

    # Snapshot
    with open(BASE_DIR / 'data' / 'pokeratlas-live-snapshot.json', 'w') as f:
        json.dump({
            'metadata': evidence,
            'venues': [{
                'venue_name': v['venue_name'],
                'region': v['region_slug'],
                'source_url': v.get('source_url'),
                'live_games': v['live_games'],
                'waitlist': v['waitlist'],
            } for v in all_venues],
        }, f, indent=2, default=str)

    duration = (datetime.now(timezone.utc) - cycle_start).total_seconds()
    mgr.total_cycles += 1
    if outcome['run_status'] in (RUN_FAILED, RUN_PARTIAL):
        mgr.consecutive_failures += 1
    else:
        mgr.consecutive_failures = 0
    # Empty cycles must NOT reset this — it drives the retry backoff so a
    # broken parser cannot re-scrape every ~5 seconds forever.
    healthy_statuses = {
        RUN_SUCCESS, RUN_VALID_EMPTY, RUN_PROGRESS, RUN_MAINTENANCE,
    }
    if outcome['run_status'] in healthy_statuses:
        mgr.empty_cycle_streak = 0
    else:
        mgr.empty_cycle_streak += 1

    # Heartbeat status contract with scraper-watchdog-local.sh:
    #   'ok'          → healthy, data published
    #   'idle'        → explicitly proven valid-empty; never a parser default.
    #   'degraded'    → some output persisted but the run was incomplete.
    #   'no_output'   → zero persisted rows without a valid-empty proof.
    #   'save_failed' → write path broken; needs attention (and a restart is
    #                   at least harmless).
    if outcome['run_status'] == RUN_FAILED:
        hb_status = 'save_failed'
        if not write_blocked and not metrics_failed:
            hb_status = 'no_output'
    elif outcome['run_status'] == RUN_PARTIAL:
        hb_status = 'degraded'
    elif outcome['run_status'] == RUN_VALID_EMPTY:
        hb_status = 'idle'
    else:
        hb_status = 'ok'

    heartbeat_coverage_fields = {
        **coverage_fields,
        'listed_slugs_refused': list(refused_slugs)[:25],
    }
    write_heartbeat(hb_status, {
        'cycle': mgr.total_cycles,
        'records_saved': saved,
        'records_attempted': attempted,
        'records_rejected': rejected,
        'run_status': outcome['run_status'],
        'status_reason': outcome['status_reason'],
        'valid_empty': outcome['run_status'] == RUN_VALID_EMPTY,
        'venues_with_data': len(all_venues),
        'errors': integrity_errors,
        'consecutive_failures': mgr.consecutive_failures,
        'empty_cycle_streak': mgr.empty_cycle_streak,
        'parser_alert': parsed_empty > 0 or (fetch_ok > 0 and not all_venues),
        'parse_alerts': parsed_empty,
        'identity_quarantined': identity_quarantined,
        'identity_tombstoned': identity_tombstoned,
        'identity_quarantine_slugs': sorted(quarantined_slugs)[:25],
        **heartbeat_coverage_fields,
        'fetch_ok': fetch_ok,
        'no_page': no_page,
        'catalog_empty': catalog_empty,
        'write_blocked': write_blocked,
        'stale_cleanup_ok': stale_cleanup_ok,
        'history_insert_failed': history_failures,
        'metrics_insert_failed': metrics_failed,
        'duration_seconds': round(duration),
        'regions_scraped': len(venues_to_scrape),
    })

    log.info(
        f'=== CYCLE #{mgr.total_cycles} COMPLETE | {len(all_venues)} venues | '
        f'{saved} records | {duration:.0f}s | Errors: {errors} ==='
    )

    # Healthy zero-write progress (checkpoint advance, verified cleanup, or a
    # completed empty sweep) must refresh the watchdog just like a persisted
    # row. Failures with zero output remain stale and enter backoff.
    return {
        'records_saved': saved,
        'healthy_progress': outcome['run_status'] in healthy_statuses,
        'run_status': outcome['run_status'],
    }

# ============================================================
# DAEMON LOOP
# ============================================================
running = True
_daemon_lock_handle = None


def daemon_cycle_control(cycle_result):
    """Separate watchdog liveness from healthy-cycle scheduling.

    ``records_saved`` is a count of rows confirmed by the persistence layer.
    Such progress keeps the internal stale watchdog alive, even if the cycle is
    partial. Only ``healthy_progress`` selects the normal interval; partial and
    failed cycles retain their existing empty-streak backoff.
    """

    try:
        saved_records = max(0, int(cycle_result.get('records_saved') or 0))
    except (AttributeError, TypeError, ValueError):
        saved_records = 0
    healthy_progress = bool(
        cycle_result.get('healthy_progress')
        if isinstance(cycle_result, dict)
        else False
    )
    return {
        'saved_records': saved_records,
        'refresh_liveness': saved_records > 0 or healthy_progress,
        'use_normal_interval': healthy_progress,
    }


# A restart hands over (2026-12-01): launchd starts the new runner while the
# outgoing collector is still finishing its graceful stop (a fetch, a session
# close). Exiting at once on a held lock sent the job into the plist's 300 s
# ThrottleInterval, a five-minute gap after every restart. The newcomer now
# waits this long for the lock before giving up; a lock held by a live writer
# for longer (a genuine second daemon) still refuses as before.
LOCK_HANDOVER_SECONDS = 90
LOCK_HANDOVER_POLL_SECONDS = 2


def _acquire_daemon_lock(handover_seconds=None, sleep=None, clock=None):
    """Hold a process-lifetime lock so two writers cannot run concurrently."""
    handover_seconds = LOCK_HANDOVER_SECONDS if handover_seconds is None else handover_seconds
    sleep = sleep or time.sleep
    clock = clock or time.monotonic
    DAEMON_LOCK_FILE.parent.mkdir(parents=True, exist_ok=True)
    handle = open(DAEMON_LOCK_FILE, 'a+')
    deadline = clock() + handover_seconds
    while True:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if clock() >= deadline:
                handle.close()
                return None
            sleep(LOCK_HANDOVER_POLL_SECONDS)
        except Exception:
            handle.close()
            raise
    handle.seek(0)
    handle.truncate()
    handle.write(f'{os.getpid()}\n')
    handle.flush()
    os.fsync(handle.fileno())
    return handle

def signal_handler(sig, frame):
    global running, _stop_signal
    log.info('⛔ Shutdown signal received, stopping...')
    if _stop_signal is None:
        _stop_signal = sig
    running = False


def _daemon_lock_holder():
    """The PID the current lock holder wrote, or None if it is unreadable."""
    try:
        text = DAEMON_LOCK_FILE.read_text().strip()
        return int(text) if text else None
    except (OSError, ValueError):
        return None

signal.signal(signal.SIGINT, signal_handler)
signal.signal(signal.SIGTERM, signal_handler)

# ============================================================
# LOG ROTATION HELPER
# ============================================================
_last_log_date = datetime.now().strftime('%Y%m%d')

def _maybe_rotate_log():
    """Rotate log file handler when date changes (midnight crossing)."""
    global _last_log_date
    today = datetime.now().strftime('%Y%m%d')
    if today != _last_log_date:
        _last_log_date = today
        new_path = LOG_DIR / f'daemon_{today}.log'
        root_logger = logging.getLogger()
        for h in root_logger.handlers[:]:
            if isinstance(h, logging.FileHandler) and 'daemon_' in str(h.baseFilename):
                root_logger.removeHandler(h)
                h.close()
        new_handler = logging.FileHandler(new_path)
        new_handler.setFormatter(LOG_FORMATTER)
        root_logger.addHandler(new_handler)
        log.info(f'\U0001f4c5 Rotated log file to {new_path}')

# ============================================================
# NETWORK PRE-CHECK
# ============================================================
def _network_available():
    """Quick network check before launching a browser.
    
    Prevents wasting 30-60s on StealthySession.start() when network is down
    (e.g., machine waking from sleep, WiFi reconnecting).
    """
    try:
        req = urllib.request.Request('https://1.1.1.1', method='HEAD')
        urllib.request.urlopen(req, timeout=5)
        return True
    except Exception:
        try:
            req = urllib.request.Request('https://www.google.com', method='HEAD')
            urllib.request.urlopen(req, timeout=5)
            return True
        except Exception:
            return False


# ============================================================
# ZOMBIE BROWSER CLEANUP
# ============================================================
def _kill_zombie_browsers():
    """Kill orphaned browser processes that belong to THIS daemon.
    
    IMPORTANT: Only kills processes in our own process tree. Previous versions
    used `pgrep -f chromium` which killed ALL browser processes, including 
    the OTHER daemon's live browser — causing cascading context-dead errors.
    
    Now uses `pgrep -P <our_pid>` to scope kills to our own children.
    """
    my_pid = os.getpid()
    killed = 0
    
    def _kill_tree(parent_pid):
        """Recursively kill all children of a process."""
        nonlocal killed
        try:
            result = subprocess.run(
                ['pgrep', '-P', str(parent_pid)],
                capture_output=True, text=True, timeout=5
            )
            if result.stdout.strip():
                child_pids = [int(p) for p in result.stdout.strip().split('\n') if p.strip()]
                for cpid in child_pids:
                    _kill_tree(cpid)
                    try:
                        os.kill(cpid, signal.SIGKILL)
                        killed += 1
                        log.info(f'  🧹 Killed child process (PID {cpid})')
                    except (ProcessLookupError, PermissionError):
                        pass
        except Exception:
            pass
    
    _kill_tree(my_pid)
    
    if killed:
        log.info(f'  🧹 Cleaned up {killed} child processes')


def _hard_kill_on_hang(reason, exit_reason):
    """Force-exit the process when connect() hangs."""
    log.error(f'🚨 HARD KILL: {reason}')
    write_heartbeat('hard_kill', {'reason': reason, 'exit_reason': exit_reason})
    _kill_zombie_browsers()
    os._exit(1)


def record_cycle_result(outcome):
    """Publish this writer's latest completed cycle for its supervisor."""
    run_id = os.environ.get('SMARTER_RUNTIME_RUN_ID')
    if not run_id:
        return
    path = HEARTBEAT_FILE.with_name('last-cycle-result.json')
    # All completions, including early failures and exceptions, replace the
    # last result. A later run has a fresh ID and cannot use an old receipt.
    status = outcome.get('run_status') if outcome.get('healthy_progress') is True else RUN_FAILED
    if not _atomic_json_write(path, {
        **_runtime_identity(), 'pid': os.getpid(),
        'daemon': 'pokeratlas', 'runtime_run_id': run_id, 'run_status': status,
        'completed_at': time.time(),
    }):
        try:
            path.unlink(missing_ok=True)
        except OSError as exc:
            log.error(f'Could not invalidate cycle evidence: {exc}')


def main():
    global _daemon_lock_handle
    _daemon_lock_handle = _acquire_daemon_lock()
    if _daemon_lock_handle is None:
        log.error('Another PokerAtlas daemon owns the writer lock (holder pid %s); exiting %d',
                  _daemon_lock_holder(), EXIT_WRITER_LOCK_HELD)
        return EXIT_WRITER_LOCK_HELD

    write_heartbeat('starting')
    log.info('=' * 60)
    log.info('POKER ATLAS LIVE GAMES — AUTONOMOUS DAEMON v3.2')
    log.info(f'Interval: {SCRAPE_INTERVAL}s ({SCRAPE_INTERVAL // 60}min)')
    log.info(f'Strategy: session.fetch() per region (no login needed)')
    log.info(f'Data: game catalog + buy-in + run schedule')
    log.info(f'Watchdog: exit after {WATCHDOG_MAX_STALE_MINUTES}min (warmup: {WATCHDOG_WARMUP_MINUTES}min)')
    log.info(f'Connect timeout: {CONNECT_TIMEOUT_SECONDS}s hard-kill')
    log.info(f'Max connect failures before full reset: {MAX_CONSECUTIVE_CONNECT_FAILURES}')
    log.info(f'Log dir: {LOG_DIR}')
    log.info('=' * 60)

    mgr = PokerAtlasSessionManager()
    daemon_boot_time = time.time()  # Track when daemon started
    last_successful_save = time.time()  # Assume fresh at boot
    last_cycle_made_progress = False

    while running:
        # ── GLOBAL WATCHDOG: Check wall-clock time BEFORE entering scrape ──
        # WARMUP GUARD: Don't kill the daemon during its initial boot period.
        # This prevents boot-loop deaths where: launchd restart → connect fails
        # once → watchdog sees stale_minutes from PREVIOUS run → immediate kill.
        uptime_minutes = (time.time() - daemon_boot_time) / 60
        stale_minutes = (time.time() - last_successful_save) / 60
        # Host sleep and a long configured partial-cycle backoff both advance
        # wall time without testing the writer. After confirmed progress, give
        # it one real attempt. A failed attempt cannot renew the allowance.
        if (stale_minutes >= WATCHDOG_MAX_STALE_MINUTES
                and uptime_minutes >= WATCHDOG_WARMUP_MINUTES and not last_cycle_made_progress):
            log.error(
                f'🚨 WATCHDOG: No successful data save in {stale_minutes:.0f} minutes '
                f'(threshold: {WATCHDOG_MAX_STALE_MINUTES}min, uptime: {uptime_minutes:.0f}min). '
                f'Exiting so launchd can restart with a clean process.'
            )
            write_heartbeat('watchdog_exit', {
                'stale_minutes': round(stale_minutes),
                'uptime_minutes': round(uptime_minutes),
                'consecutive_failures': mgr.consecutive_failures,
            })
            mgr.disconnect()
            _kill_zombie_browsers()
            sys.exit(1)
        elif stale_minutes >= WATCHDOG_MAX_STALE_MINUTES and uptime_minutes < WATCHDOG_WARMUP_MINUTES:
            log.info(
                f'⏳ Watchdog: {stale_minutes:.0f}min stale but still in warmup '
                f'({uptime_minutes:.0f}/{WATCHDOG_WARMUP_MINUTES}min) — continuing'
            )

        # ── SELF-HEALING: After too many consecutive connect failures,
        # force a full cleanup — kill zombies, sleep longer, then retry fresh
        if mgr.consecutive_failures >= MAX_CONSECUTIVE_CONNECT_FAILURES:
            log.warning(
                f'🔧 SELF-HEAL: {mgr.consecutive_failures} consecutive failures '
                f'(threshold: {MAX_CONSECUTIVE_CONNECT_FAILURES}). '
                f'Full cleanup + extended backoff...'
            )
            mgr.disconnect()
            _kill_zombie_browsers()
            mgr.consecutive_failures = 0  # Reset counter to break death spiral
            mgr.tier2_failures = 0  # Reset tier2 counter too
            write_heartbeat('self_heal', {'action': 'full_reset'})
            # Extended backoff — wait 5 minutes before retrying
            for _ in range(300):
                if not running:
                    break
                time.sleep(1)
            continue

        last_cycle_made_progress = False
        try:
            cycle_result = run_scrape_cycle(mgr)
            record_cycle_result(cycle_result)
            cycle_control = daemon_cycle_control(cycle_result)
            saved_records = cycle_control['saved_records']
            if cycle_control['refresh_liveness']:
                last_successful_save = time.time()
                last_cycle_made_progress = True
            if cycle_control['use_normal_interval']:
                log.info(f'⏰ Next scrape in {SCRAPE_INTERVAL // 60} minutes...')
            else:
                # Exponential backoff keyed off the EMPTY-cycle streak (which
                # cycle completion does not reset). A markup change used to sit
                # at index 0 forever and re-scrape every ~5s.
                import random
                base_delays = [60, 300, 900, 1800, 3600]
                idx = min(max(0, mgr.empty_cycle_streak - 1), len(base_delays) - 1)
                backoff = int(base_delays[idx] * random.uniform(0.9, 1.1))
                progress_label = (
                    f'Incomplete cycle after persisting {saved_records} records'
                    if saved_records
                    else 'No records persisted'
                )
                if saved_records:
                    log.info(
                        f'Watchdog liveness refreshed by {saved_records} '
                        'confirmed writes; degraded-cycle backoff preserved'
                    )
                log.warning(
                    f'⏰ {progress_label} - retrying in {backoff}s '
                    f'(empty cycle streak #{mgr.empty_cycle_streak})...'
                )
                for _ in range(backoff):
                    if not running:
                        break
                    time.sleep(1)
                continue

        except Exception as e:
            record_cycle_result({})
            log.error(f'💥 Unexpected error: {e}')
            traceback.print_exc()
            mgr.consecutive_failures += 1
            # Force disconnect on any unexpected error to prevent zombie state
            try:
                mgr.disconnect()
            except Exception:
                pass

        # Sleep for interval with sleep/wake drift detection
        sleep_start = time.time()
        for _ in range(SCRAPE_INTERVAL):
            if not running:
                break
            time.sleep(1)
        
        # SLEEP/WAKE DETECTION: If wall-clock time drifted significantly,
        # the machine was likely sleeping. Force session reconnect.
        actual_elapsed = time.time() - sleep_start
        if actual_elapsed > SCRAPE_INTERVAL * 2:
            log.warning(
                f'⏰ Sleep/wake detected: expected {SCRAPE_INTERVAL}s sleep, '
                f'actual {actual_elapsed:.0f}s. Forcing session reconnect.'
            )
            mgr._session_dead = True
            mgr.consecutive_fetch_failures = 0  # Reset — this isn't a real failure

    log.info('🛑 Shutting down...')
    mgr.disconnect()
    _kill_zombie_browsers()
    _daemon_lock_handle.close()
    _daemon_lock_handle = None
    log.info('Daemon stopped.')
    # A stop is reported as the signal that caused it, the shell convention,
    # so a supervisor that did not send it can say so. A supervisor that did
    # send it already knows it is stopping and treats any status as a stop.
    if _stop_signal is not None:
        return 128 + int(_stop_signal)
    return 0

if __name__ == '__main__':
    from supervised_runtime import watch_supervisor
    watch_supervisor()
    sys.exit(main())
