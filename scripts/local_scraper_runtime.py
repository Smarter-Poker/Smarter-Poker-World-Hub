"""Install and supervise the local PokerAtlas daemon from a verified release.

The launchd entrypoint lives outside the release it checks. A missing script
cannot prevent its supervisor from recording the startup failure. This module
uses only the Python standard library; it never installs dependencies.
"""
import argparse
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
    'tournaments': (('scripts/tournament-schedule-daemon.py',
                     'scripts/scraper_data_truth.py', 'scripts/browser_heal.py',
                     'scripts/supervised_runtime.py'),
                    ()),
    'series': (('scripts/poker_series_scraper.py', 'scripts/scraper_data_truth.py',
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
    for path, installed_hash in installed_hashes.items():
        expected = subprocess.check_output(
            ['git', '-C', str(repository), 'cat-file', 'blob', manifest['revision'] + ':' + path],
            stderr=subprocess.DEVNULL,
        )
        if hashlib.sha256(expected).hexdigest() != installed_hash:
            raise RuntimeFault('installed_source_mismatch')
    if (root / 'current').resolve() != release:
        raise RuntimeFault('release_changed_during_check')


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


def pokeratlas_run_marker(state, run_id, filename):
    path = Path(state) / 'pokeratlas-logs' / filename
    try:
        with path.open('rb') as stream:
            raw = stream.read(4097)
        if len(raw) > 4096:
            return None
        heartbeat = json.loads(raw)
    except (OSError, ValueError, RecursionError):
        return None
    if (not isinstance(heartbeat, dict) or heartbeat.get('daemon') != 'pokeratlas'
            or heartbeat.get('runtime_run_id') != run_id):
        return None
    return heartbeat


def pokeratlas_exit_observation(state, run_id):
    """Only forward a terminal heartbeat from this invocation; logs and URLs stay local."""
    heartbeat = pokeratlas_run_marker(state, run_id, 'last-terminal-heartbeat.json')
    if not heartbeat:
        return None
    status = heartbeat.get('status')
    if status == 'watchdog_exit':
        return 'stale_data_watchdog'
    reason = heartbeat.get('exit_reason')
    if status == 'hard_kill' and reason in ('connect_timeout', 'fetch_timeout'):
        return reason
    return None


def queue_fault(root, code, revision='unknown', component='pokeratlas', exit_observation=None):
    # The same failed release/startup condition is one incident across the
    # retries of one episode. A resolved episode never swallows a new failure.
    key = fault_key(revision, code, current_episode(root))
    detected_at = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    payload = {'failure_code': code, 'release_revision': revision, 'detected_at': detected_at}
    description = 'Local scraper'
    if revision != 'unknown':
        description = component + ' scraper'
        payload.update(scope_id=component, labels={'component': component})
        if component == 'pokeratlas':
            payload['labels']['job'] = 'pokeratlas-collector'
    if exit_observation is not None:
        payload['terminal_observation'] = exit_observation
    summary = f'{description}: {code}'
    if exit_observation:
        summary += f' ({exit_observation.replace("_", " ")})'
    summary += f' at {detected_at}. Release {revision[:8]}.'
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


def resolve_faults(root, evidence=UPTIME_EVIDENCE):
    """Queue the resolved twin of every open fault and start a new episode.

    The twin's key is the fault's key plus ':resolved' and its payload names
    the fault it resolves, which is how the operational inbox and the
    reliability controller pair a resolve with its firing row.
    """
    outbox = root / 'outbox'
    if not outbox.is_dir():
        return 0
    queued = 0
    for path in sorted(outbox.glob('*.json')):
        if path.name.endswith('.resolved.json'):
            continue
        event = read_json(path, 'outbox_unreadable')
        if (not isinstance(event, dict) or event.get('p_status') != 'firing'
                or not isinstance(event.get('p_event_key'), str)):
            raise RuntimeFault('outbox_invalid')
        twin = outbox / (path.name[:-len('.json')] + '.resolved.json')
        if twin.exists():
            continue
        fault = event.get('p_payload') if isinstance(event.get('p_payload'), dict) else {}
        # Preserve the firing fingerprint, including an old runner's lack of
        # scope. Adding scope to a legacy twin would leave the original open.
        scope = {key: fault[key] for key in ('scope_id', 'labels') if key in fault}
        resolved = {
            'p_source': event.get('p_source'), 'p_event_key': event['p_event_key'] + ':resolved',
            'p_alertname': event.get('p_alertname'), 'p_status': 'resolved',
            'p_severity': event.get('p_severity'),
            'p_payload': addressed({
                'resolves': event['p_event_key'],
                'failure_code': fault.get('failure_code'),
                'release_revision': fault.get('release_revision'),
                'resolved_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                **scope, 'evidence': evidence, 'alert': {'annotations': {'summary': evidence}}})}
        atomic_write(twin, json_bytes(resolved))
        queued += 1
    if queued:
        atomic_write(root / 'episode', (str(current_episode(root) + 1) + '\n').encode())
    return queued


def flush_outbox(root, opener=urllib.request.urlopen):
    auth = credentials(credential_root(root))
    pending = sorted((root / 'outbox').glob('*.json'))
    for path in pending:
        event = read_json(path, 'outbox_unreadable')
        if not isinstance(event, dict) or not isinstance(event.get('p_event_key'), str):
            raise RuntimeFault('outbox_invalid')
        receipt_file = root / 'receipts' / path.name
        if receipt_file.exists():
            receipt = read_json(receipt_file, 'receipt_unreadable')
            if not isinstance(receipt, dict) or receipt.get('event_key') != event['p_event_key'] or type(receipt.get('id')) is not int or receipt['id'] <= 0:
                raise RuntimeFault('receipt_invalid')
            continue
        # Address at delivery too: an event queued by an earlier runner may name
        # no destination, and one that names another task is never sent.
        body = dict(event, p_payload=addressed(event.get('p_payload')))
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
            raise RuntimeFault('inbox_receipt_invalid')
        atomic_write(receipt_file, json_bytes({'event_key': event['p_event_key'], 'id': receipt}))
        # Retain the event and receipt as a local durable audit trail.
    return len(pending)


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


def deliver_resolution(root, evidence=UPTIME_EVIDENCE):
    """Resolve open faults; report whether every twin has been delivered."""
    resolve_faults(root, evidence)
    try:
        flush_outbox(root)
    except RuntimeFault as error:
        report(str(error))
        return False
    return True


def deliver_collector_recovery(root, component, state, run_id):
    if component != 'pokeratlas':
        return deliver_resolution(root)
    proof = pokeratlas_run_marker(state, run_id, 'last-cycle-result.json')
    completed = proof.get('completed_at') if proof else None
    # A delayed callback after a sleeping or stalled host needs current proof.
    # Use the same 30-minute freshness limit as the PokerAtlas writer.
    recent = type(completed) in (float, int) and time.time() - 30 * 60 <= completed <= time.time()
    if recent and proof.get('run_status') in ('success', 'progress', 'maintenance', 'valid_empty'):
        status = proof['run_status']
        return deliver_resolution(root, f'{UPTIME_EVIDENCE} Confirmed scraper metric: {status}.')
    # A missing proof must not prevent a previously undelivered firing from
    # reaching the inbox while we wait for the next completed cycle.
    try:
        flush_outbox(root)
    except RuntimeFault as error:
        report(str(error))
    return False


def run_logged(root, log_maintenance=None):
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / 'run.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        revision = 'unknown'
        component = 'pokeratlas'
        exit_observation = None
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
                        'SMARTER_RUNTIME_RUN_ID': uuid.uuid4().hex})
            try:
                flush_outbox(root)
            except RuntimeFault as error:
                report(str(error))
            files, _ = COMPONENTS[component]
            argv = [config['python'], str(release / files[0])]
            if component == 'series':
                argv.append('--daemon')
            code, terminating = supervise(
                argv, release, env, log_maintenance=log_maintenance,
                on_healthy=lambda: deliver_collector_recovery(
                    root, component, config['state_dir'], env['SMARTER_RUNTIME_RUN_ID']),
            )
            if terminating:
                return 0
            if component == 'tours' and code == 0:
                deliver_resolution(root, ONESHOT_EVIDENCE)
                return 0
            if component == 'pokeratlas' and code == 1:
                exit_observation = pokeratlas_exit_observation(config['state_dir'], env['SMARTER_RUNTIME_RUN_ID'])
            raise RuntimeFault('daemon_exited_' + str(code))
        except (OSError, ValueError, TypeError, KeyError):
            code = 'runtime_io_or_configuration_failure'
        except RuntimeFault as error:
            code = str(error)
        queue_fault(root, code, revision, component, exit_observation)
        try:
            flush_outbox(root)
        except RuntimeFault as error:
            report(str(error))
        report(code)
        return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'check', 'run', 'flush'])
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
            print(json.dumps({'installed_revision': result['revision'], 'files': len(result['files'])}))
        elif args.action == 'check':
            resolved_root = args.root.resolve()
            release, manifest, _ = inspect_release(resolved_root)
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
            print(json.dumps(payload))
        elif args.action == 'flush':
            flush_outbox(args.root.resolve())
        else:
            return run(args.root.resolve())
    except (RuntimeFault, OSError, ValueError, subprocess.SubprocessError) as error:
        print(str(error) if isinstance(error, RuntimeFault) else 'runtime_operation_failed', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
