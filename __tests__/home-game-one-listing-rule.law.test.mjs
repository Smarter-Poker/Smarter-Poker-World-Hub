// LAW (2026-12-30): one rule says whether a home game is on public pages.
//
// Why it broke: nine files and eleven database functions each worked it out
// from dates, at 45 days. They disagreed (some ignored the host's override),
// and all of them hid a listing whether or not the host had been asked. A
// listing is now hidden only by fn_home_group_stale_sweep, which stamps
// inactivity_hidden_sent_at, and every read asks isGroupPubliclyVisible or
// filters on that column. The database half is pinned in
// home-game-host-loop-postgres.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { isGroupPubliclyVisible } from '../src/lib/home-games/locationUtils.js';
import { homeGamePagePublicFlags } from '../src/lib/home-games/socialPrivacyServer.mjs';

const at = (f) => new URL('../' + f, import.meta.url);
const walk = (p) => (statSync(at(p)).isDirectory() ? readdirSync(at(p)).flatMap((n) => walk(p + '/' + n)) : [p]);
const files = ['pages', 'src', 'lib'].flatMap(walk).filter((f) => /\.(?:m?jsx?|tsx?)$/.test(f)).map((f) => [f, readFileSync(at(f), 'utf8')]);

test('active, public and not hidden; a read that forgot the column shows nothing', () => {
  const group = { id: 'g', is_active: true, is_private: false, inactivity_hidden_sent_at: null };
  assert.equal(isGroupPubliclyVisible(group), true);
  assert.equal(isGroupPubliclyVisible({ ...group, created_at: '2020-01-01', last_activity_at: '2020-01-01' }), true, 'quiet is not hidden');
  for (const over of [{ is_active: false }, { is_private: true }, { inactivity_hidden_sent_at: '2026-12-01' }, { inactivity_hidden_sent_at: undefined }, { id: null }])
    assert.equal(isGroupPubliclyVisible({ ...group, ...over }), false, JSON.stringify(over));
});

test('no page works it out from dates', () => {
  // The growth engine reads last_activity_at to pick whom to write to; it lists nobody.
  const own = files.filter(([, source]) => /visibility_override_until|HOME_GROUP_INACTIVITY|HG_INACTIVITY|last_activity_at\.gte/.test(source)).map(([f]) => f);
  assert.deepEqual(own, []);
});

test('every read of public groups leaves the hidden ones out', () => {
  const readers = files.filter(([, source]) => source.includes('commander_home_groups') && (/\.eq\('(?:group\.)?is_private', false\)/.test(source) || /isGroupPubliclyVisible\(/.test(source)));
  assert.ok(readers.length >= 14, `found ${readers.length}`);
  assert.deepEqual(readers.filter(([, source]) => !source.includes('inactivity_hidden_sent_at')).map(([f]) => f), []);
  // A file that does not ask the rule about each row carries the filter in its query.
  for (const [file, source] of files.filter(([, text]) => !/isGroupPubliclyVisible\(/.test(text))) for (const m of source.matchAll(/from\('commander_home_groups'\)[\s\S]{0,1600}?\.eq\('is_private', false\)([\s\S]{0,120})/g)) {
    assert.match(m[1], /^\s*\.is\('inactivity_hidden_sent_at', null\)/, file);
  }
});

test('posts of a hidden group leave the public feed with it', async () => {
  const page = { id: 'p', page_type: 'home_game', linked_entity_type: 'home_group', linked_entity_id: 'g', is_public: true };
  const flag = async (hidden) => (await homeGamePagePublicFlags([page], async () => [{ id: 'g', is_active: true, is_private: false, inactivity_hidden_sent_at: hidden }])).get('p');
  assert.deepEqual([await flag(null), await flag('2026-12-01')], [true, false]);
});
