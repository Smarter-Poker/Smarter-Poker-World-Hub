// Game-night safety (2026-12-18): what a player shares never carries an
// address, the report goes through hg_safety_alert with a known kind, and the
// panel shows only around game time.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SAFETY_KINDS, generalArea, isGameNight, reportSafetyProblem, shareMessage, shareWithSomeoneITrust } from '../src/lib/home-games/safety.mjs';

test('the shared message carries the time and a city, never an address', () => {
  const m = shareMessage({ title: 'Friday Game', starts: '2026-12-19T02:00:00Z', area: 'Chicago, IL' });
  assert.match(m.text, /Friday Game/);
  assert.match(m.text, /Near Chicago, IL/);
  assert.equal(generalArea('1234 N Clark St, Chicago'), '', 'anything with a number is dropped');
  assert.doesNotMatch(shareMessage({ title: 'x', starts: '2026-12-19T02:00:00Z', area: '55 Main St' }).text, /Main/);
  assert.match(shareMessage({ title: 'x', starts: '2026-12-19T02:00:00Z', area: 'Austin, TX', locale: 'es-US' }).text, /Cerca De Austin/);
});

test('the panel shows from twelve hours before to twelve hours after the start', () => {
  const at = Date.parse('2026-12-19T02:00:00Z');
  assert.equal(isGameNight('2026-12-19T02:00:00Z', at - 13 * 3600e3), false);
  assert.equal(isGameNight('2026-12-19T02:00:00Z', at - 11 * 3600e3), true);
  assert.equal(isGameNight('2026-12-19T02:00:00Z', at + 13 * 3600e3), false);
  assert.equal(isGameNight('not a date'), false);
});

test('a report names a known kind and goes to hg_safety_alert', async () => {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, args]); return { data: { id: 'alert-id' }, error: null }; } };
  await reportSafetyProblem(db, { game: 'g', kind: 'unsafe', note: '  loud  ' });
  assert.deepEqual(calls, [['hg_safety_alert', { p_game: 'g', p_kind: 'unsafe', p_note: 'loud' }]]);
  await assert.rejects(reportSafetyProblem(db, { game: 'g', kind: 'bogus' }), /Choose What Is Wrong/);
  assert.deepEqual(Object.keys(SAFETY_KINDS), ['unsafe', 'emergency', 'other']);
});

test('sharing uses the share sheet, falls back to copying, and a cancel is not an error', async () => {
  let shared; let copied;
  assert.equal(await shareWithSomeoneITrust({ title: 'x' }, { share: async (m) => { shared = m; } }), 'shared');
  assert.ok(shared.text);
  assert.equal(await shareWithSomeoneITrust({ title: 'x' }, { clipboard: { writeText: async (t) => { copied = t; } } }), 'copied');
  assert.ok(copied);
  assert.equal(await shareWithSomeoneITrust({ title: 'x' }, { share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }), 'cancelled');
});

test('the lineup shows safety to coming players only, not to the host', () => {
  const lineup = readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
  assert.match(lineup, /\{!host && \(own \|\| game\.response==='yes'\) && <GameNightSafety game=\{game\} area=\{area\}/);
  const panel = readFileSync(new URL('../src/components/home-games/GameNightSafety.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /address/i, 'the panel never reads or shares an address');
  assert.match(panel, /Call 911 First/);
});

test('a free-text title or area cannot reintroduce common directions in a safety share', async () => {
  for (const title of ['1234 Lake Road', 'https://maps.app.goo.gl/abc', '41.71234,-87.71234', 'Unit 4', '１２３ Main St']) {
    const {text}=shareMessage({title,area:'https://maps.apple.com'});
    assert.match(text,/A Home Poker Game/);
    assert.doesNotMatch(text,/maps|Lake Road|41\.71|Main St|Unit/);
  }
  await assert.rejects(shareWithSomeoneITrust({},{}),/Unavailable/);
  for(const data of [null,{}, {id:false},{id:' '}]) {
    await assert.rejects(reportSafetyProblem({rpc:async()=>({data})},{game:'g',kind:'unsafe'}),/Unconfirmed/);
  }
});
