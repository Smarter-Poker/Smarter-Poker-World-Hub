/**
 * Google is told a date, a town or a price only when somebody stated it (2027-01-02).
 *
 * Found next door to the charity headlines: a league with no season start was an event on a fixed
 * January day, a tournament with no buy-in on file was a free one, a missing start hour was noon,
 * and our own daily freerolls had "ended" on December 31, 2026.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLeagueDetailJsonLd } from '../src/lib/commanderLeagueDisplay.js';
import * as hubSchema from '../src/lib/seo/hubPageSchema.js';
import { buildClubMicrositeJsonLd, normalizeLiveSnapshotPayload } from '../src/lib/commander/publicClubMicrositeHelpers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const nodesOf = (value, out = []) => {
  if (Array.isArray(value)) value.forEach((v) => nodesOf(v, out));
  else if (value && typeof value === 'object') { out.push(value); Object.values(value).forEach((v) => nodesOf(v, out)); }
  return out;
};
const events = (value) => nodesOf(value).filter((n) => /Event/.test(JSON.stringify(n['@type'] || '')));

test('a league is an event only with a season somebody dated', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  const league = { name: 'Tuesday League' };
  const dayless = [{ name: 'Week 1' }, { name: 'Week 2', date: '2027-02-02' }];
  assert.equal(events(buildLeagueDetailJsonLd({ id, league, events: dayless })).length, 0);
  const dated = buildLeagueDetailJsonLd({ id, league: { ...league, season_start: '2027-01-26' }, events: dayless });
  assert.equal(dated[0].startDate, '2027-01-26');
  assert.deepEqual(dated[0].subEvent.map((e) => e.startDate), ['2027-02-02']);
});

test('no buy-in on file is not a free tournament', () => {
  const night = { name: 'Nightly', scheduled_start: '2027-01-15T19:00:00-06:00' };
  const offer = (t) => events(buildClubMicrositeJsonLd({ id: 7, name: 'A Room' }, { tournaments: [{ ...night, ...t }] }))[0].offers;
  const normalized = (t) => buildClubMicrositeJsonLd({ id: 7, name: 'A Room' }, normalizeLiveSnapshotPayload({ tournaments: [{ ...night, ...t }] }));
  assert.equal(events(normalized({}))[0].offers, undefined, 'the empty buy-in survives the snapshot');
  assert.equal(events(normalized({ buy_in: 40 }))[0].offers.price, 40);
  assert.equal(offer({}), undefined);
  assert.equal(offer({ buyin_amount: 0 }).price, 0);
  assert.equal(offer({ buyin_amount: 50, buyin_fee: 10 }).price, 60);
  const city = read('pages/daily-tournaments/[state]/[city].js');
  assert.match(city, /buyInStated: t\.buy_in != null/);
  assert.match(city, /\.\.\.\(t\.buyInStated\s*\? \{ offers: \{ '@type': 'Offer', price: t\.buyIn,/, 'a freeroll keeps its stated 0');
});

test('the daily freerolls never read as over', () => {
  const year = String(new Date().getFullYear());
  const build = Object.values(hubSchema).find((fn) => typeof fn === 'function' && /dailySubEvents/.test(String(fn)));
  const found = events(build({ path: '/freerolls' })).filter((e) => e.endDate);
  assert.equal(found.length >= 6, true);
  for (const event of found) assert.equal(event.endDate.slice(0, 4) >= year, true, `${event.name}: ${event.endDate}`);
});

test('no page fills an empty date with one of its own', () => {
  const league = read('pages/league/[code].js');
  assert.match(league, /\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(initialStartDate\) && place && \{/);
  assert.doesNotMatch(league, /: '20\d\d-\d\d-\d\d'|championship_date \|\| clockRow\.updated_at/);
  assert.doesNotMatch(read('pages/hub/venues/[id].js'), /\$\{dateStr\}T12:00:00/);
  assert.doesNotMatch(read('src/components/commander/CommanderDiscoverySeoHead.jsx'), /\|\| rec\.created_at/);
  assert.doesNotMatch(read('pages/poker-series/2027/[slug].js'), /startDate: '2027-01-01'/);
});
