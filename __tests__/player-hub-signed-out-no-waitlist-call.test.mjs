// A signed-out visitor to /hub/commander drew a 401 from /api/commander/waitlist/my
// on every visit (2026-12-07 sweep). The page asks only with a session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('my waitlists are fetched only with a session', () => {
  const src = fs.readFileSync(new URL('../pages/hub/commander/index.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function fetchMyWaitlists()'), src.indexOf('async function fetchLiveGames()'));
  assert.ok(fn.indexOf("if (!token) { setMyWaitlists([]); return; }") > -1);
  assert.ok(fn.indexOf("if (!token)") < fn.indexOf("fetch('/api/commander/waitlist/my'"));
});
