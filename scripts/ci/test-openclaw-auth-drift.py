#!/usr/bin/env python3
"""
Runs the real auth-drift watchdog of openclaw-cron-dispatcher.py against a
workers host that answers what each case says. Nothing leaves this machine.
Run by __tests__/openclaw-workers-secret.test.mjs.
"""
import importlib.util
import os
import sys
import tempfile
import types
from pathlib import Path

for name, attrs in {
    'requests': {'exceptions': types.SimpleNamespace(Timeout=type('Timeout', (Exception,), {}))},
    'apscheduler': {}, 'apscheduler.schedulers': {}, 'apscheduler.triggers': {},
    'apscheduler.schedulers.blocking': {'BlockingScheduler': object},
    'apscheduler.triggers.cron': {'CronTrigger': object},
}.items():
    module = types.ModuleType(name)
    vars(module).update(attrs)
    sys.modules[name] = module

tmp = tempfile.mkdtemp()
os.environ.update(HOME=tmp, OPENCLAW_ALERT_STATE=str(Path(tmp) / 'alert-state.json'), CRON_SECRET='ours',
                  WORKERS_CRON_SECRET='ours-too', WORKERS_BASE_URL='http://workers.test', SUPABASE_SERVICE_ROLE_KEY='key')
spec = importlib.util.spec_from_file_location(
    'dispatcher', Path(__file__).resolve().parents[2] / 'scripts' / 'openclaw-cron-dispatcher.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

sent = []
d._send_sms = lambda body, **kwargs: (sent.append(body) or True)


def answers(wrong_key, our_key):
    """The two workers answers; Vercel and Supabase accept their keys."""
    def get(url, headers=None, timeout=None):
        if not url.startswith('http://workers.test/cron/'):
            return types.SimpleNamespace(status_code=200, text='{"ok":true}')
        status = our_key if headers['Authorization'] == 'Bearer ours-too' else wrong_key
        if isinstance(status, Exception):
            raise status
        return types.SimpleNamespace(status_code=status, text='')
    d.requests.get = get


def after(runs, wrong_key, our_key):
    """What was sent by this many runs, starting from a healthy host."""
    answers(401, 404)
    d._auth_drift_watchdog_job()
    sent.clear()
    answers(wrong_key, our_key)
    for _ in range(runs):
        d._auth_drift_watchdog_job()
    return list(sent)


# Accepted, whatever an unmatched path answers: the check no longer rests on a 404.
assert after(20, 401, 404) == []
assert after(20, 401, 200) == []

# Our key is refused.
said = after(3, 401, 401)
assert len(said) == 1 and 'workers secret rejected' in said[0], said

# A door that opens to any key proves nothing about ours, and is worse than drift.
for open_door in (200, 404):
    said = after(3, open_door, open_door)
    assert len(said) == 1 and 'to a wrong key' in said[0], said

# Could not tell is never a pass, and an hour of it reaches a person once.
for wrong_key, our_key in ((403, 403), (401, 500), (500, 404), (ConnectionError('down'), 404)):
    assert after(11, wrong_key, our_key) == [], (wrong_key, our_key)
    said = after(30, wrong_key, our_key)
    assert len(said) == 1 and 'COULD NOT TELL' in said[0], said
answers(401, 404)
d._auth_drift_watchdog_job()
assert len(sent) == 2 and 'can tell again' in sent[1], sent

# A host that was never given workers routing is not a failed read.
d.WORKERS_BASE_URL = ''
assert after(30, 401, 404) == []
print('auth-drift: OK')
