// Saving, following and declining each failed for weeks without a sign. The hourly funnel
// job now asks public.quiet_features and opens one alert for each feature nobody can use.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FUNNEL_HEALTH_SOURCE, funnelHealthEvents, withQuietFeatures } from '../src/lib/acquisition/funnelHealthAlerts.mjs';

const NOW = Date.parse('2026-12-26T18:00:00Z');
const store = (answer, open = []) => ({
  rpc: async (name) => { assert.equal(name, 'quiet_features'); return answer; },
  from: () => { const q = { select: () => q, eq: () => q, in: () => q, limit: async () => ({ data: open }) }; return q; },
});
const follows = { feature: 'follows', name: 'Follows', recent: 0, usual: '40.0' };

test('a quiet feature opens an alert, and being used again closes it', async () => {
  const quiet = await withQuietFeatures(store({ data: [follows] }), { issues: [{ code: 'other', message: 'x' }] });
  assert.deepEqual(quiet.issues.map((i) => i.code), ['other', 'quiet_follows']);
  assert.match(quiet.issues[1].message, /Nobody has used Follows for two days, where about 40 are usual/);
  const open = [{ id: 'a1', payload: { subject: 'quiet_follows' } }];
  const back = await withQuietFeatures(store({ data: [] }), { issues: [] });
  assert.equal(funnelHealthEvents(back, open, NOW)[0].status, 'resolved');
});

test('not being able to look is its own alert, and closes nothing', async () => {
  const open = [{ id: 'a1', payload: { subject: 'quiet_follows' } }];
  const blind = await withQuietFeatures(store({ data: null, error: { message: 'offline' } }, open), { issues: [] });
  const events = funnelHealthEvents(blind, open, NOW);
  assert.deepEqual(events.map((e) => [e.status, e.payload.subject]), [['firing', 'features_unread']]);
  assert.equal(events[0].source, FUNNEL_HEALTH_SOURCE);
});

test('the hourly job really asks', () => {
  const cron = readFileSync('pages/api/cron/signup-welcome-back.js', 'utf8');
  assert.match(cron, /const health = await withQuietFeatures\(sb, funnel\);\s*return recordFunnelHealth\(sb, withLowChipsHealth\(health, /);
});
