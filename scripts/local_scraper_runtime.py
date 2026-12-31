#!/usr/bin/env python3
"""Install and supervise the local PokerAtlas daemon from a verified release.

The launchd entrypoint lives outside the release it checks. A missing script
cannot prevent its supervisor from recording the startup failure. This module
uses only the Python standard library; it never installs dependencies.
"""
import argparse
import calendar
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid


FILES = (
    'scripts/pokeratlas-live-daemon.py',
    'scripts/scraper_data_truth.py',
    'scripts/browser_heal.py',
    'scripts/supervised_runtime.py',
)
# all-venues.json is not an input (2026-12-01): the collectors read listed rooms
# from the database (public.pnm_listed_room_pokeratlas_slugs and poker_venues).
INPUTS = ('pokeratlas-slug-map.json',)
COMPONENTS = {
    'pokeratlas': (FILES, INPUTS),
    'tours': (('scripts/tour_stealth_scraper.py', 'scripts/scraper_data_truth.py',
               'scripts/browser_heal.py', 'scripts/supervised_runtime.py',
               'scripts/operational_alerts.py'), ()),
    'tournaments': (('scripts/tournament-schedule-daemon.py', 'scripts/pnm_club_calendars.py',
                     'scripts/pnm_website_check.py',
                     'scripts/scraper_data_truth.py', 'scripts/browser_heal.py',
                     'scripts/supervised_runtime.py'),
                    ()),
    'series': (('scripts/poker_series_scraper.py', 'scripts/pnm_review_sources.py', 'scripts/scraper_data_truth.py',
                'scripts/browser_heal.py', 'scripts/supervised_runtime.py'),
               ('master_poker_series_list.json',)),
}
SUPABASE_URL = 'https://kuklfnapbkmacvwxktbh.supabase.co'
# Every operational alert is addressed to the production-alerts fleet. The
# shared writer, scripts/operational_alerts.py, owns this value and rule. This
# runner is copied alone outside its release and imports only the standard
# library, so it keeps a mirror; scripts/test_operational_alerts.py fails CI if
# the mirror differs.
FLEET_TASK_ID = '01a09b86-5ba8-7290-8657-1041f13dd3ca'
# AN EXIT NAMES ITS CAUSE (2026-11-23, production alert 255584). A collector
# exit was reported as daemon_exited_<status> whatever caused it, so the
# PokerAtlas daemon's two exit-0 paths (writer lock already held elsewhere,
# shutdown signal its supervisor never sent) were one indistinguishable code
# and alerts 2026-10-09 and 255584 could not be attributed. Mirrors
# EXIT_WRITER_LOCK_HELD in scripts/pokeratlas-live-daemon.py; this runner is
# copied alone, so it cannot import it, and the test suite pins the two equal.
EXIT_WRITER_LOCK_HELD = 75


def exit_fault(code):
    """Name a collector exit by its cause where the status records one."""
    if code == EXIT_WRITER_LOCK_HELD:
        return 'daemon_writer_lock_held_elsewhere'
    if isinstance(code, int) and code < 0:
        return 'daemon_killed_by_signal_' + _signal_name(-code)
    if isinstance(code, int) and 128 < code < 128 + 65:
        return 'daemon_stopped_by_signal_' + _signal_name(code - 128)
    return 'daemon_exited_' + str(code)


def _signal_name(number):
    try:
        return signal.Signals(number).name
    except ValueError:
        return str(number)


RUNTIME_LOG_MAX_BYTES = 8 * 1024 * 1024
RUNTIME_LOG_RETAIN_BYTES = 2 * 1024 * 1024
RUNTIME_LOG_CHECK_SECONDS = 1.0
RUNTIME_LOG_BOUNDARY = b'[runtime] older output discarded at size bound\n'
# A FAULT THAT HEALED IS RESOLVED (2026-11-13). This runner queued one firing
# LocalScraperRuntimeFailure per exit and never said when the collector was
# back, so every fault stayed open forever and an episode could not clear,
# even though launchd's restart had recovered the collector (the 2026-11-13
# tournaments exit was healthy again within ten minutes). Once a restarted
# collector stays up this long, or a one-shot component exits cleanly, every
# open fault of this runtime gets its resolved twin and a new episode begins,
# so a later failure is a new incident instead of a repeat the inbox drops.
HEALTHY_SECONDS = 15 * 60
RESOLVE_RETRY_SECONDS = 5 * 60
# A STOP FINISHES INSIDE THE RUNNER (2026-12-01, incident 4cdcc541). On a stop
# the runner forwards the signal to the collector's own process group and
# SIGKILLs that group after STOP_GRACE_SECONDS, so no collector outlives it.
# That only holds while launchd lets the runner live that long: launchd's
# default ExitTimeOut is 5 seconds, so a release restart SIGKILLed the runner
# at 06:51:32 Chicago while its collector (a separate session) went on writing
# for 96 more seconds; the replacement collector found the writer lock held,
# exited 0, and raised LocalScraperRuntimeFailure daemon_exited_0. Every
# LaunchAgent that runs this runner therefore sets ExitTimeOut to at least
# LAUNCHD_EXIT_TIMEOUT_SECONDS, and test_local_scraper_runtime.py fails the
# build when a maintained plist does not.
STOP_GRACE_SECONDS = 10
LAUNCHD_EXIT_TIMEOUT_SECONDS = 30
# External storage headroom threshold (2026-12-02): warn before a work or
# runtime volume runs out of free space and breaks installs or collector logs.
MIN_FREE_STORAGE_BYTES = 5 * 1024 * 1024 * 1024


def check_storage_headroom(path, min_free_bytes=MIN_FREE_STORAGE_BYTES):
    """Inspect free bytes on the volume backing path without mutating anything."""
    target = Path(path).resolve()
    probe = target if target.exists() else target.parent
    stat = os.statvfs(probe)
    free_bytes = int(stat.f_bavail) * int(stat.f_frsize)
    return {
        'path': str(target),
        'free_bytes': free_bytes,
        'min_free_bytes': int(min_free_bytes),
        'low_space': free_bytes < int(min_free_bytes),
    }


def check_runtime_drift(manifest, repository, ref='origin/main'):
    """Compare the installed release revision against repository ref for this component."""
    installed_sha = str(manifest.get('revision') or '')
    component = manifest.get('component', 'pokeratlas')
    files, _ = COMPONENTS.get(component, ((), ()))
    # Always watch scripts/local_scraper_runtime.py itself (runner.py), not only
    # the component payload scripts, so runner-only upgrades are never invisible.
    watched = tuple(dict.fromkeys(('scripts/local_scraper_runtime.py', *files)))
    repo_sha = subprocess.check_output(
        ['git', '-C', str(repository), 'rev-parse', '--verify', ref],
        stderr=subprocess.DEVNULL,
    ).decode().strip()
    changed = []
    if installed_sha and installed_sha != repo_sha and watched:
        diff_out = subprocess.check_output(
            ['git', '-C', str(repository), 'diff', '--name-only',
             f'{installed_sha}..{repo_sha}', '--', *watched],
            stderr=subprocess.DEVNULL,
        ).decode().splitlines()
        changed = [line.strip() for line in diff_out if line.strip()]
    return {
        'component': component,
        'installed_sha': installed_sha,
        'repo_sha': repo_sha,
        'ref': ref,
        'component_files_changed': changed,
        'behind': bool(changed),
    }


class RuntimeFault(RuntimeError):
    """A fixed, secret-free failure code safe for the operational inbox."""


TIME_FORMAT = '%Y-%m-%dT%H:%M:%SZ'


def utc_now():
    return time.strftime(TIME_FORMAT, time.gmtime())


def utc_seconds(value):
    """Read one of this runner's own timestamps; anything else is unknown."""
    if not isinstance(value, str):
        return None
    try:
        return calendar.timegm(time.strptime(value, TIME_FORMAT))
    except ValueError:
        return None


def own_source_sha256():
    try:
        return hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    except (NameError, OSError):
        return None


# THE RUNNING SUPERVISOR STATES WHAT IT LOADED (2026-12-05). `install` swaps
# runner.py and `current` and stops; the supervisor that launchd already
# started keeps the code it read at its own start until something restarts it.
# On 2026-12-03 release bc591b8c was installed at 03:12 Chicago, and the
# supervisor that failed at 04:28 the next day was still release ba279fe1
# (incident 6047448f names it). `check` compared only the files on disk, so it
# passed throughout. The digest is taken once, when this module
# is loaded, which is when Python read the file; `run` writes it with the
# release revision and run id to supervisor-state.json, and `check` fails with
# installed_release_not_running while a live supervisor states anything else
# (or nothing, as every runner before this one does).
LOADED_SOURCE_SHA256 = own_source_sha256()
SUPERVISOR_STATE = 'supervisor-state.json'
LOCK_WAIT_SECONDS = 1.0


def addressed(payload):
    """Mirror of operational_alerts.addressed: fill a missing destination,
    keep the fleet's and refuse any other."""
    if not isinstance(payload, dict):
        raise RuntimeFault('outbox_invalid')
    requested = payload.get('target_task_id')
    if requested is None or (isinstance(requested, str) and not requested.strip()):
        return dict(payload, target_task_id=FLEET_TASK_ID)
    if requested == FLEET_TASK_ID:
        return dict(payload)
    raise RuntimeFault('outbox_target_foreign')


def atomic_write(path, data, mode=0o600):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix='.' + path.name + '-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as out:
            os.fchmod(out.fileno(), mode)
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temporary, path)
        fsync_dir(path.parent)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def fsync_dir(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, indent=2) + '\n').encode()


def read_json(path, code):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        raise RuntimeFault(code) from None


def credentials(root):
    auth = read_json(root / 'auth.json', 'credentials_unreadable')
    if not isinstance(auth, dict) or auth.get('url') != SUPABASE_URL:
        raise RuntimeFault('credentials_wrong_project')
    if not isinstance(auth.get('key'), str) or len(auth['key']) < 30:
        raise RuntimeFault('credentials_missing')
    if (root / 'auth.json').stat().st_mode & 0o077:
        raise RuntimeFault('credentials_permissions')
    return auth


def credential_root(root):
    """Reference the configured service store without duplicating its secrets."""
    pointer = root / 'credential-store.json'
    if not pointer.exists():
        return root
    value = read_json(pointer, 'credential_store_unreadable')
    if not isinstance(value, dict) or not isinstance(value.get('root'), str):
        raise RuntimeFault('credential_store_invalid')
    path = Path(value['root'])
    if not path.is_absolute():
        raise RuntimeFault('credential_store_invalid')
    return path.resolve()


def inspect_release(root):
    try:
        release = (root / 'current').resolve(strict=True)
    except OSError:
        raise RuntimeFault('release_missing') from None
    return inspect_release_directory(root, release)


def inspect_release_directory(root, release):
    """Verify one installed generation, whether or not `current` selects it."""
    if release.parent != (root / 'releases').resolve() or not re.fullmatch('[0-9a-f]{40}', release.name):
        raise RuntimeFault('release_path_invalid')
    manifest = read_json(release / 'manifest.json', 'manifest_unreadable')
    if not isinstance(manifest, dict) or manifest.get('revision') != release.name:
        raise RuntimeFault('manifest_revision_mismatch')
    component = manifest.get('component', 'pokeratlas')
    if component not in COMPONENTS:
        raise RuntimeFault('component_invalid')
    files, inputs = COMPONENTS[component]
    hashes = manifest.get('files')
    if not isinstance(hashes, dict) or set(hashes) != set(files):
        raise RuntimeFault('manifest_file_set_mismatch')
    for name in files:
        path = release / name
        if path.is_symlink() or not path.is_file():
            raise RuntimeFault('release_file_missing')
        if hashlib.sha256(path.read_bytes()).hexdigest() != hashes[name]:
            raise RuntimeFault('release_file_changed')
    config = manifest.get('runtime')
    if not isinstance(config, dict) or not all(isinstance(config.get(k), str) for k in ('state_dir', 'python')):
        raise RuntimeFault('configuration_invalid')
    if not Path(config['state_dir']).is_absolute() or not Path(config['python']).is_absolute():
        raise RuntimeFault('configuration_paths_invalid')
    state = Path(config['state_dir']).resolve()
    if not state.is_dir() or (release / 'data').resolve() != state:
        raise RuntimeFault('state_directory_invalid')
    for name in inputs:
        value = read_json(state / name, 'catalog_input_unreadable')
        if not isinstance(value, (dict, list)) or not value:
            raise RuntimeFault('catalog_input_empty')
    return release, manifest, config


def verify_installed_source(root, release, manifest, repository):
    """Verify the outer supervisor and selected payload against their Git source."""
    runner = root / 'runner.py'
    if runner.is_symlink() or not runner.is_file():
        raise RuntimeFault('installed_source_mismatch')
    installed_hashes = dict(manifest['files'])
    installed_hashes['scripts/local_scraper_runtime.py'] = hashlib.sha256(runner.read_bytes()).hexdigest()
    verify_release_source(manifest, repository, installed_hashes)
    if (root / 'current').resolve() != release:
        raise RuntimeFault('release_changed_during_check')


def verify_release_source(manifest, repository, installed_hashes):
    for path, installed_hash in installed_hashes.items():
        expected = subprocess.check_output(
            ['git', '-C', str(repository), 'cat-file', 'blob', manifest['revision'] + ':' + path],
            stderr=subprocess.DEVNULL,
        )
        if hashlib.sha256(expected).hexdigest() != installed_hash:
            raise RuntimeFault('installed_source_mismatch')


def supervisor_is_running(root):
    """A supervisor holds run.lock for its whole life; probe it and let go.

    `run` waits LOCK_WAIT_SECONDS for the lock, so this momentary probe can
    never make a starting supervisor give up.
    """
    try:
        with (root / 'run.lock').open('r') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return True
            fcntl.flock(lock, fcntl.LOCK_UN)
    except OSError:
        pass
    return False


def running_release(root, manifest, config):
    """What the live supervisor and its collector say they loaded.

    Raises installed_release_not_running, with the comparison attached, when a
    supervisor is alive and its statement is absent, belongs to a process that
    is gone, or names other code than `current` and runner.py now hold.
    """
    installed = {'release_revision': manifest['revision'],
                 'supervisor_sha256': hashlib.sha256((root / 'runner.py').read_bytes()).hexdigest()
                 if (root / 'runner.py').is_file() else None}
    result = {'supervisor_running': supervisor_is_running(root), 'installed': installed,
              'supervisor': None, 'collector': None, 'matches_installed': None}
    if not result['supervisor_running']:
        return result
    try:
        stated = json.loads((root / SUPERVISOR_STATE).read_text())
        supervisor = {key: stated[key] for key in (
            'release_revision', 'supervisor_sha256', 'supervisor_pid', 'runtime_run_id', 'started_at')}
        try:
            os.kill(supervisor['supervisor_pid'], 0)
        except PermissionError:
            pass
    except (OSError, ValueError, KeyError, TypeError):
        supervisor = None
    result['supervisor'] = supervisor
    matches = (supervisor is not None
               and supervisor['release_revision'] == installed['release_revision']
               and supervisor['supervisor_sha256'] == installed['supervisor_sha256'])
    if supervisor is not None:
        component_name = manifest.get('component', 'pokeratlas')
        heartbeat = collector_run_marker(component_name, config['state_dir'], supervisor['runtime_run_id'])
        if heartbeat and (component_name == 'pokeratlas' or heartbeat.get('release_revision')):
            result['collector'] = {key: heartbeat.get(key) for key in (
                'release_revision', 'supervisor_sha256', 'pid', 'runtime_run_id')}
            matches = matches and heartbeat.get('release_revision') == installed['release_revision']
    result['matches_installed'] = matches
    if not matches:
        fault = RuntimeFault('installed_release_not_running')
        fault.detail = result
        raise fault
    return result


def restart_required(root):
    """After install or rollback: is a supervisor still running other code?"""
    _, manifest, config = inspect_release(root)
    try:
        running_release(root, manifest, config)
    except RuntimeFault:
        return True
    return False


def rollback(repository, revision, root):
    """Select an already installed generation again and restore its supervisor.

    A ROLLBACK IS REHEARSED, NOT IMPROVISED (2026-12-05). Returning to an
    earlier release used to mean re-running that release's installer by hand.
    This repoints `current` at a generation that is already on disk and whose
    every file still matches both its manifest and the protected repository
    at that revision, and restores the runner.py of that same revision. It
    builds nothing and refuses anything absent or changed. Like `install` it
    does not restart the job: `check` fails with installed_release_not_running
    until the supervisor is restarted by the runbook's rules.
    """
    if not isinstance(revision, str) or not re.fullmatch('[0-9a-f]{40}', revision):
        raise RuntimeFault('revision_must_be_full_sha')
    target = root / 'releases' / revision
    if target.is_symlink() or not target.is_dir():
        raise RuntimeFault('rollback_release_not_installed')
    release, manifest, _ = inspect_release_directory(root, target.resolve())
    try:
        subprocess.check_output(['git', '-C', str(repository), 'merge-base', '--is-ancestor',
                                 revision, 'origin/main'], stderr=subprocess.DEVNULL)
        verify_release_source(manifest, repository, manifest['files'])
        runner = subprocess.check_output(
            ['git', '-C', str(repository), 'show', revision + ':scripts/local_scraper_runtime.py'],
            stderr=subprocess.DEVNULL)
    except subprocess.CalledProcessError:
        raise RuntimeFault('release_not_complete_on_protected_main') from None
    compile(runner, 'runner.py', 'exec')
    atomic_write(root / 'runner.py', runner, 0o500)
    pointer = root / ('.current-' + uuid.uuid4().hex)
    os.symlink('releases/' + revision, pointer)
    os.replace(pointer, root / 'current')
    fsync_dir(root)
    inspect_release(root)
    return manifest


def current_episode(root):
    """Episode 0 is every fault queued before resolution existed."""
    path = root / 'episode'
    if not path.exists():
        return 0
    try:
        value = int(path.read_text().strip())
    except (OSError, ValueError):
        raise RuntimeFault('episode_invalid') from None
    if value < 0:
        raise RuntimeFault('episode_invalid')
    return value


def fault_key(revision, code, episode=0):
    identity = revision + ':' + code + (':' + str(episode) if episode else '')
    return hashlib.sha256(identity.encode()).hexdigest()


MAX_RUN_MARKER_BYTES = 65536
COMPONENT_HEARTBEATS = {
    'pokeratlas': ('pokeratlas-logs', 'heartbeat.json', 'pokeratlas'),
    'tournaments': ('data/tournament-logs', 'heartbeat.json', 'tournament-schedule-daemon'),
    'series': ('data/tournament-logs', 'series_heartbeat.json', 'poker-series-scraper'),
    'tours': ('data/tour-logs', 'heartbeat.json', 'tour-stealth-scraper'),
}


def _read_bounded_json_dict(path):
    try:
        with path.open('rb') as stream:
            raw = stream.read(MAX_RUN_MARKER_BYTES + 1)
        if len(raw) > MAX_RUN_MARKER_BYTES:
            return None
        payload = json.loads(raw)
    except (OSError, ValueError, RecursionError):
        return None
    return payload if isinstance(payload, dict) else None


def collector_run_marker(component, state, run_id, filename=None):
    spec = COMPONENT_HEARTBEATS.get(component)
    if not spec:
        return None
    subdir, default_file, expected_daemon = spec
    target_name = filename or default_file
    candidates = [
        Path(state) / Path(subdir).name / target_name,
        Path(state) / subdir / target_name,
        Path(state) / target_name,
    ]
    for path in candidates:
        heartbeat = _read_bounded_json_dict(path)
        if heartbeat and heartbeat.get('daemon') == expected_daemon and heartbeat.get('runtime_run_id') == run_id:
            return heartbeat
    return None


def pokeratlas_run_marker(state, run_id, filename):
    path = Path(state) / 'pokeratlas-logs' / filename
    heartbeat = _read_bounded_json_dict(path)
    if (not heartbeat or heartbeat.get('daemon') != 'pokeratlas'
            or heartbeat.get('runtime_run_id') != run_id):
        return None
    return heartbeat


def pokeratlas_exit_observation(state, run_id):
    """Only forward a terminal heartbeat from this invocation; logs and URLs stay local."""
    return pokeratlas_exit_evidence(state, run_id)[0]


# THE WATCHDOG'S MEASUREMENTS TRAVEL WITH ITS ALERT (2026-12-05). The collector
# measures minutes since its last successful save, its own uptime and its
# consecutive failures at the moment its stale-data watchdog exits; the alert
# carried only the words stale_data_watchdog, so "stale for 31 minutes after
# 9 hours up" and "never saved once" read the same in the inbox. The three
# numbers are forwarded only from the terminal marker that carries this
# invocation's run id, so a marker left by an earlier process can never be
# attributed to this exit, and only as bounded whole numbers.
WATCHDOG_MEASUREMENTS = {'minutes_since_last_save': 'stale_minutes',
                         'process_uptime_minutes': 'uptime_minutes',
                         'consecutive_failures': 'consecutive_failures'}


def pokeratlas_exit_evidence(state, run_id):
    """(terminal observation, watchdog measurements) of the child that just exited."""
    heartbeat = pokeratlas_run_marker(state, run_id, 'last-terminal-heartbeat.json')
    if not heartbeat:
        return None, None
    status = heartbeat.get('status')
    if status == 'watchdog_exit':
        measured = {name: heartbeat.get(field) for name, field in WATCHDOG_MEASUREMENTS.items()}
        if all(type(value) is int and 0 <= value <= 10 ** 7 for value in measured.values()):
            return 'stale_data_watchdog', measured
        return 'stale_data_watchdog', None
    reason = heartbeat.get('exit_reason')
    if status == 'hard_kill' and reason in ('connect_timeout', 'fetch_timeout', 'disconnect_timeout'):
        return reason, None
    return None, None


def queue_fault(root, code, revision='unknown', component='pokeratlas', exit_observation=None,
                watchdog_evidence=None, details=None):
    # The same failed release/startup condition is one incident across the
    # retries of one episode. A resolved episode never swallows a new failure,
    # including a recovery that a crash left half written.
    complete_recovery(root)
    key = fault_key(revision, code, current_episode(root))
    detected_at = utc_now()
    payload = {'failure_code': code, 'release_revision': revision, 'detected_at': detected_at}
    description = 'Local scraper'
    if revision != 'unknown':
        description = component + ' scraper'
        payload.update(scope_id=component, labels={'component': component})
        if component == 'pokeratlas':
            payload['labels']['job'] = 'pokeratlas-collector'
    if exit_observation is not None:
        payload['terminal_observation'] = exit_observation
    if details:
        payload.update(details)
    summary = f'{description}: {code}'
    if exit_observation:
        summary += f' ({exit_observation.replace("_", " ")})'
    summary += f' at {detected_at}. Release {revision[:8]}.'
    if watchdog_evidence:
        payload['watchdog_evidence'] = dict(watchdog_evidence)
        summary += (' The exiting collector reported {minutes_since_last_save} min since its last'
                    ' successful save, {process_uptime_minutes} min of process uptime and'
                    ' {consecutive_failures} consecutive failures.').format(**watchdog_evidence)
    payload['alert'] = {'annotations': {'summary': summary}}
    event = {'p_source': 'local.' + component + '-runtime', 'p_event_key': key,
             'p_alertname': 'LocalScraperRuntimeFailure', 'p_status': 'firing',
             'p_severity': 'critical',
             'p_payload': addressed(payload)}
    path = root / 'outbox' / (key + '.json')
    # A receipt acknowledges delivery, not remediation. Repeated launchd
    # attempts must not create new episodes or erase a pending observation.
    if not path.exists():
        atomic_write(path, json_bytes(event))
    return path


UPTIME_EVIDENCE = f'Collector process ran for at least {HEALTHY_SECONDS // 60} minutes after restart.'
ONESHOT_EVIDENCE = 'One-shot collector exited successfully.'
# ONE DAMAGED RECORD NEVER STOPS THE QUEUE (2026-12-05). flush_outbox and
# resolve_faults read the outbox in name order and raised on the first record
# they could not read, on every retry, so an unreadable historical record
# ahead of a new firing kept that firing (and every recovery) out of the
# inbox. A damaged record is now moved, byte for byte, to outbox-damaged/
# beside the outbox, reported in runtime.log and raised to the inbox as its
# own outbox_record_damaged fault; every other record is delivered on its own.
DAMAGED_RECORDS = 'outbox-damaged'
RECOVERY_JOURNAL = 'recovery.json'
TWIN_SUFFIX = '.resolved.json'


def preserve_damaged(root, path):
    """Move one unusable queue file aside unchanged; report whether it moved."""
    try:
        aside = root / DAMAGED_RECORDS
        aside.mkdir(exist_ok=True, mode=0o700)
        target = aside / path.name
        attempt = 0
        while os.path.lexists(target):
            attempt += 1
            target = aside / f'{path.name}.{attempt}'
        os.replace(path, target)
        fsync_dir(aside)
        fsync_dir(path.parent)
    except OSError:
        report(f'outbox_record_damaged {path.name} could not be moved to {DAMAGED_RECORDS}')
        return False
    report(f'outbox_record_damaged {path.name} preserved in {DAMAGED_RECORDS}')
    return True


def valid_receipt(root, name, event_key):
    """True when this record was acknowledged; a corrupt receipt is a fault."""
    receipt_file = root / 'receipts' / name
    if not receipt_file.exists():
        return False
    receipt = read_json(receipt_file, 'receipt_unreadable')
    if (not isinstance(receipt, dict) or receipt.get('event_key') != event_key
            or type(receipt.get('id')) is not int or receipt['id'] <= 0):
        raise RuntimeFault('receipt_invalid')
    return True


def firing_was_delivered(root, twin_name, twin):
    payload = twin.get('p_payload')
    resolves = payload.get('resolves') if isinstance(payload, dict) else None
    try:
        return isinstance(resolves, str) and valid_receipt(
            root, twin_name[:-len(TWIN_SUFFIX)] + '.json', resolves)
    except RuntimeFault:
        return False


def read_outbox(root):
    """Every usable queue record in name order, and the names set aside.

    A firing sorts directly before its own recovery. A recovery is kept only
    while its firing is still queued or has a receipt, so the inbox never
    receives a recovery for a failure it was not told about.
    """
    outbox = root / 'outbox'
    records, damaged = [], []
    if not outbox.is_dir():
        return records, damaged
    for path in sorted(outbox.glob('*.json')):
        twin = path.name.endswith(TWIN_SUFFIX)
        try:
            event = json.loads(path.read_text())
            usable = (isinstance(event, dict) and isinstance(event.get('p_event_key'), str)
                      and event.get('p_status') == ('resolved' if twin else 'firing'))
        except (OSError, ValueError, RecursionError):
            usable = False
        if usable and twin:
            firing = path.name[:-len(TWIN_SUFFIX)] + '.json'
            usable = (any(kept.name == firing for kept, _ in records)
                      or firing_was_delivered(root, path.name, event))
        if usable:
            records.append((path, event))
        else:
            damaged.append(path.name)
            preserve_damaged(root, path)
    return records, damaged


def sweep_outbox(root, revision='unknown', component='pokeratlas'):
    """Read the queue; set damaged records aside and queue that fault once."""
    records, damaged = read_outbox(root)
    if damaged:
        queue_fault(root, 'outbox_record_damaged', revision, component,
                    details={'damaged_records': damaged, 'preserved_in': DAMAGED_RECORDS})
    return records, damaged


def recovery_twin(event, evidence, verified_at):
    """The resolved twin of one firing, with the outage as it was observed.

    DELAYED DELIVERY TELLS THE TRUE OUTAGE (2026-12-05). On 2026-12-04 the
    04:28 Chicago firing could not be delivered while the host was offline and
    reached the inbox with its recovery at 10:43:04 UTC, 363 ms apart, although
    a recovery needs 15 minutes of uptime. The inbox's received_at is the
    delivery time and nothing else. The twin therefore repeats when the fault
    was detected and when recovery was verified, both read from this host's
    clock when they happened. A firing queued by a runner that recorded no
    detection time gets an unknown duration, never one derived from delivery.
    """
    fault = event.get('p_payload') if isinstance(event.get('p_payload'), dict) else {}
    # Preserve the firing fingerprint, including an old runner's lack of
    # scope. Adding scope to a legacy twin would leave the original open.
    scope = {key: fault[key] for key in ('scope_id', 'labels') if key in fault}
    payload = {
        'resolves': event['p_event_key'],
        'failure_code': fault.get('failure_code'),
        'release_revision': fault.get('release_revision'),
        'resolved_at': verified_at, 'recovery_verified_at': verified_at,
        **scope, 'evidence': evidence}
    detected, verified = utc_seconds(fault.get('detected_at')), utc_seconds(verified_at)
    if detected is not None and verified is not None and verified >= detected:
        payload['detected_at'] = fault['detected_at']
        payload['outage_seconds'] = verified - detected
        timeline = (f'Detected {fault["detected_at"]}; recovery verified {verified_at}'
                    f' ({(verified - detected) // 60} min).')
    else:
        payload['outage_seconds'] = None
        timeline = (f'Detection time was not recorded; outage duration unknown.'
                    f' Recovery verified {verified_at}.')
    payload['alert'] = {'annotations': {
        'summary': f'{evidence} {timeline} The inbox received time is the delivery time.'}}
    return {
        'p_source': event.get('p_source'), 'p_event_key': event['p_event_key'] + ':resolved',
        'p_alertname': event.get('p_alertname'), 'p_status': 'resolved',
        'p_severity': event.get('p_severity'), 'p_payload': addressed(payload)}


def complete_recovery(root):
    """Apply a recorded recovery in full: every twin, then the next episode.

    A RECOVERY AND ITS EPISODE ADVANCE ARE ONE STEP (2026-12-05). The twin and
    the episode number are separate files. Stopped after the twin and before
    the episode, a restart reused the old event key: the next failure found
    its outbox file already present and was never queued, and because the twin
    existed nothing ever advanced the episode again. The whole recovery is now
    written first as one journal file; applying it is repeatable, and every
    path that reads the episode or the queue applies an unfinished journal
    before doing anything else.
    """
    journal = root / RECOVERY_JOURNAL
    if not os.path.lexists(journal):
        return False
    try:
        plan = json.loads(journal.read_text())
        usable = (isinstance(plan, dict) and type(plan.get('episode')) is int
                  and plan['episode'] >= 0 and isinstance(plan.get('twins'), dict)
                  and all(isinstance(name, str) and name.endswith(TWIN_SUFFIX)
                          and Path(name).name == name and isinstance(twin, dict)
                          for name, twin in plan['twins'].items()))
    except (OSError, ValueError, RecursionError):
        usable = False
    if not usable:
        # The journal is replaced atomically, so this is storage damage. Which
        # faults it resolved is unknown; they stay open. Its episode advance is
        # kept, so a later failure is still told apart from an earlier one.
        episode = current_episode(root)
        if not preserve_damaged(root, journal):
            raise RuntimeFault('recovery_journal_unreadable')
        atomic_write(root / 'episode', (str(episode + 1) + '\n').encode())
        return True
    for name, twin in sorted(plan['twins'].items()):
        if not (root / 'outbox' / name).exists():
            atomic_write(root / 'outbox' / name, json_bytes(twin))
    if current_episode(root) <= plan['episode']:
        atomic_write(root / 'episode', (str(plan['episode'] + 1) + '\n').encode())
    journal.unlink()
    fsync_dir(root)
    return True


def resolve_faults(root, evidence=UPTIME_EVIDENCE, revision='unknown', component='pokeratlas'):
    """Queue the resolved twin of every open fault and start a new episode.

    The twin's key is the fault's key plus ':resolved' and its payload names
    the fault it resolves, which is how the operational inbox and the
    reliability controller pair a resolve with its firing row.
    """
    complete_recovery(root)
    records, _ = sweep_outbox(root, revision, component)
    queued = {path.name for path, _ in records}
    verified_at = utc_now()
    twins = {}
    for path, event in records:
        name = path.name[:-len('.json')] + TWIN_SUFFIX
        if event['p_status'] == 'firing' and name not in queued:
            twins[name] = recovery_twin(event, evidence, verified_at)
    if twins:
        atomic_write(root / RECOVERY_JOURNAL,
                     json_bytes({'episode': current_episode(root), 'twins': twins}))
        complete_recovery(root)
    return len(twins)


def flush_outbox(root, opener=urllib.request.urlopen, revision='unknown', component='pokeratlas'):
    """Deliver every queued record that has no receipt, each on its own.

    Only an unreachable inbox ends the pass early. A record that cannot be
    delivered is reported after the others have been sent, and a recovery
    waits for its own firing's receipt.
    """
    complete_recovery(root)
    auth = credentials(credential_root(root))
    records, damaged = sweep_outbox(root, revision, component)
    faults = []
    if damaged:
        faults.append('outbox_record_damaged')
        records, _ = read_outbox(root)
    for path, event in records:
        try:
            if valid_receipt(root, path.name, event['p_event_key']):
                continue
            if event['p_status'] == 'resolved' and not firing_was_delivered(root, path.name, event):
                continue
            # Address at delivery too: an event queued by an earlier runner may name
            # no destination, and one that names another task is never sent.
            body = dict(event, p_payload=addressed(event.get('p_payload')))
        except RuntimeFault as error:
            faults.append(str(error))
            continue
        request = urllib.request.Request(
            auth['url'] + '/rest/v1/rpc/fn_record_operational_alert',
            data=json_bytes(body), method='POST',
            headers={'apikey': auth['key'], 'Authorization': 'Bearer ' + auth['key'],
                     'Content-Type': 'application/json'})
        try:
            with opener(request, timeout=15) as response:
                receipt = json.load(response)
        except Exception:
            raise RuntimeFault('inbox_delivery_unavailable') from None
        if type(receipt) is not int or receipt <= 0:
            faults.append('inbox_receipt_invalid')
            continue
        atomic_write(root / 'receipts' / path.name,
                     json_bytes({'event_key': event['p_event_key'], 'id': receipt}))
        # Retain the event and receipt as a local durable audit trail.
    if faults:
        raise RuntimeFault(faults[0])
    return len(records)


# A PRODUCTION RUNTIME NEVER LIVES IN SCRATCH (2026-11-17, incidents 10dabbbe
# and the SSD1 agent-work loss). Between 22:45 and 23:35 Chicago on
# 2026-11-16, 498 of the 501 folders the SSD1 agent-work tree links to were
# deleted, and with them the series, tours and tournaments runtimes installed
# at /Volumes/SmarterWork/agent-work/pnm-production-runtimes-20261009. That
# tree is task scratch by owner policy: tasks delete their own scratch there,
# and storage upkeep moves and prunes it. The collector could not even report
# its own death (the runner was among the deleted files) and stayed down for
# eleven hours. A production install therefore refuses a root, state or
# Python path whose given or resolved spelling passes through a scratch tree.
SCRATCH_TREES = ('agent-work', '.agent-trees')


def refuse_scratch_location(*paths):
    for path in paths:
        if path is None:
            continue
        path = Path(path)
        for spelling in (path.absolute(), path.resolve()):
            if any(part in SCRATCH_TREES for part in spelling.parts):
                raise RuntimeFault('production_runtime_in_scratch_agent_work')


def verify_python(python):
    check = subprocess.run([str(python), '-c',
        'import sys, scrapling, dotenv, playwright, patchright; '
        'assert sys.version_info[:2] == (3, 13)'], capture_output=True, timeout=20)
    if check.returncode:
        raise RuntimeFault('python_runtime_prerequisites')


def install(repository, revision, root, state, inputs, python,
            component='pokeratlas', credential_store=None):
    if component not in COMPONENTS:
        raise RuntimeFault('component_invalid')
    files, input_names = COMPONENTS[component]
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise RuntimeFault('revision_must_be_full_sha')
    def git(*args):
        return subprocess.check_output(['git', '-C', str(repository), *args], stderr=subprocess.DEVNULL)
    try:
        git('merge-base', '--is-ancestor', revision, 'origin/main')
        blobs = {name: git('show', revision + ':' + name) for name in files}
        runner = git('show', revision + ':scripts/local_scraper_runtime.py')
    except subprocess.CalledProcessError:
        raise RuntimeFault('release_not_complete_on_protected_main') from None
    for name, blob in blobs.items():
        compile(blob, name, 'exec')
    # Validate all inputs before publishing code or changing a live pointer.
    # CATALOG INPUTS COME FROM THE RELEASE (2026-11-29). They are repository
    # data (data/<name> at this revision), read but never written by the
    # collectors. The state copy used to win whenever it existed and was only
    # ever written when missing, so the first install froze it: on 2026-11-29
    # the PokerAtlas runtime was still reading the 2026-09-13 all-venues.json,
    # which carried operator contact fields that main had removed on 11-11.
    # The revision's own copy now wins, then the --inputs copy, and a state
    # copy only when neither exists (an input the repository no longer has).
    static = {}
    for name in input_names:
        try:
            data = git('show', revision + ':data/' + name)
        except subprocess.CalledProcessError:
            source = inputs / name if (inputs / name).exists() else state / name
            data = source.read_bytes()
        if not isinstance(json.loads(data), (dict, list)) or not json.loads(data):
            raise RuntimeFault('catalog_input_empty')
        static[name] = data
    verify_python(python)
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(root, 0o700)
    store = credential_store.resolve() if credential_store else credential_root(root)
    credentials(store)
    if credential_store:
        atomic_write(root / 'credential-store.json', json_bytes({'root': str(store)}))
    state.mkdir(parents=True, exist_ok=True)
    for name, blob in static.items():
        if not (state / name).exists() or (state / name).read_bytes() != blob:
            atomic_write(state / name, blob)
    releases = root / 'releases'
    releases.mkdir(exist_ok=True)
    final = releases / revision
    if final.is_symlink():
        raise RuntimeFault('existing_release_is_symlink')
    # Preserve the venv entrypoint. Resolving its symlink would launch base
    # Python without the installed scraper packages. Keep the state path as
    # given too: when macOS mounts the SSD as "SmarterWork 1" behind a
    # /Volumes/SmarterWork shim, the resolved spelling stops existing the day
    # the volume mounts under its own name again.
    manifest = {'revision': revision,
                'runtime': {'state_dir': str(state.absolute()), 'python': str(python.absolute())},
                'files': {
        name: hashlib.sha256(blob).hexdigest() for name, blob in blobs.items()}}
    if component != 'pokeratlas':
        manifest['component'] = component
    staging = Path(tempfile.mkdtemp(prefix='.stage-', dir=releases))
    try:
        for name, blob in blobs.items():
            atomic_write(staging / name, blob, 0o444)
        os.symlink(str(state.absolute()), staging / 'data')
        atomic_write(staging / 'manifest.json', json_bytes(manifest), 0o444)
        fsync_dir(staging)
        if final.exists():
            # Never repair a changed immutable generation in place. Refuse it
            # and leave the currently running generation and data untouched.
            if any((final / n).is_symlink() or not (final / n).is_file() or
                   (final / n).read_bytes() != b for n, b in blobs.items()):
                raise RuntimeFault('existing_release_changed')
            if read_json(final / 'manifest.json', 'manifest_unreadable') != manifest:
                raise RuntimeFault('existing_manifest_changed')
            if (final / 'data').resolve() != state.resolve():
                raise RuntimeFault('existing_state_link_changed')
        else:
            os.rename(staging, final)
            fsync_dir(releases)
        atomic_write(root / 'runner.py', runner, 0o500)
        pointer = root / ('.current-' + uuid.uuid4().hex)
        os.symlink('releases/' + revision, pointer)
        os.replace(pointer, root / 'current')
        fsync_dir(root)
    finally:
        if staging.exists():
            shutil.rmtree(staging)
    inspect_release(root)
    return manifest


def supervise(argv, cwd, env, grace_seconds=STOP_GRACE_SECONDS, log_maintenance=None,
              on_healthy=None, healthy_seconds=HEALTHY_SECONDS,
              retry_seconds=RESOLVE_RETRY_SECONDS):
    """Own one process group, including a stop arriving during child startup.

    on_healthy runs once the child has stayed up for healthy_seconds, and again
    every retry_seconds until it reports success.
    """
    child = None
    termination = None
    log_failed = False
    started = time.monotonic()
    healthy_due = started + healthy_seconds
    def stop(signum, _frame):
        nonlocal termination
        if termination is None:
            termination = (signum, time.monotonic())
        if child is not None:
            try:
                os.killpg(child.pid, signum)
            except ProcessLookupError:
                pass
    old_term = signal.signal(signal.SIGTERM, stop)
    old_int = signal.signal(signal.SIGINT, stop)
    try:
        child = subprocess.Popen(argv, cwd=cwd, env=env, start_new_session=True)
        if termination is not None:
            stop(termination[0], None)
        while True:
            try:
                code = child.wait(timeout=0.2)
                if log_failed:
                    raise RuntimeFault('runtime_log_unavailable')
                return code, termination is not None
            except subprocess.TimeoutExpired:
                if (on_healthy is not None and termination is None
                        and time.monotonic() >= healthy_due):
                    try:
                        done = on_healthy()
                    except Exception:
                        done = False
                    if done:
                        on_healthy = None
                    else:
                        healthy_due = time.monotonic() + retry_seconds
                if log_maintenance is not None and not log_failed:
                    try:
                        log_ok = log_maintenance()
                    except Exception:
                        log_ok = False
                    if not log_ok:
                        log_failed = True
                        stop(signal.SIGTERM, None)
                if termination is not None and time.monotonic() - termination[1] >= grace_seconds:
                    try:
                        os.killpg(child.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
    finally:
        signal.signal(signal.SIGTERM, old_term)
        signal.signal(signal.SIGINT, old_int)


class BoundedRuntimeOutput:
    """Bound one append-only log without a second process or schedule."""

    def __init__(self, path, descriptor, max_bytes=RUNTIME_LOG_MAX_BYTES,
                 retain_bytes=RUNTIME_LOG_RETAIN_BYTES,
                 check_seconds=RUNTIME_LOG_CHECK_SECONDS):
        if (not isinstance(max_bytes, int) or not isinstance(retain_bytes, int)
                or max_bytes <= len(RUNTIME_LOG_BOUNDARY)
                or retain_bytes < 0
                or retain_bytes > max_bytes - len(RUNTIME_LOG_BOUNDARY)
                or check_seconds < 0):
            raise RuntimeFault('runtime_log_configuration_invalid')
        self.path = Path(path)
        self.descriptor = descriptor
        self.max_bytes = max_bytes
        self.retain_bytes = retain_bytes
        self.check_seconds = check_seconds
        self.next_check = 0.0

    def maintain(self, force=False):
        """Retain the newest complete output and keep the active inode bounded."""
        now = time.monotonic()
        if not force and now < self.next_check:
            return True
        self.next_check = now + self.check_seconds
        try:
            size = os.fstat(self.descriptor).st_size
            if size <= self.max_bytes:
                return True
            start = max(0, size - self.retain_bytes)
            with self.path.open('rb', buffering=0) as source:
                source.seek(start)
                tail = source.read(self.retain_bytes)
            if start:
                newline = tail.find(b'\n')
                tail = tail[newline + 1:] if newline >= 0 else b''
            os.ftruncate(self.descriptor, 0)
            os.write(self.descriptor, RUNTIME_LOG_BOUNDARY)
            if tail:
                os.write(self.descriptor, tail)
            return os.fstat(self.descriptor).st_size <= self.max_bytes
        except OSError:
            return False


@contextlib.contextmanager
def runtime_output(root, max_bytes=RUNTIME_LOG_MAX_BYTES,
                   retain_bytes=RUNTIME_LOG_RETAIN_BYTES,
                   check_seconds=RUNTIME_LOG_CHECK_SECONDS):
    """Python owns SSD logging; launchd never opens removable-volume paths.

    Capture native child output and runner failures in the same durable log.
    Restore descriptors for callers/tests; never launch a collector if its
    diagnostic destination cannot be opened.
    """
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        destination = os.open(root / 'runtime.log', os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    except OSError:
        raise RuntimeFault('runtime_log_unavailable') from None
    output = BoundedRuntimeOutput(
        root / 'runtime.log', destination, max_bytes, retain_bytes, check_seconds,
    )
    if not output.maintain(force=True):
        os.close(destination)
        raise RuntimeFault('runtime_log_unavailable')
    original = []
    final_log_ok = True
    try:
        for stream, descriptor in ((sys.stdout, 1), (sys.stderr, 2)):
            stream.flush()
            original.append((descriptor, os.dup(descriptor)))
            os.dup2(destination, descriptor)
        yield output
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
        try:
            final_log_ok = output.maintain(force=True)
        except Exception:
            final_log_ok = False
        for descriptor, saved in original:
            os.dup2(saved, descriptor)
            os.close(saved)
        os.close(destination)
        if not final_log_ok:
            raise RuntimeFault('runtime_log_unavailable')


def report(message):
    """Write one runner diagnostic to file descriptor 2.

    runtime_output() points descriptor 2 at runtime.log. ``print(...,
    file=sys.stderr)`` only reaches it while sys.stderr is the real stream:
    under pytest's capture (or any replaced sys.stderr) the fault code never
    reached the log, so a runner failure could be invisible in it.
    """
    line = (str(message) + '\n').encode('utf-8', 'replace')
    try:
        sys.stderr.flush()
    except (AttributeError, OSError, ValueError):
        pass
    try:
        while line:
            line = line[os.write(2, line):]
    except OSError:
        pass


def run(root):
    try:
        with runtime_output(root) as output:
            return run_logged(root, output.maintain)
    except (OSError, RuntimeFault):
        report('runtime_log_unavailable')
        return 1


def deliver_resolution(root, evidence=UPTIME_EVIDENCE, revision='unknown', component='pokeratlas'):
    """Resolve open faults; report whether every twin has been delivered."""
    resolve_faults(root, evidence, revision, component)
    try:
        flush_outbox(root, revision=revision, component=component)
    except RuntimeFault as error:
        report(str(error))
        return False
    return True


def deliver_collector_recovery(root, component, state, run_id, revision='unknown'):
    if component != 'pokeratlas':
        return deliver_resolution(root, revision=revision, component=component)
    proof = pokeratlas_run_marker(state, run_id, 'last-cycle-result.json')
    completed = proof.get('completed_at') if proof else None
    # A delayed callback after a sleeping or stalled host needs current proof.
    # Use the same 30-minute freshness limit as the PokerAtlas writer.
    recent = type(completed) in (float, int) and time.time() - 30 * 60 <= completed <= time.time()
    if recent and proof.get('run_status') in ('success', 'progress', 'maintenance', 'valid_empty'):
        status = proof['run_status']
        return deliver_resolution(root, f'{UPTIME_EVIDENCE} Confirmed scraper metric: {status}.',
                                  revision, component)
    # A missing proof must not prevent a previously undelivered firing from
    # reaching the inbox while we wait for the next completed cycle.
    try:
        flush_outbox(root, revision=revision, component=component)
    except RuntimeFault as error:
        report(str(error))
    return False


def run_logged(root, log_maintenance=None):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / 'run.lock').open('a') as lock:
        # Another supervisor keeps this lock for its whole life. `check` only
        # touches it, so wait briefly before concluding that one is running.
        deadline = time.monotonic() + LOCK_WAIT_SECONDS
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    return 0
                time.sleep(0.05)
        revision = 'unknown'
        component = 'pokeratlas'
        exit_observation = watchdog_evidence = None
        try:
            release, manifest, config = inspect_release(root)
            revision = manifest['revision']
            component = manifest.get('component', 'pokeratlas')
            auth = credentials(credential_root(root))
            try:
                headroom = check_storage_headroom(root)
                if headroom['low_space']:
                    report(
                        f"storage_low_headroom free_bytes={headroom['free_bytes']} "
                        f"min_free_bytes={headroom['min_free_bytes']} path={headroom['path']}"
                    )
            except OSError:
                pass
            env = dict(os.environ)
            env.pop('SUPABASE_KEY', None)
            env.update({'NEXT_PUBLIC_SUPABASE_URL': auth['url'],
                        'SUPABASE_SERVICE_ROLE_KEY': auth['key'], 'PYTHONUNBUFFERED': '1',
                        # The collector stops itself if this runner dies without
                        # forwarding a signal (scripts/supervised_runtime.py).
                        'SMARTER_RUNTIME_SUPERVISOR_PID': str(os.getpid()),
                        'SMARTER_RUNTIME_RUN_ID': uuid.uuid4().hex,
                        # The collector repeats this in its heartbeat and in
                        # every cycle record, beside the run id and the
                        # revision it reads from its own release path.
                        'SMARTER_RUNTIME_SUPERVISOR_SHA256': LOADED_SOURCE_SHA256 or ''})
            atomic_write(root / SUPERVISOR_STATE, json_bytes({
                'supervisor_pid': os.getpid(), 'supervisor_sha256': LOADED_SOURCE_SHA256,
                'release_revision': revision, 'component': component,
                'runtime_run_id': env['SMARTER_RUNTIME_RUN_ID'], 'started_at': utc_now()}))
            try:
                flush_outbox(root, revision=revision, component=component)
            except RuntimeFault as error:
                report(str(error))
            files, _ = COMPONENTS[component]
            argv = [config['python'], str(release / files[0])]
            if component == 'series':
                argv.append('--daemon')
            code, terminating = supervise(
                argv, release, env, log_maintenance=log_maintenance,
                on_healthy=lambda: deliver_collector_recovery(
                    root, component, config['state_dir'], env['SMARTER_RUNTIME_RUN_ID'], revision),
            )
            if terminating:
                return 0
            if component == 'tours' and code == 0:
                deliver_resolution(root, ONESHOT_EVIDENCE, revision, component)
                return 0
            if component == 'pokeratlas' and code == 1:
                exit_observation, watchdog_evidence = pokeratlas_exit_evidence(
                    config['state_dir'], env['SMARTER_RUNTIME_RUN_ID'])
            raise RuntimeFault(exit_fault(code))
        except (OSError, ValueError, TypeError, KeyError):
            code = 'runtime_io_or_configuration_failure'
        except RuntimeFault as error:
            code = str(error)
        queue_fault(root, code, revision, component, exit_observation, watchdog_evidence)
        try:
            flush_outbox(root, revision=revision, component=component)
        except RuntimeFault as error:
            report(str(error))
        report(code)
        return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'check', 'run', 'flush', 'rollback'])
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--repository', type=Path)
    parser.add_argument('--revision')
    parser.add_argument('--state', type=Path)
    parser.add_argument('--inputs', type=Path)
    parser.add_argument('--python', type=Path)
    parser.add_argument('--component', choices=sorted(COMPONENTS), default='pokeratlas')
    parser.add_argument('--credential-store', type=Path)
    args = parser.parse_args()
    try:
        if args.action == 'install':
            if not all([args.repository, args.revision, args.state, args.inputs, args.python]):
                parser.error('install requires repository, revision, state, inputs and python')
            # Checked before anything is written, so a refused install leaves
            # no directory, release or pointer behind.
            refuse_scratch_location(args.root, args.state, args.python)
            result = install(args.repository, args.revision, args.root.resolve(),
                             args.state.absolute(), args.inputs.resolve(), args.python,
                             args.component, args.credential_store)
            print(json.dumps({'installed_revision': result['revision'], 'files': len(result['files']),
                              'restart_required': restart_required(args.root.resolve())}))
        elif args.action == 'rollback':
            if not all([args.repository, args.revision]):
                parser.error('rollback requires repository and revision')
            result = rollback(args.repository, args.revision, args.root.resolve())
            print(json.dumps({'rolled_back_to': result['revision'], 'files': len(result['files']),
                              'restart_required': restart_required(args.root.resolve())}))
        elif args.action == 'check':
            resolved_root = args.root.resolve()
            release, manifest, config = inspect_release(resolved_root)
            credentials(credential_root(resolved_root))
            payload = {
                'revision': manifest['revision'],
                'files': len(manifest['files']),
                'ok': True,
                'storage_headroom': check_storage_headroom(resolved_root),
            }
            if args.repository:
                verify_installed_source(resolved_root, release, manifest, args.repository)
                payload['release_bytes_verified'] = True
                payload['runtime_drift'] = check_runtime_drift(manifest, args.repository)
            try:
                payload['running'] = running_release(resolved_root, manifest, config)
            except RuntimeFault as error:
                # The comparison is the evidence; print it before failing.
                print(json.dumps(dict(payload, ok=False, fault=str(error), running=error.detail)))
                raise
            print(json.dumps(payload))
        elif args.action == 'flush':
            resolved_root = args.root.resolve()
            try:
                _, manifest, _ = inspect_release(resolved_root)
                identity = {'revision': manifest['revision'],
                            'component': manifest.get('component', 'pokeratlas')}
            except RuntimeFault:
                identity = {}
            flush_outbox(resolved_root, **identity)
        else:
            return run(args.root.resolve())
    except (RuntimeFault, OSError, ValueError, subprocess.SubprocessError) as error:
        print(str(error) if isinstance(error, RuntimeFault) else 'runtime_operation_failed', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
