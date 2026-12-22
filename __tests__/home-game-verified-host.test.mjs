// Verified Host (2026-12-18): a badge only for a literal true from the
// listing projection, carried by both public APIs, and a phone-verification
// prompt before a public listing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hostVerified, readVerifiedHosts, verifyPhoneHref } from '../src/lib/home-games/hostVerification.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('only a literal true verifies', () => {
  assert.equal(hostVerified({ host_verified: true }), true);
  assert.equal(hostVerified({}, { host_verified: true }), false, 'listing metadata a host can edit never grants a badge');
  for (const v of [false, 'true', 1, null, undefined]) assert.equal(hostVerified({ host_verified: v }), false);
  assert.match(read('src/components/home-games/VerifiedHostBadge.jsx'), /if \(!hostVerified\(row\)\) return null;/);
});

test('the phone link stays on this site', () => {
  assert.equal(verifyPhoneHref('/hub/commander/home-games/create'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
  assert.equal(verifyPhoneHref('//evil.example'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
  assert.equal(verifyPhoneHref('https://evil.example'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
});

test('both public APIs and every listing surface carry the badge', () => {
  // 2026-12-22: discovery's core moved to discoverServer.mjs; the route answers with it.
  assert.match(read('pages/api/public/home-games/discover.js'), /await discoverHomeGames\(getSupabase, req\.query\)/);
  assert.match(read('src/lib/home-games/discoverServer.mjs'), /host_verified: verifiedHosts\.has\(String\(g\.id\)\)/);
  assert.match(read('pages/api/public/home-games/[slug].js'), /host_verified: verifiedHosts\.has\(String\(group\.id\)\)/);
  assert.match(read('src/lib/home-games/savedSearchMatch.mjs'), /host_verified: g\.host_verified === true/);
  assert.match(read('src/components/home-games/NightDirectory.jsx'), /export \{ listingFields, browseGames \};/);
  assert.match(read('src/components/home-games/NightDirectory.jsx'), /<VerifiedHostBadge row=\{v\} \/>/);
  assert.match(read('pages/hub/home-games/[slug].js'), /<VerifiedHostBadge row=\{group\} size="large" \/>/);
  assert.doesNotMatch(read('src/components/home-games/VerifiedHostBadge.jsx'), /Not Verified|Unverified/, 'an unverified host is never marked');
});

test('host setup asks for a verified phone before a public listing and routes the refusal there', () => {
  const create = read('pages/hub/commander/home-games/create.js');
  assert.match(create, /formData\.visibility==='public' && <div role="note"[\s\S]*Verify My Phone/);
  assert.match(create, /trustCode === 'HOST_VERIFICATION_REQUIRED'\) setStep\(4\)/);
});

// REGRESSION (2026-12-18): the APIs read group.host_verified, a field nothing
// ever selected, so no host could have shown a badge.
test('the APIs ask the database who is verified', async () => {
  for (const p of ['src/lib/home-games/discoverServer.mjs', 'pages/api/public/home-games/[slug].js']) assert.match(read(p), /await readVerifiedHosts\(supabase, /);
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, args.p_groups.length]); return { data: Object.fromEntries(args.p_groups.map((id) => [id, id === 'g7'])), error: null }; } };
  const ids = Array.from({ length: 250 }, (_, i) => 'g' + i);
  assert.deepEqual([...await readVerifiedHosts(db, [...ids, 'g7', null])], ['g7']);
  assert.deepEqual(calls, [['hg_hosts_verified', 200], ['hg_hosts_verified', 50]], 'the database answers at most 200 groups at once');
  assert.equal((await readVerifiedHosts({ rpc: async () => ({ data: null, error: { message: 'down' } }) }, ['g7'])).size, 0, 'a failed read shows no badge');
  assert.equal((await readVerifiedHosts({ rpc: async () => { throw new Error('network'); } }, ['g7'])).size, 0, 'a thrown read never takes the listing down with it');
  assert.equal((await readVerifiedHosts(db, [])).size, 0);
});
