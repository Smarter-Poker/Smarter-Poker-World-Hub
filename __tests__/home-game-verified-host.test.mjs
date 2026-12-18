// Verified Host (2026-12-18): a badge only for a literal true from the
// listing projection, carried by both public APIs, and a phone-verification
// prompt before a public listing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hostVerified, verifyPhoneHref } from '../src/lib/home-games/hostVerification.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('only a literal true verifies', () => {
  assert.equal(hostVerified({ host_verified: true }), true);
  assert.equal(hostVerified({}, { host_verified: true }), true);
  for (const v of [false, 'true', 1, null, undefined]) assert.equal(hostVerified({ host_verified: v }, { host_verified: v }), false);
  assert.match(read('src/components/home-games/VerifiedHostBadge.jsx'), /if \(!hostVerified\(row\)\) return null;/);
});

test('the phone link stays on this site', () => {
  assert.equal(verifyPhoneHref('/hub/commander/home-games/create'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
  assert.equal(verifyPhoneHref('//evil.example'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
  assert.equal(verifyPhoneHref('https://evil.example'), '/hub/verify-phone?next=%2Fhub%2Fcommander%2Fhome-games%2Fcreate');
});

test('both public APIs and every listing surface carry the badge', () => {
  assert.match(read('pages/api/public/home-games/discover.js'), /host_verified: hostVerified\(g, listing\)/);
  assert.match(read('pages/api/public/home-games/[slug].js'), /host_verified: hostVerified\(group, page\.metadata\?\.home_listing\)/);
  assert.match(read('src/components/home-games/NightDirectory.jsx'), /host_verified: g\.host_verified === true/);
  assert.match(read('src/components/home-games/NightDirectory.jsx'), /<VerifiedHostBadge row=\{v\} \/>/);
  assert.match(read('pages/hub/home-games/[slug].js'), /<VerifiedHostBadge row=\{group\} size="large" \/>/);
  assert.doesNotMatch(read('src/components/home-games/VerifiedHostBadge.jsx'), /Not Verified|Unverified/, 'an unverified host is never marked');
});

test('host setup asks for a verified phone before a public listing and routes the refusal there', () => {
  const create = read('pages/hub/commander/home-games/create.js');
  assert.match(create, /formData\.visibility==='public' && <div role="note"[\s\S]*Verify My Phone/);
  assert.match(create, /trustCode === 'HOST_VERIFICATION_REQUIRED'\) setStep\(4\)/);
});
