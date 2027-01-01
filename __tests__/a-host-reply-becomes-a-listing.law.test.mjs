// LAW: a game a host sends us in a reply is listed after review, and never holds an address (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOST_SENT, addHostSent, hostSentInput, refreshSource } from '../src/lib/home-games/importServer.mjs';
import { sourceHealth } from '../src/lib/home-games/discoveryCoverage.mjs';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const told = { name: 'Friday Night Poker', city: 'Aurora', state: 'IL', country: 'US', timezone: 'America/Chicago', game: 'No Limit Holdem', stakes: '$40 Buy-In', day: 'Friday', time: '19:00', rate: 'weekly', heard: 'Pat replied by email on January 2', authorized: true };

test('the details become one source and one listing that waits for review', () => {
  const { source, listing } = hostSentInput(told, ACTOR, { now: new Date('2027-01-02T00:00:00Z') });
  assert.ok(source.url.startsWith(HOST_SENT)); assert.equal(source.created_by, ACTOR); assert.match(source.permission, /Pat replied/);
  assert.equal(listing.name, 'Friday Night Poker, Friday 7:00 PM'); assert.equal(listing.status, undefined, 'the database starts it in review');
  assert.equal(listing.frequency, 'weekly'); assert.match(listing.fingerprint, /^[a-f0-9]{64}$/); assert.equal(listing.expires_at, '2027-02-01T00:00:00.000Z');
  assert.equal(hostSentInput(told, ACTOR).listing.fingerprint, listing.fingerprint, 'the same game twice is one game');
});

test('an address, a phone, an email, a link, a rake or a missing yes is refused', () => {
  for (const wrong of [{ name: 'Poker At 12 Oak Street' }, { name: 'Call 630 555 0100' }, { stakes: 'ask pat@x.com' }, { game: 'see www.x.com' }, { name: 'Friday Poker 5% Rake' }, { authorized: false }, { day: 'Someday' }, { time: '7pm' }, { rate: 'daily' }, { heard: 'Pat' }, { city: '12 Oak' }, { name: '' }])
    assert.ok(hostSentInput({ ...told, ...wrong }, ACTOR).error, JSON.stringify(wrong));
});

test('a second copy is refused and a listing that cannot be kept leaves no source', async () => {
  const world = (twin, listingFails) => { const gone = []; return { gone, db: { from: (table) => { let made = null; let drop = false;
    const q = new Proxy({}, { get: (_, key) => key === 'then' ? (done) => { if (drop) gone.push(table); return done(made ? (table === 'pnm_game_imports' && listingFails ? { data: null, error: { message: 'no' } } : { data: { id: 'new' }, error: null }) : { data: twin ? { id: 'old' } : null, error: null }); }
      : (...args) => { if (key === 'insert') made = args[0]; if (key === 'delete') drop = true; return q; } }); return q; } } }; };
  assert.deepEqual(await addHostSent(world(false).db, told, ACTOR), { id: 'new' });
  assert.ok((await addHostSent(world(true).db, told, ACTOR)).error);
  const broken = world(false, true); await assert.rejects(async () => addHostSent(broken.db, told, ACTOR)); assert.deepEqual(broken.gone, ['pnm_game_sources']);
});

test('the collector never visits it and never calls it overdue', async () => {
  await assert.rejects(refreshSource({}, { enabled: true, url: HOST_SENT + 'x' }), /Host Sent/);
  assert.equal(sourceHealth({ enabled: true, url: HOST_SENT + 'x', created_at: '2020-01-01' }).label, 'Sent By The Host');
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('src/lib/home-games/collectorSchedule.mjs'), /\.not\('url', 'like', HOST_SENT \+ '%'\)/);
  assert.match(read('src/components/admin/GameDiscovery.jsx'), /Add A Game A Host Sent Us[\s\S]*The Host Asked Us To List This Game/);
});
