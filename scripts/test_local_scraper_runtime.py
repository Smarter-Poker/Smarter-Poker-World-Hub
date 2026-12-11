"""Native filesystem, Git, process and HTTP proofs; no production requests."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()
import contextlib
import hashlib
import http.server
import importlib.util
import inspect
import io
import json
import os
import plistlib
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('runtime', Path(__file__).with_name('local_scraper_runtime.py'))
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)
# The retained production root for the PNM runtimes on SSD2 (docs/runbooks/pnm-local-collectors.md).
PRODUCTION_ROOT = '/Volumes/SmarterArchives/agent-evidence/extreme-archive/production-runtimes/pnm'
# The owner's routing rule: every operational alert names the production-alerts fleet.
FLEET = '01a09b86-5ba8-7290-8657-1041f13dd3ca'


class RuntimeProof(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name).resolve()
        self.root = self.base / 'runtime'
        self.root.mkdir()
        self.state = self.base / 'state'
        self.state.mkdir()
        self.inputs = self.base / 'inputs'
        self.inputs.mkdir()
        for name in runtime.INPUTS:
            (self.inputs / name).write_text('{"catalog":"existing"}')
        self.repo = self.base / 'repo'
        self.repo.mkdir()
        self.git('init', '-q')
        self.git('config', 'user.name', 'Runtime Proof')
        self.git('config', 'user.email', 'proof@example.invalid')
        for name in runtime.FILES:
            path = self.repo / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('raise SystemExit(7)\n')
        (self.repo / 'scripts/local_scraper_runtime.py').write_bytes(Path(runtime.__file__).read_bytes())
        self.git('add', 'scripts')
        self.git('commit', '-qm', 'fixture')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.requests = []
        self.reply = 41
        # replies: an answer for one event key; offline: the inbox is unreachable.
        self.replies = {}
        self.offline = False
        self.refused = 0
        owner = self
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if owner.offline:
                    owner.refused += 1
                    self.send_response(503)
                    self.end_headers()
                    return
                owner.requests.append(body)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(owner.replies.get(body.get('p_event_key'), owner.reply)).encode())
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url_patch = patch.object(runtime, 'SUPABASE_URL', 'http://127.0.0.1:' + str(self.server.server_port))
        self.url_patch.start()
        runtime.atomic_write(self.root / 'auth.json', runtime.json_bytes({'url': runtime.SUPABASE_URL, 'key':'local-test-key-' * 4}))

    def tearDown(self):
        self.url_patch.stop()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.tmp.cleanup()

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.repo), *args], stderr=subprocess.DEVNULL).decode()

    def install(self, python=None):
        # Only third-party browser package availability is substituted. Git,
        # release bytes, filesystem publication, manifests and child execution
        # use the real implementation and disposable native resources.
        with patch.object(runtime, 'verify_python') as prerequisite:
            result = runtime.install(self.repo, self.sha, self.root, self.state, self.inputs, Path(python or sys.executable))
            prerequisite.assert_called_once()
            return result

    def test_tours_one_shot_uses_configured_store_without_copying_credentials(self):
        files, _ = runtime.COMPONENTS['tours']
        for name in files:
            path = self.repo / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('raise SystemExit(0)\n')
        self.git('add', 'scripts')
        self.git('commit', '-qm', 'tour fixture')
        sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha)
        tour_root = self.base / 'tour-runtime'
        with patch.object(runtime, 'verify_python'):
            result = runtime.install(self.repo, sha, tour_root, self.state,
                                     self.inputs, Path(sys.executable),
                                     'tours', self.root)
        self.assertEqual(result['component'], 'tours')
        self.assertFalse((tour_root / 'auth.json').exists())
        self.assertEqual(runtime.credential_root(tour_root), self.root)
        self.assertEqual(runtime.run(tour_root), 0)
        self.assertTrue((tour_root / 'runtime.log').is_file())
        self.assertFalse((self.root / 'runtime.log').exists())
        self.assertFalse((tour_root / 'outbox').exists())
        self.assertFalse(self.requests)

    def test_component_file_set_cannot_be_relabelled(self):
        self.install()
        manifest_path = self.root / 'current/manifest.json'
        value = json.loads(manifest_path.read_text())
        value['component'] = 'tours'
        runtime.atomic_write(manifest_path, runtime.json_bytes(value))
        with self.assertRaisesRegex(runtime.RuntimeFault, 'manifest_file_set_mismatch'):
            runtime.inspect_release(self.root)

    def test_runner_owns_ssd_log_for_native_collector_and_startup_failures(self):
        self.install()
        with runtime.runtime_output(self.root):
            subprocess.run([sys.executable, '-c', 'import sys; print("collector-output", flush=True); print("collector-error", file=sys.stderr, flush=True)'], check=True)
        contents = (self.root / 'runtime.log').read_text()
        self.assertIn('collector-output', contents)
        self.assertIn('collector-error', contents)
        (self.root / 'current').unlink()
        self.assertEqual(runtime.run(self.root), 1)
        self.assertIn('release_missing', (self.root / 'runtime.log').read_text())

    def test_runner_fault_reaches_the_log_when_sys_stderr_is_replaced(self):
        # pytest (and any wrapper) replaces sys.stderr with a Python object;
        # the fault code must still land in runtime.log via descriptor 2.
        self.install()
        (self.root / 'current').unlink()
        with patch.object(sys, 'stderr', io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        self.assertIn('release_missing', (self.root / 'runtime.log').read_text())

    def test_runtime_log_stays_bounded_while_native_child_is_alive(self):
        command = [
            sys.executable, '-c',
            'import time; print("old-" + "x" * 32768, flush=True); '
            'time.sleep(0.4); print("collector-tail", flush=True)',
        ]
        with runtime.runtime_output(
            self.root, max_bytes=4096, retain_bytes=1024, check_seconds=0,
        ) as output:
            code, terminating = runtime.supervise(
                command, None, dict(os.environ), grace_seconds=0.2,
                log_maintenance=output.maintain,
            )
        contents = (self.root / 'runtime.log').read_bytes()
        self.assertEqual((code, terminating), (0, False))
        self.assertLessEqual(len(contents), 4096)
        self.assertIn(runtime.RUNTIME_LOG_BOUNDARY, contents)
        self.assertIn(b'collector-tail', contents)
        self.assertNotIn(b'old-', contents)

    def test_final_log_failure_restores_descriptors_before_propagating(self):
        probe_path = self.base / 'restored-stdout.log'
        probe = os.open(probe_path, os.O_WRONLY | os.O_CREAT, 0o600)
        saved_stdout = os.dup(1)
        try:
            os.dup2(probe, 1)
            with patch.object(
                runtime.BoundedRuntimeOutput, 'maintain', side_effect=[True, False],
            ), self.assertRaisesRegex(runtime.RuntimeFault, 'runtime_log_unavailable'):
                with runtime.runtime_output(self.root):
                    os.write(1, b'captured-before-final-failure\n')
            os.write(1, b'restored-after-final-failure\n')
        finally:
            os.dup2(saved_stdout, 1)
            os.close(saved_stdout)
            os.close(probe)
        self.assertIn(
            b'captured-before-final-failure', (self.root / 'runtime.log').read_bytes(),
        )
        self.assertEqual(probe_path.read_bytes(), b'restored-after-final-failure\n')

    def test_unavailable_runtime_log_prevents_collector_start(self):
        self.install()
        (self.root / 'runtime.log').mkdir()
        with patch.object(runtime.subprocess, 'Popen') as child, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        child.assert_not_called()

    def test_launchd_plists_leave_ssd_io_to_the_python_runner(self):
        scripts = Path(runtime.__file__).parent
        for suffix in ('tour-scraper', 'series-scraper', 'tournament-schedule-daemon'):
            with self.subTest(component=suffix):
                with (scripts / ('com.smarter-poker.' + suffix + '.plist')).open('rb') as source:
                    value = plistlib.load(source)
                self.assertNotIn('WorkingDirectory', value)
                self.assertEqual(value['StandardOutPath'], '/dev/null')
                self.assertEqual(value['StandardErrorPath'], '/dev/null')
                self.assertTrue(value['RunAtLoad'])
                if suffix == 'tour-scraper':
                    self.assertEqual(value['StartInterval'], 259200)
                else:
                    self.assertTrue(value['KeepAlive'])

    def test_pdf_collectors_resolve_pinned_packages_from_external_ssd(self):
        scripts = Path(runtime.__file__).parent
        for suffix in ('series-scraper', 'tournament-schedule-daemon'):
            with (scripts / ('com.smarter-poker.' + suffix + '.plist')).open('rb') as source:
                value = plistlib.load(source)
            self.assertEqual(value['EnvironmentVariables']['PYTHONPATH'],
                PRODUCTION_ROOT + '/pdf-packages')
        pins = (scripts / 'pnm-pdf-requirements.txt').read_text()
        self.assertIn('pdfplumber==0.11.7', pins)
        self.assertIn('pdfminer.six==20250506', pins)

    def test_launchd_plists_never_point_into_a_scratch_tree(self):
        # 2026-11-17: the three PNM runtimes lived in SSD1 agent-work scratch
        # and were deleted with it. Every path a plist hands launchd must sit
        # in the retained production root, never under a scratch tree.
        scripts = Path(runtime.__file__).parent
        for suffix in ('tour-scraper', 'series-scraper', 'tournament-schedule-daemon'):
            with self.subTest(component=suffix):
                with (scripts / ('com.smarter-poker.' + suffix + '.plist')).open('rb') as source:
                    value = plistlib.load(source)
                paths = [a for a in value['ProgramArguments'] if a.startswith('/Volumes/')]
                paths += [v for k, v in value.get('EnvironmentVariables', {}).items()
                          if k in ('PYTHONPATH', 'TMPDIR')]
                self.assertTrue(paths)
                for path in paths:
                    self.assertTrue(path.startswith(PRODUCTION_ROOT + '/'), path)
                    self.assertFalse(set(Path(path).parts) & set(runtime.SCRATCH_TREES), path)
        self.assertIn('--target ' + PRODUCTION_ROOT + '/pdf-packages',
                      (scripts / 'pnm-pdf-requirements.txt').read_text())

    def test_launchd_lets_every_runner_finish_its_own_stop(self):
        # Incident 4cdcc541 (2026-12-01 06:51 Chicago): with no ExitTimeOut,
        # launchd SIGKILLs a job 5 seconds after SIGTERM (`launchctl print`
        # reports "exit timeout = 5"). The runner's stop needs
        # STOP_GRACE_SECONDS before it SIGKILLs its collector's process group,
        # so launchd killed the runner first, the collector kept the writer
        # lock, and the restarted collector exited daemon_exited_0. Every
        # maintained LaunchAgent that runs the runner must outwait that stop.
        launchd_default_exit_timeout = 5
        self.assertGreater(runtime.STOP_GRACE_SECONDS, launchd_default_exit_timeout)
        self.assertGreaterEqual(runtime.LAUNCHD_EXIT_TIMEOUT_SECONDS,
                                2 * runtime.STOP_GRACE_SECONDS)
        self.assertEqual(
            inspect.signature(runtime.supervise).parameters['grace_seconds'].default,
            runtime.STOP_GRACE_SECONDS)
        scripts = Path(runtime.__file__).parent
        runners = {}
        for path in sorted(scripts.glob('com.smarter-poker.*.plist')):
            with path.open('rb') as source:
                value = plistlib.load(source)
            if any(a.endswith('/runner.py') for a in value['ProgramArguments']):
                runners[value['Label']] = value
        self.assertEqual(set(runners), {
            'com.smarter-poker.pokeratlas-daemon', 'com.smarter-poker.series-scraper',
            'com.smarter-poker.tour-scraper', 'com.smarter-poker.tournament-schedule-daemon'})
        for label, value in runners.items():
            with self.subTest(label=label):
                self.assertGreaterEqual(value.get('ExitTimeOut', launchd_default_exit_timeout),
                                        runtime.LAUNCHD_EXIT_TIMEOUT_SECONDS)

    def test_production_install_refuses_a_scratch_root_before_writing(self):
        scratch = self.base / 'agent-work' / 'pnm' / 'series'
        argv = ['local_scraper_runtime.py', 'install', '--component', 'series',
                '--repository', str(self.repo), '--revision', self.sha,
                '--root', str(scratch), '--state', str(scratch / 'state'),
                '--inputs', str(self.inputs), '--python', sys.executable]
        err = io.StringIO()
        with patch.object(sys, 'argv', argv), contextlib.redirect_stderr(err), \
                patch.object(runtime, 'install') as install:
            self.assertEqual(runtime.main(), 1)
        install.assert_not_called()
        self.assertIn('production_runtime_in_scratch_agent_work', err.getvalue())
        self.assertFalse((self.base / 'agent-work').exists())

    def test_a_link_into_a_scratch_tree_is_refused_by_its_resolved_spelling(self):
        # /Volumes/SmarterWork/agent-work/... resolved into "SmarterWork 1";
        # a production-looking name that resolves into scratch is scratch.
        real = self.base / 'SmarterWork 1' / 'agent-work' / 'pnm'
        real.mkdir(parents=True)
        link = self.base / 'production-runtimes'
        link.symlink_to(real)
        with self.assertRaisesRegex(runtime.RuntimeFault, 'production_runtime_in_scratch_agent_work'):
            runtime.refuse_scratch_location(link / 'series')
        with self.assertRaisesRegex(runtime.RuntimeFault, 'production_runtime_in_scratch_agent_work'):
            runtime.refuse_scratch_location(Path('/x/.agent-trees/y'))
        runtime.refuse_scratch_location(Path(PRODUCTION_ROOT) / 'series', None,
                                        Path('/Users/smarter.poker/.local/share/smarter-poker-venv/bin/python3'))

    def test_series_runtime_preserves_daemon_mode_and_catalog_inputs(self):
        files, inputs = runtime.COMPONENTS['series']
        for name in files:
            path = self.repo / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('import sys\nraise SystemExit(7 if "--daemon" in sys.argv else 9)\n')
        for name in inputs:
            (self.inputs / name).write_text('{"catalog":"existing"}')
        self.git('add', 'scripts')
        self.git('commit', '-qm', 'series fixture')
        sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha)
        series_root = self.base / 'series-runtime'
        with patch.object(runtime, 'verify_python'):
            result = runtime.install(self.repo, sha, series_root, self.state,
                                     self.inputs, Path(sys.executable), 'series', self.root)
        self.assertEqual(result['component'], 'series')
        self.assertFalse((series_root / 'auth.json').exists())
        self.assertTrue(all((self.state / name).is_file() for name in inputs))
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(series_root), 1)
        self.assertEqual(self.requests[0]['p_source'], 'local.series-runtime')
        self.assertEqual(self.requests[0]['p_payload']['failure_code'], 'daemon_exited_7')

    def test_install_refreshes_a_frozen_catalog_input_from_the_release(self):
        # 2026-11-29: the PokerAtlas runtime still read a 2026-09-13 catalog
        # because a state copy, once present, always won.
        (self.repo / 'data').mkdir()
        (self.repo / 'data' / 'pokeratlas-slug-map.json').write_text('{"slugs":"release"}')
        self.git('add', 'data')
        self.git('commit', '-qm', 'catalog at release')
        sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha)
        (self.state / 'pokeratlas-slug-map.json').write_text('{"slugs":"frozen-september"}')
        (self.inputs / 'pokeratlas-slug-map.json').write_text('{"slugs":"worktree"}')
        with patch.object(runtime, 'verify_python'):
            runtime.install(self.repo, sha, self.root, self.state, self.inputs,
                            Path(sys.executable), 'pokeratlas')
        self.assertEqual(json.loads((self.state / 'pokeratlas-slug-map.json').read_text()), {"slugs": "release"})

    def test_install_without_a_release_copy_uses_inputs_before_state(self):
        (self.state / 'pokeratlas-slug-map.json').write_text('{"slugs":"frozen-september"}')
        (self.inputs / 'pokeratlas-slug-map.json').write_text('{"slugs":"worktree"}')
        with patch.object(runtime, 'verify_python'):
            runtime.install(self.repo, self.sha, self.root, self.state, self.inputs,
                            Path(sys.executable), 'pokeratlas')
        self.assertEqual(json.loads((self.state / 'pokeratlas-slug-map.json').read_text()), {"slugs": "worktree"})

    def test_no_collector_installs_the_retired_all_venues_catalog(self):
        # 2026-12-01: the checked-in catalog kept retired rooms collectable.
        for component, (_files, inputs) in runtime.COMPONENTS.items():
            with self.subTest(component=component):
                self.assertNotIn('all-venues.json', inputs)

    def test_tournament_daemon_exit_is_failure_not_one_shot_success(self):
        files, _ = runtime.COMPONENTS['tournaments']
        for name in files:
            path = self.repo / name
            path.parent.mkdir(exist_ok=True)
            path.write_text('raise SystemExit(0)\n')
        self.git('add', 'scripts')
        self.git('commit', '-qm', 'tournament fixture')
        sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha)
        daemon_root = self.base / 'tournament-runtime'
        with patch.object(runtime, 'verify_python'):
            runtime.install(self.repo, sha, daemon_root, self.state, self.inputs,
                            Path(sys.executable), 'tournaments', self.root)
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(daemon_root), 1)
        self.assertEqual(self.requests[0]['p_source'], 'local.tournaments-runtime')
        self.assertEqual(self.requests[0]['p_payload']['failure_code'], 'daemon_exited_0')

    def pokeratlas_exit(self, body):
        """Install a PokerAtlas release whose collector runs body, run it once."""
        for name in runtime.FILES:
            (self.repo / name).write_text(body)
        self.git('add', 'scripts')
        self.git('commit', '-qm', 'exit fixture')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.install()
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        self.assertEqual(self.requests[0]['p_source'], 'local.pokeratlas-runtime')
        return self.requests[0]['p_payload']['failure_code']

    # Alert 255584 (2026-11-23): the PokerAtlas daemon exits when another
    # process already holds its writer lock. The pre-fix runner reported that
    # as daemon_exited_0, the same code as a stop signal, so neither the
    # 2026-10-09 nor the 2026-10-17 fault could be attributed.
    def test_a_writer_lock_held_elsewhere_is_named_not_daemon_exited(self):
        self.assertEqual(self.pokeratlas_exit('raise SystemExit(75)\n'),
                         'daemon_writer_lock_held_elsewhere')

    def test_a_stop_signal_the_supervisor_never_sent_is_named(self):
        self.assertEqual(self.pokeratlas_exit('raise SystemExit(128 + 15)\n'),
                         'daemon_stopped_by_signal_SIGTERM')

    def test_a_collector_killed_by_a_signal_is_named(self):
        self.assertEqual(
            self.pokeratlas_exit('import os,signal\nos.kill(os.getpid(), signal.SIGKILL)\n'),
            'daemon_killed_by_signal_SIGKILL')

    def test_an_ordinary_failure_status_keeps_its_code(self):
        self.assertEqual(runtime.exit_fault(1), 'daemon_exited_1')
        self.assertEqual(runtime.exit_fault(0), 'daemon_exited_0')

    def test_the_lock_status_mirror_matches_the_daemon(self):
        source = Path(runtime.__file__).with_name('pokeratlas-live-daemon.py').read_text()
        self.assertIn('EXIT_WRITER_LOCK_HELD = %d ' % runtime.EXIT_WRITER_LOCK_HELD, source)
        self.assertIn('return EXIT_WRITER_LOCK_HELD', source)
        self.assertIn("sys.exit(main())", source)

    def test_credential_reference_rejects_relative_path(self):
        runtime.atomic_write(self.root / 'credential-store.json', runtime.json_bytes({'root': '../foreign'}))
        with self.assertRaisesRegex(runtime.RuntimeFault, 'credential_store_invalid'):
            runtime.credential_root(self.root)

    def test_coherent_release_preserves_state_and_replays_install(self):
        (self.state / 'pokeratlas-sweep-state.json').write_text('{"offset":33}')
        first = self.install()
        self.assertEqual(self.install(), first)
        release, manifest, _ = runtime.inspect_release(self.root)
        self.assertEqual(manifest['revision'], self.sha)
        self.assertEqual((release / 'data/pokeratlas-sweep-state.json').read_text(), '{"offset":33}')
        self.assertEqual(len(list((self.root / 'releases').iterdir())), 1)
        self.assertFalse((release / '.env').exists())

    def test_unpublished_or_missing_release_refuses_before_switch(self):
        self.install()
        original = (self.root / 'current').readlink()
        (self.repo / runtime.FILES[0]).write_text('print("candidate")')
        self.git('commit', '-am', 'unpublished')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        with self.assertRaisesRegex(runtime.RuntimeFault, 'protected_main'):
            self.install()
        self.assertEqual((self.root / 'current').readlink(), original)

    def test_missing_code_is_detected_without_starting_daemon(self):
        self.install()
        (self.root / 'current' / runtime.FILES[0]).unlink()
        with self.assertRaisesRegex(runtime.RuntimeFault, 'release_file_missing'):
            runtime.inspect_release(self.root)
        with patch.object(runtime.subprocess, 'Popen') as child, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
            child.assert_not_called()
        self.assertEqual(self.requests[0]['p_payload']['failure_code'], 'release_file_missing')

    def test_changed_code_and_reinstall_fail_closed(self):
        self.install()
        path = self.root / 'current' / runtime.FILES[0]
        os.chmod(path, 0o600)
        path.write_text('print("altered")')
        with self.assertRaisesRegex(runtime.RuntimeFault, 'release_file_changed'):
            runtime.inspect_release(self.root)
        with self.assertRaisesRegex(runtime.RuntimeFault, 'existing_release_changed'):
            self.install()
        self.assertEqual(path.read_text(), 'print("altered")')

    def test_interrupted_staging_leaves_current_and_data_intact(self):
        self.install()
        original = (self.root / 'current').readlink()
        write = runtime.atomic_write
        def fail(path, data, mode=0o600):
            if '.stage-' in str(path) and str(path).endswith('browser_heal.py'):
                raise OSError('injected disk failure')
            return write(path, data, mode)
        with patch.object(runtime, 'atomic_write', side_effect=fail), self.assertRaises(OSError):
            self.install()
        self.assertEqual((self.root / 'current').readlink(), original)
        runtime.inspect_release(self.root)
        self.assertFalse(list((self.root / 'releases').glob('.stage-*')))

    def test_venv_entrypoint_is_not_resolved_to_base_python(self):
        python = self.base / 'venv/bin/python3'
        python.parent.mkdir(parents=True)
        python.symlink_to(sys.executable)
        result = self.install(python)
        self.assertEqual(result['runtime']['python'], str(python))

    def test_native_child_failure_is_durable_once_across_restarts(self):
        self.install()
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
            self.assertEqual(runtime.run(self.root), 1)
        self.assertEqual(len(self.requests), 1)
        self.assertEqual(self.requests[0]['p_payload']['failure_code'], 'daemon_exited_7')
        self.assertEqual(len(list((self.root / 'outbox').glob('*.json'))), 1)
        self.assertEqual(len(list((self.root / 'receipts').glob('*.json'))), 1)

    # Fails on the pre-fix runner, which never resolved a fault: every
    # LocalScraperRuntimeFailure stayed open after launchd's restart healed it.
    def test_a_healthy_restart_resolves_the_fault_and_a_later_failure_is_new(self):
        self.install()
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        [first] = self.requests
        self.assertTrue(runtime.deliver_resolution(self.root))
        resolved = self.requests[1]
        self.assertEqual(resolved['p_status'], 'resolved')
        self.assertEqual(resolved['p_source'], first['p_source'])
        self.assertEqual(resolved['p_alertname'], 'LocalScraperRuntimeFailure')
        self.assertEqual(resolved['p_event_key'], first['p_event_key'] + ':resolved')
        self.assertEqual(resolved['p_payload']['resolves'], first['p_event_key'])
        self.assertEqual(resolved['p_payload']['target_task_id'], FLEET)
        # Resolving again sends nothing new.
        self.assertTrue(runtime.deliver_resolution(self.root))
        self.assertEqual(len(self.requests), 2)
        # The same failure after recovery is a new incident, not a dropped repeat.
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        self.assertEqual(len(self.requests), 3)
        again = self.requests[2]
        self.assertEqual(again['p_status'], 'firing')
        self.assertEqual(again['p_payload']['failure_code'], 'daemon_exited_7')
        self.assertNotEqual(again['p_event_key'], first['p_event_key'])
        # Restarts inside that new episode still deliver it once.
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        self.assertEqual(len(self.requests), 3)
        self.assertTrue(runtime.deliver_resolution(self.root))
        self.assertEqual([r['p_payload'].get('resolves') for r in self.requests[3:]], [again['p_event_key']])

    def test_state_path_keeps_the_spelling_it_was_installed_with(self):
        real = self.base / 'SmarterWork 1'
        real.mkdir()
        (self.base / 'SmarterWork').symlink_to(real)
        state = self.base / 'SmarterWork' / 'state'
        state.mkdir()
        with patch.object(runtime, 'verify_python'):
            manifest = runtime.install(self.repo, self.sha, self.root, state, self.inputs, Path(sys.executable))
        self.assertEqual(manifest['runtime']['state_dir'], str(state))
        self.assertEqual(os.readlink(self.root / 'current' / 'data'), str(state))
        runtime.inspect_release(self.root)

    def test_an_episode_zero_fault_keeps_its_original_key(self):
        path = runtime.queue_fault(self.root, 'daemon_exited_1', 'a' * 40, 'tournaments')
        self.assertEqual(json.loads(path.read_text())['p_event_key'],
                         hashlib.sha256(('a' * 40 + ':daemon_exited_1').encode()).hexdigest())

    def test_resolution_waits_until_the_child_has_stayed_up(self):
        calls = []
        def healthy():
            calls.append(time.monotonic())
            return len(calls) >= 2
        code, terminating = runtime.supervise(
            [sys.executable, '-c', 'import time; time.sleep(1.2)'], None, dict(os.environ),
            on_healthy=healthy, healthy_seconds=0.3, retry_seconds=0.2)
        self.assertEqual((code, terminating), (0, False))
        self.assertEqual(len(calls), 2)
        calls.clear()
        code, _ = runtime.supervise(
            [sys.executable, '-c', 'raise SystemExit(3)'], None, dict(os.environ),
            on_healthy=healthy, healthy_seconds=5)
        self.assertEqual(code, 3)
        self.assertEqual(calls, [])

    def test_real_running_pokeratlas_child_cannot_resolve_by_uptime_alone(self):
        script = self.repo / runtime.FILES[0]
        script.write_text("import time\ntime.sleep(0.9)\nraise SystemExit(7)\n")
        self.git('commit', '-qam', 'child with uptime and no completed cycle')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.install()
        runtime.queue_fault(self.root, 'daemon_exited_1', self.sha)
        supervise = runtime.supervise
        with patch.object(runtime, 'supervise', side_effect=lambda *args, **kwargs:
                          supervise(*args, **kwargs, healthy_seconds=0.1, retry_seconds=0.1)):
            self.assertEqual(runtime.run(self.root), 1)
        self.assertEqual([e['p_status'] for e in self.requests], ['firing', 'firing'])

    def test_only_a_healthy_completed_cycle_from_this_run_closes_the_fault(self):
        path = self.state / 'pokeratlas-logs' / 'last-cycle-result.json'
        for status in ['success', 'valid_empty', 'maintenance', 'progress']:
            fault = runtime.queue_fault(self.root, 'daemon_exited_1', self.sha)
            first_key = json.loads(fault.read_text())['p_event_key']
            def check():
                return runtime.deliver_collector_recovery(self.root, 'pokeratlas', self.state, 'new')
            for run, result, age in [('old', 'success', 0), ('new', 'partial', 0),
                                     ('new', 'failed', 0), ('new', 'success', 2000)]:
                runtime.atomic_write(path, runtime.json_bytes({
                    'daemon': 'pokeratlas', 'runtime_run_id': run, 'run_status': result,
                    'completed_at': time.time() - age}))
                self.assertFalse(check())
                self.assertEqual(self.requests[-1]['p_event_key'], first_key)
            runtime.atomic_write(path, runtime.json_bytes({
                'daemon': 'pokeratlas', 'runtime_run_id': 'new', 'run_status': status,
                'completed_at': time.time()}))
            self.assertTrue(check())
            self.assertEqual(self.requests[-1]['p_payload']['resolves'], first_key)
            self.assertIn(f'Confirmed scraper metric: {status}', self.requests[-1]['p_payload']['evidence'])

    def test_delivery_loss_and_receipt_loss_replay_same_event_key(self):
        event = runtime.queue_fault(self.root, 'release_missing')
        key = json.loads(event.read_text())['p_event_key']
        with self.assertRaisesRegex(runtime.RuntimeFault, 'delivery_unavailable'):
            runtime.flush_outbox(self.root, opener=lambda *a, **k: (_ for _ in ()).throw(OSError('offline')))
        self.assertTrue(event.exists())
        write = runtime.atomic_write
        def fail_receipt(path, data, mode=0o600):
            if Path(path).parent.name == 'receipts':
                raise OSError('receipt disk failure')
            return write(path, data, mode)
        with patch.object(runtime, 'atomic_write', side_effect=fail_receipt), self.assertRaises(OSError):
            runtime.flush_outbox(self.root)
        runtime.flush_outbox(self.root)
        self.assertEqual([r['p_event_key'] for r in self.requests], [key, key])

    def test_boolean_zero_and_wrong_receipts_never_acknowledge(self):
        runtime.queue_fault(self.root, 'release_missing')
        for reply in [True, 0, '42', {'id':42}]:
            self.reply = reply
            with self.assertRaisesRegex(runtime.RuntimeFault, 'inbox_receipt_invalid'):
                runtime.flush_outbox(self.root)
        self.assertFalse((self.root / 'receipts').exists())

    def test_corrupt_local_receipt_is_visible_not_silently_accepted(self):
        event = runtime.queue_fault(self.root, 'release_missing')
        runtime.flush_outbox(self.root)
        (self.root / 'receipts' / event.name).write_text('{"id":true}')
        with self.assertRaisesRegex(runtime.RuntimeFault, 'receipt_invalid'):
            runtime.flush_outbox(self.root)

    # Regression: production row 6507 (2026-09-13) reached the store with no
    # payload.target_task_id. Fails on the pre-fix runner, which never set it.
    def test_every_delivered_fault_names_the_fleet_and_keeps_its_evidence(self):
        self.install()
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(runtime.run(self.root), 1)
        [sent] = self.requests
        payload = dict(sent['p_payload'])
        detected_at = payload.pop('detected_at')
        self.assertRegex(detected_at, r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$')
        self.assertEqual(payload.pop('scope_id'), 'pokeratlas')
        self.assertEqual(payload.pop('labels'), {'component': 'pokeratlas', 'job': 'pokeratlas-collector'})
        summary = payload.pop('alert')['annotations']['summary']
        self.assertIn('daemon_exited_7', summary)
        self.assertIn(detected_at, summary)
        self.assertEqual(payload,
                         {'failure_code': 'daemon_exited_7', 'release_revision': self.sha, 'target_task_id': FLEET})
        [queued] = (self.root / 'outbox').glob('*.json')
        self.assertEqual(json.loads(queued.read_text())['p_payload']['target_task_id'], FLEET)

    def test_replaying_a_fault_preserves_the_original_observation_time(self):
        with patch.object(runtime.time, 'gmtime', return_value=time.gmtime(123)):
            path = runtime.queue_fault(self.root, 'daemon_exited_1', self.sha)
        runtime.queue_fault(self.root, 'daemon_exited_1', self.sha)
        runtime.flush_outbox(self.root)
        self.assertEqual(self.requests[0]['p_payload']['detected_at'], '1970-01-01T00:02:03Z')
        self.assertEqual(self.requests[0]['p_payload'], json.loads(path.read_text())['p_payload'])

    def test_disconnect_timeout_reaches_the_inbox_from_the_exiting_writer(self):
        script = self.repo / runtime.FILES[0]
        script.write_text("""import json, os
from pathlib import Path
path = Path('data/pokeratlas-logs/last-terminal-heartbeat.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps({'daemon': 'pokeratlas', 'runtime_run_id': os.environ['SMARTER_RUNTIME_RUN_ID'],
                            'status': 'hard_kill', 'exit_reason': 'disconnect_timeout', 'reason': 'private URL'}))
raise SystemExit(1)
""")
        self.git('commit', '-qam', 'fixture with bounded teardown')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.install()
        self.assertEqual(runtime.run(self.root), 1)
        payload = self.requests[0]['p_payload']
        self.assertEqual(payload['terminal_observation'], 'disconnect_timeout')
        self.assertIn('disconnect timeout', payload['alert']['annotations']['summary'])
        self.assertNotIn('private URL', str(payload))
        self.assertEqual(runtime.pokeratlas_exit_evidence(self.state, 'another-run'), (None, None))

    def test_exit_uses_only_this_invocations_terminal_marker(self):
        script = self.repo / runtime.FILES[0]
        script.write_text("""import json, os
from pathlib import Path
path = Path('data/pokeratlas-logs/last-terminal-heartbeat.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps({'daemon': 'pokeratlas', 'runtime_run_id': os.environ['SMARTER_RUNTIME_RUN_ID'],
                            'status': 'hard_kill', 'exit_reason': 'fetch_timeout', 'reason': 'private URL'}))
raise SystemExit(1)
""")
        self.git('commit', '-qam', 'fixture with terminal heartbeat')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.install()
        self.assertEqual(runtime.run(self.root), 1)
        payload = self.requests[0]['p_payload']
        self.assertEqual(payload['terminal_observation'], 'fetch_timeout')
        self.assertEqual(payload['labels']['job'], 'pokeratlas-collector')
        self.assertEqual(payload['failure_code'], 'daemon_exited_1')
        self.assertIn('fetch timeout', payload['alert']['annotations']['summary'])
        self.assertIn(self.sha[:8], payload['alert']['annotations']['summary'])
        self.assertTrue(runtime.deliver_resolution(self.root))
        twin = self.requests[1]['p_payload']
        self.assertEqual(twin['resolves'], self.requests[0]['p_event_key'])
        self.assertEqual(twin['scope_id'], payload['scope_id'])
        self.assertEqual(twin['labels'], payload['labels'])
        self.assertTrue(twin['alert']['annotations']['summary'].startswith(runtime.UPTIME_EVIDENCE + ' Detected '))
        self.assertNotIn('private URL', str(payload))
        path = self.state / 'pokeratlas-logs' / 'last-terminal-heartbeat.json'
        marker = json.loads(path.read_text())
        self.assertIsNone(runtime.pokeratlas_exit_observation(self.state, 'other-run'))
        for bad in [b'partial json', b'x' * 4097, b'[]', json.dumps(dict(marker, exit_reason='private URL')).encode()]:
            path.write_bytes(bad)
            self.assertIsNone(runtime.pokeratlas_exit_observation(self.state, marker['runtime_run_id']))

    # An earlier runner may have left an unaddressed event in the outbox. Fails
    # on the pre-fix runner, which sent the stored event as it was.
    def test_an_event_queued_without_a_destination_is_addressed_when_delivered(self):
        key = hashlib.sha256(b'unknown:release_missing').hexdigest()
        legacy = {'p_source': 'local.pokeratlas-runtime', 'p_event_key': key,
                  'p_alertname': 'LocalScraperRuntimeFailure', 'p_status': 'firing', 'p_severity': 'critical',
                  'p_payload': {'failure_code': 'release_missing', 'release_revision': 'unknown'}}
        runtime.atomic_write(self.root / 'outbox' / (key + '.json'), runtime.json_bytes(legacy))
        self.assertEqual(runtime.flush_outbox(self.root), 1)
        [sent] = self.requests
        self.assertEqual(sent['p_event_key'], key)
        self.assertEqual(sent['p_payload'],
                         {'failure_code': 'release_missing', 'release_revision': 'unknown', 'target_task_id': FLEET})
        self.assertTrue((self.root / 'receipts' / (key + '.json')).exists())
        self.assertTrue(runtime.deliver_resolution(self.root))
        twin = self.requests[1]['p_payload']
        self.assertEqual(twin['resolves'], key)
        self.assertNotIn('scope_id', twin)
        self.assertNotIn('labels', twin)

    def test_other_components_and_unverified_releases_never_claim_the_pokeratlas_job(self):
        for component, revision in [('series', self.sha), ('pokeratlas', 'unknown')]:
            path = runtime.queue_fault(self.root, 'release_missing', revision, component)
            payload = json.loads(path.read_text())['p_payload']
            self.assertNotIn('job', payload.get('labels', {}))

    # Fails on the pre-fix runner, which delivered whatever destination it found.
    def test_an_event_naming_another_task_is_refused_and_never_sent(self):
        path = runtime.queue_fault(self.root, 'release_missing')
        event = json.loads(path.read_text())
        event['p_payload']['target_task_id'] = 'other-task'
        path.write_text(json.dumps(event))
        with self.assertRaisesRegex(runtime.RuntimeFault, 'outbox_target_foreign'):
            runtime.flush_outbox(self.root)
        self.assertEqual(self.requests, [])
        self.assertFalse((self.root / 'receipts').exists())

    # Guard: launchd starts only the copied runner, outside the release it
    # checks. It must import nothing from this repository, which is why it
    # mirrors the shared writer's destination rule instead of importing it.
    def test_installed_runner_starts_alone_on_the_standard_library(self):
        self.install()
        started = subprocess.run([sys.executable, '-I', str(self.root / 'runner.py'), '--help'],
                                 capture_output=True, timeout=20)
        self.assertEqual(started.returncode, 0, started.stderr.decode(errors='replace')[-400:])

    def test_wrong_project_or_public_auth_permissions_refused(self):
        auth = self.root / 'auth.json'
        os.chmod(auth, 0o644)
        with self.assertRaisesRegex(runtime.RuntimeFault, 'credentials_permissions'):
            runtime.credentials(self.root)
        runtime.atomic_write(auth, runtime.json_bytes({'url':'https://wrong.invalid','key':'x'*40}))
        with self.assertRaisesRegex(runtime.RuntimeFault, 'credentials_wrong_project'):
            runtime.credentials(self.root)

    def test_symlinked_executable_and_invalid_manifest_refused(self):
        self.install()
        path = self.root / 'current' / runtime.FILES[0]
        content = path.read_bytes()
        path.unlink()
        external = self.base / 'external.py'
        external.write_bytes(content)
        path.symlink_to(external)
        with self.assertRaisesRegex(runtime.RuntimeFault, 'release_file_missing'):
            runtime.inspect_release(self.root)

    def test_existing_lock_prevents_a_second_daemon(self):
        self.install()
        with (self.root / 'run.lock').open('a') as lock:
            runtime.fcntl.flock(lock, runtime.fcntl.LOCK_EX)
            with patch.object(runtime.subprocess, 'Popen') as child:
                self.assertEqual(runtime.run(self.root), 0)
                child.assert_not_called()
        self.assertFalse(self.requests)

    def test_stop_kills_only_owned_unresponsive_process_group(self):
        child_file = self.base / 'child.py'
        pid_file = self.base / 'child.pid'
        child_file.write_text('import os,signal,time,pathlib\n'
                             'signal.signal(signal.SIGTERM,signal.SIG_IGN)\n'
                             'pathlib.Path(' + repr(str(pid_file)) + ').write_text(str(os.getpid()))\n'
                             'time.sleep(30)\n')
        harness = self.base / 'supervise.py'
        harness.write_text('import importlib.util,sys,os\n'
                          's=importlib.util.spec_from_file_location("r",' + repr(runtime.__file__) + ')\n'
                          'r=importlib.util.module_from_spec(s);s.loader.exec_module(r)\n'
                          'print(r.supervise([sys.executable,' + repr(str(child_file)) + '],None,dict(os.environ),0.2),flush=True)\n')
        neighbor = subprocess.Popen([sys.executable, '-c', 'import time;time.sleep(30)'])
        parent = subprocess.Popen([sys.executable, str(harness)], stdout=subprocess.PIPE, text=True)
        try:
            deadline = time.monotonic() + 5
            while not pid_file.exists() and time.monotonic() < deadline:
                time.sleep(0.02)
            self.assertTrue(pid_file.exists())
            child_pid = int(pid_file.read_text())
            parent.terminate()
            output, _ = parent.communicate(timeout=5)
            self.assertEqual(parent.returncode, 0)
            self.assertIn('True', output)
            self.assertIsNone(neighbor.poll())
            with self.assertRaises(ProcessLookupError):
                os.kill(child_pid, 0)
        finally:
            if parent.poll() is None:
                parent.kill()
                parent.wait()
            neighbor.terminate()
            neighbor.wait()

    def test_storage_headroom_and_runtime_drift_report_exact_state(self):
        headroom_ok = runtime.check_storage_headroom(self.root, min_free_bytes=1)
        self.assertFalse(headroom_ok['low_space'])
        self.assertGreater(headroom_ok['free_bytes'], 0)
        headroom_low = runtime.check_storage_headroom(self.root, min_free_bytes=10**18)
        self.assertTrue(headroom_low['low_space'])

        result = self.install()
        drift_clean = runtime.check_runtime_drift(result, self.repo)
        self.assertFalse(drift_clean['behind'])
        self.assertEqual(drift_clean['component_files_changed'], [])

        # Advance origin/main on a component file and confirm drift flags behind=True.
        daemon = self.repo / 'scripts/pokeratlas-live-daemon.py'
        daemon.write_text(daemon.read_text() + '\n# drift change\n')
        self.git('add', 'scripts/pokeratlas-live-daemon.py')
        self.git('commit', '-qm', 'advance daemon')
        new_sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', new_sha)

        drift_behind = runtime.check_runtime_drift(result, self.repo)
        self.assertTrue(drift_behind['behind'])
        self.assertEqual(drift_behind['repo_sha'], new_sha)
        self.assertEqual(drift_behind['component_files_changed'], ['scripts/pokeratlas-live-daemon.py'])

    def test_repository_check_requires_installed_runner_and_payload_from_selected_commit(self):
        self.install()
        argv = ['runner.py', 'check', '--root', str(self.root), '--repository', str(self.repo)]
        runner = self.root / 'runner.py'
        original = runner.read_bytes()
        with patch.object(sys, 'argv', argv), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runtime.main(), 0)
            self.assertTrue(json.loads(out.getvalue())['release_bytes_verified'])

        def assert_refused():
            with patch.object(sys, 'argv', argv), contextlib.redirect_stderr(io.StringIO()) as err:
                self.assertEqual(runtime.main(), 1)
                self.assertEqual(err.getvalue().strip(), 'installed_source_mismatch')

        # A swapped outer supervisor leaves the selected release manifest intact.
        runtime.atomic_write(runner, b'# stale supervisor\n', 0o500)
        assert_refused()
        runtime.atomic_write(runner, original, 0o500)

        # A self-consistent but wrong payload must fail the Git-backed check too.
        release = (self.root / 'current').resolve()
        relative = runtime.FILES[0]
        changed = b'# different child\n'
        runtime.atomic_write(release / relative, changed, 0o444)
        manifest_path = release / 'manifest.json'
        manifest = json.loads(manifest_path.read_text())
        manifest['files'][relative] = hashlib.sha256(changed).hexdigest()
        runtime.atomic_write(manifest_path, runtime.json_bytes(manifest), 0o444)
        assert_refused()

    def test_runtime_drift_flags_runner_only_changes_on_origin_main(self):
        # 2026-12-03: check_runtime_drift must watch scripts/local_scraper_runtime.py
        # itself so runner-only upgrades (headroom/drift/timeouts) are detected.
        result = self.install()
        runner_file = self.repo / 'scripts' / 'local_scraper_runtime.py'
        runner_file.parent.mkdir(exist_ok=True)
        runner_file.write_text('# runner v1\n')
        self.git('add', 'scripts/local_scraper_runtime.py')
        self.git('commit', '-qm', 'runner v1')
        sha1 = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha1)
        manifest_v1 = dict(result, revision=sha1)
        self.assertFalse(runtime.check_runtime_drift(manifest_v1, self.repo)['behind'])

        runner_file.write_text('# runner v2\n')
        self.git('commit', '-am', 'runner v2')
        sha2 = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', sha2)
        drift = runtime.check_runtime_drift(manifest_v1, self.repo)
        self.assertTrue(drift['behind'])
        self.assertIn('scripts/local_scraper_runtime.py', drift['component_files_changed'])

    # ---- 2026-12-05 supervisor hardening. Each test below fails on release
    # 49c2f0c3, the runner these defects were reproduced on.

    def fail_with(self, body):
        """Install a new protected revision whose collector is this script."""
        (self.repo / runtime.FILES[0]).write_text(body)
        self.git('commit', '-qam', 'collector fixture')
        self.sha = self.git('rev-parse', 'HEAD').strip()
        self.git('update-ref', 'refs/remotes/origin/main', self.sha)
        self.install()

    def run_once(self):
        with contextlib.redirect_stderr(io.StringIO()):
            return runtime.run(self.root)

    def sent(self):
        return [(event['p_status'], event['p_event_key']) for event in self.requests]

    def test_a_recovery_interrupted_at_any_write_still_separates_the_next_failure(self):
        class Stopped(BaseException):
            """The process died here; nothing after this write happened."""
        self.install()
        write = runtime.atomic_write
        for boundary in ('recovery.json', runtime.TWIN_SUFFIX, 'episode', 'journal removal'):
            with self.subTest(stopped_before=boundary):
                for leftover in ('outbox', 'receipts'):
                    runtime.shutil.rmtree(self.root / leftover, ignore_errors=True)
                for leftover in ('episode', runtime.RECOVERY_JOURNAL):
                    (self.root / leftover).unlink(missing_ok=True)
                self.requests.clear()
                self.assertEqual(self.run_once(), 1)
                [(_, first)] = self.sent()

                def stop_at_write(path, data, mode=0o600):
                    if Path(path).name.endswith(boundary):
                        raise Stopped()
                    return write(path, data, mode)

                def stop_at_removal(path, *args, **kwargs):
                    raise Stopped()
                interruption = (patch.object(Path, 'unlink', stop_at_removal)
                                if boundary == 'journal removal'
                                else patch.object(runtime, 'atomic_write', side_effect=stop_at_write))
                with interruption, self.assertRaises(Stopped):
                    runtime.resolve_faults(self.root)
                # launchd restarts the supervisor and the collector fails again.
                self.assertEqual(self.run_once(), 1)
                if boundary == 'recovery.json':
                    # Nothing of the recovery was recorded, so the fault is
                    # still the same open incident and is not sent twice.
                    self.assertEqual(self.sent(), [('firing', first)])
                    self.assertTrue(runtime.deliver_resolution(self.root))
                    self.assertEqual(self.run_once(), 1)
                [one, two, three] = self.sent()
                self.assertEqual(one, ('firing', first))
                self.assertEqual(two, ('resolved', first + ':resolved'))
                self.assertEqual(three[0], 'firing')
                self.assertNotIn(three[1], (first, first + ':resolved'))
                self.assertEqual(runtime.current_episode(self.root), 1)
                self.assertFalse((self.root / runtime.RECOVERY_JOURNAL).exists())
                # Further restarts inside the second incident add nothing.
                self.assertEqual(self.run_once(), 1)
                self.assertEqual(len(self.requests), 3)

    def test_an_unreadable_recovery_journal_is_preserved_and_still_starts_a_new_episode(self):
        self.install()
        self.assertEqual(self.run_once(), 1)
        (self.root / runtime.RECOVERY_JOURNAL).write_bytes(b'{"episode": 0, "twins"')
        self.assertEqual(self.run_once(), 1)
        self.assertEqual((self.root / runtime.DAMAGED_RECORDS / runtime.RECOVERY_JOURNAL).read_bytes(),
                         b'{"episode": 0, "twins"')
        self.assertEqual([status for status, _ in self.sent()], ['firing', 'firing'])
        self.assertEqual(len(set(self.sent())), 2)

    def test_a_damaged_queue_record_is_preserved_and_never_blocks_other_alerts(self):
        self.install()
        outbox = self.root / 'outbox'
        outbox.mkdir()
        # Sorted ahead of every real record, as the historical one was.
        damaged = outbox / ('0' * 64 + '.json')
        damaged.write_bytes(b'{"p_event_key": "0000\x00 truncated')
        orphan = outbox / ('0' * 64 + runtime.TWIN_SUFFIX)
        orphan.write_bytes(runtime.json_bytes({
            'p_source': 'local.pokeratlas-runtime', 'p_event_key': '0' * 64 + ':resolved',
            'p_alertname': 'LocalScraperRuntimeFailure', 'p_status': 'resolved',
            'p_severity': 'critical', 'p_payload': {'resolves': '0' * 64}}))
        orphan_bytes = orphan.read_bytes()
        self.offline = True
        self.assertEqual(self.run_once(), 1)
        self.assertEqual(self.requests, [])
        self.assertGreater(self.refused, 0)
        aside = self.root / runtime.DAMAGED_RECORDS
        self.assertEqual((aside / damaged.name).read_bytes(), b'{"p_event_key": "0000\x00 truncated')
        self.assertEqual((aside / orphan.name).read_bytes(), orphan_bytes)
        self.assertFalse(damaged.exists() or orphan.exists())
        self.assertIn('outbox_record_damaged ' + damaged.name, (self.root / 'runtime.log').read_text())
        # Retries while the inbox is away, then it returns; then a restart.
        with self.assertRaisesRegex(runtime.RuntimeFault, 'inbox_delivery_unavailable'):
            runtime.flush_outbox(self.root)
        self.offline = False
        self.assertEqual(runtime.flush_outbox(self.root), 2)
        self.assertEqual(runtime.flush_outbox(self.root), 2)
        self.assertEqual(self.run_once(), 1)
        delivered = {event['p_payload']['failure_code']: event for event in self.requests}
        self.assertEqual(len(self.requests), 2)
        self.assertEqual(set(delivered), {'daemon_exited_7', 'outbox_record_damaged'})
        surfaced = delivered['outbox_record_damaged']['p_payload']
        self.assertEqual(surfaced['damaged_records'], [damaged.name, orphan.name])
        self.assertEqual(surfaced['preserved_in'], runtime.DAMAGED_RECORDS)
        self.assertEqual(surfaced['release_revision'], self.sha)
        self.assertEqual(surfaced['target_task_id'], FLEET)
        # Each recovery follows, and names, its own firing; the orphan is never sent.
        self.assertTrue(runtime.deliver_resolution(self.root))
        firing = [e['p_event_key'] for e in self.requests if e['p_status'] == 'firing']
        resolved = [e['p_payload']['resolves'] for e in self.requests if e['p_status'] == 'resolved']
        self.assertEqual(sorted(firing), sorted(resolved))
        self.assertNotIn('0' * 64, resolved)
        self.assertEqual(len(self.requests), 4)

    def test_a_recovery_is_never_delivered_ahead_of_its_own_firing(self):
        held = json.loads(runtime.queue_fault(self.root, 'daemon_exited_1', self.sha).read_text())['p_event_key']
        free = json.loads(runtime.queue_fault(self.root, 'release_missing').read_text())['p_event_key']
        self.assertEqual(runtime.resolve_faults(self.root), 2)
        self.replies[held] = 0
        with self.assertRaisesRegex(runtime.RuntimeFault, 'inbox_receipt_invalid'):
            runtime.flush_outbox(self.root)
        self.assertNotIn(('resolved', held + ':resolved'), self.sent())
        self.assertEqual([key for _, key in self.sent() if key.startswith(free)], [free, free + ':resolved'])
        del self.replies[held]
        runtime.flush_outbox(self.root)
        self.assertEqual(self.sent()[-2:], [('firing', held), ('resolved', held + ':resolved')])
        self.assertEqual(len(set(self.sent())), 4)

    def test_a_recovery_delivered_late_still_states_the_outage_it_measured(self):
        self.install()
        self.offline = True
        failed_at, recovered_at = 1_000_000, 1_000_000 + 20 * 60
        with patch.object(runtime.time, 'gmtime', return_value=time.gmtime(failed_at)):
            self.assertEqual(self.run_once(), 1)
        with patch.object(runtime.time, 'gmtime', return_value=time.gmtime(recovered_at)):
            self.assertFalse(runtime.deliver_resolution(self.root))
        self.assertEqual(self.requests, [])
        # Both reach the inbox together, long afterwards.
        self.offline = False
        with patch.object(runtime.time, 'gmtime', return_value=time.gmtime(recovered_at + 6 * 3600)):
            runtime.flush_outbox(self.root)
        [firing, resolved] = [event['p_payload'] for event in self.requests]
        self.assertEqual(firing['detected_at'], '1970-01-12T13:46:40Z')
        self.assertEqual(resolved['detected_at'], '1970-01-12T13:46:40Z')
        self.assertEqual(resolved['recovery_verified_at'], '1970-01-12T14:06:40Z')
        self.assertEqual(resolved['resolved_at'], resolved['recovery_verified_at'])
        self.assertEqual(resolved['outage_seconds'], 20 * 60)
        summary = resolved['alert']['annotations']['summary']
        self.assertIn('Detected 1970-01-12T13:46:40Z; recovery verified 1970-01-12T14:06:40Z (20 min)', summary)
        # Delivery time is the inbox's own received_at; the runner claims none.
        for payload in (firing, resolved):
            self.assertFalse({'delivered_at', 'received_at'} & set(payload))
            self.assertNotIn('1970-01-12T20', json.dumps(payload))

        # A firing from a runner that recorded no detection time: unknown, not 0.
        key = hashlib.sha256(b'legacy').hexdigest()
        runtime.atomic_write(self.root / 'outbox' / (key + '.json'), runtime.json_bytes({
            'p_source': 'local.pokeratlas-runtime', 'p_event_key': key,
            'p_alertname': 'LocalScraperRuntimeFailure', 'p_status': 'firing', 'p_severity': 'critical',
            'p_payload': {'failure_code': 'daemon_exited_1', 'release_revision': 'b' * 40}}))
        self.assertTrue(runtime.deliver_resolution(self.root))
        legacy = self.requests[-1]['p_payload']
        self.assertEqual(legacy['resolves'], key)
        self.assertIsNone(legacy['outage_seconds'])
        self.assertNotIn('detected_at', legacy)
        self.assertIn('outage duration unknown', legacy['alert']['annotations']['summary'])
        self.assertRegex(legacy['recovery_verified_at'], r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$')

    def test_watchdog_measurements_reach_the_alert_only_from_the_process_that_exited(self):
        self.fail_with("""import json, os
from pathlib import Path
path = Path('data/pokeratlas-logs/last-terminal-heartbeat.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps({'daemon': 'pokeratlas', 'runtime_run_id': os.environ['SMARTER_RUNTIME_RUN_ID'],
                            'status': 'watchdog_exit', 'exit_reason': None, 'stale_minutes': 31,
                            'uptime_minutes': 540, 'consecutive_failures': 2}))
raise SystemExit(1)
""")
        self.assertEqual(self.run_once(), 1)
        payload = self.requests[0]['p_payload']
        self.assertEqual(payload['terminal_observation'], 'stale_data_watchdog')
        self.assertEqual(payload['watchdog_evidence'], {
            'minutes_since_last_save': 31, 'process_uptime_minutes': 540, 'consecutive_failures': 2})
        self.assertIn('31 min since its last successful save, 540 min of process uptime and 2 consecutive',
                      payload['alert']['annotations']['summary'])
        marker_path = self.state / 'pokeratlas-logs' / 'last-terminal-heartbeat.json'
        marker = json.loads(marker_path.read_text())

        # The next process dies without writing anything. The marker above is
        # still on disk; none of it belongs to this failure.
        self.fail_with('raise SystemExit(1)\n')
        self.assertEqual(self.run_once(), 1)
        self.assertEqual(json.loads(marker_path.read_text()), marker)
        later = self.requests[1]['p_payload']
        self.assertEqual(later['failure_code'], 'daemon_exited_1')
        self.assertNotIn('watchdog_evidence', later)
        self.assertNotIn('terminal_observation', later)
        self.assertNotIn('31 min', later['alert']['annotations']['summary'])
        self.assertEqual(runtime.pokeratlas_exit_evidence(self.state, 'another-run'), (None, None))

        # Measurements are whole, bounded numbers or they are not forwarded.
        run_id = marker['runtime_run_id']
        for field, bad in [('stale_minutes', '31'), ('uptime_minutes', True),
                           ('consecutive_failures', -1), ('stale_minutes', 31.5), ('uptime_minutes', None)]:
            marker_path.write_text(json.dumps(dict(marker, **{field: bad})))
            self.assertEqual(runtime.pokeratlas_exit_evidence(self.state, run_id), ('stale_data_watchdog', None))

    def check(self, *extra):
        argv = ['runner.py', 'check', '--root', str(self.root), '--repository', str(self.repo), *extra]
        out, err = io.StringIO(), io.StringIO()
        with patch.object(sys, 'argv', argv), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = runtime.main()
        return code, json.loads(out.getvalue()) if out.getvalue() else None, err.getvalue().strip()

    def start_installed_supervisor(self):
        """Run the installed runner.py itself, pointed at the test inbox."""
        harness = self.base / 'installed-supervisor.py'
        harness.write_text(
            'import importlib.util, sys\n'
            's = importlib.util.spec_from_file_location("installed_runner", sys.argv[1] + "/runner.py")\n'
            'r = importlib.util.module_from_spec(s); s.loader.exec_module(r)\n'
            'r.SUPABASE_URL = sys.argv[2]\n'
            'raise SystemExit(r.run(r.Path(sys.argv[1])))\n')
        state = self.root / runtime.SUPERVISOR_STATE
        before = state.read_bytes() if state.exists() else None
        process = subprocess.Popen([sys.executable, str(harness), str(self.root), runtime.SUPABASE_URL])
        self.addCleanup(lambda: (process.poll() is None and process.kill(), process.wait()))
        deadline = time.monotonic() + 10
        while (not state.exists() or state.read_bytes() == before) and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertTrue(state.exists() and state.read_bytes() != before, 'supervisor never stated what it loaded')
        return process

    def test_check_fails_until_the_running_supervisor_is_the_installed_release(self):
        self.fail_with('import time\ntime.sleep(60)\n')
        code, report, _ = self.check()
        self.assertEqual(code, 0)
        self.assertEqual(report['running']['supervisor_running'], False)
        self.assertIsNone(report['running']['matches_installed'])

        first_sha = self.sha
        old = self.start_installed_supervisor()
        code, report, _ = self.check()
        self.assertEqual(code, 0, report)
        self.assertTrue(report['running']['matches_installed'])
        self.assertEqual(report['running']['supervisor']['release_revision'], first_sha)
        self.assertEqual(report['running']['supervisor']['supervisor_pid'], old.pid)
        self.assertEqual(report['running']['supervisor']['supervisor_sha256'],
                         hashlib.sha256((self.root / 'runner.py').read_bytes()).hexdigest())

        # Install a newer release under the live supervisor: installed, not running.
        runner_source = self.repo / 'scripts/local_scraper_runtime.py'
        runner_source.write_bytes(runner_source.read_bytes() + b'\n# a later supervisor\n')
        self.fail_with('import time\ntime.sleep(61)\n')
        code, report, error = self.check()
        self.assertEqual(code, 1)
        self.assertEqual(error, 'installed_release_not_running')
        self.assertEqual(report['fault'], 'installed_release_not_running')
        self.assertFalse(report['ok'])
        self.assertEqual(report['running']['supervisor']['release_revision'], first_sha)
        self.assertEqual(report['running']['installed']['release_revision'], self.sha)
        self.assertTrue(runtime.restart_required(self.root))
        self.assertNotEqual(report['running']['supervisor']['supervisor_sha256'],
                            report['running']['installed']['supervisor_sha256'])
        self.assertTrue(report['release_bytes_verified'])

        # The restart the runbook requires is what makes it pass.
        old.terminate()
        self.assertEqual(old.wait(timeout=runtime.STOP_GRACE_SECONDS + 5), 0)
        self.start_installed_supervisor()
        code, report, _ = self.check()
        self.assertEqual(code, 0, report)
        self.assertEqual(report['running']['supervisor']['release_revision'], self.sha)
        self.assertFalse(self.requests)

    def test_check_refuses_a_live_supervisor_that_states_nothing_or_a_collector_on_other_code(self):
        self.install()
        logs = self.state / 'pokeratlas-logs'
        logs.mkdir()
        digest = hashlib.sha256((self.root / 'runner.py').read_bytes()).hexdigest()
        finished = subprocess.Popen([sys.executable, '-c', ''])
        finished.wait()

        def state(**changes):
            runtime.atomic_write(self.root / runtime.SUPERVISOR_STATE, runtime.json_bytes(dict({
                'supervisor_pid': os.getpid(), 'supervisor_sha256': digest, 'release_revision': self.sha,
                'component': 'pokeratlas', 'runtime_run_id': 'this-run',
                'started_at': '2026-12-05T00:00:00Z'}, **changes)))

        def heartbeat(run_id, revision):
            runtime.atomic_write(logs / 'heartbeat.json', runtime.json_bytes({
                'daemon': 'pokeratlas', 'runtime_run_id': run_id, 'release_revision': revision,
                'pid': 4242, 'status': 'ok'}))

        with (self.root / 'run.lock').open('a') as lock:
            runtime.fcntl.flock(lock, runtime.fcntl.LOCK_EX)
            # Every runner before this one holds the lock and states nothing.
            code, report, error = self.check()
            self.assertEqual((code, error), (1, 'installed_release_not_running'))
            self.assertTrue(report['running']['supervisor_running'])
            self.assertIsNone(report['running']['supervisor'])
            # A statement left behind by a supervisor that is gone is not this one's.
            state(supervisor_pid=finished.pid)
            self.assertEqual(self.check()[0], 1)
            state(supervisor_sha256='0' * 64)
            self.assertEqual(self.check()[0], 1)
            state()
            code, report, _ = self.check()
            self.assertEqual(code, 0)
            self.assertIsNone(report['running']['collector'])
            # The collector's word counts only for this supervisor's run.
            heartbeat('an-earlier-run', 'c' * 40)
            code, report, _ = self.check()
            self.assertEqual(code, 0)
            self.assertIsNone(report['running']['collector'])
            heartbeat('this-run', self.sha)
            code, report, _ = self.check()
            self.assertEqual(code, 0)
            self.assertEqual(report['running']['collector'], {
                'release_revision': self.sha, 'supervisor_sha256': None, 'pid': 4242,
                'runtime_run_id': 'this-run'})
            heartbeat('this-run', 'c' * 40)
            code, report, error = self.check()
            self.assertEqual((code, error), (1, 'installed_release_not_running'))
            self.assertEqual(report['running']['collector']['release_revision'], 'c' * 40)

    def test_the_check_probe_never_makes_a_starting_supervisor_give_up(self):
        self.install()
        with (self.root / 'run.lock').open('a') as lock:
            runtime.fcntl.flock(lock, runtime.fcntl.LOCK_EX)
            release = threading.Timer(0.3, lambda: runtime.fcntl.flock(lock, runtime.fcntl.LOCK_UN))
            release.start()
            # It waited for the lock and then really ran its collector (exit 7).
            self.assertEqual(self.run_once(), 1)
            release.join()
        self.assertEqual(self.requests[0]['p_payload']['failure_code'], 'daemon_exited_7')
        self.assertFalse(runtime.supervisor_is_running(self.root))

    def test_the_supervisor_gives_its_collector_the_release_identity(self):
        self.fail_with("""import json, os
from pathlib import Path
Path('data/identity.json').write_text(json.dumps({k: v for k, v in os.environ.items() if k.startswith('SMARTER_RUNTIME_')}))
raise SystemExit(1)
""")
        self.assertEqual(self.run_once(), 1)
        given = json.loads((self.state / 'identity.json').read_text())
        stated = json.loads((self.root / runtime.SUPERVISOR_STATE).read_text())
        self.assertEqual(given['SMARTER_RUNTIME_SUPERVISOR_SHA256'], runtime.LOADED_SOURCE_SHA256)
        self.assertEqual(runtime.LOADED_SOURCE_SHA256, hashlib.sha256(Path(runtime.__file__).read_bytes()).hexdigest())
        self.assertEqual(stated['runtime_run_id'], given['SMARTER_RUNTIME_RUN_ID'])
        self.assertEqual(stated['release_revision'], self.sha)
        self.assertEqual(stated['supervisor_sha256'], runtime.LOADED_SOURCE_SHA256)
        self.assertEqual(stated['supervisor_pid'], os.getpid())
        self.assertEqual((self.root / runtime.SUPERVISOR_STATE).stat().st_mode & 0o777, 0o600)

    def rollback(self, revision):
        argv = ['runner.py', 'rollback', '--root', str(self.root), '--repository', str(self.repo),
                '--revision', revision]
        out, err = io.StringIO(), io.StringIO()
        with patch.object(sys, 'argv', argv), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = runtime.main()
        return code, out.getvalue().strip(), err.getvalue().strip()

    def test_rollback_restores_an_intact_installed_release_and_its_own_supervisor(self):
        self.install()
        first, first_runner = self.sha, (self.root / 'runner.py').read_bytes()
        runner_source = self.repo / 'scripts/local_scraper_runtime.py'
        runner_source.write_bytes(runner_source.read_bytes() + b'\n# a later supervisor\n')
        self.fail_with('raise SystemExit(9)\n')
        second, second_runner = self.sha, (self.root / 'runner.py').read_bytes()
        self.assertNotEqual(first_runner, second_runner)
        self.assertEqual(os.readlink(self.root / 'current'), 'releases/' + second)

        def selected():
            return os.readlink(self.root / 'current'), (self.root / 'runner.py').read_bytes()

        def assert_refused(revision, fault):
            before = selected()
            self.assertEqual(self.rollback(revision), (1, '', fault))
            self.assertEqual(selected(), before)

        # Nothing that is not already installed, whole and from protected main.
        assert_refused(first[:12], 'revision_must_be_full_sha')
        assert_refused('d' * 40, 'rollback_release_not_installed')
        aside = self.root / 'releases' / ('e' * 40)
        aside.symlink_to(self.root / 'releases' / first)
        assert_refused('e' * 40, 'rollback_release_not_installed')
        payload = self.root / 'releases' / first / runtime.FILES[0]
        original = payload.read_bytes()
        runtime.atomic_write(payload, b'# edited after installation\n', 0o444)
        assert_refused(first, 'release_file_changed')
        runtime.atomic_write(payload, original, 0o444)
        self.git('update-ref', 'refs/remotes/origin/main', first)
        assert_refused(second, 'release_not_complete_on_protected_main')
        self.git('update-ref', 'refs/remotes/origin/main', second)

        code, output, _ = self.rollback(first)
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(output), {'rolled_back_to': first, 'files': len(runtime.FILES),
                                              'restart_required': False})
        self.assertEqual(selected(), ('releases/' + first, first_runner))
        self.assertEqual((self.root / 'runner.py').stat().st_mode & 0o777, 0o500)
        code, report, _ = self.check()
        self.assertEqual(code, 0)
        self.assertEqual(report['revision'], first)
        self.assertTrue(report['release_bytes_verified'])
        # The restored generation is the one that runs (exit 7, not 9), and forward again works.
        self.assertEqual(self.run_once(), 1)
        self.assertEqual(self.requests[-1]['p_payload']['failure_code'], 'daemon_exited_7')
        self.assertEqual(self.rollback(second)[0], 0)
        self.assertEqual(selected(), ('releases/' + second, second_runner))


class CollectorsStopWhenTheirRunnerIsGone(unittest.TestCase):
    """2026-11-14: a PokerAtlas collector outlived its runner, held the writer
    lock for 17 days, and every later release exited at once behind it."""

    def test_the_watch_stops_only_an_orphan(self):
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import supervised_runtime as sr
        self.assertIsNone(sr.watch_supervisor(environ={}), 'run by hand: nothing is watched')
        self.assertIsNone(sr.watch_supervisor(environ={sr.SUPERVISOR_ENV: '1'}), 'launchd itself is never the runner')
        stopped, exited = [], []
        parents = iter([4242, 4242, 1])
        t = sr.watch_supervisor(interval=0.01, grace=0.01, getppid=lambda: next(parents, 1),
                                stop=lambda: stopped.append(True), force_exit=exited.append,
                                environ={sr.SUPERVISOR_ENV: '4242'})
        t.join(2)
        self.assertEqual(stopped, [True])
        self.assertEqual(exited, [sr.EXIT_ORPHANED])

    def test_a_collector_whose_runner_is_killed_stops_itself(self):
        import subprocess, signal, textwrap, time as _time
        scripts = Path(__file__).resolve().parent
        child_code = textwrap.dedent(f"""
            import signal, sys, time
            sys.path.insert(0, {str(scripts)!r})
            from supervised_runtime import watch_supervisor
            signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))
            watch_supervisor(interval=0.1, grace=5)
            while True: time.sleep(0.1)
        """)
        runner_code = textwrap.dedent(f"""
            import os, subprocess, sys, time
            env = dict(os.environ, SMARTER_RUNTIME_SUPERVISOR_PID=str(os.getpid()))
            child = subprocess.Popen([sys.executable, '-c', {child_code!r}], env=env, start_new_session=True)
            print(child.pid, flush=True)
            time.sleep(60)
        """)
        runner = subprocess.Popen([sys.executable, '-c', runner_code], stdout=subprocess.PIPE, text=True)
        child_pid = int(runner.stdout.readline())
        try:
            _time.sleep(0.5)
            os.kill(child_pid, 0)  # the collector is running under its runner
            runner.kill()          # the runner dies without forwarding a signal
            runner.wait(5)
            deadline = _time.monotonic() + 10
            alive = True
            while alive and _time.monotonic() < deadline:
                try:
                    os.kill(child_pid, 0)
                    _time.sleep(0.1)
                except ProcessLookupError:
                    alive = False
            self.assertFalse(alive, 'the orphaned collector stopped itself')
        finally:
            try:
                os.kill(child_pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def test_every_collector_is_supervised_and_ships_the_watch(self):
        scripts = Path(__file__).resolve().parent
        for component, (files, _inputs) in runtime.COMPONENTS.items():
            with self.subTest(component=component):
                self.assertIn('scripts/supervised_runtime.py', files)
                entry = (scripts.parent / files[0]).read_text()
                tail = entry[entry.rindex('if __name__'):]
                self.assertIn('watch_supervisor()', tail)
        source = (scripts / 'local_scraper_runtime.py').read_text()
        self.assertIn("'SMARTER_RUNTIME_SUPERVISOR_PID': str(os.getpid())", source)
        self.assertIn('scripts/operational_alerts.py', runtime.COMPONENTS['tours'][0])

    def test_installed_runner_starts_with_python3_shebang(self):
        source_first_line = Path(runtime.__file__).read_text().splitlines()[0]
        self.assertEqual(source_first_line, '#!/usr/bin/env python3')

    def test_run_marker_reads_coverage_heartbeats_over_4kb_and_rejects_over_64kb(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            logs = state / 'pokeratlas-logs'
            logs.mkdir()
            large_hb = {
                'daemon': 'pokeratlas',
                'runtime_run_id': 'run-large',
                'release_revision': 'a' * 40,
                'status': 'ok',
                'padding': 'x' * 12000,
            }
            payload_bytes = runtime.json_bytes(large_hb)
            self.assertGreater(len(payload_bytes), 4096)
            self.assertLess(len(payload_bytes), runtime.MAX_RUN_MARKER_BYTES)
            runtime.atomic_write(logs / 'heartbeat.json', payload_bytes)
            parsed = runtime.pokeratlas_run_marker(state, 'run-large', 'heartbeat.json')
            self.assertIsNotNone(parsed)
            self.assertEqual(parsed['release_revision'], 'a' * 40)

            oversized = dict(large_hb, padding='y' * (runtime.MAX_RUN_MARKER_BYTES + 100))
            runtime.atomic_write(logs / 'heartbeat.json', runtime.json_bytes(oversized))
            self.assertIsNone(runtime.pokeratlas_run_marker(state, 'run-large', 'heartbeat.json'))

    def test_collector_run_marker_reads_all_component_heartbeats(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            cases = [
                ('pokeratlas', state / 'pokeratlas-logs' / 'heartbeat.json', 'pokeratlas'),
                ('tournaments', state / 'tournament-logs' / 'heartbeat.json', 'tournament-schedule-daemon'),
                ('series', state / 'tournament-logs' / 'series_heartbeat.json', 'poker-series-scraper'),
                ('tours', state / 'tour-logs' / 'heartbeat.json', 'tour-stealth-scraper'),
            ]
            for component, hb_path, daemon_id in cases:
                hb_path.parent.mkdir(parents=True, exist_ok=True)
                runtime.atomic_write(hb_path, runtime.json_bytes({
                    'daemon': daemon_id,
                    'runtime_run_id': f'run-{component}',
                    'release_revision': 'f' * 40,
                    'pid': 1234,
                }))
                found = runtime.collector_run_marker(component, state, f'run-{component}')
                self.assertIsNotNone(found, component)
                self.assertEqual(found['release_revision'], 'f' * 40)
                self.assertIsNone(runtime.collector_run_marker(component, state, 'other-run'))


if __name__ == '__main__':
    unittest.main()
