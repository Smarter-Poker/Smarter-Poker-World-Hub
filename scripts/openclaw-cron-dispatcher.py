#!/usr/bin/env python3
"""
OpenClaw Cron Dispatcher v1.8
==============================

▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓ CANONICAL SCHEDULER for all smarter.poker cron jobs.                      ▓
▓                                                                           ▓
▓ TO ADD A NEW CRON JOB:                                                    ▓
▓   1. Edit this file — add an entry to the ALL_CRONS list below.           ▓
▓   2. Commit to main.                                                      ▓
▓   3. Run: bash scripts/deploy-openclaw.sh                                  ▓
▓      (scp + systemctl restart + journalctl verify, automated)             ▓
▓                                                                           ▓
▓ DO NOT:                                                                   ▓
▓   • Add entries to vercel.json's "crons" array (CI blocks this)           ▓
▓   • Create new files in pages/api/cron/ without retiring an existing one  ▓
▓     in the same PR (CI blocks this)                                       ▓
▓   • Edit this file and forget to run deploy-openclaw.sh — repo and the    ▓
▓     live Hetzner dispatcher MUST stay in sync                             ▓
▓                                                                           ▓
▓ Full policy: CLAUDE.md section 11                                         ▓
▓ Deploy target: Hetzner VM `openclaw-dispatcher` (systemd openclaw.service)▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓

Source of truth for scheduled jobs: the ALL_CRONS list below. As of Phase
2A.4 Wave 1 this includes the original overflow crons + 18 migrated
Vercel crons (scrapers, content gen, cleanup). Wave 2 (horses, social,
tournaments, aggregates) and Wave 3 (ledger, diamond economy, identity)
still live in vercel.json and migrate in follow-up PRs.

Two job classes:
  * HTTP jobs — fire_cron(path) → authenticated GET to BASE_URL + path.
  * SCRIPT_JOBS — subprocess.run(python3, SCRAPER_PY, ...extra_args). These
    resolve SCRAPER_PY against the Mac filesystem and are skipped on
    secondary role (see should_skip_on_secondary).

Auth: Authorization: Bearer <CRON_SECRET>
"""

import os
import ipaddress
import urllib.parse
import re
import sys
import tempfile
import time
import json
import hashlib
import uuid
import threading
import functools
import logging
import subprocess
import requests
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.cron import CronTrigger

# ─── Config ───────────────────────────────────────────────────────────────────
BASE_URL     = 'https://smarter.poker'
def _load_cron_secret():
    """Load CRON_SECRET from env or .env.local — never hardcode secrets."""
    secret = os.environ.get('CRON_SECRET')
    if secret:
        return secret
    env_file = Path.home() / 'Documents' / 'Smarter-Poker-World-Hub' / '.env.local'
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if line.startswith('CRON_SECRET='):
                return line.split('=', 1)[1].strip().strip('"').strip("'")
    return ''

CRON_SECRET  = _load_cron_secret()

# The workers VM authenticates against ITS OWN copy of CRON_SECRET, held in
# /opt/workers/.env inside the container's compose env. It is a SEPARATE
# credential from Vercel's, on a separate host, with a separate rotation
# cadence, and treating the two as one value caused a 24-hour outage:
#
#   2026-08-31 08:59:01 UTC  last successful workers fire
#   2026-08-31 09:00:00 UTC  first `workers 401 {"error":"unauthorized"}`
#   ...and every workers-routed job 401'd continuously from then on.
#
# What happened: deploy-openclaw.yml stamped GitHub's two-week-stale
# CRON_SECRET onto /etc/openclaw.env, all 89 routes began 401ing, and the
# hand-repair that followed replaced it with VERCEL's current value. That
# restored every Vercel-routed job and permanently broke every workers-routed
# one, because the workers VM had never been rotated and still expects the
# older value. Nothing detected it: the workers healthcheck pings the
# UNAUTHENTICATED /health (200 the whole time) and the auth-drift watchdog
# only ever probed Vercel. 58 distinct jobs were dead, including every horse
# social post and story, hard-stop, ledger-reconcile and the anti-cheat sweeps.
#
# So: one independently managed env var per hop. Both live in the root-owned
# /etc/openclaw.env. Deployment validates them in place and never copies,
# derives, or rewrites either credential. A fallback would silently restore
# the exact cross-host rotation coupling that caused the outage.
WORKERS_CRON_SECRET = os.environ.get('WORKERS_CRON_SECRET', '')

# Only the running service may write the host's real logs, PID file and alert
# state. Importing this module (which the tests do) used to open
# ~/.smarter-poker/logs, so every test run on the owner's Mac wrote its
# simulated failures there and could read or replace the real alert state.
def _default_log_dir():
    if __name__ == '__main__':
        return Path.home() / '.smarter-poker' / 'logs'
    return tempfile.mkdtemp(prefix='openclaw-import-')


LOG_DIR      = Path(os.environ.get('SP_LOG_DIR') or _default_log_dir())
LOG_FILE     = LOG_DIR / 'openclaw-cron.log'
REQUEST_TIMEOUT = 120  # seconds — cron jobs can be slow

# PER-JOB TIMEOUTS (2026-09-03). The client timeout is not a cancel: when this
# dispatcher gives up at 120s the worker keeps running and finishes. So for a
# job that legitimately takes longer, the journal said ❌ TIMEOUT while the
# work completed - horse-batch/1..8 (once a day, ~100 horses each, 200-400s)
# logged a failure on every single run, and trivia-theme-backfill (50 Grok
# calls) on three runs out of five. A watchdog that counts those as failures
# pages about jobs that worked. Give the long ones the time they take; the
# flat 120s stays the default for everything else.
JOB_TIMEOUTS = {
    '/api/internal/login-bridge-probe': 90,   # relay: Commander's two-leg probe takes 10-30s, relay caps at 50s
    '/api/internal/commander-tournament-watch-live': 90,   # relay caps at 55s
    '/api/internal/commander-tournament-watch-money': 90,  # relay caps at 55s
    '/api/internal/commander-cashier-probe': 90,          # relay caps at 55s
    '/api/internal/commander-cage-reconciliation': 90,    # relay caps at 55s
    '/api/internal/commander-telemetry-retention': 90,    # relay caps at 55s
    '/api/internal/commander-credential-expiry-watch': 90,# relay caps at 55s
    '/api/internal/commander-sandbox-canary': 90,         # relay caps at 55s
    '/api/internal/commander-tournament-alerts': 45,       # relay caps at 25s
    '/api/cron/seo-indexnow':           45,   # fetches 5 XML sitemaps (6s cap) + IndexNow submission (8s/endpoint)
    '/api/internal/provider-account-watch': 90, # ~40 read-only provider calls, route caps at 60s
    '/api/internal/pnm-integrity-refresh': 300, # exact venue queue rebuild, including polygon assessment
    '/api/cron/trivia-theme-backfill': 300,
    '/api/cron/trivia-nightly-tournament': 90,  # worker loops <=50s of fenced ticks during live windows
    '/api/cron/trivia-embed-backfill': 300,
    '/api/cron/trivia-player-retag':   300,
    '/api/cron/horse-posts':           600,   # up to 80 publishes, 540s internal deadline
    '/api/cron/horse-video-reels':     600,   # up to 80 verified video publishes, 540s internal deadline
    '/api/cron/horses-social-all':     600,
    '/api/cron/phase6-content':        300,   # grounded club/event reads plus capped publishing
    '/api/cron/signup-welcome-back':   300,   # up to 60 awards plus nudges, email and text in series; the job stops sending at 240 s
    '/api/cron/phase7-content':        300,   # puzzle reveals plus capped puzzle and story publishing, 240s internal deadline
    '/api/cron/phase9-content':        300,   # one horse hand clip enqueue per fire, 240s internal deadline
    '/api/cron/fleet-weekly-digest':   120,   # one metrics RPC, two reads, one mail; 90s internal deadline
    '/api/cron/scrape-sports-clips':   300,
    '/api/cron/scrape-poker-clips':    300,
    '/api/cron/revalidate-poker-clips': 120,
    '/api/news/digest':                300,
    '/api/news/digest?days=7':         300,
    '/api/retention/weekly-hand-breakdown': 300,
    '/api/retention/weekly-games-digest': 300,
    '/api/news/magazine-vault':        300,
    '/api/cron/image-health-sweep':    300,   # 240s internal budget over news and magazine pictures and links
    '/api/news/magazine':              300,
    '/api/news/magazine?action=monthly_draft':   300,   # manual: drafts only
    '/api/news/magazine?action=monthly_release': 300,   # the 1st: publishes online only when the quality gate passes; never emails
    '/api/news/magazine?action=daily_refresh':   300,   # feature wire + live edition rebuild
    '/api/news/magazine?action=release_preflight': 120, # last days of the month: release check, admins belled; read-only
    '/api/cron/live-reminders?mode=growth-events': 55,
    '/api/cron/live-reminders?mode=growth-harvester': 55,
    '/api/cron/live-reminders?mode=growth-morning-playbook': 55,
    # SCRIPT_JOBS (2026-09-04). These are subprocesses, and for a subprocess
    # the timeout IS a kill - subprocess.run() sends SIGKILL and the day's
    # ingestion stops wherever it was. The scraper walks 23 YouTube channels
    # through yt-dlp (up to 60s each) and then enriches every new video, so a
    # real run is minutes, not two. The reels bridge is fast but shares the
    # discipline: never kill a writer at 120s.
    '/api/internal/commander-member-messages': 90,
    '/api/cron/video-library-scraper':  1800,
    '/api/cron/video-library-reels':    1800,  #1650s publisher +150s final checkpoint reserve
}
def job_timeout(path: str) -> int:
    return JOB_TIMEOUTS.get(path, REQUEST_TIMEOUT)

# ─── Phase 2A gate criterion: Hetzner monitoring + alerting (2026-04-25) ──────
# Plan line 285: "Dashboard/alerting on Hetzner up: at minimum a weekly log
# summary + PagerDuty/SMS if the dispatcher dies for >10 min." Implementation:
#   * Internal _workers-healthcheck cron pings http://10.0.0.3:8081/health
#     every 5 min; SMS-alerts after 2 consecutive failures (~10 min outage).
#   * Internal _heartbeat cron logs ALIVE every 15 min so journalctl shows
#     liveness; external scrape of the journal would catch a dead dispatcher.
# Legacy Twilio names remain available to older helpers; this dispatcher sends
# alerts through the committed operational inbox using CRON_SECRET.
TWILIO_SID    = os.environ.get('TWILIO_ACCOUNT_SID', '').strip()
TWILIO_TOKEN  = os.environ.get('TWILIO_AUTH_TOKEN', '').strip()
TWILIO_FROM   = os.environ.get('TWILIO_PHONE_NUMBER', '').strip()
ADMIN_PHONE   = os.environ.get('ADMIN_PHONE', '').strip()
WORKERS_HEALTH_URL = (os.environ.get('WORKERS_BASE_URL', '').strip() or 'http://10.0.0.3:8081') + '/health'

# In-memory consecutive-failure counter for the workers healthcheck.
# Resets to 0 on success. Alerts at 2 (~10 min after first failure since
# the cron runs every 5 min). After alerting, suppresses further alerts
# until success+alert-clear cycle completes (avoids SMS storm).
_workers_health_state = {'consec_fail': 0, 'alert_sent': False}

# Same shape as above, for the auth-drift watchdog (added 2026-08-17).
_auth_drift_state = {'consec_fail': 0, 'alert_sent': False}

# How long that watchdog has been unable to tell. It runs every five minutes.
_auth_unproven_state = {'consec_fail': 0, 'alert_sent': False}
AUTH_UNPROVEN_LIMIT = 12

# Public Poker Near Me directory monitor. This deliberately observes the same
# API and published snapshot a visitor receives; it never refreshes or mutates
# either source. Samples remain bounded across the dispatcher process lifetime.
_pnm_collectors_state = {'consec_fail': 0, 'alert_sent': False}
_pnm_directory_health_state = {
    'consec_fail': 0,
    'alert_sent': False,
    'latencies_ms': deque(maxlen=96),
    # Venue IDs that differed between live and snapshot at the previous
    # completed comparison. A drift failure only continues a failure streak
    # when the budget is still exceeded by IDs that were ALREADY drifted then.
    'drift_ids': frozenset(),
}
_CONFIG_WARNINGS = []

def _env_number(name, default, caster, minimum, maximum):
    raw = os.environ.get(name, str(default)).strip()
    try:
        value = caster(raw)
        if value < minimum or value > maximum:
            raise ValueError('out of range')
        return value
    except (TypeError, ValueError):
        _CONFIG_WARNINGS.append(f'{name}={raw!r} is invalid; using {default}')
        return default

PNM_DIRECTORY_WARN_MS = _env_number('PNM_DIRECTORY_WARN_MS', 3000, int, 100, 120000)
PNM_SNAPSHOT_WARN_DAYS = _env_number('PNM_SNAPSHOT_WARN_DAYS', 21, int, 1, 365)
PNM_SNAPSHOT_MAX_DAYS = _env_number('PNM_SNAPSHOT_MAX_DAYS', 30, int, 2, 730)
PNM_MAX_DRIFT_COUNT = _env_number('PNM_MAX_DIRECTORY_DRIFT_COUNT', 5, int, 0, 10000)
PNM_MAX_DRIFT_PERCENT = _env_number('PNM_MAX_DIRECTORY_DRIFT_PERCENT', 2.0, float, 0.0, 100.0)
if PNM_SNAPSHOT_WARN_DAYS >= PNM_SNAPSHOT_MAX_DAYS:
    _CONFIG_WARNINGS.append('PNM snapshot warning age must be below the failure age; using 21/30 days')
    PNM_SNAPSHOT_WARN_DAYS, PNM_SNAPSHOT_MAX_DAYS = 21, 30

LOG_DIR.mkdir(parents=True, exist_ok=True)

# ─── PID file lock — prevents double-execution if launchd races or restart overlaps ──
import atexit
import fcntl

PID_FILE = LOG_DIR / 'openclaw-cron.pid'

def _acquire_pid_lock():
    """Bail out if another instance is already running."""
    try:
        # Opening with ``w`` truncates the incumbent process's PID before the
        # non-blocking flock can tell us that it owns the file. Acquire first,
        # then replace the diagnostic contents only after we hold the lock.
        fp = open(PID_FILE, 'a+')
        fcntl.flock(fp, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fp.seek(0)
        fp.truncate()
        fp.write(str(os.getpid()))
        fp.flush()
        atexit.register(lambda: PID_FILE.unlink(missing_ok=True))
        return fp  # keep file handle open to hold the lock
    except BlockingIOError:
        # Another instance holds the lock — exit silently
        import sys
        print(f"[openclaw-cron] Another instance is running (lock held). Exiting.", flush=True)
        sys.exit(0)

_pid_lock_fh = None



logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(LOG_FILE),
        logging.StreamHandler(),
    ]
)
log = logging.getLogger('openclaw-cron')
for _config_warning in _CONFIG_WARNINGS:
    log.warning(f'[config] {_config_warning}')


# ─── Alert de-duplication that SURVIVES A RESTART (2026-08-31) ────────────────
#
# WHY. The three watchdogs below each carried their own in-memory
# {'consec_fail', 'alert_sent'} dict. That state is destroyed on every process
# start, so a restart re-armed every alert and the next probe re-paged for a
# condition the operator had already been told about. It is not theoretical:
# `systemctl restart openclaw` runs several times a day (deploy-openclaw.sh,
# and any agent touching /etc/openclaw.env), and on 2026-08-31 a single
# three-hour CRON_SECRET drift produced FOUR identical SMS to Dan's phone —
# 09:15, 11:55, 13:45 and 13:55 UTC — one per restart, not one per incident.
# Repeat pages for a known condition are how an operator learns to ignore the
# alert that matters.
#
# WHAT. Alert state is written to disk after every watchdog run and reloaded at
# boot, and _alert() additionally refuses to repeat the SAME alert text for the
# same monitor inside ALERT_MIN_REPEAT_S. Two independent belts: the file
# covers the ordinary restart, the cooldown covers a wiped/unwritable file.
#
# WHAT THIS MUST NEVER BECOME: a mute. A NEW failure text pages immediately, a
# recovery ALWAYS pages (it is what closes the incident), and the cooldown is a
# floor on repetition, never a ceiling on detection — the ERROR lines in the
# journal are written on every single failing run regardless.
ALERT_STATE_PATH = Path(os.environ.get('OPENCLAW_ALERT_STATE',
                                       '/var/lib/openclaw/alert-state.json'))
ALERT_MIN_REPEAT_S = _env_number('ALERT_MIN_REPEAT_S', 21600, int, 60, 604800)

# ─── A LONG OUTAGE MUST NEVER GO QUIET ───────────────────────────────────────
# Until 2026-09-19 a CRITICAL_JOBS page fired ONCE per failure episode and the
# dispatcher then only logged, however long the fault lasted. Club Commander's
# login-bridge probe failed every hour from 2026-09-12 to 2026-09-18 - the
# Supabase service-role key had stopped being registered for the project - and
# that produced exactly one SMS, on the second hour, followed by six days of
# silence. The operator who missed that one message had no second chance, and
# nothing else on the estate was watching the key.
#
# So a still-failing critical job now pages AGAIN on an escalating ladder:
# an hour after the first page, four hours after that, then daily for as long
# as it stays broken. Escalating rather than fixed because the two ends of this
# are different failures - a job that flaps for twenty minutes must not become
# a pager storm, and a job that has been down for a week must not be silent.
# Each re-page carries how long the fault has been running, which is the fact
# that distinguishes "just broke" from "has been broken since Saturday".
CRITICAL_REPAGE_LADDER_S = (3600, 14400, 86400)   # 1h, then +4h, then daily

_alert_persist = {}

def _alert_state_load():
    """Best-effort. A missing or corrupt file must never stop the dispatcher."""
    global _alert_persist
    global ALERT_STATE_PATH
    if not ALERT_STATE_PATH.exists() and (LOG_DIR / 'alert-state.json').exists():
        ALERT_STATE_PATH = LOG_DIR / 'alert-state.json'
    try:
        _alert_persist = json.loads(ALERT_STATE_PATH.read_text(encoding='utf-8'))
        if not isinstance(_alert_persist, dict):
            raise ValueError('alert state is not an object')
        log.info(f'[alert] restored de-dup state for {len(_alert_persist)} monitor(s) '
                 f'from {ALERT_STATE_PATH}')
    except FileNotFoundError:
        _alert_persist = {}
        log.info(f'[alert] no prior state at {ALERT_STATE_PATH}; starting clean')
    except Exception as e:
        _alert_persist = {}
        log.warning(f'[alert] state unreadable ({type(e).__name__}: {e}); '
                    'starting clean — a repeat page is possible this cycle')


# Scheduler jobs can alert concurrently. Serialize the shared outbox and its
# atomic snapshot so two temp-file replacements cannot lose pending events.
_alert_lock = threading.RLock()

def _with_alert_lock(fn):
    @functools.wraps(fn)
    def locked(*args, **kwargs):
        with _alert_lock:
            return fn(*args, **kwargs)
    return locked


@_with_alert_lock
def _alert_state_save():
    # The service runs as the unprivileged `openclaw` user, which cannot create
    # /var/lib/openclaw itself on a box where the bootstrap never made it — and
    # an unwritable state file silently returns us to re-paging on restart,
    # which is the whole defect. So fall back to LOG_DIR, which the unit already
    # owns, rather than giving up.
    global ALERT_STATE_PATH
    for attempt, target in enumerate((ALERT_STATE_PATH, LOG_DIR / 'alert-state.json')):
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_suffix('.tmp')
            tmp.write_text(json.dumps(_alert_persist, sort_keys=True), encoding='utf-8')
            tmp.replace(target)
            if attempt:
                log.warning(f'[alert] {ALERT_STATE_PATH} is not writable; '
                            f'de-dup state now lives at {target}')
                ALERT_STATE_PATH = target
            return
        except Exception as e:
            last = f'{type(e).__name__}: {e}'
    # Losing the file costs a duplicate page, not a missed one. Never fatal.
    log.warning(f'[alert] could not persist state anywhere: {last}')


@_with_alert_lock
def _alert_bind(key, state):
    """Rehydrate one watchdog's in-memory dict from the persisted copy."""
    saved = _alert_persist.get(key) or {}
    state['_key'] = key
    if isinstance(saved.get('consec_fail'), int):
        state['consec_fail'] = saved['consec_fail']
    state['alert_sent'] = bool(saved.get('alert_sent'))
    # The re-page ladder has to survive a restart, or a systemd bounce during a
    # long outage silently resets the episode to "just paged" and the next
    # re-page is an hour further away than it should be. Absent keys stay
    # absent: state written before 2026-09-19 has none of these.
    for numeric in ('pages_sent', 'last_page_at', 'failing_since'):
        if isinstance(saved.get(numeric), (int, float)):
            state[numeric] = saved[numeric]
    return state


def _alert_jobname(key):
    """Extract the stable job/check scope name from an alert persistence key."""
    if not isinstance(key, str):
        return None
    trimmed = key.strip()
    if not trimmed or trimmed == 'unknown':
        return None
    if trimmed.startswith('critical:'):
        trimmed = trimmed[len('critical:'):].strip()
    return trimmed[:120] or None


def _drain_alert_outbox(entry, key=None, limit=20):
    delivered = 0
    pending = entry.setdefault('pending', [])
    fallback_jobname = _alert_jobname(key)
    while pending and delivered < limit:
        event = pending[0]
        if not _send_sms(
            event['body'],
            event_key=event['id'],
            recovery=event['recovery'],
            resolves=event.get('resolves'),
            jobname=event.get('jobname') or fallback_jobname,
        ):
            return False
        pending.pop(0)
        delivered += 1
        entry['last_digest'] = None if event['recovery'] else event['digest']
        entry['last_sent_at'] = time.time()
        entry['alert_sent'] = not event['recovery']
        _alert_state_save()
    return True


@_with_alert_lock
def _drain_all_alert_outboxes():
    # Independent of a retired/daily producer: retry on the five-minute health tick.
    deadline = time.monotonic() + 10
    for key, entry in list(_alert_persist.items()):
        if time.monotonic() >= deadline:
            break
        if not _drain_alert_outbox(entry, key=key, limit=1):
            break  # common transport is unavailable; preserve every remaining event


@_with_alert_lock
def _alert_flush(state):
    key = state.get('_key')
    if not key:
        return
    entry = _alert_persist.setdefault(key, {})
    entry['consec_fail'] = state.get('consec_fail', 0)
    entry['alert_sent'] = (
        bool(state.get('alert_sent'))
        if entry['consec_fail'] == 0
        else bool(state.get('alert_sent') or entry.get('alert_sent'))
    )
    for numeric in ('pages_sent', 'last_page_at', 'failing_since'):
        if numeric in state:
            entry[numeric] = state[numeric]
    pending = entry.setdefault('pending', [])
    jobname = _alert_jobname(key)
    # A condition can recover before its first delivery succeeds, or after the
    # five-minute outbox drain delivers firing while the caller's in-memory
    # alert_sent is still False. Keep the correlated recovery transition and
    # clear active_episode_id in both cases.
    has_pending_firing = bool(pending and not pending[-1]['recovery'])
    if state.get('consec_fail', 0) == 0 and (
        has_pending_firing or bool(entry.get('active_episode_id'))
    ):
        resolves = entry.pop('active_episode_id', None) or (
            pending[-1].get('id') if has_pending_firing else None
        )
        event_id = f'{resolves}:resolved' if resolves else str(uuid.uuid4())
        pending.append({'id': event_id, 'body': '[RESOLVED] ' + key,
                        'recovery': True, 'digest': None,
                        'resolves': resolves, 'jobname': jobname})
        entry['last_digest'] = None
    _alert_state_save()
    _drain_alert_outbox(entry, key=key)


@_with_alert_lock
def _alert(state, body, recovery=False):
    """Persist each transition before delivery; retry the same event receipt.

    A fresh failure following a recovery gets a new identity even when its
    text is identical. Firing re-pages within one episode reuse the episode's
    eventKey, and recovery emits `<episode_id>:resolved` with `payload.resolves`
    equal to the firing `episode_id` so the reliability controller correlates
    and auto-resolves the exact episode. Undelivered events survive restart.
    """
    key = state.get('_key', 'unknown')
    entry = _alert_persist.setdefault(key, {})
    jobname = _alert_jobname(key)
    digest = hashlib.sha256(body.encode('utf-8')).hexdigest()[:16]
    now = time.time()
    pending = entry.setdefault('pending', [])
    if not recovery and entry.get('last_digest') == digest and not pending:
        age = now - float(entry.get('last_sent_at') or 0)
        if age < ALERT_MIN_REPEAT_S:
            return True
    last = pending[-1] if pending else None
    event = last if last and last['digest'] == digest and last['recovery'] == recovery else None
    if event is None:
        if recovery:
            resolves = entry.pop('active_episode_id', None)
            if not resolves and last and not last.get('recovery'):
                resolves = last.get('id')
            event_id = f'{resolves}:resolved' if resolves else str(uuid.uuid4())
            event = {'id': event_id, 'body': body, 'digest': digest, 'recovery': True,
                     'resolves': resolves, 'jobname': jobname}
        else:
            episode_id = entry.get('active_episode_id')
            if not isinstance(episode_id, str) or not episode_id:
                episode_id = str(uuid.uuid4())
                entry['active_episode_id'] = episode_id
            event = {'id': episode_id, 'body': body, 'digest': digest, 'recovery': False,
                     'jobname': jobname}
        pending.append(event)
    # Clear the cooldown on recovery whether transport is online or offline.
    if recovery:
        entry['last_digest'] = None
    _alert_state_save()
    _drain_alert_outbox(entry, key=key)
    sent = event not in pending
    if sent:
        entry['last_digest'] = None if recovery else digest
        entry['last_sent_at'] = now
        _alert_state_save()
    return sent



# ─── All jobs: (path, trigger_kwargs) ─────────────────────────────────────────
# Phase 2A.4 Wave 1 (2026-04-24): renamed OVERFLOW_CRONS → ALL_CRONS and
# absorbed 18 previously-on-Vercel scrapers / content-gen / cleanup crons.
# See .memory/context/phase-2a4-wave-plan.md for the classification.
#
# Composition (35 jobs total):
#   Original overflow set (13): auto-settlement stack, license-reminders,
#     scraper-watchdog, venue-game-alerts, scraper-data-cleanup,
#     venue-review-prompts, tour-schedule-scraper,
#     scrape-charity-schedules, deploy-error-poll + 4 video-library-* SCRIPT_JOBS.
#   Restored orphan (1): hard-stop.
#   Wave 1 additions (18): scrapers, content generation, cleanup jobs that
#     were in vercel.json before this PR.
ALL_CRONS = [
    # ══ ORIGINAL OVERFLOW SET (was OVERFLOW_CRONS — in dispatcher since Phase 2A.1) ══
    # path                                  cron trigger kwargs
    ('/api/cron/auto-settlement',           dict(day_of_week='mon', hour=10, minute=0)),
    ('/api/cron/auto-settlement-distribute',dict(day_of_week='mon', hour=10, minute=10)),
    ('/api/cron/license-reminders',         dict(hour=9,  minute=0)),
    # Union -> club weekly square-up statement (2026-08-20).
    # Delivery is the CLUB MESSENGER, not email: the statement is written into
    # conversations + messages as message_type 'invoice' with the breakdown in
    # metadata, plus a notification that the existing trigger mirrors to push.
    # Nothing here sends mail.
    # fn_union_settlement_cascade round 4 already issues and delivers from
    # inside Postgres at Mon 00:10 UTC (pg_cron job union-weekly-rakeback-close);
    # this later fire is the safety net if that did not run. Both paths are
    # idempotent - one invoice per club per period, and message_sent stops a
    # statement going out twice - so the double-up costs nothing.
    # Route lives outside pages/api/cron/ on purpose: CLAUDE.md section 11.3
    # blocks net-new files there, so this uses the /api/news/digest pattern of
    # a CRON_SECRET bearer on a normal route.
    # 13:30, not 13:00 (2026-12-28): 13:00 UTC is 07:00 Central in winter, the
    # start of an engine cutover, and the route refuses while the platform is frozen.
    ('/api/club-arena/union-invoice?action=send', dict(day_of_week='mon', hour=13, minute=30)),
    # Owner welcomes are due ten minutes after active club admission.
    # The minute cadence dispatches due records without an extra five-minute wait.
    # Scheduled messages (2026-08-21). messenger_scheduled had been write-only
    # since it shipped: the UI queues a message and lists it, and nothing
    # anywhere ever selected a due row and sent it. fn_messenger_dispatch_
    # scheduled claims rows FOR UPDATE SKIP LOCKED so overlapping runs cannot
    # double-send, which makes the cadence safe to run often. Route lives
    # outside pages/api/cron/ for the same reason as the invoice job above.
    ('/api/messenger/dispatch-scheduled',         dict(minute='*')),
    # Club Commander login-bridge probe (2026-09-04). The Smarter.Poker ->
    # Commander handshake was broken for days on 2026-09-03 and nothing paged.
    # This is the probe's PRIMARY schedule (hub CLAUDE.md 10.9: never the
    # Claude scheduler; the GitHub cron in the commander repo is best-effort
    # and files the issue). The path is a HUB relay
    # (pages/api/internal/login-bridge-probe.js): it checks the same
    # CRON_SECRET bearer as every other job, then calls
    # commander.smarter.poker/api/internal/login-bridge-probe with a ticket
    # signed by SUPABASE_JWT_SECRET, which both Vercel projects hold by
    # construction. The first version pointed straight at the commander
    # rewrite and needed a CRON_SECRET COPY on the commander project; its
    # first live run 401'd on a drifted copy. Commander runs both legs
    # (structural + signed-in with its PROBE_LOGIN_* credentials), records the
    # run in cron_execution_log as /commander/internal/login-bridge-probe, and
    # records login-bridge failures through existing local diagnostics. The
    # relay returns Commander's status verbatim; two non-200s in a row page
    # (CRITICAL_JOBS).
    ('/api/internal/login-bridge-probe',            dict(minute=22)),      # hourly at :22 - off the quarter-hours
    # Provider account watch (2026-12-11, security swarm item 2, owner-approved:
    # "Build a daily (and on-demand) job"). Reads GitHub, Vercel and database
    # account state read-only and raises Production Alerts for a new token,
    # member, role, integration, ruleset or login role (Club Arena migration
    # 20261212000543 keeps the baseline). Hub route outside pages/api/cron
    # (section 11.3 cap). Daily 12:41 UTC (6:41 AM Chicago): off :00/:30, clear
    # of the :55 break. On demand: the same URL with ?trigger=on-demand.
    ('/api/internal/provider-account-watch',       dict(hour=12, minute=41)),
    # The important GitHub checks start on time (2026-12-28, owner-approved).
    # GitHub drops most scheduled runs of the Club Arena repository: on December
    # 27 its hourly production audit ran 5 times of 24 and its hourly security
    # audit 5 of 24. Each entry has the Hub send the repository_dispatch the
    # workflow already accepts; it starts a check and does nothing else. The
    # minutes are the workflows' own. GitHub's schedules stay as a backup.
    ('/api/internal/scheduled-github-check?check=production-integrity', dict(minute=19)),          # hourly
    ('/api/internal/scheduled-github-check?check=schema-integrity',     dict(minute=40)),          # hourly
    ('/api/internal/scheduled-github-check?check=estate-integrity',     dict(hour='*/4', minute=17)),
    # Club Commander urgent floor call phone alerts (2026-12-11). An urgent call
    # left unclaimed for one minute pushes to on-shift floor staff, and once to
    # managers and owners at three minutes. An open Floor Calls screen triggers
    # the check itself; this job covers rooms where none is open, so it must run
    # EVERY MINUTE (a slower cadence makes the one-minute alert late by that
    # much). Hub relay with a SUPABASE_JWT_SECRET relay ticket, like the probe
    # above; Commander never repeats an alert stage, so an overlapping or
    # repeated run sends nothing twice.
    ('/api/internal/commander-floor-call-alerts',   dict(minute='*')),     # every minute
    # Club Commander tournament watch (2026-12-14). Read-only checks of every
    # real room's tournaments through a hub relay with a SUPABASE_JWT_SECRET
    # relay ticket, like the floor call alerts above. LIVE (hourly at :13): each
    # running event's money report still loads, the cage has not paid out more
    # than the prize pool, and no more chips are on the tables than were ever
    # issued. MONEY (daily 09:29 UTC, 3:29 AM Chicago, after the rooms close):
    # every event finished in the last 36 hours closes out with nothing over or
    # short. Commander answers 500 when a check fails, which is what pages.
    ('/api/internal/commander-tournament-watch-live',  dict(minute=13)),
    ('/api/internal/commander-tournament-watch-money', dict(hour=9, minute=29)),
    # Club Commander cashier probe and cage reconciliation (2026-12-18, owner
    # instruction). PROBE (hourly at :42): in a sandbox room that can never be a
    # real one, scan a card, register it into a tournament, take the buy-in, then
    # undo both, through Commander's production route handlers. RECONCILIATION
    # (daily 11:10 UTC, 5:10 AM Chicago standard): the Cashier page, Close Day,
    # the Z report and the raw ledger must agree on yesterday's drawer; read-only.
    # Hub relay with the same probe ticket as the login-bridge probe. Commander
    # answers 500 when a step fails, which is what pages.
    ('/api/internal/commander-cashier-probe',          dict(minute=42)),
    ('/api/internal/commander-cage-reconciliation',    dict(hour=11, minute=10)),
    # Club Commander Phase-3 operational maintenance and pre-Friday canary (2026-12-27).
    # Off-peak daily telemetry retention (10:17 UTC) and credential expiry watch (10:23 UTC),
    # plus weekly Thursday pre-Friday full sandbox lifecycle canary (11:15 UTC).
    ('/api/internal/commander-telemetry-retention',    dict(hour=10, minute=17)),
    ('/api/internal/commander-credential-expiry-watch',dict(hour=10, minute=23)),
    ('/api/internal/commander-sandbox-canary',         dict(day_of_week='thu', hour=11, minute=15)),
    # Club Commander tournament player reminders (2026-12-14, Phase 6). Players
    # who pre-registered and left "Remind Me Before It Starts" on get an app
    # push, text or email shortly before the event starts. Same hub relay and
    # SUPABASE_JWT_SECRET relay ticket as the floor call alerts above; Commander
    # records each reminder it sends, so an overlapping or repeated run sends
    # nothing twice.
    ('/api/internal/commander-tournament-alerts',    dict(minute='*/5')),  # every five minutes
    # Club Commander automated member retention messages (2026-12-14). Sweeps
    # opted-in rooms hourly at :37 (clear of :00/:15/:30/:45 and the :50-:03
    # database break window) for almost-next-tier, tier-up, and membership
    # expiring notifications while enforcing RG suppression and opt-outs.
    ('/api/internal/commander-member-messages',      dict(minute=37)),     # hourly at :37
    # Club Arena table-socket probe (2026-09-06, Realtime Programme phase 6).
    # A synthetic client that does what a PLAYER does: signs in, opens a real
    # WebSocket to a table that is dealing, and waits for the first SNAPSHOT.
    #
    # It exists because on 2026-09-03 every Club Arena table said "Reconnecting
    # To The Table" for twenty-two hours while every monitor stayed green -
    # /api/health (the engine was healthy), the lobby (PostgREST checks a JWT's
    # signature, not its session) and login-probe (GoTrue was issuing tokens
    # perfectly; this platform's own cron was revoking them a moment later).
    # None of them opened a socket, which is the only thing a player does.
    #
    # Every 5 minutes, offset off the quarter-hours (login-probe) and off :22
    # (the login-bridge probe above). It is deliberately NOT paused for the
    # :55 maintenance break: the engine is genuinely away for two to three
    # minutes of every hour, and a probe that looks away for exactly that
    # window is blind to the restart handoff phase 4 exists to protect. The
    # ONE run that lands inside the break is expected to fail, which is why
    # CRITICAL_JOBS pages at THREE consecutive failures rather than two - the
    # break can eat one run, never three.
    ('/api/cron/table-socket-probe',                dict(minute='3,8,13,18,23,28,33,38,43,48,53,58')),
    # ('/api/cron/union-rakeback', ...) — RETIRED 2026-08-20. Double-payer.
    # The union 90/10 weekly rakeback is paid by the ENGINE:
    # RakebackSettlerService.runUnionWeeklyRakeback() calls
    # fn_union_weekly_rakeback_close_all every settler cycle (90% of each
    # club's own contribution basis, union keeps 10%, idempotent per
    # (union, ISO week), self-healing for missed Mondays). The workers route
    # /cron/union-rakeback instead drained 100%% of union_wallets.rake_wallet
    # and split it by commission-rate WEIGHT (50/50 for two clubs at 0.90) —
    # wrong amount, wrong allocation, and a second payer on the same wallet.
    # It only ever no-op'd because it read the dead unions.rake_wallet column;
    # the 2026-08-19 wallet-read fix armed it, so 2026-08-24 10:20 would have
    # been its first real (double) payment. Do not re-add a schedule for it —
    # same two-schedulers lesson as news-digest (CLAUDE.md section 11.4).
    ('/api/cron/scraper-watchdog',          dict(hour='*/2', minute=0)),
    ('/api/cron/venue-game-alerts',         dict(minute=0)),          # every hour
    ('/api/cron/scraper-data-cleanup',      dict(hour=3, minute=0)),
    # Personal Assistant lifecycle retention. The normal assistant route is
    # outside pages/api/cron because that directory has a strict CI file cap.
    ('/api/assistant/retention-maintenance', dict(hour=3, minute=17)),
    # Personal Assistant consolidated maintenance (stalled audit recovery,
    # due spaced-repetition nudges with 72h throttle, and weekly coaching digest
    # with 7-day throttle).
    ('/api/assistant/maintenance-jobs',      dict(minute='*/15')),
    ('/api/cron/venue-review-prompts',      dict(hour='*/6', minute=0)),
    # RETIRED 2026-10-15: /api/cron/tour-schedule-scraper (workers /cron/tour-schedule-scraper).
    # Its configuration tables tour_schedule_sources and tour_schedule_registry
    # have never held a row (created 2026-04-26; the on-disk JSONs they replaced
    # were never migrated), so every run scraped zero tours and paged
    # ScraperCritical "produced no output - possible config error"; its output
    # table tour_event_details was last written 2026-04-08. Tour stops are
    # scraped by the local tours runtime (scripts/tour_stealth_scraper.py:
    # tour_source_registry -> tour_stop_events). Recorded in Club Arena
    # ca_retired_cron_jobs (migration 20261015095255) so the silence alerts
    # stop waiting for it. Do not re-add it without seeding its tables.
    ('/api/cron/scrape-charity-schedules',  dict(day='*/3', hour=3, minute=0)),
    ('/api/cron/deploy-error-poll',         dict(minute='*/2')),       # every 2 min — autopilot build error detector
    # ── Club dashboard stats upkeep (2026-08-19) ──────────────────────────
    # Drains the club_member_daily_stats rebuild backlog and rolls
    # club_hand_daily forward. New hands are already exact via the
    # hand_history trigger; this is for HISTORY — 7,281 tables across the two
    # largest clubs were never rebuilt and the biggest holds 75,211 hands,
    # more than one statement can do inside any workable timeout. The drain is
    # time-boxed and resumable (cursor in club_stats_rebuild_log), so a run
    # that stops mid-table simply continues next time.
    ('/api/cron/club-stats-maintenance',    dict(minute='*/15')),
    # ── Player restriction housekeeping (2026-09-04, Phase 4) ─────────────
    # Two idempotent passes on ca_player_restrictions and the observation log
    # beside it: mark run-out restrictions expired, and prune observations
    # older than 30 days.
    #
    # THE EXPIRY PASS CHANGES NO BEHAVIOUR and its absence is not an outage.
    # expires_at is the clock and status is only the intent, so
    # fn_ca_player_restricted - the reader every guard calls - already treats
    # a run-out row as not binding, and fn_ca_player_restrict retires a stale
    # row itself. Nobody is ever restricted a second past their expiry. What
    # the sweep buys is an honest LIST: without it the console shows `active`
    # against somebody who is not restricted.
    #
    # THE PRUNE PASS IS THE ONE WITH A CLOCK ON IT. While
    # ca_operator_policy.restrictions_enforced is false, every entry a
    # restriction would have refused is recorded and allowed through - and the
    # fleet re-seats continuously, so one restricted horse writes a row per
    # seating attempt forever, with two indexes riding along on every insert.
    # PHASE4-CONTRACTS section 2 promised "retained by age"; this delivers it.
    #
    # HOURLY AT :20, not on the quarter hour. spin-sweep's note above records
    # what the :00/:15/:30/:45 pile-up cost it (an 8s statement timeout on a
    # 2.1s query), and :20 is also well clear of the :55 maintenance break,
    # when the platform is frozen and every table is parked.
    ('/api/cron/restriction-maintenance',   dict(minute=20)),
    # ── Spin reserve backstop (2026-08-20) ────────────────────────────────
    # fn_spin_sweep_unbooked settles any Spin that ran without booking its
    # rake + reserve movements. That failure mode throws nothing and logs
    # nothing: the game runs, the players are paid, and the ledger row simply
    # is not there. An absence raises no alert, so three live spins ran
    # unbooked after the 2026-08-20 cutover and were found only by querying
    # for the gap. The sweep is idempotent, so a schedule costs nothing; it
    # existed but only ever ran when a human typed it.
    # The handler also reports a thin or short reserve pool, which is the
    # other silent failure here — a draining pool does not error, its ladder
    # just collapses toward 2x/3x and players notice before anyone else does.
    # 30-minute lookback deliberately overlaps two runs.
    ('/api/cron/spin-sweep',                dict(minute='7,22,37,52')),  # OFF THE QUARTER-HOUR (2026-09-03): at :00/:15/:30/:45 it shared the database with every other quarter-hour job and its double-deal check (2.1s alone) hit the 8s statement timeout; 7 minutes later it has the box to itself.
    # ── Waitlist TTL sweep (2026-08-30; cadence corrected 2026-08-31) ────
    # fn_offer_open_seat applies both waitlist TTLs already, but only when a
    # seat opens AT THAT TABLE. On a table nobody leaves, nothing runs: the
    # lobby's "Waiting N" counts people who left days ago, and a player whose
    # seat offer lapsed is never told — they just stop being in the line. This
    # reaches those tables, with the same two rules and the same notification,
    # so a sweep and an offer cannot disagree.
    #
    # EVERY MINUTE, not every ten. The offer used to last three minutes and a
    # ten-minute sweep was the cheap way to announce a lapse. Dan's 2026-08-31
    # rule makes the offer a SIXTY-SECOND exclusive hold, and the sweep is now
    # what hands the seat to the next player in line (fn_sweep_stale_waitlists
    # calls fn_offer_open_seat). At */10 a queue could therefore sit still for
    # ten minutes behind a sixty-second hold nobody claimed — the seat open,
    # the next player waiting, and nothing moving. The scan is bounded to 200
    # tables and touches only rows with a live queue, so a per-minute tick on
    # an empty waitlist is one cheap RPC.
    ('/api/cron/waitlist-sweep',            dict(minute='*')),
    # ── Phase 49 (2026-05-05) — two-track trivia refill: RETIRED 2026-11-30 ─
    # '/api/cron/generate-trivia-questions' (the workers port, every 4 hours)
    # had inserted nothing for months. The one question generator is
    # pages/api/cron/generate-trivia.js on Vercel, whose output goes through
    # verification before it can be served. Do not re-add the workers job.
    # Recorded in Club Arena ca_retired_cron_jobs (migration 20261202003459) so
    # v_openclaw_job_staleness / OpenClawJobsHaveGoneSilent stays clear.
    # Pool health watchdog — reports counts vs 1500 target, raises alerts
    # if any category drops below 60-day floor (1,200) or any difficulty
    # bucket below 60% of target.
    ('/api/cron/trivia-pool-monitor',       dict(hour=6, minute=15)),
    # ── Phase 52 (2026-05-05) — daily Grok question quality audit ────────
    # Audits up to 200 un-verified Grok-generated questions per run using
    # Grok-3 (full model) as the fact-checker. Bumps quality_score for
    # verified-correct (→ 9), soft-excludes incorrect (→ 2, below the
    # minQualityScore=6 gameplay floor), surfaces uncertain (→ 5) for
    # human review via /admin/trivia-pool. Cost ~$0.50/day. Schedule:
    # daily 09:00 UTC, before peak user hours.
    ('/api/cron/trivia-quality-audit',      dict(hour=9, minute=0)),
    # ── Phase 54 (2026-05-05) — quality-hardening cron set ──────────────
    # Embedding backfill: every 2 hours, embed up to 100 un-embedded
    # questions for pgvector dup detection.
    ('/api/cron/trivia-embed-backfill',     dict(hour='*/2', minute=15)),
    # Theme tag backfill: every 2 hours, tag up to 50 un-themed questions
    # via grok-3-mini for diversity tracking.
    ('/api/cron/trivia-theme-backfill',     dict(hour='*/2', minute=45)),
    # Player-success retag: daily 11:00 UTC. Retags difficulty + demotes
    # questions whose times_correct/times_shown signal mislabeling or
    # high skip rate.
    ('/api/cron/trivia-player-retag',       dict(hour=11, minute=0)),
    # Regression tests: daily 11:30 UTC. Position bias, length parity,
    # theme density. Writes to trivia_regression_runs; admin dashboard
    # surfaces failures.
    ('/api/cron/trivia-regression-tests',   dict(hour=11, minute=30)),
    # ── 2026-04-24 — restored from orphan audit ──────────────────────────
    # hard-stop auto-closes commander_tables at each venue's hard_stop_time.
    # Has 1 opted-in venue (id=1996, 02:00 UTC) with 34 in_use tables at
    # audit time. Lost its schedule some time before 2026-04-24 — was in
    # neither vercel.json nor this file. Idempotent: the handler checks
    # current_time vs hard_stop_time per-venue, closes matching tables.
    # See .memory/context/cron-handler-orphans.md for full forensics.
    ('/api/cron/hard-stop',                 dict(minute='*/1')),       # every minute — enforces venue hard_stop_time
    # ── 2026-04-29 — Auto-transcode HEVC/.mov uploads to H.264 MP4 ────────
    # iPhone records video as H.265/HEVC in .mov containers; Chrome and
    # Firefox desktop can't decode HEVC. The trigger fn_queue_video_transcode
    # marks new uploads as transcode_status='queued' and this cron handler
    # picks ONE per minute, runs ffmpeg, and updates the post + reel mirror.
    # Idempotent: returns {processed:0} immediately when nothing is queued.
    ('/api/cron/transcode-videos',          dict(minute='*/1')),       # every minute — drains video transcode queue
    # ── Storage hygiene — orphan upload cleanup (PHASE-D 2026-05-03) ──
    # Once daily at 03:30 UTC. Sweeps the social-media bucket for objects
    # older than 24h with no corresponding social_posts/social_reels row,
    # deletes them up to a 200-object cap per run. Dry-run available via
    # ?dry=1 query param.
    ('/api/cron/cleanup-orphan-uploads',    dict(hour=3, minute=30)),
    # ── Video Library — daily fresh content from all 25 creators (SCRIPT_JOBS) ──
    ('/api/cron/video-library-scraper',     dict(hour=6, minute=0)),   # Daily 6am UTC — RSS ingest
    ('/api/cron/video-library-enrichment',  dict(minute='*/10')),      # Durable bounded Phase 4 jobs
    ('/api/cron/video-reel-candidates',     dict(minute='5,15,25,35,45,55')), # Phase 5 after enrichment
    ('/api/cron/video-native-studio',       dict(minute='8,18,28,38,48')), # Phase 6 bounded rights-cleared renders
    ('/api/cron/video-library-reels',       dict(hour=7, minute=0)),   # Daily 7am UTC — Sync reels

    # ══ WAVE 1 (2026-04-24 — migrated from vercel.json; see phase-2a4-wave-plan.md) ══
    # Scrapers (read-only ingest into Supabase, upsert on unique keys)
    ('/api/cron/scrape-sports-clips',             dict(hour=4, minute=0)),
    # ── Phase 4 (2026-09-06) — poker gets the renewing supply sports had ────
    # Measured over seven live days: sports drew 285 posts from a pool of
    # 8,271 scraped clips while poker drew 245 from a frozen array of 150,
    # using 114 of them in one week. The ledger then refused each for thirty
    # days, so horses fell through to sports and a POKER platform posted 53.8%
    # sports. Twice a day rather than the sports scraper's once, because the
    # poker pool starts at 113 live clips and has the further to climb; it
    # walks 25 channels per run, least-recently-scraped first.
    ('/api/cron/scrape-poker-clips',              dict(hour='5,17', minute=20)),
    # Hourly, 40 clips a run: the whole pool is re-asked well inside a week.
    # Probing the 149 hard-coded clips found 36 dead (22 gone, 14 embedding-
    # disabled) that had been postable for months, because the only validity
    # cache was a Map in process memory that died with the container.
    ('/api/cron/revalidate-poker-clips',          dict(minute=40)),
    # Both Phase 4 defects were silent for weeks and both were found by a
    # person reading rows. A queue that stops draining and a pool that stops
    # growing look exactly like a quiet week.
    ('/api/cron/content-supply-watchdog',         dict(minute=50)),
    # /api/cron/scrape-venue-info?batch=1..5 RETIRED 2026-04-25 (Phase 2B.3
    # partial cleanup). Superseded by .github/workflows/venue-scraper.yml +
    # daily_venue_scraper.py which has been the actual scraper since
    # before this dispatcher existed. The .js handler was an unused parallel
    # implementation. Handler file deleted from pages/api/cron/ in same
    # commit. No code outside this file referenced the route.
    # RETIRED 2026-09-04: /cron/venue-tournaments on workers host is retired.
    # Reasons:
    # 1. Scraping 50+ casino/venue websites from worker datacenter IPs triggers
    #    Cloudflare bot challenges and connection resets (RemoteDisconnected).
    # 2. Sequential execution exceeds HTTP keepalive limits (>100s runtime).
    # 3. Upsert targets a dropped legacy constraint and omits NOT NULL provenance columns.
    # 4. Charity schedules are handled cleanly by scrape-charity-schedules at 03:00 UTC.
    # ('/api/cron/venue-tournaments',               dict(hour=4, minute=0)),
    ('/api/cron/refresh-venue-json',              dict(hour=5, minute=0)),   # cache refresh
    ('/api/cron/news-scraper',                    dict(hour='*/2', minute=0)),
    # Nightly 2:20 AM Chicago: copies news pictures to our storage, swaps any
    # definitely broken picture (news or magazine) for a placeholder or the
    # magazine plate, and hides stories whose page is gone. Workers-only
    # (smarter-poker-workers src/routes/image-health-sweep.ts).
    ('/api/cron/image-health-sweep',              dict(hour=8, minute=20)),
    ('/api/cron/cardplayer-scraper',              dict(hour='*/2', minute=5)),
    # RETIRED 2026-10-15: /api/cron/pokernews-videos (workers /cron/pokernews-videos).
    # It answered HTTP 500 every 3 hours from 2026-09-30: no PokerNews
    # content_author exists, the importer correctly refuses to attribute
    # official items to a horse, and its RSS source now answers 404.
    # PokerNews is already an active source in the content_sources registry
    # (handle @PokerNews), so this duplicated work that lives there. Recorded in
    # Club Arena ca_retired_cron_jobs (migration 20261015035957) so the
    # silence alerts stop waiting for it. Do not re-add it; the registry
    # source is the PokerNews path.
    ('/api/cron/poker-news',                      dict(hour='*/4', minute=15)),
    # Licensed Global Poker Index feed adapter. The normal /api/news path is
    # deliberate: policy forbids adding a net-new pages/api/cron route.
    ('/api/news/sync-poy',                         dict(hour=12, minute=15)),
    # Content generation (upserts daily challenge/question rows; safely re-generatable)
    ('/api/cron/trivia-daily-generator',          dict(hour=5, minute=59)),
    ('/api/cron/memory-matrix-daily-challenge',   dict(hour=6, minute=0)),
    ('/api/cron/training-daily-challenge',        dict(hour=6, minute=5)),
    ('/api/cron/daily-challenges',                dict(hour=0, minute=5)),
    ('/api/cron/content-health-check',            dict(hour=6, minute=0)),   # self-healing monitor
    # Log / state cleanup
    ('/api/cron/purge-idempotency-keys',          dict(hour=8, minute=30)),
    # RETIRED 2026-09-06: the legacy PvP cleanup made settlement decisions in
    # a separate worker path. Competitive Trivia remains fail-closed while the
    # single atomic settlement authority is built and verified.

    # ══ WAVE 2 (2026-04-24 — migrated from vercel.json; see phase-2a4-wave-plan.md) ══
    # Horses infrastructure. Fleet Content Programme phase 1 (2026-09-05,
    # workers docs/FLEET-CONTENT-PROGRAMME.md): the ten horse-batch fires
    # (100 posts/day from the 100 lowest-UUID horses) are replaced by ONE
    # hourly fleet route that asks "who is due now?" across all 1,000.
    # horses-social-all moves to hourly because its gate is now the horse's
    # awake hour, not a minute slot that only :00 fires could hit. :10 and
    # :30 keep both clear of the Club Arena :55 maintenance break and of the
    # :00 pile-up.
    ('/api/cron/horse-posts',                     dict(minute=10)),          # hourly, whole fleet
    # Dedicated video-only producer. It is intentionally separate from the
    # globally disabled mixed content engine and publishes only approved,
    # freshly verified poker/sports YouTube embeds through one atomic RPC.
    # The database's 20-hour per-horse guard makes the hourly scan safe while
    # allowing the full 1,000-horse fleet to contribute over the day.
    ('/api/cron/horse-video-reels',               dict(minute=25)),          # hourly, whole fleet, video modes only
    ('/api/cron/horses-social-all',               dict(minute=30)),          # hourly, whole fleet
    # Fleet Content Programme Phase 6. The handler and every Phase 6 mode
    # fail closed; while approval rows are disabled this is a measured no-op.
    ('/api/cron/phase6-content',                  dict(minute=20)),  # hourly; each mode still enforces its own approval and publication cap
    # Fleet Content Programme Phase 7 (interactive puzzles and grounded
    # stories). Hourly at :40, clear of :10, :25, :30 and the :55 Club Arena
    # break. Each fire reveals the puzzles that are due (owed to the humans
    # who answered) and then publishes per enabled mode. Every Phase 7 mode
    # row ships disabled, so until the owner approves one this is a
    # measured no-op, exactly like Phase 6. Not a CRITICAL_JOB for 7.1.
    ('/api/cron/phase7-content',                  dict(minute=40)),          # hourly; due reveals, then capped publishing
    # Fleet Content Programme Phase 9 (the hand replay renderer). Hourly at
    # :35 (offset from horse-video-reels at :25 so both never fire in the same
    # minute): the workers route picks ONE winning hand from the fleet's own
    # review table and enqueues one hand_clip_jobs row; the Vercel cron
    # /api/cron/render-hand-clips renders it within the next few minutes.
    # The hand_clip mode row ships disabled, so until the owner approves it
    # the rendered clip stays ready and unpublished. Not a CRITICAL_JOB.
    ('/api/cron/phase9-content',                  dict(minute=35)),          # hourly; one clip enqueue, bounded by the fleet slot
    # Fleet Content Programme Phase 10 (one engine, measured): the weekly
    # digest. Monday 09:30 UTC; the workers route reads the same
    # fn_fleet_content_metrics the horses admin page shows, plus the
    # engine switch and every mode row, and mails one plain-text summary
    # through Resend. Read-only: it writes nothing but the mail, and when
    # FLEET_DIGEST_EMAIL is unset on the workers VM it records
    # skipped: recipient_unset, by design. Not a CRITICAL_JOB: an absent
    # Monday mail is itself the signal.
    ('/api/cron/fleet-weekly-digest',             dict(day_of_week='mon', hour=9, minute=30)),
    ('/api/cron/horses-social-friends',           dict(hour='*/6', minute=15)),
    ('/api/cron/horses-stories',                  dict(minute='5,20,35,50')),
    # RETIRED 2026-09-06: both legacy Trivia tournament lifecycle schedules
    # predate the server-owned nightly engine. Phase 1 keeps competitive play
    # fail-closed; Phase 6 will add one versioned 8 PM America/Chicago job.
    # User-facing reports / analytics aggregates
    ('/api/cron/training-daily-report',           dict(hour=8, minute=0)),
    # Phase 3 Training cache truth contract. Runs after daily Training content
    # generation and reports any seal, lineage, source, or counter drift as a
    # failed OpenClaw run. The worker invokes the database-owned atomic audit.
    # A second idempotent pass closes the one-shot failure mode proved on
    # 2026-09-08, when transient database contention timed out the 08:10 pass.
    ('/api/cron/training-cache-drift-audit',      dict(hour=8, minute=10)),
    ('/api/cron/training-cache-drift-audit',      dict(hour=8, minute=25)),
    # commander-daily-aggregate retired 2026-12-25: it never stored a day. Commander's
    # /api/internal/commander-cage-reconciliation (below) stores them now.
    ('/api/cron/freeroll-qualification-sync',     dict(hour='*/6', minute=0)),

    # ══ WAVE 3 (2026-04-24 — highest-risk; closes Phase 2A) ══════════════════
    # ledger / diamond economy / identity. Each has its own idempotence
    # guarantees inside the handler (unique keys, cursor-based writes, flag
    # columns). Running on a schedule with no variance to reconcile == no-op.
    ('/api/cron/ledger-reconcile',                dict(hour=8, minute=0)),
    ('/api/cron/vip-status-check',                dict(minute=0)),          # every hour
    # VIP STIPEND - repointed 2026-09-01. Was '/api/cron/vip-diamond-stipend'
    # monthly at 00:05, routed to the workers copy of a handler that had been
    # deleted from this repo on 2026-04-25. That handler paid 500 diamonds on
    # `profiles.is_vip = true AND vip_expires_at > now()` with NO payment check
    # of any kind, so it paid the 30-day signup trial, the phone-verification
    # grant, and the 1,000 horses that migration 20260311_horses_lifetime_vip
    # gave lifetime VIP for feature access. It paid 12 such accounts (6,000
    # diamonds) before this, every one with zero rows in vip_subscriptions.
    #
    # '/api/cron/vip-stipend' is the documented control. Its recurring leg pays
    # only accounts holding a live paid Stripe subscription. Its separate
    # Lifetime leg issues the owner-approved 2,000-Diamond monthly lot through
    # The Mint and expires unused lot value after 90 days. Read that file's
    # header before changing this.
    #
    # DAILY, not monthly, and that is deliberate. The handler is idempotent per
    # user per calendar month (reference_id `vip_stipend_<user>_<YYYY-MM>` plus
    # award_diamonds_v2's own month guard), so a repeat returns 'duplicate' and
    # costs nothing. Monthly was silently fragile: misfire_grace_time is 300s,
    # and this dispatcher was down 2026-08-31 11:31 -> 2026-09-01 17:01 and
    # again 2026-06-14 -> 2026-07-18, so the 00:05 instant was missed outright
    # in both July and September. Daily also means someone who subscribes on
    # the 2nd is paid on the 2nd rather than waiting thirty days.
    #
    # CHICAGO TIME, OUTSIDE EVERY BREAK (2026-12-25). It ran at 09:00 UTC, which
    # is 3 AM in Chicago in winter and 4 AM in summer. The platform is in its
    # maintenance break at 1, 4, 7 and 10 o'clock Chicago time, and a break
    # refuses the owed renewal chips this job retries. From March to November
    # that retry would have been refused every day.
    ('/api/cron/vip-stipend',                     dict(hour=5, minute=20, timezone='America/Chicago')),   # daily 5:20 AM Chicago - idempotent per user per month  # ONLY scheduler since 2026-09-03: the vercel.json copy ('0 9 1 * *') was removed - same path, same instant on the 1st, two callers.
    ('/api/cron/collusion-scan',                  dict(minute='*/30')),       # every 30 min — 4-pattern detector incl. TIMING_CORRELATION (x67c)
    ('/api/cron/chip-supply-snapshot',            dict(minute=0)),           # hourly — M4 chip-conservation series. fn_snapshot_chip_supply existed but was never scheduled: ONE row (2026-08-08), so deltas stayed NULL and nothing ever reconciled.
    # ('/api/cron/solver-watchdog', dict(minute=20)) — RETIRED 2026-08-27.
    #
    # It ran hourly and returned HTTP 500 on 222 of its last 224 runs. Last
    # success 2026-08-18 02:12; nothing alerted on nine days of failure, which
    # is a pointed thing to be true of a watchdog.
    #
    # It never worked in its new home. The route moved to smarter-poker-workers
    # in Phase 2B, and its recording leg writes cron_health_log — a table NO
    # workers route has ever successfully written to. Every one of the fifteen
    # crons currently writing there is a World Hub monolith route under
    # pages/api/cron/. The route fails hard on that write by design ("a monitor
    # whose recording leg can fail silently is not a monitor"), so it 500s every
    # hour instead. solver_status compounds it: RLS enabled, ZERO policies, so
    # any client that is not service_role reads no machines at all.
    #
    # THE STALL IT WATCHED IS REAL AND STILL RUNNING — World Hub issue #820:
    # 6,633,013 v2 spots outstanding and no v2 solve since 2026-08-15
    # 09:57. That is recorded as an issue rather than left to a messenger that
    # cannot deliver. The solver runs on LAN machines this codebase cannot
    # reach, so the watchdog could never have fixed it either.
    #
    # To bring it back: give the workers service a client that can write
    # cron_health_log (service_role bypasses RLS; the single policy there is
    # admin-only and there is no service_role policy), add a policy to
    # solver_status, and re-add this line. Do not re-add it before that.

    # ══ WAVE 4 — Live Streaming Infrastructure (2026-04-28) ═══════════════════
    # Zombie cleanup: marks stale live streams (>6h) as ended, cleans viewers.
    # Reminders: notifies followers 15 minutes before a scheduled live starts.
    ('/api/cron/live-cleanup',                    dict(minute='*/5')),       # every 5 min
    # BUG-FIX-LIVE-LIST-8b backstop: 60-second stale-stream cleanup.
    # Complements /api/cron/live-cleanup (which handles 6h+ zombies via
    # cleanup_zombie_streams). This one runs fn_auto_end_stale_streams(60)
    # every 5 minutes so streams that disconnect at low-traffic hours are
    # caught even when no users are loading the social-media feed.
    ('/api/cron/cleanup-stale-streams',           dict(minute='*/5')),       # every 5 min
    ('/api/cron/live-reminders',                  dict(minute='*/5')),       # every 5 min
    # Micro Task reminders (owner order, 2026-12-25): 5:11 and 6:11 PM Central in
    # winter, an hour later in summer. The database allows one a player a day, so
    # the second run only reaches whoever the first did not.
    ('/api/cron/live-reminders?mode=micro-tasks', dict(hour='23,0', minute=11)),
    # Growth Lead Engine Phase 4/7 multiplexed lifecycle, public harvester & 9:05 AM CT morning playbook
    ('/api/cron/live-reminders?mode=growth-events', dict(minute='14,44')),
    ('/api/cron/live-reminders?mode=growth-harvester', dict(minute=26)),
    ('/api/cron/live-reminders?mode=growth-morning-playbook', dict(hour=9, minute=5, timezone='America/Chicago')),
    # STREAM-POLISH-R4 STORY-EXPIRY-1: hard-delete stories whose
    # expires_at + 24h grace has elapsed. Audit found ~23k expired
    # rows accumulated because nothing was actually deleting them.
    ('/api/cron/cleanup-expired-stories',         dict(minute='17', hour='*/6')),  # every 6 hours, off-the-hour

    # ── Social Page Completion Nudge (2026-05-14) ─────────────────────────
    # Finds social_pages with missing avatar_url / cover_url / description,
    # inserts an in-app notification for the owner_id nudging them to finish
    # their profile. 7-day dedup via social_pages.metadata.nudge_sent_at.
    # Every 3 days at 17:30 UTC: 11:30 AM Central, 12:30 PM in summer. It rings
    # phones, so it keeps the promotional hours (at 09:30 UTC it rang at 3:30 AM).
    ('/api/cron/social-page-completion-nudge',    dict(day='*/3', hour=17, minute=30)),

    # ── Welcome-back chips (Dan 2026-11-04) ───────────────────────────────
    # Every real player who signed up 24+ hours ago and has not played a hand
    # is paid 25 free chips from the Midway Union promo wallet and told by
    # push, email and text. The database pays and raises the push
    # (fn_sp_signup_welcome_back_run, idempotent per player); the route sends
    # the email and the text. Hourly, off the top of the hour so it never
    # shares the :00 crowd or the :50-:03 UTC break window.
    ('/api/cron/signup-welcome-back',             dict(minute=17)),
    # Meta OAuth, Graph API version & Pixel health canary (2026-12-19):
    # daily observation-only probe verifying App 838993589254717 stays Live,
    # anonymous Facebook IAB OAuth returns no "App not active" error, Graph API
    # version has not drifted, homepage Meta tags are intact, and /data-deletion
    # returns HTTP 200. Off the top of the hour and away from :50-:03.
    ('/api/cron/meta-oauth-canary',               dict(hour=13, minute=23)),
    # Daily Micro Task catalog refresh at 4:00 AM America/Chicago (owner,
    # 2026-12-23: drop the hourly sync). Fires at 09:07 UTC under CDT and
    # 10:07 UTC under CST. The handler no-ops unless Chicago hour is 4.
    # The other hours are the light refresh through the day (owner, 2026-12-25):
    # what is still listed, and at what price. Same handler, about every 4 hours.
    # Never vercel.json. Off the :00 crowd and the :50-:03 UTC break.
    ('/api/cron/micro-task-sync',                 dict(hour='1,5,9,10,13,17,21', minute=7)),
    # Monday owner operations (2026-12-27). Open Claw fires Monday 14:17 and
    # 15:17 UTC so one of those is morning in Chicago under CST and CDT. Each
    # handler no-ops unless the Chicago weekday is Monday. Match runs first so
    # the summary can name mismatches. Never vercel.json.
    ('/api/cron/micro-task-weekly-payout-match',  dict(day_of_week='mon', hour='14,15', minute=17)),
    ('/api/cron/micro-task-weekly-owner-summary', dict(day_of_week='mon', hour='14,15', minute=37)),


    # ══ WAVE 5 — Club Arena platform crons (Round 9 + X7.4, 2026-04-29) ═════
    # Wired in Round 23 of the relaunch sweep. All 7 handlers existed in
    # smarter-poker-workers/src/routes and were route-registered in workers
    # index.ts, but never scheduled by Open Claw — meaning manual curl
    # worked but the auto-fire path was dead.
    #
    # rakeback-period-settle is the relaunch-blocker of this batch — it
    # runs 30 min after the auto-settlement-distribute Mon-10:10 fire, to
    # close all pending rakeback periods for clubs that just settled.
    #
    # Anti-cheat cadences (2026-05-03 — AG dispatch final closeout v2):
    # Previous draft cadences (every 6h / 12h) were placeholder conservative
    # rates. Corrected to Phase F+G spec cadences per Cowork audit:
    #   multi-account: every 30 min at :13 and :43 (shared-IP detection). About 3 s
    #                  alone, 9.5 s at :00 and :30, against an 18 s statement limit.
    #   bot-timing:    hourly at :47 (intra-hand delta std-dev; x67-1). It ran at
    #                  :00 until 2026-12-22 and lost 42 runs in five days to its
    #                  10 s statement limit: the scan needs about 2.3 s alone,
    #                  but :00 is when up to 38 jobs start together. Keep it off
    #                  :00 and :30, where chip-dump and collusion-scan run.
    #   chip-dump:     every 30 min (giver→receiver pair pattern; x69)
    #   collusion-scan: every 30 min (4-pattern incl. TIMING_CORRELATION; x67c)
    ('/api/cron/bbj-detect',                       dict(minute='*/5')),       # every 5 min — promptly detect BBJ hits
    ('/api/cron/tournament-bounty-detect',         dict(minute='*/10')),      # every 10 min during MTT runs
    # '/api/cron/player-stats-refresh' REMOVED 2026-09-03. It could never run:
    # the handler asks fn_refresh_player_stats for a 26-hour window, which is
    # ~130s of hand_history jsonb work against PostgREST's 8s service_role
    # statement timeout - 24 fires, 24 timeouts, every day. The stats were
    # never stale, because pg_cron job `refresh-player-stats-hourly` (jobid 76,
    # '17 * * * *', 90-minute window, advisory-locked, 24/24 succeeded, ~10s)
    # has been doing the same work INSIDE Postgres where no PostgREST timeout
    # applies. Two schedulers for one job, one of them structurally unable to
    # finish. Do not re-add it here; if the pg_cron job must move to Open Claw
    # one day, the handler must first stop asking for 26 hours in one call.
    ('/api/cron/rakeback-period-settle',           dict(day_of_week='mon', hour=10, minute=30)),
    # ── 2026-09-01 — per-job silence detector ────────────────────────────
    # The 2026-08-31 CRON_SECRET skew 401'd 62 workers-routed jobs for 25
    # hours and no guard could see it: a 401 is rejected before the
    # cron_execution_log middleware runs, so the log does not go red, it goes
    # SILENT. check-cron-liveness.mjs counts failures (there were none to
    # count) and check-cron-fleet-alive.mjs asks only whether ANY job is
    # alive. This asks the per-job question - has THIS job succeeded within
    # twice its own observed p90 cadence - and appends one engine_alerts row
    # per state change. Every 15 minutes: cheap (one view read), and well
    # inside the 45-minute floor the detector uses.
    ('/api/cron/cron-staleness-watchdog',          dict(minute='*/15')),
    ('/api/cron/anti-cheat-multi-account',         dict(minute='13,43')),     # every 30 min — shared-IP detection (R67)
    ('/api/cron/anti-cheat-bot-timing',            dict(minute=47)),          # hourly — intra-hand delta std-dev (x67-1)
    ('/api/cron/anti-cheat-chip-dump',             dict(minute='*/30')),      # every 30 min — giver→receiver pair pattern (x69)

    # ══ YT PIPELINE — auto-recovery for failed transcode jobs (2026-05-12) ═════
    # Re-queues video_transcode_jobs that failed with cookie-auth or transient
    # patterns so the worker retries them with the current POT+player_skip
    # stack (PR #523). Most cookie-auth failures from earlier weeks will now
    # succeed because the pipeline no longer depends on Google login.
    # Safe: caps at 200 jobs/fire, skips jobs <1h old, skips attempts>=5.
    ('/api/cron/yt-pipeline-recovery',            dict(minute='*/15')),       # every 15 min — keeps worker queue topped up continuously (cap=1000, auto-marks permanent failures)

    # ══ Weekly news email digest (migrated off GitHub Actions 2026-08-13) ════
    # Was .github/workflows/news-digest.yml with `schedule: '0 14 * * 2'`, which
    # is exactly what CLAUDE.md §11 forbids — and CHECK 6c had been failing on
    # every commit to main since 2026-07-31 because of it. Nothing forced it
    # GitHub-side: the handler is a plain Vercel endpoint taking a CRON_SECRET
    # bearer, which is what this dispatcher already sends.
    #
    # Tue 14:00 UTC is identical to the cron it replaces — the scheduler is
    # constructed with timezone='UTC', so no conversion is involved and
    # subscribers keep their existing slot.
    #
    # ?days=7 matches the workflow's default look-back. dryRun is deliberately
    # NOT passed: the handler treats it as false unless present, so this is a
    # real send. (The workflow defaulted dry_run=true only to make a mis-click
    # on the manual button harmless; workflow_dispatch is kept for that.)
    ('/api/news/digest?days=7',                   dict(day_of_week='tue', hour=14, minute=0)),

    # Weekly Hand Breakdown retention mail (2026-12-03).
    # Tuesday 10:00 America/Chicago is 16:00 UTC under CST. The route is not a
    # vercel.json cron and not a file in pages/api/cron/: CHECK 6 caps both.
    # Open Claw is the scheduler section 11 requires. The 17:00 UTC fire
    # finishes anyone the 16:00 pass did not reach. weekly_hand_sends makes
    # that second fire a no-op for anyone already sent that ISO week. The
    # handler returns 200 and sends nothing until a Resend key is set.
    ('/api/retention/weekly-hand-breakdown',      dict(day_of_week='tue', hour=16, minute=0)),
    ('/api/retention/weekly-hand-breakdown',      dict(day_of_week='tue', hour=17, minute=0)),

    # Weekly Games digest (2026-12-27). Wednesday 15:10 UTC is a weekday
    # morning that avoids the :50 to :03 UTC break window. The route is not a
    # vercel.json cron and not a file in pages/api/cron/: CHECK 6 caps both.
    # The 16:10 UTC fire finishes anyone the first pass did not reach.
    # weekly_games_sends makes that second fire a no-op for anyone already
    # sent that ISO week. Only confirmed subscriptions are mailed.
    ('/api/retention/weekly-games-digest',        dict(day_of_week='wed', hour=15, minute=10)),
    ('/api/retention/weekly-games-digest',        dict(day_of_week='wed', hour=16, minute=10)),

    # ══ Monthly Smarter.Poker Magazine — continuous vault harvester & 1st-of-month publisher ══
    ('/api/news/magazine-vault',                  dict(hour='*/6', minute=45)),
    # Daily (Dan, 2026-12-21: "UPDATED DAILY ... 100% AUTOMATICALLY CREATED"):
    # pulls the new Smarter.Poker features shipped since the last run into the
    # month's vault and rebuilds the live edition (This Week / Next Week).
    # 11:20 UTC is 5:20 AM Central, 23:20 UTC is 5:20 PM Central.
    ('/api/news/magazine?action=daily_refresh',   dict(hour=11, minute=20)),
    ('/api/news/magazine?action=daily_refresh',   dict(hour=23, minute=20)),
    # The 1st at 9 AM Central: builds last month's issue and releases it online
    # by itself when it passes the quality gate. Never emails subscribers.
    ('/api/news/magazine?action=monthly_release', dict(day=1, hour=15, minute=0)),
    # Same-day second try (2026-12-23, hardening): if the 9 AM release was held
    # (for example the writer was down, so stories were not yet in our words),
    # the release runs again at 5:40 PM Central, after the evening refresh. It
    # is the same gated, never-emailing release, and an issue already online is
    # left as it is.
    ('/api/news/magazine?action=monthly_release', dict(day=1, hour=23, minute=40)),
    # Release early warning (Dan, 2026-12-23): once a day in a month's last
    # six days, the release's own quality gate runs on the month's draft and
    # the admins are belled (in-app only) with what would hold it on the 1st.
    # It never publishes, emails or changes the issue. APScheduler cannot say
    # "the last six days", so it fires on the 23rd to the 31st and the action
    # itself does nothing outside the window (26th to 31st in a 31-day month,
    # 23rd to 28th in February). 14:38 UTC is 8:38 AM Central, a quiet minute.
    ('/api/news/magazine?action=release_preflight', dict(day='23-31', hour=14, minute=38)),

    # ══ WEB PUSH (VAPID) — PepNationLab parity clone, added 2026-08-19 ═══════
    # push-dispatch drains push_outbox rows that inline delivery missed (crash
    # between outbox INSERT and send, or transient FCM/APNs failure). Inline
    # delivery in push-enqueue is the primary path; this is the durability net,
    # so */5 latency is acceptable. Handler takes the standard CRON_SECRET
    # bearer this dispatcher already sends.
    # Every minute, not every 5. This is the delivery path for anything that
    # did NOT go through notify() inline -- which is most of the product, since
    # the mirror trigger picks up all 21 direct-insert routes and the DB
    # notification triggers. At */5 a seat alert or a group announcement could
    # sit five minutes before it reached a phone. The run is cheap when idle:
    # it claims a dedup slot, finds nothing pending and exits in ~1.5s.
    ('/api/cron/push-dispatch',                   dict(minute='*')),      # every minute — outbox drain
    # push-health: daily watchdog. Zombie subscriptions (accepted-but-never-
    # displayed via last_receipt_at), staff with no active subscription, VAPID
    # config drift, and dispatch liveness (via push_dispatch_runs). Alerts
    # admins in-app through notifyAdmins(). 13:00 UTC = 8am Chicago.
    ('/api/cron/push-health',                     dict(hour=13, minute=0)), # daily 13:00 UTC — push watchdog

    # ══ SEO / INDEXNOW — Organic Discovery Wave 19 (2026-12-12) ═══════════════
    # Submits flagship & programmatic sitemap URLs to IndexNow (Bing/Yandex/Naver/Seznam/Yep).
    ('/api/cron/seo-indexnow',                    dict(hour=6, minute=17)), # daily 06:17 UTC — multi-engine IndexNow ping

    # ══ INTERNAL — Phase 2A monitoring/alerting (closes plan line 285 gate) ═══
    # No HTTP egress; runs in-process. SMS-alerts via Twilio on workers outage.
    ('_internal/workers-healthcheck',             dict(minute='*/5')),      # every 5 min
    ('_internal/auth-drift-watchdog',             dict(minute='*/5')),      # every 5 min — catches a rotation that missed this host
    ('_internal/pnm-directory-health',            dict(minute=35)),         # hourly — live/snapshot parity, age, and latency
    ('_internal/pnm-collectors',                  dict(minute=26)),         # hourly — the three schedule collectors on the Mac still save data
    ('/api/internal/pnm-integrity-refresh',        dict(hour=5, minute=20)), # daily — elapsed-time freshness + exact anomaly queue
    ('_internal/heartbeat',                       dict(minute='*/15')),     # every 15 min
]

# Legacy alias — kept through Wave 1 as a guardrail for any external tooling
# that still imports the old name. Safe to remove in a follow-up once
# confirmed nothing else reads it. Both names refer to the same list object.
OVERFLOW_CRONS = ALL_CRONS


# ─── Phase 6 (2026-10-01): nightly Trivia tournament owner — SHIPPED DISABLED ───
# ONE canonical OpenClaw identity owns creation (next seven 8:00 PM
# America/Chicago instances), horse population, live-bracket advancement and
# settlement. The workers route holds a database lease with a fencing token
# per invocation, so an active/passive dispatcher pair can never both act, and
# it only calls the authoritative trivia_tournament_* RPCs.
# Phase 12 cutover (2026-11-24): all five database competitive cutover
# certificates (including tournament_scheduler v2) are certified and enabled;
# TRIVIA_TOURNAMENTS_ENABLED and TRIVIA_TOURNAMENT_HORSES_ENABLED are set on
# the workers host. Every minute; the worker keeps ticking for ~45 s while an
# event is in its population or live window.
TRIVIA_NIGHTLY_TOURNAMENT_JOB = '/api/cron/trivia-nightly-tournament'
TRIVIA_NIGHTLY_TOURNAMENT_SCHEDULE_ENABLED = True
FLAG_GATED_CRONS = [
    (TRIVIA_NIGHTLY_TOURNAMENT_JOB, dict(minute='*'), TRIVIA_NIGHTLY_TOURNAMENT_SCHEDULE_ENABLED),
]


def active_flag_gated_crons():
    """(path, trigger_kwargs) for the flag-gated jobs whose switch is on."""
    return [(path, kwargs) for path, kwargs, enabled in FLAG_GATED_CRONS if enabled is True]


# ─── Phase 12 (2026-11-24): Read-only 7:00 PM CT nightly tournament pre-flight ─
# Non-destructive readiness check running once per Chicago day inside the
# existing TRIVIA_NIGHTLY_TOURNAMENT_JOB flow during 19:00-19:04 America/Chicago
# (one hour before 8:00 PM CT start, 15 min before 7:15 PM CT horse fill).
# Reads only trivia_tournament_health_v1, trivia_ledger_health_v1, and
# trivia_competitive_cutover_status_v1; never mutates DB state and never blocks
# the primary nightly tick if transient network errors occur.
TRIVIA_NIGHTLY_PREFLIGHT_HOUR_CT = 19
TRIVIA_NIGHTLY_PREFLIGHT_HOURS_CT = (12, 19)  # 12:00 PM CT (Matinee) and 7:00 PM CT (Nightly)
TRIVIA_NIGHTLY_PREFLIGHT_MINUTE_MAX = 4
TRIVIA_NIGHTLY_PREFLIGHT_TREASURY_WARN = 6000
_trivia_preflight_state = {'consec_fail': 0, 'alert_sent': False, 'last_date': None, 'last_slot': None}


def _chicago_local_now(now_utc=None):
    """Return current America/Chicago wall-clock datetime using stdlib zoneinfo."""
    dt = now_utc or datetime.now(timezone.utc)
    try:
        from zoneinfo import ZoneInfo
        return dt.astimezone(ZoneInfo('America/Chicago'))
    except Exception:
        return dt


def evaluate_trivia_nightly_preflight(tournament_health, ledger_health, cutover_status):
    """Pure read-only evaluator for the 7:00 PM CT nightly tournament pre-flight."""
    failures = []
    warnings = []
    if not isinstance(tournament_health, dict) or tournament_health.get('healthy') is not True:
        failures.append('trivia_tournament_health_v1 unhealthy')
    upcoming = (tournament_health or {}).get('upcoming_public_instances')
    if not isinstance(upcoming, int) or upcoming < 7:
        failures.append(f'upcoming_public_instances={upcoming} (<7)')
    if not isinstance(ledger_health, dict) or ledger_health.get('healthy') is not True:
        failures.append('trivia_ledger_health_v1 unhealthy')
    elif int(ledger_health.get('exception_count') or 0) > 0:
        failures.append(f"ledger exception_count={ledger_health.get('exception_count')}")
    if not isinstance(cutover_status, dict) or cutover_status.get('ledger_clean') is not True:
        failures.append('competitive_cutover ledger_clean is false')
    gates = (cutover_status or {}).get('gates') or {}
    for gate_name in ('tournament_public', 'tournament_horses', 'tournament_scheduler'):
        if (gates.get(gate_name) or {}).get('enabled') is not True:
            failures.append(f'cutover gate {gate_name} disabled')
    treasury = (cutover_status or {}).get('treasury') or {}
    balance = treasury.get('balance')
    if isinstance(balance, (int, float)) and balance < TRIVIA_NIGHTLY_PREFLIGHT_TREASURY_WARN:
        warnings.append(f'treasury balance {balance} below warning threshold {TRIVIA_NIGHTLY_PREFLIGHT_TREASURY_WARN}')
    status = 'fail' if failures else ('warning' if warnings else 'ready')
    return {
        'status': status,
        'failures': failures,
        'warnings': warnings,
        'upcoming_public_instances': upcoming,
        'treasury_balance': balance,
    }


def _trivia_nightly_preflight_readiness(now_utc=None):
    """Run non-destructive pre-flight check once per Chicago slot (12:00 PM CT Matinee and 7:00 PM CT Nightly)."""
    local_dt = _chicago_local_now(now_utc)
    if local_dt.hour not in TRIVIA_NIGHTLY_PREFLIGHT_HOURS_CT or local_dt.minute > TRIVIA_NIGHTLY_PREFLIGHT_MINUTE_MAX:
        return None
    local_date = local_dt.date().isoformat()
    slot_key = f'{local_date}-{local_dt.hour:02d}'
    if _trivia_preflight_state.get('last_slot') == slot_key:
        return None
    slot_label = '12:00 PM CT Matinee' if local_dt.hour == 12 else '7:00 PM CT Nightly'
    sb_url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
    sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    if not sb_url or not sb_key:
        log.warning('[trivia-nightly-preflight] skipped: Supabase config unavailable')
        return None
    headers = {
        'apikey': sb_key,
        'Authorization': f'Bearer {sb_key}',
        'Content-Type': 'application/json',
    }
    try:
        t_resp = requests.post(f'{sb_url}/rest/v1/rpc/trivia_tournament_health_v1', headers=headers, json={}, timeout=10)
        l_resp = requests.post(f'{sb_url}/rest/v1/rpc/trivia_ledger_health_v1', headers=headers, json={}, timeout=10)
        c_resp = requests.post(f'{sb_url}/rest/v1/rpc/trivia_competitive_cutover_status_v1', headers=headers, json={}, timeout=10)
        if t_resp.status_code != 200 or l_resp.status_code != 200 or c_resp.status_code != 200:
            log.warning(
                '[trivia-nightly-preflight] read-only RPC check returned HTTP %s/%s/%s',
                t_resp.status_code, l_resp.status_code, c_resp.status_code,
            )
            return None
        report = evaluate_trivia_nightly_preflight(t_resp.json(), l_resp.json(), c_resp.json())
        report['local_date'] = local_date
        report['preflight_slot'] = slot_key
        _trivia_preflight_state['last_date'] = local_date
        _trivia_preflight_state['last_slot'] = slot_key
        log_line = '[trivia-nightly-preflight] ' + json.dumps(report, sort_keys=True, separators=(',', ':'))
        if report['status'] == 'fail':
            log.error(log_line)
            _trivia_preflight_state['consec_fail'] = int(_trivia_preflight_state.get('consec_fail', 0)) + 1
            _trivia_preflight_state['alert_sent'] = _alert(
                _trivia_preflight_state,
                f"Trivia {slot_label} pre-flight FAILED ({local_date}): {'; '.join(report['failures'])}",
            )
        elif report['status'] == 'warning':
            log.warning(log_line)
            _trivia_preflight_state['consec_fail'] = 0
        else:
            log.info(log_line)
            if _trivia_preflight_state.get('alert_sent'):
                _alert(_trivia_preflight_state, f'Trivia {slot_label} pre-flight READY ({local_date})', recovery=True)
            _trivia_preflight_state['consec_fail'] = 0
            _trivia_preflight_state['alert_sent'] = False
        _alert_flush(_trivia_preflight_state)
        return report
    except Exception as exc:
        log.warning(f'[trivia-nightly-preflight] probe error ({type(exc).__name__}): {exc}')
        return None


# ─── Wave 2 Track 4 (2026-11-24): Pre-start reminder dispatch (Matinee + Nightly) ───
# Idempotently dispatches in-app & push reminders for opted-in players during
# BOTH the 12:40-12:59 CT (20 min before 1:00 PM CT Matinee) AND 19:40-19:59 CT
# (20 min before 8:00 PM CT Nightly) America/Chicago pre-start windows.
# Calls trivia_dispatch_nightly_reminders_v1 (FOR UPDATE SKIP LOCKED + stamps
# notified_at) inside a non-fatal try/except so it NEVER blocks or interferes
# with nightly tournament lifecycle advancement.
TRIVIA_NIGHTLY_REMINDER_HOUR_CT = 19
TRIVIA_NIGHTLY_REMINDER_MINUTE_MIN = 40
TRIVIA_NIGHTLY_REMINDER_MINUTE_MAX = 59
TRIVIA_NIGHTLY_REMINDER_WINDOWS_CT = (
    (12, 40, 59),  # 12:40-12:59 CT before 1:00 PM CT Matinee
    (19, 40, 59),  # 19:40-19:59 CT before 8:00 PM CT Nightly
)
TRIVIA_NIGHTLY_REMINDER_WINDOW_MINUTES = 20


def is_trivia_nightly_reminder_window(now_utc=None):
    """Return True during the 12:40-12:59 CT (Matinee) or 19:40-19:59 CT (Nightly) pre-start reminder windows."""
    local_dt = _chicago_local_now(now_utc)
    return any(
        local_dt.hour == hour and minute_min <= local_dt.minute <= minute_max
        for hour, minute_min, minute_max in TRIVIA_NIGHTLY_REMINDER_WINDOWS_CT
    )


def _trivia_nightly_reminder_dispatch(now_utc=None):
    """Invoke idempotent trivia_dispatch_nightly_reminders_v1 during 7:40-7:59 PM CT."""
    if not is_trivia_nightly_reminder_window(now_utc):
        return None
    sb_url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
    sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    if not sb_url or not sb_key:
        log.warning('[trivia-nightly-reminders] skipped: Supabase config unavailable')
        return None
    headers = {
        'apikey': sb_key,
        'Authorization': f'Bearer {sb_key}',
        'Content-Type': 'application/json',
    }
    try:
        resp = requests.post(
            f'{sb_url}/rest/v1/rpc/trivia_dispatch_nightly_reminders_v1',
            headers=headers,
            json={'p_window_minutes': TRIVIA_NIGHTLY_REMINDER_WINDOW_MINUTES},
            timeout=10,
        )
        if resp.status_code != 200:
            log.warning(
                '[trivia-nightly-reminders] RPC returned HTTP %s',
                resp.status_code,
            )
            return None
        payload = resp.json() if hasattr(resp, 'json') else {}
        dispatched = int((payload or {}).get('dispatched_count') or 0)
        in_app_created = int((payload or {}).get('in_app_notifications_created') or 0)
        push_handoff = int((payload or {}).get('push_handoff_count') or 0)
        push_status = (payload or {}).get('push_outbox_status')
        skipped_reason = (payload or {}).get('skipped_reason')
        tournament_id = (payload or {}).get('tournament_id')
        log.info(
            '[trivia-nightly-reminders] dispatched_count=%s in_app_created=%s push_handoff_count=%s push_outbox_status=%s tournament_id=%s skipped_reason=%s',
            dispatched, in_app_created, push_handoff, push_status, tournament_id, skipped_reason,
        )
        return payload
    except Exception as exc:
        log.warning(f'[trivia-nightly-reminders] non-fatal dispatch error ({type(exc).__name__}): {exc}')
        return None


# ─── Nightly acquisition invites (2026-12-01, owner-authorized product feature) ─
# Two invites a night for the 8:00 PM CT Nightly Trivia, written by
# trivia_dispatch_nightly_invites_v1 to the same push_outbox route as the
# 3-minute reminder: noon (12:00-12:29 CT) and 30 minutes before (19:30-19:44 CT).
# The database owns the window, the recipients and exactly-once delivery
# (unique index push_outbox_trivia_nightly_invite_once); this only calls it on
# the existing every-minute nightly tick inside those windows. Non-fatal: it
# never blocks or interferes with tournament lifecycle advancement.
TRIVIA_NIGHTLY_INVITE_WINDOWS_CT = ((12, 0, 29), (19, 30, 44))


def is_trivia_nightly_invite_window(now_utc=None):
    """Return True during the noon or 7:30 PM America/Chicago invite windows."""
    local_dt = _chicago_local_now(now_utc)
    return any(
        local_dt.hour == hour and first <= local_dt.minute <= last
        for hour, first, last in TRIVIA_NIGHTLY_INVITE_WINDOWS_CT
    )


def _trivia_nightly_invite_dispatch(now_utc=None):
    """Invoke idempotent trivia_dispatch_nightly_invites_v1 inside the invite windows."""
    if not is_trivia_nightly_invite_window(now_utc):
        return None
    sb_url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
    sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    if not sb_url or not sb_key:
        log.warning('[trivia-nightly-invites] skipped: Supabase config unavailable')
        return None
    headers = {
        'apikey': sb_key,
        'Authorization': f'Bearer {sb_key}',
        'Content-Type': 'application/json',
    }
    try:
        resp = requests.post(
            f'{sb_url}/rest/v1/rpc/trivia_dispatch_nightly_invites_v1',
            headers=headers,
            json={},
            timeout=10,
        )
        if resp.status_code != 200:
            log.warning('[trivia-nightly-invites] RPC returned HTTP %s', resp.status_code)
            return None
        payload = resp.json() if hasattr(resp, 'json') else {}
        log.info(
            '[trivia-nightly-invites] kind=%s enqueued=%s candidates=%s already_sent=%s tournament_id=%s skipped_reason=%s',
            (payload or {}).get('kind'), (payload or {}).get('enqueued'), (payload or {}).get('candidates'),
            (payload or {}).get('already_sent'), (payload or {}).get('tournament_id'), (payload or {}).get('skipped_reason'),
        )
        return payload
    except Exception as exc:
        log.warning(f'[trivia-nightly-invites] non-fatal dispatch error ({type(exc).__name__}): {exc}')
        return None


# ─── Wave 3 Track 1 (2026-11-25): Sanitized Realtime Broadcasts on Nightly ───
# Emits strictly sanitized, answer-free state-change broadcasts to Supabase
# Realtime (`POST ${SUPABASE_URL}/realtime/v1/api/broadcast`) on channel
# `trivia:tournament:${tournament_id}` whenever the nightly tick opens live
# play, advances a round, resolves live matchups, or settles a tournament.
# Hard 1.5s timeout, fail-safe (never raises or blocks tournament advancement),
# and explicitly refuses any answer key, horse plan, secret, or private PII.
TRIVIA_RT_BROADCAST_TIMEOUT_SECONDS = 1.5
TRIVIA_RT_STATE_READ_TIMEOUT_SECONDS = 2.0
TRIVIA_RT_MAX_TRACKED_TOURNAMENTS = 16
TRIVIA_RT_ID_RE = re.compile(r'^[A-Za-z0-9_-]{3,128}$')
TRIVIA_RT_TOKEN_RE = re.compile(r'^[A-Za-z0-9_:-]{1,64}$')
TRIVIA_RT_FORBIDDEN_KEYS = frozenset({
    'correct_index',
    'correctindex',
    'chosen_original_index',
    'chosenoriginalindex',
    'planned_correct',
    'plannedcorrect',
    'horse_plan',
    'horseplan',
    'horse_plan_key',
    'horseplankey',
    'permutations',
    'revision_id',
    'revisionid',
    'seed_secret',
    'seedsecret',
    'secret',
    'answer',
    'answers',
    'correct_answer',
    'correctanswer',
    'explanation',
    'opponent_score',
    'opponentscore',
    'opponent_answers',
    'opponentanswers',
    'token',
    'access_token',
    'accesstoken',
    'password',
    'email',
    'phone',
    'service_role_key',
    'servicerolekey',
    'apikey',
    'user_id',
    'userid',
    'users',
    'entrants',
    'players',
})
TRIVIA_RT_EVENT_MAP = {
    'tournament_update': 'tournament_update',
    'live_opened': 'tournament_update',
    'tournament_started': 'tournament_update',
    'round_update': 'round_update',
    'round_advanced': 'round_update',
    'round_opened': 'round_update',
    'bracket_update': 'bracket_update',
    'matchup_resolved': 'bracket_update',
    'settlement_update': 'settlement_update',
    'settled': 'settlement_update',
    'settling': 'settlement_update',
    'tournament_settled': 'settlement_update',
}
_trivia_rt_last_seq = 0
_trivia_tournament_rt_state = {}


def _next_trivia_rt_seq(now_ms=None):
    """Return strictly increasing positive integer sequence for Realtime dedupe."""
    global _trivia_rt_last_seq
    candidate = int(now_ms) if isinstance(now_ms, (int, float)) and now_ms > 0 else int(time.time() * 1000)
    if candidate <= _trivia_rt_last_seq:
        candidate = _trivia_rt_last_seq + 1
    _trivia_rt_last_seq = candidate
    return candidate


def _find_forbidden_trivia_rt_keys(value, prefix='', depth=0):
    """Recursively scan nested structures for answer/secret/PII keys."""
    if depth > 8 or value is None:
        return []
    hits = []
    if isinstance(value, dict):
        for k, v in value.items():
            key_str = str(k)
            path = f'{prefix}.{key_str}' if prefix else key_str
            if key_str.lower() in TRIVIA_RT_FORBIDDEN_KEYS:
                hits.append(path)
            if isinstance(v, (dict, list, tuple)):
                hits.extend(_find_forbidden_trivia_rt_keys(v, path, depth + 1))
    elif isinstance(value, (list, tuple)):
        for idx, item in enumerate(value):
            if isinstance(item, (dict, list, tuple)):
                hits.extend(_find_forbidden_trivia_rt_keys(item, f'{prefix}[{idx}]', depth + 1))
    return hits


def _sanitize_trivia_realtime_payload(tournament_id, state, current_round, event_type, seq=None, updated_at=None, extra=None):
    """Build strictly sanitized, answer-free state_change broadcast payload.

    Returns `(topic, broadcast_event, payload)` or `None` if any input is
    malformed or contains forbidden answer/PII/secret keys.
    """
    if extra is not None and _find_forbidden_trivia_rt_keys(extra):
        return None
    if not isinstance(tournament_id, str):
        return None
    clean_tid = tournament_id.strip()
    if not TRIVIA_RT_ID_RE.match(clean_tid):
        return None

    clean_state = state.strip() if isinstance(state, str) else ''
    if not clean_state or not TRIVIA_RT_TOKEN_RE.match(clean_state):
        return None

    clean_event = event_type.strip() if isinstance(event_type, str) else ''
    if not clean_event or not TRIVIA_RT_TOKEN_RE.match(clean_event):
        return None

    clean_round = None
    if current_round is not None and not isinstance(current_round, bool):
        try:
            round_int = int(current_round)
            if round_int >= 0:
                clean_round = round_int
        except (TypeError, ValueError):
            return None
    elif isinstance(current_round, bool):
        return None

    resolved_seq = int(seq) if isinstance(seq, int) and not isinstance(seq, bool) and seq > 0 else _next_trivia_rt_seq()
    resolved_updated_at = (
        updated_at.strip()[:48]
        if isinstance(updated_at, str) and updated_at.strip()
        else datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    )
    broadcast_event = TRIVIA_RT_EVENT_MAP.get(clean_event.lower(), 'tournament_update')
    payload = {
        'type': 'state_change',
        'seq': resolved_seq,
        'entityId': clean_tid,
        'state': clean_state,
        'currentRound': clean_round,
        'eventType': clean_event,
        'updatedAt': resolved_updated_at,
    }
    if _find_forbidden_trivia_rt_keys(payload):
        return None
    return (f'trivia:tournament:{clean_tid}', broadcast_event, payload)


def _emit_trivia_tournament_realtime_broadcast(tournament_id, state, current_round, event_type):
    """Fail-safe Supabase Realtime HTTP Broadcast for sanitized nightly transitions.

    Posts ONLY answer-free, PII-free state signals to
    `${SUPABASE_URL}/realtime/v1/api/broadcast` on channel
    `trivia:tournament:${tournament_id}` with a 1.5s timeout. Never raises.
    """
    try:
        sanitized = _sanitize_trivia_realtime_payload(tournament_id, state, current_round, event_type)
        if sanitized is None:
            return {'ok': False, 'sent': 0, 'status': 0, 'reason': 'invalid_payload'}
        topic, broadcast_event, payload = sanitized

        sb_url = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or os.environ.get('SUPABASE_URL') or '').strip().rstrip('/')
        sb_key = (os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or '').strip()
        if not sb_url or not sb_key:
            return {
                'ok': False,
                'sent': 0,
                'status': 0,
                'reason': 'broadcast_unconfigured',
                'topic': topic,
                'event': broadcast_event,
                'payload': payload,
            }

        resp = requests.post(
            f'{sb_url}/realtime/v1/api/broadcast',
            headers={
                'Content-Type': 'application/json',
                'apikey': sb_key,
                'Authorization': f'Bearer {sb_key}',
            },
            json={
                'messages': [
                    {
                        'topic': topic,
                        'event': broadcast_event,
                        'payload': payload,
                    }
                ]
            },
            timeout=TRIVIA_RT_BROADCAST_TIMEOUT_SECONDS,
        )
        ok = 200 <= int(getattr(resp, 'status_code', 0) or 0) < 300
        if not ok:
            log.warning(
                '[trivia-realtime-broadcast] HTTP %s for topic=%s event=%s',
                getattr(resp, 'status_code', 0), topic, broadcast_event,
            )
        return {
            'ok': ok,
            'sent': 1 if ok else 0,
            'status': int(getattr(resp, 'status_code', 0) or 0),
            'reason': 'sent' if ok else 'http_error',
            'topic': topic,
            'event': broadcast_event,
            'payload': payload,
        }
    except Exception as exc:
        log.warning(f'[trivia-realtime-broadcast] non-fatal error ({type(exc).__name__}): {exc}')
        return {
            'ok': False,
            'sent': 0,
            'status': 0,
            'reason': 'timeout' if isinstance(exc, TimeoutError) else 'network_error',
        }


def _detect_trivia_tournament_transitions(prev_state_map, tournaments, tick_payload=None):
    """Pure transition detector comparing previous state against tick/DB rows.

    Returns a list of `(tournament_id, state, current_round, event_type)` tuples
    for live openings, round advancements, matchup resolutions, and settlements,
    and updates `prev_state_map` in place (bounded to 16 entries).
    """
    transitions = []
    emitted_keys = set()
    actions = (tick_payload or {}).get('actions') if isinstance(tick_payload, dict) else None
    if not isinstance(actions, dict):
        actions = {}

    row_by_id = {}
    for row in (tournaments or []):
        if not isinstance(row, dict):
            continue
        tid = str(row.get('id') or '').strip()
        if not tid or not TRIVIA_RT_ID_RE.match(tid):
            continue
        state = str(row.get('lifecycle_state') or '').strip()
        raw_round = row.get('current_round')
        cur_round = int(raw_round) if isinstance(raw_round, int) and not isinstance(raw_round, bool) and raw_round >= 0 else 0
        row_by_id[tid] = (state, cur_round)

    def _queue(tid, state, cur_round, event_type):
        key = (tid, event_type)
        if key not in emitted_keys:
            emitted_keys.add(key)
            transitions.append((tid, state, cur_round, event_type))

    # 1. Explicit tick action signals (start:<tid>, settle:<tid>)
    for action_key in actions.keys():
        if not isinstance(action_key, str) or ':' not in action_key:
            continue
        prefix, tid = action_key.split(':', 1)
        tid = tid.strip()
        if not TRIVIA_RT_ID_RE.match(tid):
            continue
        state, cur_round = row_by_id.get(tid, ('', None))
        if prefix == 'start':
            _queue(tid, state or 'live', cur_round if cur_round is not None else 1, 'tournament_update')
        elif prefix == 'settle':
            _queue(tid, state or 'settled', cur_round, 'settlement_update')

    # 2. Authoritative state/round diff against previous tick observation
    resolved_count = 0
    try:
        resolved_count = int(actions.get('resolved') or 0)
    except (TypeError, ValueError):
        resolved_count = 0

    for tid, (cur_state, cur_round) in row_by_id.items():
        if not cur_state:
            continue
        prev = prev_state_map.get(tid)
        if prev is not None:
            prev_state, prev_round = prev
            if prev_state != 'live' and cur_state == 'live':
                _queue(tid, cur_state, cur_round, 'tournament_update')
            elif cur_state == 'live' and cur_round > prev_round:
                _queue(tid, cur_state, cur_round, 'round_update')
            elif prev_state != cur_state and cur_state in ('settling', 'settled'):
                _queue(tid, cur_state, cur_round, 'settlement_update')
            elif cur_state == 'live' and resolved_count > 0:
                _queue(tid, cur_state, cur_round, 'bracket_update')
        elif cur_state == 'live' and resolved_count > 0:
            _queue(tid, cur_state, cur_round, 'bracket_update')

        prev_state_map[tid] = (cur_state, cur_round)

    # Bound in-memory state tracker
    while len(prev_state_map) > TRIVIA_RT_MAX_TRACKED_TOURNAMENTS:
        oldest_key = next(iter(prev_state_map))
        prev_state_map.pop(oldest_key, None)

    return transitions


def _trivia_nightly_sync_and_broadcast_transitions(tick_payload=None):
    """Read-only post-tick state check emitting sanitized Realtime broadcasts."""
    try:
        if isinstance(tick_payload, dict) and tick_payload.get('owner') is False:
            return []
        sb_url = (os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or os.environ.get('SUPABASE_URL') or '').strip().rstrip('/')
        sb_key = (os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or '').strip()
        rows = []
        if sb_url and sb_key:
            try:
                r = requests.get(
                    f'{sb_url}/rest/v1/trivia_tournaments',
                    params={
                        'schedule_kind': 'eq.public_nightly',
                        'lifecycle_state': 'in.(held,live,settling,settled)',
                        'select': 'id,lifecycle_state,current_round',
                        'order': 'start_time.desc',
                        'limit': '4',
                    },
                    headers={
                        'apikey': sb_key,
                        'Authorization': f'Bearer {sb_key}',
                        'Accept': 'application/json',
                    },
                    timeout=TRIVIA_RT_STATE_READ_TIMEOUT_SECONDS,
                )
                if int(getattr(r, 'status_code', 0) or 0) == 200 and hasattr(r, 'json'):
                    parsed = r.json()
                    if isinstance(parsed, list):
                        rows = parsed
            except Exception as read_exc:
                log.warning(f'[trivia-realtime-broadcast] non-fatal state read error ({type(read_exc).__name__}): {read_exc}')

        transitions = _detect_trivia_tournament_transitions(_trivia_tournament_rt_state, rows, tick_payload)
        results = []
        for tid, state, cur_round, event_type in transitions:
            results.append(_emit_trivia_tournament_realtime_broadcast(tid, state, cur_round, event_type))
        return results
    except Exception as exc:
        log.warning(f'[trivia-realtime-broadcast] non-fatal transition sync error ({type(exc).__name__}): {exc}')
        return []


# Host-portability (2026-08-29). SCRAPER_PY used to resolve only against
# Path.home()/'Documents'/... — Dan's Mac. On the Hetzner dispatcher the file was
# absent, should_skip_on_secondary() skipped all five video-library jobs every
# day, and the skip was logged as normal operation. Video ingestion therefore
# depended on a laptop process staying alive; when it stopped on 2026-04-22 the
# library froze for 129 days and nothing alerted.
#
# Resolution order: SP_SCRAPER_DIR env override, then the repo this dispatcher
# is deployed from, then the historical Mac path. The Mac keeps working
# unchanged; Hetzner now works too once the scripts are deployed alongside it.
_SCRAPER_DIR_CANDIDATES = [
    Path(os.environ['SP_SCRAPER_DIR']) if os.environ.get('SP_SCRAPER_DIR') else None,
    Path(__file__).resolve().parent,
    Path.home() / 'Documents' / 'Smarter-Poker-World-Hub' / 'scripts',
]


def _resolve_script(filename: str) -> str:
    """First existing candidate wins; fall back to the Mac path so the
    not-present branch in the job wrapper still logs a meaningful path."""
    for base in _SCRAPER_DIR_CANDIDATES:
        if base and (base / filename).exists():
            return str(base / filename)
    return str(_SCRAPER_DIR_CANDIDATES[-1] / filename)


SCRAPER_PY = _resolve_script('video_source_registry_ingest.py')

# ─── Jobs that invoke a local Python script instead of a Vercel HTTP endpoint ─
# Maps cron path → list of args passed to `python3 SCRAPER_PY`.
# Only used as a primary-role fallback for the Mac dispatcher. On secondary
# (Hetzner), any path in WORKERS_PREFERRED below fires via HTTP instead.
# The registry ingestor owns only supported YouTube Data API discovery.
# The retired scraper's maintenance modes were removed with it. Availability
# and metadata are now validated in the supported provider batch before upsert.
# SCRIPT_JOB_SCRIPTS overrides the script per path; default stays SCRAPER_PY.
#
# 2026-09-21 (fleet recertification D1) took video-library-reels out of
# SCRIPT_JOBS because the script it ran then was a direct social_reels writer
# that never read content_settings.engine_enabled and, with
# VIDEO_LIBRARY_BOT_PROFILE_ID unset, wrote reels as the first
# content_authors profile: always a horse.
#
# 2026-09-23 owner decision (Dan): Video Library Reels publish ONLY as the
# official Smarter.Poker system account, never a horse and never a
# content_authors profile, gated by the dedicated video_reels_pipeline_controls
# kill switch (video_library_reel_creation + video_library_reel_publication),
# NOT by the horse-fleet switch content_settings.engine_enabled. So the job
# runs here again, but only as the verified atomic publisher: it never writes
# social_reels/social_posts itself, it calls publish_video_library_reel as the
# author pinned in video_reels_pipeline_config, and before any YouTube probe
# or write it exits non-zero unless that profile exists, has is_horse = false
# and has no content_authors row, and unless both Reel controls are readable
# (a readable switch that is off is a logged no-op). The job is deliberately
# NOT in WORKERS_PREFERRED: the horse-authored workers route
# /cron/video-library-reels stays off with the fleet and is never called for
# it, and SCRIPT_WORKER_OVERLAP below refuses to start if both claim a path.
# __tests__/video-library-reels-fails-closed.test.mjs runs both halves.
REELS_BRIDGE_PY = _resolve_script('video_library_to_reels.py')
ENRICHMENT_PY = _resolve_script('video_enrichment_worker.py')
CANDIDATE_PY = _resolve_script('video_reel_candidate_worker.py')
NATIVE_STUDIO_PY = _resolve_script('video_native_studio_worker.py')

SCRIPT_JOB_SCRIPTS = {
    '/api/cron/video-library-reels': REELS_BRIDGE_PY,
    '/api/cron/video-library-enrichment': ENRICHMENT_PY,
    '/api/cron/video-reel-candidates': CANDIDATE_PY,
    '/api/cron/video-native-studio': NATIVE_STUDIO_PY,
}

# 2026-09-04: '--sync-captions' IS a flag of video_library_to_reels.py, but it
# is the caption-only mode: it rewrites captions of reels that already exist
# and returns before the bridge runs. Scheduled that way, no new library video
# could ever reach social_reels - the last video_library reel was written
# 2026-04-22 while the library gained 185 videos on 2026-08-30. The daily job
# now runs the verified bridge itself, bounded to 750 candidates with reserved
# library, poker-pool, and sports-pool renewal lanes (the bridge stamps
# created_at = now(), so an unbounded run
# after a gap would drop the whole backlog onto the feed in one burst; the
# backlog is a deliberate manual run: `video_library_to_reels.py` with no
# --limit). Caption sync is folded into the end of every bridge run.
# 2026-09-21 D1 removed the reels job from SCRIPT_JOBS; the 2026-09-23 owner
# decision (see the note above SCRIPT_JOB_SCRIPTS) restores it as the
# verified atomic publisher, never as the old direct-write bridge.
SCRIPT_JOBS = {
    '/api/cron/video-library-scraper':  [],                   # full daily run
    '/api/cron/video-library-enrichment': ['--limit', '50'],  # bounded durable queue drain
    '/api/cron/video-reel-candidates': ['--limit', '25'],     # bounded explainable candidate selection
    '/api/cron/video-native-studio': ['--limit', '2'],        # bounded rights-cleared FFmpeg work
    '/api/cron/video-library-reels':    [
        '--limit', '750', '--verify', '--verify-platform-supply'
    ],  # bounded official publisher plus shared poker/sports verdict renewal
}


# ─── Workers-dispatch routing (Phase 2B.2(b), 2026-04-24) ─────────────────────
# Paths that have been HTTP-ported to the smarter-poker-workers service.
# When a path is in this map, the dispatcher fires against the workers VM
# instead of smarter.poker (Vercel). The value is the path on the workers
# service — which is typically the same name minus the /api/cron/ prefix,
# but kept explicit so we can route around renames without surprises.
#
# WORKERS_BASE_URL and DISPATCHER_PRIVATE_IP come from env so the same code
# runs on primary (Mac, no private network → empty URL → falls through to
# Vercel) and secondary (Hetzner, with private network → workers URL set).
_WORKERS_BASE_URL_RAW = os.environ.get('WORKERS_BASE_URL', '')
WORKERS_BASE_URL = _WORKERS_BASE_URL_RAW.rstrip('/')
DISPATCHER_PRIVATE_IP = os.environ.get('DISPATCHER_PRIVATE_IP', '')
DISPATCHER_ROLE = os.environ.get('DISPATCHER_ROLE', '')

WORKERS_PREFERRED = {
    # Video Library uses the deployed verified atomic Python publisher.
    # ─── 2B.2(c) Batch A+B — lowest-risk: scrapers, content gen, log cleanup ───
    # Each verified to return 200 from openclaw via private net before flip.
    # Each handler is idempotent via DELETE-by-cutoff or upsert-on-unique-key.
    '/api/cron/scraper-data-cleanup':   '/cron/scraper-data-cleanup',
    '/api/cron/purge-idempotency-keys': '/cron/purge-idempotency-keys',
    '/api/cron/refresh-venue-json':     '/cron/refresh-venue-json',
    '/api/cron/content-health-check':   '/cron/content-health-check',
    '/api/cron/trivia-daily-generator': '/cron/trivia-daily-generator',
    # NOT FLIPPED: /api/cron/daily-challenges — workers handler returns 500
    # (references training_daily_challenges.bonus_xp_multiplier column that
    # does not exist in the production schema). Defer until workers repo
    # owner reconciles the schema. Keep firing against Vercel monolith.
    # ─── 2B.2(d) Batch C — notification routes ──────────────────────────────
    # Each verified to return 200. OneSignal + Twilio env vars synced to
    # /opt/workers/.env first so push/SMS actually fire (handler skips
    # gracefully if not configured, which would silently mute alerts).
    '/api/cron/venue-game-alerts':      '/cron/venue-game-alerts',
    '/api/cron/license-reminders':      '/cron/license-reminders',
    '/api/cron/scraper-watchdog':       '/cron/scraper-watchdog',
    '/api/cron/venue-review-prompts':   '/cron/venue-review-prompts',
    # ─── 2B.2(e) Batch F — money routes (highest risk in plan terms) ───────
    # Each compared workers-vs-monolith response side-by-side first; results
    # match exactly (clubs_locked:3, clubs_unfrozen:3, identical message
    # strings). Postgres-atomic idempotency guards in the underlying handlers
    # (settlement_locks table, fn_claim_settlement_period RPC) prevent any
    # double-payout even under transient bugs. Schedule: Mon 10:00/10:10/10:20
    # UTC; on secondary role the +5 min stagger from STAGGERED_JOBS still
    # applies (harmless, late-by-5min). Mon's first scheduled fire after
    # this commit will be the production validation.
    '/api/cron/auto-settlement':            '/cron/auto-settlement',
    '/api/cron/auto-settlement-distribute': '/cron/auto-settlement-distribute',
    # '/api/cron/union-rakeback' mapping removed with its schedule (retired
    # 2026-08-20, see ALL_CRONS note) so a re-added schedule cannot silently
    # fire the wrong payer.

    # ─── 2B.2(g) Batch G — 18 routes from parallel session's 38/44 wave ─────
    # Workers repo HEAD 6db801e (handlers 23-38 + bonus_xp_multiplier fix).
    # All 18 probed 200 from openclaw with auth+XFF. Bumps total flipped
    # to 36 of 44 dispatcher paths. Remaining 8: deploy-error-poll
    # (VERCEL_TOKEN missing on workers), scrape-sports-clips (workers
    # timeout), 5 scrape-venue-info?batch=1..5 (SUPERSEDED — Python
    # workflows replace them, will be deleted in 2B.3), tour-schedule-scraper
    # + horse-batch/0..9 + horses-stories + horses-social-* (DEFERRED
    # to dedicated AG dispatch sessions per 2b2-wrap-38-of-44.md).
    '/api/cron/collusion-scan':                '/cron/collusion-scan',
    '/api/cron/chip-supply-snapshot':          '/cron/chip-supply-snapshot',
    # '/api/cron/solver-watchdog' — retired 2026-08-27, see the schedule block above.
    '/api/cron/daily-challenges':              '/cron/daily-challenges',
    '/api/cron/freeroll-qualification-sync':   '/cron/freeroll-qualification-sync',
    '/api/cron/hard-stop':                     '/cron/hard-stop',
    '/api/cron/ledger-reconcile':              '/cron/ledger-reconcile',
    '/api/cron/memory-matrix-daily-challenge': '/cron/memory-matrix-daily-challenge',
    '/api/cron/news-scraper':                  '/cron/news-scraper',
    '/api/cron/image-health-sweep':            '/cron/image-health-sweep',
    '/api/cron/poker-news':                    '/cron/poker-news',
    '/api/cron/scrape-charity-schedules':      '/cron/scrape-charity-schedules',
    '/api/cron/training-daily-challenge':      '/cron/training-daily-challenge',
    '/api/cron/training-daily-report':         '/cron/training-daily-report',
    '/api/cron/training-cache-drift-audit':    '/cron/training-cache-drift-audit',
    # Phase 6 nightly tournament owner (flag-gated, see FLAG_GATED_CRONS).
    '/api/cron/trivia-nightly-tournament':     '/cron/trivia-nightly-tournament',
    # Legacy Trivia tournament workers retired with their schedules on
    # 2026-09-06. Direct worker calls return an authenticated 410 tombstone.
    # '/api/cron/venue-tournaments':           '/cron/venue-tournaments', # RETIRED 2026-09-04
    # '/api/cron/vip-diamond-stipend' - REMOVED 2026-09-01. Nothing schedules it
    # any more (see the VIP STIPEND note in the schedule block above), and
    # leaving the mapping would let any future re-add of that path route
    # silently back to the is_vip-based worker route that pays non-payers.
    # '/api/cron/vip-stipend' is deliberately NOT in this table: it must run on
    # Vercel, where the monolith handler and its vip_subscriptions control live.
    '/api/cron/vip-status-check':              '/cron/vip-status-check',
    # ─── 2B.2(h) — late add: scrape-sports-clips ───────────────────────────
    # Re-probed after fixing 30s timeout in the test harness — workers
    # responds 200 in ~40s with same payload shape as monolith
    # (channels_scraped:38, found:100). Dispatcher REQUEST_TIMEOUT=120s
    # easily covers it.
    '/api/cron/scrape-sports-clips':           '/cron/scrape-sports-clips',
    # ─── Phase 4 (2026-09-06) — poker clip supply, all three workers-side ──
    # These live in the workers repo beside the sports scraper they are
    # modelled on; there is no monolith handler for any of them.
    '/api/cron/scrape-poker-clips':            '/cron/scrape-poker-clips',
    '/api/cron/revalidate-poker-clips':        '/cron/revalidate-poker-clips',
    '/api/cron/content-supply-watchdog':       '/cron/content-supply-watchdog',
    # ─── 2B.2(i) — horses-social-friends (parallel session, handler 39) ────
    # Workers repo HEAD b44078b extracted slim HorseSocialEngine.sendFriendRequests +
    # acceptFriendRequests (the handler's only actual deps) so we don't need
    # the full ~3000-LOC horse engine to flip this one. Probe 200:
    # {success:true, sent:10, accepted:3}.
    '/api/cron/horses-social-friends':         '/cron/horses-social-friends',
    # 2B.2(j) tour-schedule-scraper (handler 40): RETIRED 2026-10-15, see ALL_CRONS.
    # ─── 2B.2(k) — horse engine port complete (handlers 41-52, batch close) ─
    # Workers repo HEAD 02cd35a — 8 commits ported HorseScheduler, ClipLibrary,
    # HumanVoiceEngine, HorseSocialEngine (full), HorseMessengerEngine
    # (~4,330 LOC TS) plus 3 new handler routes:
    #   - horses-social-all → src/routes/horses-social-all.ts
    #   - horses-stories → src/routes/horses-stories.ts
    #   - horse-batch/:N → src/routes/horse-by-index.ts (single handler, 10 batches)
    # Phase 2B.2 closes to 100% with this flip (44 of 44 plan-listed paths
    # served by workers code). Schedule: 2-hour cycles (social-all),
    # 15-minute (stories), every 2.5h staggered (horse-batch). First
    # production fires after deploy will be the validation window.
    '/api/cron/horses-social-all':             '/cron/horses-social-all',
    '/api/cron/horses-stories':                '/cron/horses-stories',
    # horse-batch/0..9 retired 2026-09-05 (Fleet Content Programme phase 1);
    # the workers routes remain as a hand-over shim until the next cleanup.
    '/api/cron/horse-posts':                   '/cron/horse-posts',
    '/api/cron/horse-video-reels':             '/cron/horse-video-reels',
    '/api/cron/phase6-content':                '/cron/phase6-content',
    '/api/cron/phase7-content':                '/cron/phase7-content',
    '/api/cron/phase9-content':                '/cron/phase9-content',
    '/api/cron/fleet-weekly-digest':           '/cron/fleet-weekly-digest',
    # ─── 2B.3 Option B — trivia workers routes ─────────────────────────────
    # The generate-trivia-questions port was retired 2026-11-30 (no schedule,
    # no route here): the canonical generator is pages/api/cron/generate-trivia.js.
    '/api/cron/trivia-pool-monitor':           '/cron/trivia-pool-monitor',
    '/api/cron/trivia-quality-audit':          '/cron/trivia-quality-audit',
    '/api/cron/trivia-embed-backfill':         '/cron/trivia-embed-backfill',
    '/api/cron/trivia-theme-backfill':         '/cron/trivia-theme-backfill',
    '/api/cron/trivia-player-retag':           '/cron/trivia-player-retag',
    '/api/cron/trivia-regression-tests':       '/cron/trivia-regression-tests',
    '/api/cron/deploy-error-poll':             '/cron/deploy-error-poll',
    # ─── WAVE 5 — Club Arena platform crons (Round 23, 2026-04-29) ──────────
    # Workers repo has src/routes/{bbj-detect,tournament-bounty-detect,
    # player-stats-refresh,rakeback-period-settle,anti-cheat-*}.ts. All 7
    # were route-registered in workers index.ts but never scheduled by
    # Open Claw — manual curl worked, auto-fire path was dead. Wired in
    # both ALL_CRONS (above) AND here so secondary-role dispatcher routes
    # them to the workers VM via WORKERS_BASE_URL instead of Vercel.
    '/api/cron/bbj-detect':                    '/cron/bbj-detect',
    '/api/cron/tournament-bounty-detect':      '/cron/tournament-bounty-detect',
    '/api/cron/cron-staleness-watchdog':       '/cron/cron-staleness-watchdog',
    # player-stats-refresh and rakeback-period-settle were REMOVED from this
    # map on 2026-08-31: both now have real handlers in this repo
    # (pages/api/cron/), so routing them to the workers VM sends them to a
    # service that was never built. Verified live that day — Open Claw fired
    # player-stats-refresh at 11:15 UTC and the Vercel handler never saw it,
    # while every Vercel-native cron in the same minute ran normally. A path
    # belongs in this map only while its ONLY implementation is on the
    # workers VM.
    '/api/cron/anti-cheat-multi-account':      '/cron/anti-cheat-multi-account',
    '/api/cron/anti-cheat-bot-timing':         '/cron/anti-cheat-bot-timing',
    '/api/cron/anti-cheat-chip-dump':          '/cron/anti-cheat-chip-dump',
}


SCRIPT_WORKER_OVERLAP = sorted(set(SCRIPT_JOBS).intersection(WORKERS_PREFERRED))
if SCRIPT_WORKER_OVERLAP:
    raise RuntimeError('SCRIPT_JOB/worker routing overlap: ' + ', '.join(SCRIPT_WORKER_OVERLAP))


def _workers_dispatch(path: str) -> bool:
    """True if this firing should go to the workers VM instead of Vercel."""
    return bool(WORKERS_BASE_URL) and path in WORKERS_PREFERRED


# ─── Critical jobs: page after N consecutive failures (2026-09-04) ──────────
# A job on this list is one whose FAILURE is the incident, not a symptom of
# one. The Club Commander login-bridge probe is the first: when it fails,
# nobody can sign in to Commander, and until today that produced a ⚠️ line in
# this journal, a GitHub issue, and a retired error provider event that the exhausted org
# quota drops on the floor. None of those reach a phone. The workers
# healthcheck has paged on two consecutive failures since Phase 2A; this gives
# the same treatment to any job named here, through the same _alert() path
# (de-duplicated, cooldown, state persisted across restarts).
#
# Value = consecutive non-200 responses (timeouts and exceptions count) before
# the page goes out. One recovery SMS closes the loop when the job is 200 again.
# A 401 counts: for the commander probe that is CRON_SECRET drift between the
# hub and the commander Vercel project, which is exactly a failure.
CRITICAL_JOBS = {
    '/api/internal/login-bridge-probe': 2,   # hourly; 2 = ~2h of broken sign-in, never a single blip
    '/api/internal/commander-floor-call-alerts': 5,  # every minute; 5 = five minutes in which an unclaimed urgent call could page nobody
    '/api/internal/commander-tournament-watch-live': 2,   # hourly; 2 = a tournament problem for two hours running
    '/api/internal/commander-cashier-probe': 2,           # hourly; 2 = the cage could not register or refund for two hours running
    '/api/internal/commander-cage-reconciliation': 1,     # daily; two screens disagreeing about the drawer pages the next morning
    '/api/internal/commander-telemetry-retention': 2,     # daily; two missed retention sweeps page once
    '/api/internal/commander-credential-expiry-watch': 1, # daily; expiring or invalid Commander credentials page immediately
    '/api/internal/commander-sandbox-canary': 1,          # weekly Thursday pre-Friday; failed sandbox lifecycle canary pages immediately
    '/api/internal/commander-tournament-watch-money': 1,  # daily; a closeout that does not balance pages the next morning
    '/api/internal/commander-tournament-alerts': 3,       # every five minutes; 3 = fifteen minutes in which reminders could go unsent
    '/api/internal/commander-member-messages': 3,         # hourly; 3 = three consecutive missed retention sweeps
    '/api/internal/pnm-integrity-refresh': 2, # daily; two missed exact queue rebuilds page once
    '/api/internal/scheduled-github-check?check=production-integrity': 3,  # hourly; 3 = three hours in which the audits of production could not be started
    '/api/internal/scheduled-github-check?check=schema-integrity':     3,  # hourly; the same, for the security audit
    '/api/internal/scheduled-github-check?check=estate-integrity':     2,  # every four hours; 2 = eight hours
    # 2026-09-04: the video-library scraper exited 1 at 06:00 UTC on five
    # consecutive days and every run was logged "executed successfully". A
    # SCRIPT_JOB exit code is a result like any other; two bad mornings page.
    '/api/cron/video-library-scraper':  2,   # daily; 2 = two days without fresh videos
    '/api/cron/video-library-reels':    2,   # daily; 2 = two days of library videos not reaching the feed
    '/api/cron/video-reel-candidates':  3,   # ten-minute cadence; three misses = stalled candidate supply
    '/api/cron/video-native-studio':    3,   # repeated render failures require operator investigation
    '/api/cron/horse-video-reels':      3,   # hourly; 3 = three hours without the horse video supply path
    '/api/cron/scrape-poker-clips':     2,   # twice daily; 2 = one full day of failed poker clip ingestion
    '/api/cron/content-supply-watchdog': 2,  # twice daily; 2 = one full day of failed supply monitoring
    '/api/cron/phase6-content':         3,   # hourly; 3 = three hours of failing Phase 6 local/club content runs
    # The cache audit has two daily idempotent passes. Page if both fail, so a
    # full day can never lose its integrity audit without reaching an operator.
    '/api/cron/training-cache-drift-audit': 2,
    # 2026-09-06: a synthetic client that cannot hold a Club Arena table is the
    # 2026-09-03 outage happening again, and that one ran twenty-two hours
    # because nothing anywhere was watching this. THREE, not two: the probe
    # runs every 5 minutes and one run per hour lands inside the :55
    # maintenance break, where a failure is expected. Three in a row is 15
    # minutes of tables nobody can hold, and the break can never eat three.
    '/api/cron/table-socket-probe':     3,
    # Phase 6: the worker answers 500 when the nightly tournament's DOMAIN health
    # fails (missing instance, short horses, late start, stuck round, late
    # settlement), so two consecutive minutes page. Inert until enabled.
    '/api/cron/trivia-nightly-tournament': 2,
    '/api/cron/signup-welcome-back':    3,   # hourly; 3 = three hours of sign-ups not getting their 25 chips
    '/api/cron/seo-indexnow':           2,   # daily 06:17 UTC; 2 = two consecutive days of failed IndexNow search pings
    '/api/cron/meta-oauth-canary':      1,   # daily 13:23 UTC; 1 = immediate page if Meta OAuth or Pixel 1146750628163022 breaks
    '/api/cron/live-reminders?mode=growth-events': 3,            # 30-min cadence; 3 = 90 minutes of failed growth lifecycle runs
    '/api/cron/live-reminders?mode=growth-harvester': 3,         # hourly at :26; 3 = 3 consecutive hours of failed lead harvesting
    '/api/cron/live-reminders?mode=growth-morning-playbook': 1,  # daily 9:05 AM Chicago; 1 = missed daily morning outreach playbook pages immediately
}
CRITICAL_RUNBOOKS = {
    '/api/internal/commander-cashier-probe': 'smarter-poker-commander/docs/runbooks/cashier.md section 2',
    '/api/internal/commander-cage-reconciliation': 'smarter-poker-commander/docs/runbooks/cashier.md section 3',
    '/api/internal/commander-telemetry-retention': 'smarter-poker-commander/docs/runbooks/telemetry-retention.md',
    '/api/internal/commander-credential-expiry-watch': 'smarter-poker-commander/docs/runbooks/credential-expiry-watch.md',
    '/api/internal/commander-sandbox-canary': 'smarter-poker-commander/docs/runbooks/sandbox-lifecycle-canary.md',
    '/api/internal/login-bridge-probe': 'smarter-poker-commander/docs/runbooks/login-bridge.md',
    '/api/internal/scheduled-github-check?check=production-integrity': 'World-Hub docs/changelog/2026-12-28-the-important-checks-start-on-time.md (GitHub 401/403/404 = GH_PAT in Vercel needs renewal or write access)',
    '/api/internal/scheduled-github-check?check=schema-integrity': 'World-Hub docs/changelog/2026-12-28-the-important-checks-start-on-time.md (GitHub 401/403/404 = GH_PAT in Vercel needs renewal or write access)',
    '/api/internal/scheduled-github-check?check=estate-integrity': 'World-Hub docs/changelog/2026-12-28-the-important-checks-start-on-time.md (GitHub 401/403/404 = GH_PAT in Vercel needs renewal or write access)',
    '/api/internal/pnm-integrity-refresh': 'World-Hub .agent/audits/2026-09-05-poker-near-me-phase-6-final-closeout.md',
    '/api/cron/video-library-scraper':  'World-Hub CLAUDE.md 11.3 + journalctl -u openclaw | grep video-library',
    '/api/cron/video-library-reels':    'World-Hub CLAUDE.md 11.3 + journalctl -u openclaw | grep video-library',
    '/api/cron/video-reel-candidates':  'World-Hub .planning/video-reels-upgrade/STATE.md + journalctl -u openclaw | grep video-reel-candidates',
    '/api/cron/video-native-studio':    'World-Hub .planning/video-reels-upgrade/STATE.md + journalctl -u openclaw | grep video-native-studio',
    '/api/cron/horse-video-reels':      'World-Hub .planning/video-reels-upgrade/STATE.md + journalctl -u openclaw | grep horse-video-reels',
    '/api/cron/scrape-poker-clips':     'smarter-poker-workers src/routes/scrape-poker-clips.ts + journalctl -u openclaw | grep scrape-poker-clips',
    '/api/cron/content-supply-watchdog': 'smarter-poker-workers src/routes/content-supply-watchdog.ts + journalctl -u openclaw | grep content-supply-watchdog',
    '/api/cron/phase6-content':         'smarter-poker-workers src/routes/phase6-content.ts + journalctl -u openclaw | grep phase6-content',
    '/api/cron/training-cache-drift-audit': 'World-Hub .agent/audits/2026-09-08-horse-phase3-certification.md',
    '/api/cron/table-socket-probe':     'club-arena/docs/runbooks/tables-say-reconnecting.md',
    '/api/cron/trivia-nightly-tournament': 'World-Hub docs/trivia/PHASE-6-RELEASE-REPORT.md (runbook) + trivia_tournament_health_v1()',
    '/api/cron/signup-welcome-back':    'club-arena docs/changelog/2026-11-04-new-signups-in-the-digest-and-welcome-back-chips.md + journalctl -u openclaw | grep signup-welcome-back',
    '/api/cron/seo-indexnow':           'World-Hub pages/api/cron/seo-indexnow.js + src/lib/seo/indexingService.mjs + journalctl -u openclaw | grep seo-indexnow',
    '/api/cron/meta-oauth-canary':      'World-Hub docs/ops/meta-facebook-login-and-pixel.md + pages/api/cron/meta-oauth-canary.js',
    '/api/cron/live-reminders?mode=growth-events': 'World-Hub pages/api/cron/live-reminders.js + src/lib/growth/growthEventLifecycle.server.mjs + journalctl -u openclaw | grep growth-events',
    '/api/cron/live-reminders?mode=growth-harvester': 'World-Hub pages/api/cron/live-reminders.js + src/lib/growth/growthEventLifecycle.server.mjs + journalctl -u openclaw | grep growth-harvester',
    '/api/cron/live-reminders?mode=growth-morning-playbook': 'World-Hub pages/api/cron/live-reminders.js + src/lib/growth/growthEventLifecycle.server.mjs + journalctl -u openclaw | grep growth-morning-playbook',
}
_critical_state = {}


_COMMANDER_CHECK_SIGNATURES = (
    # Order matters: more specific endpoints/phrases before broader substrings.
    (('staff-session/verify', 'staff_session/verify'), 'commander_auth_verify'),
    (('staff-session/renew', 'staff_session/renew'), 'commander_session_renew'),
    (('check-subscription', 'check_subscription'), 'commander_session_issue'),
    (('sso-exchange', 'sso_exchange', 'commander-sso', 'commander_sso'), 'commander_sso_exchange'),
    (('pin-verify', 'pin_verify'), 'commander_pin_verify'),
    (('cross-venue', 'cross_venue', 'tenant'), 'commander_tenant_isolation'),
    (('heartbeat',), 'commander_room_heartbeat'),
    (('system-info', 'system_info'), 'commander_system_info'),
    (('/api/health', 'signing secret', 'service-role', 'service_role'), 'commander_health'),
)


def _extract_commander_failure_signature(detail_lower: str) -> str:
    """
    Extract a stable Commander login-bridge-probe failure signature from a full
    or 120-char-truncated JSON response body before falling back to `http_500`.
    Returns '' when no Commander signature matches.
    """
    parsed = None
    brace = detail_lower.find('{')
    if brace != -1:
        try:
            obj = json.loads(detail_lower[brace:])
            if isinstance(obj, dict):
                parsed = obj
        except Exception:
            parsed = None

    # 1. Explicit canonical `failure_code` (singular) or `failure_codes[0]` (plural)
    #    token (full JSON or 120-char-truncated snippet).
    code = ''
    if parsed is not None:
        raw_code = parsed.get('failure_code')
        if not isinstance(raw_code, str) and isinstance(parsed.get('failure_codes'), list) and parsed['failure_codes']:
            raw_code = parsed['failure_codes'][0]
        if isinstance(raw_code, str) and re.fullmatch(r'[a-z0-9][a-z0-9_-]{1,63}', raw_code.strip()):
            code = raw_code.strip().replace('-', '_')
    if not code:
        m_code = re.search(r'"failure_code"\s*:\s*"([a-z0-9][a-z0-9_-]{1,63})"', detail_lower)
        if not m_code:
            m_code = re.search(r'"failure_codes"\s*:\s*\[\s*"([a-z0-9][a-z0-9_-]{1,63})"', detail_lower)
        if m_code:
            code = m_code.group(1).replace('-', '_')
    if code:
        return code

    # 2. Extract the `failed_checks`-first array text (handles both complete JSON
    #    and `HTTP 500 {"ok":false,"failed":1,"failed_checks":[...` truncated at 120 chars).
    fc_text = ''
    if parsed is not None and isinstance(parsed.get('failed_checks'), list):
        fc_text = ' '.join(str(item) for item in parsed['failed_checks'] if item is not None)
    else:
        m_fc = re.search(r'"failed_checks"\s*:\s*\[(.*?)(?:\]\s*[,}]|$)', detail_lower, re.DOTALL)
        if m_fc:
            fc_text = m_fc.group(1)

    if not fc_text:
        return ''

    for needles, signature in _COMMANDER_CHECK_SIGNATURES:
        if any(needle in fc_text for needle in needles):
            return signature

    if 'settings' in fc_text:
        if any(w in fc_text for w in ('write', 'round-trip', 'round_trip', 'roundtrip', 'put', 'patch', 'save', 'persist', 'mutate')):
            return 'commander_settings_write'
        return 'commander_settings_db'

    return ''


def _failure_signature(detail: str) -> str:
    """
    A short, stable name for WHAT went wrong, from the response body.

    The counter below is deliberately outcome-blind — any non-200 counts, and
    that is right, because three different faults in fifteen minutes is still
    an incident. The PAGE must not be outcome-blind, and it was.
    """
    d = (detail or '').lower()
    # The probes describe themselves; prefer their own word for it. Every name
    # here is a member of table-socket-probe's PROBE_OUTCOMES, which the runbook
    # is organised by, so the page and the runbook use one vocabulary.
    for name in ('handshake_timeout', 'no_snapshot', 'closed_before_snapshot',
                 'auth_refused', 'table_not_found', 'rate_limited',
                 'probe_outdated', 'construct_failed', 'refused'):
        if name in d:
            return name
    if 'pick-table' in d or 'pick_table' in d:
        return 'pick_table'
    commander_sig = _extract_commander_failure_signature(d)
    if commander_sig:
        return commander_sig
    if 'timed out' in d or 'timeout' in d:
        return 'timeout'
    # WORD-BOUNDED, because these bodies are full of numbers that merely CONTAIN
    # a status code: "socket never opened within 15000ms" holds "500" and was
    # classified http_500 by a plain substring test — the exact
    # confidently-wrong label this whole change exists to stop producing.
    m = re.search(r'\b(503|502|500|504|401|403|429)\b', d)
    if m:
        return f'http_{m.group(1)}'
    return 'other'


def _critical_duration_suffix(st) -> str:
    """' for 6h14m' - empty when the episode start is unknown (pre-upgrade state)."""
    started = float(st.get('failing_since') or 0)
    if not started:
        return ''
    secs = max(0, int(time.time() - started))
    if secs < 60:
        return f' for {secs}s'
    if secs < 3600:
        return f' for {secs // 60}m'
    hours, minutes = divmod(secs // 60, 60)
    if hours < 24:
        return f' for {hours}h{minutes:02d}m'
    days, hours = divmod(hours, 24)
    return f' for {days}d{hours:02d}h'


def _critical_repage_due_in(st) -> float:
    """Seconds until this episode may page again; <= 0 means now.

    The ladder is indexed by how many pages this episode has already sent, and
    holds at its last rung, so a fault that is never fixed pages daily rather
    than falling silent or turning into a storm.
    """
    sent = max(1, int(st.get('pages_sent') or 1))
    wait = CRITICAL_REPAGE_LADDER_S[min(sent - 1, len(CRITICAL_REPAGE_LADDER_S) - 1)]
    last = float(st.get('last_page_at') or 0)
    if not last:
        # State from before this upgrade, or a page whose send time was lost:
        # start the ladder now rather than re-paging instantly on restart.
        st['last_page_at'] = time.time()
        return float(wait)
    return (last + wait) - time.time()


def _critical_record(path: str, ok: bool, detail: str = ''):
    """Count consecutive failures for a CRITICAL_JOBS path; page and recover."""
    threshold = CRITICAL_JOBS.get(path)
    if not threshold:
        return
    st = _critical_state.get(path)
    if st is None:
        st = _alert_bind(f'critical:{path}', {'consec_fail': 0, 'alert_sent': False,
                                              'outcomes': []})
        _critical_state[path] = st
    if ok:
        if st.get('alert_sent'):
            body = (f'✅ RECOVERED {path} - 200 again after '
                    f'{st.get("consec_fail", 0)} consecutive failure(s)'
                    f'{_critical_duration_suffix(st)}')
            _alert(st, body, recovery=True)
        # Delivery retries live in the outbox; the producer episode closes now.
        st['alert_sent'] = False
        st['consec_fail'] = 0
        st['outcomes'] = []
        st['pages_sent'] = 0
        st['last_page_at'] = 0.0
        st['failing_since'] = 0.0
    else:
        st['consec_fail'] = int(st.get('consec_fail', 0)) + 1
        n = st['consec_fail']
        if not st.get('failing_since'):
            st['failing_since'] = time.time()
        # ── WHAT THE PAGE SAYS HAPPENED HAS TO BE WHAT MOSTLY HAPPENED ──────
        # (2026-09-07)
        #
        # This paged with `detail` from the LAST failure only. On 2026-09-07 at
        # 04:18 UTC the three consecutive failures that crossed the threshold
        # were not one fault:
        #
        #     04:08:15  handshake_timeout   - socket never opened within 15s
        #     04:13:16  handshake_timeout
        #     04:18:00  pick-table, zero rows
        #
        # The SMS quoted only the third, and `tables-say-reconnecting.md` sends
        # those two outcomes to opposite ends of the runbook: pick-table to
        # auth and club membership, handshake_timeout to the proxy and host
        # saturation. The dominant signature in that window was
        # handshake_timeout — 8 of 11 runs in the hour — and the page pointed
        # at the one section that had nothing to do with it.
        #
        # So the page now carries the distribution and leads with the mode. The
        # counting rule is unchanged: three failures is three failures.
        sig = _failure_signature(detail)
        outcomes = list(st.get('outcomes') or [])
        outcomes.append(sig)
        st['outcomes'] = outcomes[-20:]
        if n >= threshold:
            counts = {}
            for o in st['outcomes']:
                counts[o] = counts.get(o, 0) + 1
            ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
            spread = ', '.join(f'{name} x{c}' for name, c in ranked)
            dominant = ranked[0][0] if ranked else sig
            body = (f'🚨 CRITICAL {path} failed {n}x in a row - mostly {dominant} '
                    f'({spread}). Last: {detail[:120]}. '
                    f'Runbook: {CRITICAL_RUNBOOKS.get(path, "see dispatcher journal")}')
            if st.get('alert_sent'):
                # Paged already - but an episode that outlives its page is the
                # 2026-09-12 login-bridge failure, which went six days on one
                # SMS. Re-page on the escalating ladder, and say how long.
                due_in = _critical_repage_due_in(st)
                if due_in <= 0:
                    again = (f'🚨 STILL FAILING {path} - {n}x in a row'
                             f'{_critical_duration_suffix(st)}, mostly {dominant} '
                             f'({spread}). Last: {detail[:120]}. '
                             f'Runbook: {CRITICAL_RUNBOOKS.get(path, "see dispatcher journal")}')
                    if _alert(st, again):
                        st['pages_sent'] = int(st.get('pages_sent', 1)) + 1
                        st['last_page_at'] = time.time()
                        log.error(f'[critical] {path} re-paged '
                                  f'(page {st["pages_sent"]}, {n} consecutive, {spread})')
                else:
                    log.error(f'[critical] {path} still failing ({n} consecutive, {spread}); '
                              f'operator paged, next re-page in {int(due_in)}s')
            else:
                st['alert_sent'] = _alert(st, body)
                if st['alert_sent']:
                    st['pages_sent'] = 1
                    st['last_page_at'] = time.time()
        else:
            log.warning(f'[critical] {path} failure {n}/{threshold} ({sig}) '
                        f'- will page at {threshold}')
    _alert_flush(st)


def fire_cron(path: str):
    """Make an authenticated GET request to a Vercel cron endpoint (or workers when routed)."""
    if _workers_dispatch(path):
        url = f'{WORKERS_BASE_URL}{WORKERS_PREFERRED[path]}'
        target_label = 'workers'
        secret = WORKERS_CRON_SECRET
    else:
        url = f'{BASE_URL}{path}'
        target_label = 'vercel'
        secret = CRON_SECRET
    headers = {
        'Authorization': f'Bearer {secret}',
        'User-Agent':    'OpenClaw-CronDispatcher/1.4',
        'Accept':        'application/json',
    }
    # Workers' ipAllowlist middleware reads X-Forwarded-For only (see
    # .memory/context/workers-hetzner.md §2B.2(a) re-verified). Always set
    # it when we have a known private IP — harmless for Vercel, required
    # for workers.
    if DISPATCHER_PRIVATE_IP:
        headers['X-Forwarded-For'] = DISPATCHER_PRIVATE_IP
    try:
        log.info(f'▶ Firing {path} → {target_label}')
        t0 = time.time()
        resp = requests.get(url, headers=headers, timeout=job_timeout(path))
        elapsed = round(time.time() - t0, 1)
        if resp.status_code == 200:
            log.info(f'✅ {path} → {target_label} {resp.status_code} [{elapsed}s]')
            _critical_record(path, True)
            if path == TRIVIA_NIGHTLY_TOURNAMENT_JOB:
                try:
                    tick_payload = resp.json() if hasattr(resp, 'json') else None
                except Exception:
                    tick_payload = None
                try:
                    _trivia_nightly_sync_and_broadcast_transitions(tick_payload)
                except Exception as rt_exc:
                    log.warning(f'[trivia-realtime-broadcast] non-fatal post-tick hook error ({type(rt_exc).__name__}): {rt_exc}')
        else:
            log.warning(f'⚠️ {path} → {target_label} {resp.status_code} [{elapsed}s]: {resp.text[:200]}')
            _critical_record(path, False, f'HTTP {resp.status_code} {resp.text[:120]}')
    except requests.exceptions.Timeout:
        log.error(f'❌ {path} → {target_label} TIMEOUT after {job_timeout(path)}s')
        _critical_record(path, False, f'TIMEOUT after {job_timeout(path)}s')
    except Exception as e:
        log.error(f'❌ {path} → {target_label} {type(e).__name__}: {e}')
        _critical_record(path, False, f'{type(e).__name__}: {e}')


def fire_script(path: str, extra_args: list):
    """
    Run a local script job and record its outcome in the shared cron ledger.

    Script jobs bypass the HTTP cron middleware, so without this runner-owned
    record they are invisible to cron_execution_log and U4.3 can only report
    them as silent. The same UUID is used for the start upsert and terminal
    update so a bounded retry after an ambiguous network result cannot create
    duplicate execution rows. Telemetry is best-effort and never blocks the
    established worker from running.
    """
    cmd = [sys.executable, SCRIPT_JOB_SCRIPTS.get(path, SCRAPER_PY)] + extra_args
    log.info(f'▶ Script job {path} → {" ".join(cmd)}')
    t0 = time.monotonic()
    timeout = job_timeout(path)
    execution_id = str(uuid.uuid4())
    job_name = path.replace('/api', '', 1)

    def write_execution(payload, *, starting):
        base = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
        key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
        if not base or not key:
            log.warning(f'⚠️ {path} execution telemetry unavailable (Supabase config missing)')
            return False

        endpoint = f'{base}/rest/v1/cron_execution_log'
        headers = {
            'apikey': key,
            'Authorization': f'Bearer {key}',
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates,return=minimal' if starting else 'return=minimal',
        }
        params = {'on_conflict': 'id'} if starting else {'id': f'eq.{execution_id}'}

        for attempt in range(2):
            try:
                if starting:
                    response = requests.post(
                        endpoint,
                        params=params,
                        headers=headers,
                        json=payload,
                        timeout=3,
                        allow_redirects=False,
                    )
                else:
                    response = requests.patch(
                        endpoint,
                        params=params,
                        headers=headers,
                        json=payload,
                        timeout=3,
                        allow_redirects=False,
                    )
                if 200 <= response.status_code < 300:
                    return True
                # Retry only transient server/throttle outcomes. Authorization,
                # schema and request errors are deterministic for this attempt.
                if response.status_code not in (408, 425, 429) and response.status_code < 500:
                    log.warning(
                        f'⚠️ {path} execution telemetry refused (HTTP {response.status_code})'
                    )
                    return False
                last_error = f'HTTP {response.status_code}'
            except requests.RequestException as exc:
                last_error = type(exc).__name__
            except Exception as exc:
                last_error = type(exc).__name__

            if attempt < 1:
                time.sleep(0.25)

        log.warning(f'⚠️ {path} execution telemetry failed ({last_error})')
        return False

    write_execution({
        'id': execution_id,
        'job_name': job_name,
        'status': 'running',
        'result': {},
        'error': None,
    }, starting=True)

    def finish_execution(status, result, error=None):
        completed_at = datetime.now(timezone.utc).isoformat()
        write_execution({
            'status': status,
            'completed_at': completed_at,
            'duration_ms': max(0, int((time.monotonic() - t0) * 1000)),
            'result': result,
            'error': error,
        }, starting=False)

    try:
        result = subprocess.run(
            cmd,
            capture_output=False,  # let stdout/stderr flow to our log
            timeout=timeout,
        )
        elapsed = round(time.monotonic() - t0, 1)
        if result.returncode == 0:
            log.info(f'✅ {path} script exited 0 [{elapsed}s]')
            finish_execution('success', {'exit_code': 0})
            _critical_record(path, True)
        else:
            log.warning(f'⚠️ {path} script exited {result.returncode} [{elapsed}s]')
            finish_execution('error', {'exit_code': int(result.returncode)}, 'script_exit_nonzero')
            _critical_record(path, False, f'exit {result.returncode} after {elapsed}s')
    except subprocess.TimeoutExpired:
        log.error(f'❌ {path} script TIMEOUT after {timeout}s (killed)')
        finish_execution('error', {'timeout_seconds': timeout}, 'script_timeout')
        _critical_record(path, False, f'killed at {timeout}s')
    except Exception as e:
        log.error(f'❌ {path} script {type(e).__name__}: {e}')
        finish_execution('error', {}, 'dispatcher_exception')
        _critical_record(path, False, f'{type(e).__name__}: {e}')


def _send_sms(body: str, event_key=None, recovery=False, resolves=None, jobname=None):
    """Legacy call site name: deliver to the durable Codex inbox, never SMS.

    The caller's existing pending/retry state is acknowledged only after the
    inbox confirms a committed receipt. Identical retries retain one event.
    """
    if not CRON_SECRET:
        log.error('[alert] Operational inbox authentication is missing')
        return False
    try:
        alert_payload = {'message': body}
        if isinstance(resolves, str) and resolves.strip():
            alert_payload['resolves'] = resolves.strip()
        if isinstance(jobname, str) and jobname.strip():
            clean_job = jobname.strip()[:120]
            alert_payload['jobname'] = clean_job
            alert_payload['labels'] = {'job': clean_job, 'jobname': clean_job}
        payload = {
            'source': 'openclaw',
            'eventKey': event_key or str(uuid.uuid4()),
            'alertname': 'OpenClawOperationalAlert',
            'status': 'resolved' if recovery else 'firing',
            'severity': 'critical',
            'payload': alert_payload,
        }
        resp = requests.post(
            BASE_URL + '/api/internal/operational-alert',
            headers={'Authorization': 'Bearer ' + CRON_SECRET,
                     'Content-Type': 'application/json'},
            json=payload, timeout=15,
        )
        if 200 <= resp.status_code < 300 and resp.json().get('recorded') is True:
            log.info('[alert] Operational alert recorded in Codex inbox')
            return True
        log.error('[alert] Operational inbox refused delivery: HTTP %s', resp.status_code)
    except Exception as e:
        log.error('[alert] Operational inbox delivery failed: %s', type(e).__name__)
    return False


def _workers_healthcheck_job():
    """Internal cron — pings workers /health, alerts after 2 consec failures."""
    _drain_all_alert_outboxes()
    state = _workers_health_state
    try:
        r = requests.get(WORKERS_HEALTH_URL, timeout=8)
        ok = r.status_code == 200 and '"status":"ok"' in r.text
    except Exception as e:
        ok = False
        log.warning(f'[healthcheck] workers ping failed: {type(e).__name__}: {e}')

    if ok:
        if state['alert_sent']:
            _alert(state, f'✅ workers RECOVERED at {WORKERS_HEALTH_URL}', recovery=True)
        state['consec_fail'] = 0
        state['alert_sent'] = False
        _alert_flush(state)
        return

    state['consec_fail'] += 1
    log.warning(f'[healthcheck] workers DOWN (consec={state["consec_fail"]})')
    if state['consec_fail'] >= 2 and not state['alert_sent']:
        state['alert_sent'] = _alert(
            state,
            f'🚨 SMARTER.POKER WORKERS DOWN ~10min — {WORKERS_HEALTH_URL} not responding. '
            f'Affects {len(WORKERS_PREFERRED)} cron routes. Check '
            f'`docker ps` on workers VM (Hetzner id 127930016, IP from Keychain).'
        )
    _alert_flush(state)


def _auth_drift_watchdog_job():
    """Internal cron — proves THIS host's secrets are still accepted.

    Added 2026-08-17 after a rotation reached 2 of 8 consumers.

    What happened: a CRON_SECRET + Supabase service-key rotation landed on
    Vercel and GitHub and reached none of the workers. Every resulting failure
    was a silent 401, so nothing surfaced it. Damage before anyone noticed:
    1,203 cron 401s and 17,944 statsapi-relay 401s in six hours, two transcode
    workers dead on a revoked legacy JWT, and every production build failing
    because Vercel's copy of CRON_SECRET had picked up stray whitespace.

    Why it lives HERE rather than in a Vercel cron route: the drift is BETWEEN
    hosts. A check running on Vercel validates Vercel's copy against itself and
    always passes. This runs on the dispatcher, against the exact env the real
    jobs use, so the moment this host's secret stops being accepted the probe
    fails. It is also an internal job, so it adds no file under
    pages/api/cron/ and does not trip CHECK 6 cron governance.

    Probes rather than compares: we never need to learn the remote value, only
    whether ours is still accepted.
    """
    state = _auth_drift_state
    unproven = _auth_unproven_state
    failures = []
    # Track what was actually PROVEN vs merely absent. First cut of this job
    # logged a bare "OK" after silently skipping the Supabase probe. A watchdog
    # that reports OK for a check it never ran is the same defect it was written
    # to catch, so every run now names its coverage.
    verified = []
    absent = []

    secret = os.environ.get('CRON_SECRET', '')
    # The exact defect that broke every build on 2026-08-16. Vercel rejects
    # header values with surrounding whitespace at build time, and its error
    # names the variable but not the host, which makes it easy to "fix" in the
    # wrong place. Catch it locally and say so plainly.
    if not secret:
        failures.append('CRON_SECRET is empty on this host')
    elif secret != secret.strip():
        failures.append('CRON_SECRET has leading/trailing whitespace')
    else:
        try:
            # MUST be a route that actually validates the secret and does no
            # work. /api/health is PUBLIC — it returns 200 with no header and
            # 200 with a garbage header, so probing it proved nothing. Every
            # other gated route performs real work on success. Hence the
            # dedicated no-side-effect boundary at /api/internal/cron-auth-probe.
            r = requests.get('https://smarter.poker/api/internal/cron-auth-probe',
                             headers={'Authorization': f'Bearer {secret}'}, timeout=10)
            if r.status_code == 401:
                failures.append('CRON_SECRET rejected by production (401) - rotation did not reach this host')
            elif r.status_code == 200 and '"secretMalformed":true' in r.text.replace(' ', ''):
                failures.append("production's own CRON_SECRET has surrounding whitespace - builds will fail")
            elif r.status_code == 200:
                verified.append('CRON_SECRET')
            elif r.status_code == 404:
                absent.append('CRON_SECRET probe endpoint not deployed yet (404)')
                log.warning('[auth-drift] probe endpoint missing (404) - deploy pending?')
            else:
                absent.append(f'CRON_SECRET probe inconclusive (HTTP {r.status_code})')
                log.warning(f'[auth-drift] CRON_SECRET probe returned unexpected HTTP {r.status_code}')
        except Exception as e:
            absent.append(f'CRON_SECRET probe transport failed ({type(e).__name__})')
            log.warning(f'[auth-drift] CRON_SECRET probe inconclusive: {type(e).__name__}: {e}')

    sb_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    sb_url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL',
                            'https://kuklfnapbkmacvwxktbh.supabase.co').rstrip('/')
    if not sb_key:
        # Recorded explicitly so "OK" can never be mistaken for "both
        # credentials proven". Startup validation normally makes this branch
        # unreachable on the canonical host.
        absent.append('SUPABASE_SERVICE_ROLE_KEY (not held on this host)')
    if sb_key:
        try:
            r = requests.get(f'{sb_url}/rest/v1/rake_records?select=id&limit=1',
                             headers={'apikey': sb_key,
                                      'Authorization': f'Bearer {sb_key}'}, timeout=10)
            if r.status_code == 401:
                kind = 'legacy JWT' if sb_key.startswith('eyJ') else 'key'
                failures.append(f'SUPABASE_SERVICE_ROLE_KEY rejected (401) - this host holds a revoked {kind}')
            elif r.status_code == 200:
                verified.append('SUPABASE_SERVICE_ROLE_KEY')
            else:
                absent.append(f'SUPABASE_SERVICE_ROLE_KEY probe inconclusive (HTTP {r.status_code})')
                log.warning(f'[auth-drift] supabase probe returned unexpected HTTP {r.status_code}')
        except Exception as e:
            absent.append(f'SUPABASE_SERVICE_ROLE_KEY probe transport failed ({type(e).__name__})')
            log.warning(f'[auth-drift] supabase probe inconclusive: {type(e).__name__}: {e}')

    # ── The workers hop (added 2026-09-01) ─────────────────────────────────
    #
    # This watchdog was written for exactly this failure and did not cover it.
    # It proved CRON_SECRET against Vercel and stopped, so when the dispatcher
    # was authenticated to Vercel and rejected by the workers VM it reported
    # "OK - verified: CRON_SECRET" for a full day while 58 jobs 401'd, horses
    # posted nothing and the stories row emptied. The workers healthcheck could
    # not catch it either: /health takes no Authorization header, so it stayed
    # green throughout.
    #
    # Two knocks on a path that does no work (issue 1311, 2026-12-28). One
    # carries a key that is wrong on purpose and must be refused with 401: that
    # proves the door checks keys. The other carries ours and must not be
    # refused. Until this day one knock was made and the answer 404 was the
    # proof, so the check rested on a route NOT existing: a catch-all handler,
    # a proxy or a framework upgrade would have ended it without a word.
    if WORKERS_BASE_URL and WORKERS_PREFERRED:
        if not WORKERS_CRON_SECRET:
            failures.append('WORKERS_CRON_SECRET is empty - workers routes cannot authenticate')
        else:
            probe_headers = {'Authorization': f'Bearer {WORKERS_CRON_SECRET}'}
            if DISPATCHER_PRIVATE_IP:
                probe_headers['X-Forwarded-For'] = DISPATCHER_PRIVATE_IP
            probe_url = f'{WORKERS_BASE_URL}/cron/__auth_probe_no_such_route__'
            try:
                refused = requests.get(probe_url, timeout=10, headers={
                    **probe_headers, 'Authorization': 'Bearer wrong-on-purpose'}).status_code
                ours = requests.get(probe_url, headers=probe_headers, timeout=10).status_code
                if ours == 401:
                    failures.append(
                        f'workers secret rejected (401) by {WORKERS_BASE_URL} - '
                        f'all {len(WORKERS_PREFERRED)} workers-routed jobs are dead')
                elif refused in (200, 404):
                    failures.append(
                        f'workers at {WORKERS_BASE_URL} answered HTTP {refused} to a wrong key - '
                        f'its scheduled jobs are not checking who calls them')
                elif refused == 401 and ours in (200, 404):
                    verified.append('WORKERS_CRON_SECRET')
                else:
                    # Unexpected shape. Say so rather than counting it as proof.
                    absent.append(f'workers auth probe inconclusive (HTTP {refused} to a wrong key, HTTP {ours} to ours)')
                    log.warning(f'[auth-drift] workers probe returned HTTP {refused} to a wrong key and HTTP {ours} to ours')
            except Exception as e:
                absent.append(f'WORKERS_CRON_SECRET probe transport failed ({type(e).__name__})')
                log.warning(f'[auth-drift] workers probe inconclusive: {type(e).__name__}: {e}')
    else:
        absent.append('WORKERS_CRON_SECRET (no workers routing configured on this host)')

    if not failures and absent:
        # An outage, missing probe, or unexpected response is not evidence that
        # a previously rejected credential recovered. Preserve the incident
        # state and retry on the next scheduled check without sending a false
        # recovery page or incrementing an auth-failure counter.
        log.warning('[auth-drift] INCONCLUSIVE - ' + '; '.join(absent))
        _alert_flush(state)
        # "Could not tell" for an hour is a watchdog that watches nothing, and
        # a journal line nobody reads was the only sign of it.
        # What this host was never given is not counted: that is not a failed read.
        unread = [a for a in absent if not a.endswith('on this host)')]
        unproven['consec_fail'] = unproven['consec_fail'] + 1 if unread else 0
        if unproven['consec_fail'] >= AUTH_UNPROVEN_LIMIT and not unproven['alert_sent']:
            unproven['alert_sent'] = _alert(
                unproven,
                'SMARTER.POKER SECRET CHECK COULD NOT TELL for an hour - ' + '; '.join(unread) +
                '. Nothing is proven broken, but a rejected secret would not be noticed.'
            )
        _alert_flush(unproven)
        return

    if unproven['alert_sent']:
        _alert(unproven, 'smarter.poker secret check can tell again', recovery=True)
    unproven['consec_fail'] = 0
    unproven['alert_sent'] = False
    _alert_flush(unproven)

    if not failures:
        if state['alert_sent']:
            _alert(state,
                   'smarter.poker auth drift RESOLVED - dispatcher secrets accepted again',
                   recovery=True)
        state['consec_fail'] = 0
        state['alert_sent'] = False
        _alert_flush(state)
        cov = 'verified: ' + (', '.join(verified) if verified else 'NOTHING')
        if absent:
            cov += ' | not checked: ' + '; '.join(absent)
        log.info(f'[auth-drift] OK - {cov}')
        # Proving nothing is not passing. If every probe was skipped the job is
        # decorative, and decorative monitoring is what let today happen.
        if not verified:
            log.error('[auth-drift] NO CREDENTIAL WAS ACTUALLY VERIFIED - this watchdog is not covering anything on this host')
        return

    state['consec_fail'] += 1
    for f in failures:
        log.error(f'[auth-drift] {f}')
    # Two strikes before paging. A single failure can be a transient network
    # blip, and a false alert at 3am trains people to ignore the real one.
    if state['consec_fail'] >= 2 and not state['alert_sent']:
        state['alert_sent'] = _alert(
            state,
            'SMARTER.POKER SECRET DRIFT - ' + '; '.join(failures) +
            '. A rotation likely did not reach this host; cron jobs and/or '
            'workers are silently 401ing.'
        )
    _alert_flush(state)


def _percentile(values, percentile):
    """Nearest-rank percentile for the small bounded latency sample."""
    ordered = sorted(values)
    if not ordered:
        return None
    index = max(0, min(len(ordered) - 1, int((percentile / 100) * len(ordered) + 0.9999) - 1))
    return ordered[index]


_PNM_VOLATILE_FIELDS = {
    'last_checked_at', 'last_scraped', 'last_scraped_at',
    'last_successful_scrape', 'last_verified_at', 'next_check_at',
    'scrape_status', 'updated_at',
}

def _pnm_canonical_material(value):
    if isinstance(value, list):
        return [_pnm_canonical_material(entry) for entry in value]
    if not isinstance(value, dict):
        return value
    return {
        key: _pnm_canonical_material(value[key])
        for key in sorted(value)
        if key not in _PNM_VOLATILE_FIELDS
    }


def _pnm_json_hash(value, sort_keys=False):
    return hashlib.sha256(json.dumps(
        value, ensure_ascii=False, separators=(',', ':'), sort_keys=sort_keys
    ).encode()).hexdigest()


def _fetch_complete_pnm_directory():
    """Collect every candidate page and reject generation changes or duplicates."""
    page_size = 1000
    offset = 0
    candidate_count = None
    revision = ''
    rows = []
    for _page in range(10000):
        url = f'{BASE_URL}/api/poker/venues?view=directory&limit={page_size}&offset={offset}'
        response = requests.get(url, headers={'Accept': 'application/json'}, timeout=30)
        if response.status_code != 200:
            raise RuntimeError(f'directory HTTP {response.status_code}')
        payload = response.json()
        page_rows = payload.get('data') if isinstance(payload, dict) else None
        if not payload.get('success') or not isinstance(page_rows, list):
            raise RuntimeError('live directory projection is invalid')
        if payload.get('degraded') is True or payload.get('data_source') == 'static_snapshot':
            raise RuntimeError('live directory is serving degraded snapshot data')
        page_revision = str(payload.get('data_revision') or response.headers.get('X-PNM-Data-Revision') or '')
        if revision and page_revision and revision != page_revision:
            raise RuntimeError('directory revision changed during pagination')
        revision = revision or page_revision
        reported_total = payload.get('total')
        try:
            reported_total = int(reported_total)
        except (TypeError, ValueError):
            reported_total = None
        if reported_total is not None:
            if candidate_count is not None and candidate_count != reported_total:
                raise RuntimeError('directory candidate count changed during pagination')
            candidate_count = reported_total
        rows.extend(page_rows)
        offset += page_size
        if (candidate_count is not None and offset >= candidate_count) or (candidate_count is None and len(page_rows) < page_size):
            break
    else:
        raise RuntimeError('directory pagination exceeded the safety limit')
    ids = [str(row.get('id')) for row in rows if row.get('id') is not None]
    if not rows or len(ids) != len(rows) or len(set(ids)) != len(ids):
        raise RuntimeError('directory pagination returned empty, missing, or duplicate identities')
    return rows, candidate_count or len(rows), revision


def _pnm_directory_health_job():
    """Observe public directory health without changing production data.

    One hourly request compares the healthy live public projection with the
    checked-in browser snapshot. Structured logs expose latency, p50/p95,
    candidate/public counts, revision, drift, and snapshot age. Two consecutive
    hard failures page once; a successful recovery clears the alert cycle.
    """
    state = _pnm_directory_health_state
    failures = []
    warnings = []
    snapshot_url = f'{BASE_URL}/data/poker-venue-directory-snapshot.json'
    started = time.monotonic()
    drift_failure_is_new = False

    try:
        live_rows, candidate_count, data_revision = _fetch_complete_pnm_directory()
        latency_ms = round((time.monotonic() - started) * 1000)
        state['latencies_ms'].append(latency_ms)

        snapshot_response = requests.get(snapshot_url, headers={'Accept': 'application/json'}, timeout=30)
        if snapshot_response.status_code != 200:
            raise RuntimeError(f'snapshot HTTP {snapshot_response.status_code}')
        snapshot = snapshot_response.json()

        snapshot_rows = snapshot.get('venues') if isinstance(snapshot, dict) else None
        metadata = snapshot.get('metadata') if isinstance(snapshot, dict) else None
        if not isinstance(snapshot_rows, list) or not snapshot_rows or not isinstance(metadata, dict):
            failures.append('published snapshot is empty or invalid')

        live_ids = {str(row.get('id')) for row in (live_rows or []) if row.get('id') is not None}
        snapshot_ids = {str(row.get('id')) for row in (snapshot_rows or []) if row.get('id') is not None}
        live_projection_hash = _pnm_json_hash(live_rows or [])
        snapshot_payload_hash = _pnm_json_hash(snapshot_rows or [])
        snapshot_projection_hash = str((metadata or {}).get('projected_sha256') or '')
        if not snapshot_projection_hash or snapshot_payload_hash != snapshot_projection_hash:
            failures.append('snapshot payload hash does not match its manifest')
        projection_changed = bool(snapshot_projection_hash and live_projection_hash != snapshot_projection_hash)
        live_material_hash = _pnm_json_hash(_pnm_canonical_material(live_rows or []), sort_keys=True)
        snapshot_material_hash = _pnm_json_hash(_pnm_canonical_material(snapshot_rows or []), sort_keys=True)
        manifest_material_hash = str((metadata or {}).get('material_sha256') or '')
        if not manifest_material_hash or snapshot_material_hash != manifest_material_hash:
            failures.append('snapshot material hash does not match its manifest')
        material_changed = live_material_hash != snapshot_material_hash
        drift_ids = frozenset(live_ids.symmetric_difference(snapshot_ids))
        drift_count = len(drift_ids)
        denominator = max(len(live_ids), len(snapshot_ids), 1)
        drift_percent = round((drift_count / denominator) * 100, 2)
        # The snapshot is generated from the live directory AFTER a listing
        # migration is applied, then ships with the next Vercel deploy, so
        # every listing change opens a short release window of drift. Two
        # back-to-back listing releases each straddling one hourly sample are
        # two separate conditions, not one that persisted (incident 997045a4,
        # 2026-12-01: 64 ids at 12:35 UTC, a disjoint 17 at 13:35 UTC, both
        # cleared by their own deploys). Only IDs still drifted from the
        # previous sample prove the published snapshot stayed behind.
        persistent_drift_count = len(drift_ids & state['drift_ids'])
        persistent_drift_percent = round((persistent_drift_count / denominator) * 100, 2)
        state['drift_ids'] = drift_ids
        drift_persisted = (
            persistent_drift_count > PNM_MAX_DRIFT_COUNT
            or persistent_drift_percent > PNM_MAX_DRIFT_PERCENT
        )

        if drift_count > PNM_MAX_DRIFT_COUNT or drift_percent > PNM_MAX_DRIFT_PERCENT:
            failures.append(f'live/snapshot ID drift {drift_count} ({drift_percent}%) exceeds budget')
            if not drift_persisted:
                drift_failure_is_new = True
        elif drift_count:
            warnings.append(f'live/snapshot ID drift is {drift_count} ({drift_percent}%)')

        generated_at = str((metadata or {}).get('generated_at') or '')
        try:
            generated = datetime.fromisoformat(generated_at.replace('Z', '+00:00'))
            snapshot_age_days = round((datetime.now(timezone.utc) - generated).total_seconds() / 86400, 2)
        except (TypeError, ValueError):
            snapshot_age_days = None
            failures.append('published snapshot has no valid generated_at timestamp')

        if snapshot_age_days is not None and snapshot_age_days < -(10 / 1440):
            failures.append('published snapshot generated_at is implausibly future-dated')
        elif snapshot_age_days is not None and snapshot_age_days > PNM_SNAPSHOT_MAX_DAYS:
            failures.append(f'published snapshot is {snapshot_age_days} days old')
        elif snapshot_age_days is not None and snapshot_age_days >= PNM_SNAPSHOT_WARN_DAYS:
            warnings.append(f'published snapshot is {snapshot_age_days} days old')

        manifest_count = int((metadata or {}).get('public_count') or 0)
        if len(snapshot_ids) != len(snapshot_rows or []):
            failures.append('published snapshot contains duplicate or missing venue IDs')
        if manifest_count != len(snapshot_rows or []):
            failures.append(f'snapshot manifest count {manifest_count} does not match {len(snapshot_rows or [])} rows')
        if not failures and material_changed:
            warnings.append('live material venue content differs from the published snapshot')
        if latency_ms > PNM_DIRECTORY_WARN_MS:
            warnings.append(f'directory latency {latency_ms}ms exceeds {PNM_DIRECTORY_WARN_MS}ms target')

        samples = list(state['latencies_ms'])
        report = {
            'candidate_count': candidate_count,
            'data_revision': data_revision[:120],
            'drift_count': drift_count,
            'drift_percent': drift_percent,
            'persistent_drift_count': persistent_drift_count,
            'failures': failures,
            'latency_ms': latency_ms,
            'latency_p50_ms': _percentile(samples, 50),
            'latency_p95_ms': _percentile(samples, 95),
            'public_count': len(live_ids),
            'projection_changed': projection_changed,
            'material_changed': material_changed,
            'sample_count': len(samples),
            'snapshot_age_days': snapshot_age_days,
            'snapshot_count': len(snapshot_ids),
            'snapshot_projection_hash': snapshot_projection_hash[:12],
            'snapshot_material_hash': snapshot_material_hash[:12],
            'status': 'fail' if failures else ('warning' if warnings else 'ok'),
            'warnings': warnings,
        }
        message = '[pnm-directory-health] ' + json.dumps(report, sort_keys=True, separators=(',', ':'))
        if failures:
            log.error(message)
        elif warnings:
            log.warning(message)
        else:
            log.info(message)
    except Exception as exc:
        failures.append(f'health probe failed: {type(exc).__name__}: {str(exc)[:160]}')
        log.error('[pnm-directory-health] ' + json.dumps({
            'failures': failures,
            'status': 'fail',
        }, sort_keys=True, separators=(',', ':')))

    if not failures:
        if state['alert_sent']:
            _alert(state,
                   'Poker Near Me directory health recovered; live projection and published snapshot are healthy again.',
                   recovery=True)
        state['consec_fail'] = 0
        state['alert_sent'] = False
        _alert_flush(state)
        return

    if drift_failure_is_new and len(failures) == 1:
        # A drift that no earlier sample saw starts a new streak; any other
        # failure in the same run keeps counting as before.
        state['consec_fail'] = 1
    else:
        state['consec_fail'] += 1
    if state['consec_fail'] >= 2 and not state['alert_sent']:
        state['alert_sent'] = _alert(
            state,
            'Poker Near Me directory health failed twice: ' + '; '.join(failures)[:1200]
        )
    _alert_flush(state)


def _pnm_collectors_job():
    """Raise an alert when a Poker Near Me collector stops saving data.

    The collectors run on one Mac. If it sleeps, loses its connection or is
    switched off it cannot report that itself, and schedules go stale across the
    site. Two hourly checks in a row must agree before anything is sent.
    """
    state = _pnm_collectors_state
    try:
        response = requests.get(f'{BASE_URL}/api/poker/scraper-health',
                                headers={'Accept': 'application/json'}, timeout=30)
        collectors = response.json().get('collectors')
        if not isinstance(collectors, dict) or set(collectors) != {'tournaments', 'series', 'tours'}:
            raise RuntimeError(f'collector status missing (HTTP {response.status_code})')
        stopped = [
            f"{name}: {'last worked ' + str(round(entry['minutes_ago'] / 60)) + ' hours ago' if entry.get('minutes_ago') is not None else 'no record'}"
            for name, entry in sorted(collectors.items()) if entry.get('status') != 'healthy'
        ]
    except Exception as exc:
        # The site not answering is another alert's job. It proves nothing here,
        # so it neither starts nor clears a streak.
        log.warning(f'[pnm-collectors] status unreadable: {type(exc).__name__}: {str(exc)[:160]}')
        _alert_flush(state)
        return
    if not stopped:
        log.info('[pnm-collectors] all three collectors are saving data')
        if state['alert_sent']:
            _alert(state, 'Poker Near Me schedule collection is working again.', recovery=True)
        state['consec_fail'] = 0
        state['alert_sent'] = False
    else:
        log.error('[pnm-collectors] stopped: ' + '; '.join(stopped))
        state['consec_fail'] += 1
        if state['consec_fail'] >= 2 and not state['alert_sent']:
            state['alert_sent'] = _alert(
                state, 'Poker Near Me schedule collection has stopped - ' + '; '.join(stopped)
                + '. Check that the Mac that runs the collectors is on and connected.')
    _alert_flush(state)


def _heartbeat_job():
    """Internal cron — logs ALIVE so journalctl scrapers can detect liveness."""
    routed = len(WORKERS_PREFERRED)
    total  = len(ALL_CRONS)
    log.info(f'[heartbeat] dispatcher ALIVE — {routed}/{total} routes flipped to workers')


# Internal jobs — fire by name, no HTTP path. Distinguished by underscore prefix.
_alert_state_load()
_alert_bind('workers-health', _workers_health_state)
_alert_bind('auth-drift', _auth_drift_state)
_alert_bind('auth-drift-unproven', _auth_unproven_state)
_alert_bind('pnm-directory-health', _pnm_directory_health_state)
_alert_bind('pnm-collectors', _pnm_collectors_state)
_alert_bind('trivia-nightly-preflight', _trivia_preflight_state)


INTERNAL_JOBS = {
    '_internal/workers-healthcheck': _workers_healthcheck_job,
    '_internal/auth-drift-watchdog': _auth_drift_watchdog_job,
    '_internal/pnm-directory-health': _pnm_directory_health_job,
    '_internal/pnm-collectors':      _pnm_collectors_job,
    '_internal/heartbeat':           _heartbeat_job,
}


def make_job(path):
    """Return a closure that fires the given cron path.

    Precedence:
      1. internal helper (if path in INTERNAL_JOBS — runs in-process)
      2. workers HTTP (if path in WORKERS_PREFERRED AND WORKERS_BASE_URL set)
      3. local script (if path in SCRIPT_JOBS, typically primary/Mac only)
      4. Vercel HTTP (the default — smarter.poker/api/cron/...)
    """
    if path in INTERNAL_JOBS:
        fn = INTERNAL_JOBS[path]
        def _job():
            try:
                fn()
            except Exception as e:
                log.error(f'❌ internal {path}: {type(e).__name__}: {e}')
    elif path == '/api/cron/cardplayer-scraper':
        def _job():
            script_path = str(Path.home() / 'Documents' / 'Smarter-Poker-World-Hub' / 'scripts' / 'scrape-cardplayer.py')
            # Host-portability guard (2026-08-16): SCRIPT_JOBS are Mac-primary
            # (see precedence note above). On the Hetzner dispatcher these paths
            # do not exist, and spawning them anyway produced a failing subprocess
            # every scheduled tick -- that exact noise is what flagged the
            # duplicate dispatcher on reels-transcode-worker today:
            #   can't open file '.../scrape-cardplayer.py': No such file or directory
            #   script exited 2
            # Skip cleanly instead, so the same file is safe to deploy to every
            # host and the job simply runs wherever its script actually lives.
            if not os.path.exists(script_path):
                log.info(f'{path}: script not present on this host ({script_path}) - skipping')
                return
            cmd = [sys.executable, script_path]
            log.info(f'▶ Script job {path} → {" ".join(cmd)}')
            t0 = time.time()
            try:
                result = subprocess.run(cmd, capture_output=False, timeout=120)
                elapsed = round(time.time() - t0, 1)
                if result.returncode == 0:
                    log.info(f'✅ {path} script exited 0 [{elapsed}s]')
                else:
                    log.warning(f'⚠️ {path} script exited {result.returncode} [{elapsed}s]')
            except Exception as e:
                log.error(f'❌ {path} script error: {e}')
    elif _workers_dispatch(path):
        def _job():
            if path == TRIVIA_NIGHTLY_TOURNAMENT_JOB:
                try:
                    _trivia_nightly_preflight_readiness()
                except Exception as exc:
                    log.warning(f'[trivia-nightly-preflight] non-fatal wrapper error: {type(exc).__name__}: {exc}')
                try:
                    _trivia_nightly_reminder_dispatch()
                except Exception as exc:
                    log.warning(f'[trivia-nightly-reminders] non-fatal wrapper error: {type(exc).__name__}: {exc}')
                try:
                    _trivia_nightly_invite_dispatch()
                except Exception as exc:
                    log.warning(f'[trivia-nightly-invites] non-fatal wrapper error: {type(exc).__name__}: {exc}')
            fire_cron(path)   # fire_cron auto-routes to workers via _workers_dispatch
    elif path in SCRIPT_JOBS:
        extra_args = SCRIPT_JOBS[path]
        def _job():
            fire_script(path, extra_args)
    else:
        def _job():
            fire_cron(path)
    _job.__name__ = path.replace('/', '_').lstrip('_')
    return _job


# ─── Phase 2A.2 burn-in — non-idempotent jobs that get a stagger offset ───
# When DISPATCHER_ROLE=secondary (Hetzner during burn-in), these 3 jobs fire
# 5 minutes later than their scheduled minute so the Mac dispatcher (primary)
# gets first crack at acquiring settlement_locks / claiming the idempotency
# slot. Per the Phase 2A.2 idempotence audit (.memory/context/phase-2a2-
# idempotence-audit.md), all 3 are already idempotent — this stagger is
# defense-in-depth per plan line 235, not a correctness requirement.
# Removing the env var OR setting DISPATCHER_ROLE=primary restores the
# original schedule.
STAGGERED_JOBS = {
    # Monday-morning money movement (see .memory/context/phase-2a2-idempotence-audit.md)
    '/api/cron/auto-settlement',
    '/api/cron/auto-settlement-distribute',
    # union-rakeback retired 2026-08-20 (engine pays it; see ALL_CRONS note)
    # Notification jobs where a read/compute/write race could duplicate
    # user-facing sends (SMS + push). Covered in
    # .memory/context/phase-2a2-full-cron-audit.md.
    '/api/cron/venue-game-alerts',     # hourly, 4h cooldown via alert.last_triggered
    '/api/cron/scraper-watchdog',      # every 2h, SMS via Twilio + push via OneSignal
}
STAGGER_MINUTES = 5


def apply_stagger_if_secondary(path: str, kwargs: dict, role: str) -> dict:
    """If role is 'secondary' and path is in STAGGERED_JOBS, shift minute by +5."""
    if role != 'secondary' or path not in STAGGERED_JOBS:
        return kwargs
    shifted = dict(kwargs)
    original_minute = shifted.get('minute', 0)
    # Only shift integer minute values — wildcards/cron-expressions left alone
    if isinstance(original_minute, int):
        shifted['minute'] = (original_minute + STAGGER_MINUTES) % 60
    return shifted


def should_skip_on_secondary(path: str, role: str) -> bool:
    """
    Only the host-specific CardPlayer helper is skipped on secondary.

    Video Library jobs are mandatory on every scheduler host. Their scripts
    are validated before registration in ``main``; silently skipping them was
    the root cause of the historical ingestion gap.
    """
    if role == 'secondary' and path == '/api/cron/cardplayer-scraper':
        return True
    return False


def _validate_runtime_contract() -> None:
    """Fail closed on an incomplete canonical-host environment."""
    failures = []

    def require_secret(name: str, value: str) -> None:
        if len(value) < 20:
            failures.append(f'{name} is missing or too short')
        if any(character.isspace() for character in value):
            failures.append(f'{name} contains whitespace')
        if any(character in value for character in ('"', '\\')):
            failures.append(f'{name} contains unsafe quoting characters')

    require_secret('CRON_SECRET', CRON_SECRET)
    require_secret('WORKERS_CRON_SECRET', WORKERS_CRON_SECRET)
    require_secret(
        'SUPABASE_SERVICE_ROLE_KEY',
        os.environ.get('SUPABASE_SERVICE_ROLE_KEY', ''),
    )
    supabase_url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '')
    for name, value in (
        ('NEXT_PUBLIC_SUPABASE_URL', supabase_url),
        ('WORKERS_BASE_URL', _WORKERS_BASE_URL_RAW),
        ('DISPATCHER_PRIVATE_IP', DISPATCHER_PRIVATE_IP),
        ('DISPATCHER_ROLE', DISPATCHER_ROLE),
    ):
        if value != value.strip() or any(character.isspace() for character in value):
            failures.append(f'{name} contains whitespace')
    parsed_supabase = urllib.parse.urlsplit(supabase_url)
    if (
        parsed_supabase.scheme != 'https'
        or not parsed_supabase.hostname
        or parsed_supabase.username
        or parsed_supabase.password
        or parsed_supabase.query
        or parsed_supabase.fragment
        or parsed_supabase.path not in ('', '/')
    ):
        failures.append('NEXT_PUBLIC_SUPABASE_URL must be a credential-free HTTPS origin')

    parsed_workers = urllib.parse.urlsplit(WORKERS_BASE_URL)
    if (
        parsed_workers.scheme not in ('http', 'https')
        or not parsed_workers.hostname
        or parsed_workers.username
        or parsed_workers.password
        or parsed_workers.query
        or parsed_workers.fragment
        or parsed_workers.path not in ('', '/')
    ):
        failures.append('WORKERS_BASE_URL must be a credential-free HTTP(S) origin')
    try:
        ipaddress.ip_address(DISPATCHER_PRIVATE_IP)
    except ValueError:
        failures.append('DISPATCHER_PRIVATE_IP must be an explicit IP address')
    if DISPATCHER_ROLE not in ('primary', 'secondary'):
        failures.append('DISPATCHER_ROLE must be explicitly primary or secondary')

    if failures:
        raise RuntimeError('invalid Open Claw runtime configuration: ' + '; '.join(failures))


def _validate_required_scripts() -> None:
    required_script_paths = {
        path: SCRIPT_JOB_SCRIPTS.get(path, SCRAPER_PY)
        for path in SCRIPT_JOBS
    }
    missing_scripts = sorted(
        f'{path} -> {script}'
        for path, script in required_script_paths.items()
        if not os.path.isfile(script)
    )
    if missing_scripts:
        raise RuntimeError(
            'required SCRIPT_JOB source is missing: ' + '; '.join(missing_scripts)
        )


def main():
    global _pid_lock_fh
    if len(sys.argv) > 1 and sys.argv[1:] != ['--preflight-only']:
        raise RuntimeError('unsupported dispatcher argument')
    _validate_runtime_contract()
    _validate_required_scripts()
    if sys.argv[1:] == ['--preflight-only']:
        log.info('Open Claw dispatcher preflight: runtime and script contract verified')
        return

    # Candidate and systemd ExecStartPre checks must be able to run while the
    # incumbent service owns its singleton lock. Only the long-lived scheduler
    # acquires it, after every fail-closed startup check has completed.
    _pid_lock_fh = _acquire_pid_lock()

    role = DISPATCHER_ROLE

    log.info('=' * 60)
    log.info('OpenClaw Cron Dispatcher v1.8 starting up')
    if WORKERS_BASE_URL:
        log.info(f'Workers routing:   {len(WORKERS_PREFERRED)} paths → {WORKERS_BASE_URL}')
    if DISPATCHER_PRIVATE_IP:
        log.info(f'X-Forwarded-For:   {DISPATCHER_PRIVATE_IP}')
    log.info(f'Base URL:        {BASE_URL}')
    log.info(f'Dispatcher role: {role}')
    if role == 'secondary':
        log.info(f'Stagger active:  +{STAGGER_MINUTES} min on {len(STAGGERED_JOBS)} non-idempotent jobs')
    log.info('SCRIPT_JOBS ready: %s configured, all sources present', len(SCRIPT_JOBS))
    log.info(f'Managing {len(ALL_CRONS)} cron jobs')
    log.info('=' * 60)

    scheduler = BlockingScheduler(timezone='UTC')

    registered = 0
    skipped = 0
    # 2026-08-16: job ids must be unique per REGISTRATION, not per path.
    #
    # id was `path.replace('/', '_')`, but a path may legitimately appear more
    # than once with different triggers -- one retired path was
    # registered three times (13:00, 16:00, 17:00 UTC) as deliberate
    # safety-nets. The second one raised
    #     ConflictingIdError: 'Job identifier (api_cron_<path>)
    #                          conflicts with an existing job'
    # from inside scheduler.start(), killing the process with exit 1 before a
    # single job could fire. Combined with deploy-openclaw.sh being unrunnable
    # (hardcoded to an SSH key that was never created), this file could never
    # have deployed successfully -- which is exactly why the production box
    # drifted to an older revision missing 6 jobs.
    #
    # Suffix duplicates with an occurrence counter: the first registration
    # keeps its historical id (no churn for the ~75 single-registration jobs)
    # and repeats get a stable, deterministic '#2' / '#3'.
    _id_counts = {}
    for path, trigger_kwargs in ALL_CRONS + active_flag_gated_crons():
        if should_skip_on_secondary(path, role):
            log.info(f'  Skipped (secondary, SCRIPT_JOB): {path}')
            skipped += 1
            continue
        effective_kwargs = apply_stagger_if_secondary(path, trigger_kwargs, role)
        trigger = CronTrigger(**effective_kwargs)
        base_id = path.replace('/', '_').lstrip('_')
        _id_counts[base_id] = _id_counts.get(base_id, 0) + 1
        job_id = base_id if _id_counts[base_id] == 1 else f'{base_id}#{_id_counts[base_id]}'
        scheduler.add_job(
            make_job(path),
            trigger=trigger,
            id=job_id,
            name=path,
            misfire_grace_time=300,   # 5 min grace — if Mac was asleep, still fire
            coalesce=True,            # Don't stack if behind
        )
        staggered = ' [STAGGERED]' if effective_kwargs != trigger_kwargs else ''
        log.info(f'  Registered: {path}  [{effective_kwargs}]{staggered}')
        registered += 1

    log.info(f'Registration complete: {registered} registered, {skipped} skipped')
    log.info('Scheduler ready. Waiting for triggers...')
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        log.info('Dispatcher shutting down cleanly.')


if __name__ == '__main__':
    main()
