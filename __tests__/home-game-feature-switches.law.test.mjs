// Law (2026-12-18): every Home Games feature switch is defined once, exists in
// the database, and has a reader that actually pauses the feature.
//
// Why: Fill My Game, the open seats nearby list, Stream the Room and the urgent
// alert email fallback could only be stopped by a release. A switch that is in
// the table but read nowhere would look like an off switch and pause nothing;
// a key read in code but missing from the table's CHECK list could never be set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { FEATURE_SWITCHES, switchesFromRows } from '../src/lib/home-games/featureSwitches.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const schema = read('supabase/migrations/20261218015901_home_game_feature_switches_schema.sql');
const functions = read('supabase/migrations/20261218020023_home_game_feature_switches.sql');
// Later migrations may widen the CHECK list and seed new rows (round three,
// 2026-12-18: new_groups, joins). The newest CHECK wins; every seed counts.
const later = readdirSync(resolve(root, 'supabase/migrations')).sort()
  .filter((f) => f > '20261218020023' && /home_game/.test(f))
  .map((f) => read('supabase/migrations/' + f));
const allSql = [schema, functions, ...later].join('\n');
const lastCheck = [schema, ...later].map((sql) => /CHECK \(key IN \(([^)]*)\)\)/.exec(sql)?.[1]).filter(Boolean).at(-1)
  || /key IN \(([^)]*)\)/.exec(schema)[1];

test('the code, the CHECK list and the seeded rows name the same switches', () => {
  const keys = Object.keys(FEATURE_SWITCHES).sort();
  const check = lastCheck.match(/'([a-z_]+)'/g).map((k) => k.slice(1, -1)).sort();
  const seeds = [/VALUES\s*([\s\S]*?);/.exec(schema)[1],
    ...later.flatMap((sql) => [...sql.matchAll(/INSERT INTO public\.hg_feature_switches[^;]*?VALUES\s*([\s\S]*?)(?:ON CONFLICT[^;]*)?;/g)].map((m) => m[1]))];
  const seeded = [...new Set(seeds.join(',').match(/'([a-z_]+)'/g).map((k) => k.slice(1, -1)))].sort();
  assert.deepEqual(check, keys);
  assert.deepEqual(seeded, keys);
});

test('every switch has a reader that pauses its feature', () => {
  const readers = {
    fill_my_game: [[functions, "hg_feature_on(''fill_my_game'')"], ['src/components/home-games/GameDesk.jsx', 'switches.fill_my_game&&'],
      ['src/components/home-games/sendAnnouncement.mjs', "pausedMessage('fill_my_game')"]],
    open_seats_nearby: [['src/components/home-games/OpenSeatsNearby.jsx', 'switches.open_seats_nearby ?']],
    stream_the_room: [['pages/api/live/room-camera.js', "featureOn(db, 'stream_the_room')"], ['src/components/home-games/GameDesk.jsx', 'switches.stream_the_room&&']],
    alert_email_fallback: [['src/lib/push/homeGameEmail.mjs', "featureOn(db, 'alert_email_fallback')"]],
    // The database refuses (FEATURE_PAUSED); the screens say which feature.
    new_groups: [[allSql, "hg_feature_on('new_groups')"], ['pages/hub/commander/home-games/create.js', "pausedMessage('new_groups')"]],
    joins: [[allSql, "hg_feature_on('joins')"], ['pages/hub/home-games/[slug].js', "pausedMessage('joins')"]],
    // The database claims nothing and its alert gate refuses; the sweep stops first; the screen says so.
    saved_search_alerts: [[allSql, "hg_feature_on('saved_search_alerts')"],
      ['src/lib/home-games/savedSearchAlerts.mjs', "featureOn(db, 'saved_search_alerts')"],
      ['src/components/home-games/NightDirectory.jsx', "pausedMessage('saved_search_alerts')"]],
  };
  assert.deepEqual(Object.keys(readers).sort(), Object.keys(FEATURE_SWITCHES).sort(), 'a new switch needs a reader here');
  for (const [key, list] of Object.entries(readers)) {
    for (const [source, needle] of list) {
      const text = source.includes('\n') ? source : read(source);
      assert.ok(text.includes(needle), `${key}: ${source.includes('\n') ? 'the functions migration' : source} must contain ${needle}`);
    }
  }
});

test('a camera pause stops new cameras and pairings, never a stop', () => {
  const route = read('pages/api/live/room-camera.js');
  assert.match(route, /if \(\(publish \|\| action === 'pair'\) && !\(await featureOn\(db, 'stream_the_room'\)\)\)/);
});

test('a switch only ever pauses: missing rows and failed reads count as on', () => {
  const all = Object.fromEntries(Object.keys(FEATURE_SWITCHES).map((k) => [k, true]));
  assert.deepEqual(switchesFromRows(null), all);
  assert.deepEqual(switchesFromRows([]), all);
  assert.deepEqual(switchesFromRows([{ key: 'unknown', enabled: false }, { key: 'fill_my_game', enabled: null }]), all);
  assert.equal(switchesFromRows([{ key: 'stream_the_room', enabled: false }]).stream_the_room, false);
});
