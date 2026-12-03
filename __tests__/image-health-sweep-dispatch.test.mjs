import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// The nightly image and link sweep (smarter-poker-workers
// src/routes/image-health-sweep.ts). It copies news pictures to our storage,
// swaps any definitely broken news or magazine picture for a placeholder or
// the magazine plate, and hides stories whose page is gone, so a reader never
// meets a broken picture or link. The route lives on the workers VM; the hub
// only dispatches it.

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const dispatcher = fs.readFileSync(path.join(REPO, 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

const assignmentBlock = (name, open = '{', close = '}') => {
  const escapedOpen = open.replace(/[[{]/g, '\\$&');
  const escapedClose = close.replace(/[\]}]/g, '\\$&');
  const match = dispatcher.match(new RegExp(`\\n${name} = ${escapedOpen}([\\s\\S]*?)\\n${escapedClose}`));
  assert.ok(match, `${name} must remain a literal registry`);
  return match[1];
};

test('the sweep runs nightly at 08:20 UTC and is routed to the workers service', () => {
  const allCrons = assignmentBlock('ALL_CRONS', '[', ']');
  assert.match(allCrons, /\('\/api\/cron\/image-health-sweep',\s*dict\(hour=8, minute=20\)\)/);
  assert.equal((allCrons.match(/\('\/api\/cron\/image-health-sweep'/g) || []).length, 1, 'exactly one schedule entry');
  assert.match(
    assignmentBlock('WORKERS_PREFERRED'),
    /'\/api\/cron\/image-health-sweep':\s+'\/cron\/image-health-sweep'/,
    'the job must be handed to the workers route, never to a pages/api/cron file',
  );
  assert.match(
    assignmentBlock('JOB_TIMEOUTS'),
    /'\/api\/cron\/image-health-sweep':\s+300/,
    'the dispatcher timeout covers the route internal budget of 240 s',
  );
});

test('the sweep is not a script job and has no Vercel cron or pages/api/cron file', () => {
  assert.doesNotMatch(assignmentBlock('SCRIPT_JOBS'), /image-health-sweep/);
  assert.equal(fs.existsSync(path.join(REPO, 'pages', 'api', 'cron', 'image-health-sweep.js')), false);
  const vercel = fs.readFileSync(path.join(REPO, 'vercel.json'), 'utf8');
  assert.doesNotMatch(vercel, /image-health-sweep/);
});
