// A Home Games push expires with the thing it is about (2026-12-22).
//
// Both push services hold a push for 24 hours unless told otherwise, and only
// seat offers were. A phone that was off all evening woke to "The Room Is
// Streaming" for a camera long off and "Game In 2 Hours" for a game already
// played. The dispatcher's own resolver is run here, cut from its source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const dispatcher = read('pages/api/cron/push-dispatch.js');
const block = dispatcher.match(/const EVENT_TTL_SECONDS = \{[\s\S]*?\n\};\s*\n\s*function resolveEventTtlSeconds[\s\S]*?\n\}/)[0];
const ttl = new Function(`${block}; return resolveEventTtlSeconds;`)();
const HOUR = 3600;

test('live and same-evening alerts expire; plans keep the full day', () => {
  assert.equal(ttl({ event: 'home_game_live', homeIntent: 'stream' }), HOUR / 2);
  assert.equal(ttl({ event: 'home_game_reminder', homeIntent: '2h' }), 2 * HOUR);
  assert.equal(ttl({ event: 'home_game_reminder', homeIntent: 'reconfirm' }), 2 * HOUR);
  assert.equal(ttl({ event: 'home_game_reminder', homeIntent: 'started' }), 3 * HOUR);
  for (const homeIntent of ['24h', 'changed', 'location', 'confirmed', 'deadline', 'friend', 'ended', undefined])
    assert.equal(ttl({ event: 'home_game_reminder', homeIntent }), undefined, `${homeIntent} keeps the default`);
  for (const event of ['home_game_new', 'home_game_cancelled', 'home_group_announcement']) assert.equal(ttl({ event }), undefined);
  // A seat offer's own deadline still wins.
  const left = ttl({ event: 'home_game_reminder', homeIntent: 'reconfirm', homeDeadline: Date.now() + 600000 });
  assert.ok(left > 590 && left <= 600);
});

test('the intent is the one the database sends, set before the push is timed', () => {
  assert.match(dispatcher, /row\.homeIntent = allowed\.intent;/);
  assert.ok(dispatcher.indexOf('row.homeIntent = allowed.intent;') < dispatcher.indexOf('const ttl = resolveEventTtlSeconds(row);'));
  assert.match(dispatcher, /typeof ttl === 'number' \? \{ ttl \} : undefined/);
  const sql = read('supabase/migrations/20261217031000_home_game_match_actions.sql');
  assert.match(sql, /coalesce\(current_\.data->>'purpose',current_\.data->>'alert_kind'\)/);
  const events = read('supabase/migrations/20261217000600_home_game_command_mode.sql');
  assert.match(events, /hg_deliver_alert\(g,e,'started','attending'/);
  assert.match(read('supabase/migrations/20261216213000_home_game_alerts.sql'), /\('24h',interval '24 hours'\),\('2h',interval '2 hours'\)/);
  assert.match(read('supabase/migrations/20261221123546_home_game_alert_room_clock.sql'), /jsonb_build_object\('purpose','reconfirm'\)/);
});
