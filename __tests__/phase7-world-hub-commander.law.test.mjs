/**
 * Phase-7 World Hub Commander Game-Alert Cron & Player Microsite Subscription Laws
 * (LAW-RC81 through LAW-RC82)
 *
 *   LAW-RC81 (P7-18): `/api/internal/commander-evaluate-game-alerts` scheduled in `vercel.json`
 *                     on a valid 5-field cron (every 5 minutes) and accepts `GET` + `POST` with
 *                     fail-closed `CRON_SECRET` Bearer verification (`401` / `503`) and
 *                     `Cache-Control: private, no-store`.
 *   LAW-RC82 (P7-19): `/api/commander-game-alerts` enforces Bearer auth (`401`),
 *                     `Cache-Control: private, no-store`, RG self-exclusion/banned refusal (`403`),
 *                     venue-scoped `GET`, and cross-user isolation; `GameAlertSubscribeWidget`
 *                     uses `#SMARTERDESIGN` colors (zero forbidden hex/emojis/dashes) and is
 *                     mounted on `pages/clubs/[slug].js`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { validateCronAuth } from '../src/utils/cron-auth.js';
import {
  evaluateRgSuppression,
  filterAlertsByRgSuppression,
} from '../src/lib/commander/gameAlertsRg.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const readSrc = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// ---------------------------------------------------------------------------
// LAW-RC81 (P7-18): 5-Min Cron Dispatch via critical-pager (Preserves 16-Cron Cap) + GET/POST Auth
// ---------------------------------------------------------------------------
test('LAW-RC81: critical-pager runs every 5 minutes without exceeding 16 vercel.json crons and dispatches commander-evaluate-game-alerts', () => {
  const vercel = JSON.parse(readSrc('vercel.json'));
  const crons = Array.isArray(vercel.crons) ? vercel.crons : [];
  assert.equal(crons.length, 16, 'vercel.json must remain within the 16-cron cap');

  const pagerCron = crons.find((c) => c.path === '/api/cron/critical-pager');
  assert.ok(pagerCron, 'Expected /api/cron/critical-pager in vercel.json crons');
  assert.equal(pagerCron.schedule, '*/5 * * * *');

  const pagerSrc = readSrc('pages/api/cron/critical-pager.js');
  assert.ok(pagerSrc.includes("commander-evaluate-game-alerts"), 'critical-pager.js must invoke commander-evaluate-game-alerts');
  assert.ok(pagerSrc.includes('commanderGameAlerts'), 'critical-pager.js must report commanderGameAlerts outcome');
});

test('LAW-RC81: /api/internal/commander-evaluate-game-alerts accepts GET + POST and fails closed with CRON_SECRET', () => {
  const apiSrc = readSrc('pages/api/internal/commander-evaluate-game-alerts.js');

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store'"));
  assert.ok(apiSrc.includes("req.method !== 'GET' && req.method !== 'POST'"));
  assert.ok(apiSrc.includes("Allow', 'GET, POST'"));
  assert.ok(apiSrc.includes('validateCronAuth'));
  assert.ok(apiSrc.includes('status: 503'));
  assert.ok(apiSrc.includes('status: 401'));
  assert.ok(apiSrc.includes('verifyProbeTicket'));
  assert.doesNotMatch(apiSrc, /\.single\(\)/);

  // Exercise validateCronAuth directly (fail-closed when unset, false on wrong Bearer, true on exact Bearer)
  const prevSecret = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.throws(
      () => validateCronAuth({ headers: { authorization: 'Bearer anything' } }),
      /Cron authentication is not configured/
    );

    process.env.CRON_SECRET = 'phase7-test-cron-secret-value';
    assert.equal(validateCronAuth({ headers: {} }), false);
    assert.equal(validateCronAuth({ headers: { authorization: 'Bearer wrong-secret' } }), false);
    assert.equal(
      validateCronAuth({ headers: { authorization: 'Bearer phase7-test-cron-secret-value' } }),
      true
    );
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

// ---------------------------------------------------------------------------
// LAW-RC82 (P7-19): Player Game Alerts API + Microsite Widget Wiring & Design
// ---------------------------------------------------------------------------
test('LAW-RC82: /api/commander-game-alerts enforces Bearer auth (401), no-store, RG/banned 403, and user isolation', () => {
  const apiSrc = readSrc('pages/api/commander-game-alerts.js');

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store'"));
  assert.ok(apiSrc.includes("Vary', 'Authorization'"));
  assert.ok(apiSrc.includes('extractBearerToken(req)'));
  assert.ok(apiSrc.includes('res.status(401)'));
  assert.ok(apiSrc.includes("code: 'RG_SUPPRESSED'"));
  assert.ok(apiSrc.includes('res.status(403)'));
  assert.ok(apiSrc.includes("eq('user_id', user.id)"));
  assert.ok(apiSrc.includes('filterVenueId'));
  assert.ok(apiSrc.includes("['self_excluded', 'banned', 'suspended']"));
  assert.doesNotMatch(apiSrc, /\.single\(\)/);
  assert.doesNotMatch(apiSrc, /\bfull_name\b|\bemail\b|\bphone\b/);

  // Banned, suspended, and self-excluded memberships all suppress alert creation & delivery
  for (const status of ['self_excluded', 'banned', 'suspended']) {
    const rg = evaluateRgSuppression({
      exclusions: [],
      restrictedMemberships: [{ venue_id: '1828', membership_status: status }],
      venueId: '1828',
    });
    assert.equal(rg.suppressed, true, `${status} membership must suppress alerts`);
    assert.equal(rg.code, 'RG_SUPPRESSED');

    const kept = filterAlertsByRgSuppression(
      [
        { id: 'a-blocked', venue_id: '1828' },
        { id: 'a-other', venue_id: '2000' },
      ],
      rg
    );
    assert.deepEqual(kept.map((a) => a.id), ['a-other']);
  }
});

test('LAW-RC82: GameAlertSubscribeWidget follows #SMARTERDESIGN rules and is mounted on pages/clubs/[slug].js', () => {
  const widgetSrc = readSrc('src/components/clubs/GameAlertSubscribeWidget.jsx');
  const clubPageSrc = readSrc('pages/clubs/[slug].js');

  // API wiring and explicit aria-labels
  assert.ok(widgetSrc.includes('/api/commander-game-alerts'));
  assert.ok(widgetSrc.includes('Alert Me When This Game Runs'));
  assert.ok(widgetSrc.includes('RG_SUPPRESSED'));
  assert.ok(widgetSrc.includes('aria-label="Toggle Game Alert Subscription Panel"'));
  assert.ok(widgetSrc.includes('aria-label="Save Game Alert Subscription"'));
  assert.ok(widgetSrc.includes('aria-label="Remove Game Alert"'));

  // Zero forbidden hex colors (#22D3EE, #F59E0B), zero emojis, zero em/en-dashes
  assert.doesNotMatch(widgetSrc, /#22D3EE|#F59E0B/i);
  assert.doesNotMatch(widgetSrc, /[\u2013\u2014]/);
  assert.doesNotMatch(widgetSrc, /\p{Extended_Pictographic}/u);

  // Mounted cleanly on pages/clubs/[slug].js
  assert.ok(clubPageSrc.includes("import GameAlertSubscribeWidget from '../../src/components/clubs/GameAlertSubscribeWidget'"));
  assert.ok(clubPageSrc.includes('<GameAlertSubscribeWidget'));
});
