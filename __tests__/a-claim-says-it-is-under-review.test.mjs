// A claimant is told the truth about a claim that waits. On 2027-01-02 a claim sent at 10:10 AM was
// under review, the venue page called it "under_review", and the claim page forgot it: it offered the
// empty form again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { venueClaimHoldsTheForm, venueClaimWords } from '../src/lib/poker-near-me/venueClaimWords.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a waiting claim says it is under review, not approved, and what settles it', () => {
  for (const status of ['pending', 'under_review']) {
    const { title, detail } = venueClaimWords({ status });
    assert.equal(title, 'Your Claim Is Under Review');
    assert.match(detail, /Nothing Is Approved Yet/);
    assert.match(detail, /The Venue's Own Listed Email Or Phone/);
    assert.equal(venueClaimHoldsTheForm({ status }), true);
  }
});

test('a decided claim says how it was decided, and only a refused or ended one can be sent again', () => {
  assert.match(venueClaimWords({ status: 'approved' }).title, /Was Approved/);
  assert.match(venueClaimWords({ status: 'rejected' }).title, /Was Not Approved/);
  assert.match(venueClaimWords({ status: 'revoked' }).title, /No Longer Active/);
  assert.equal(venueClaimWords(null), null);
  assert.deepEqual(['approved', 'rejected', 'revoked', undefined].map((status) => venueClaimHoldsTheForm({ status })), [true, false, false, false]);
});

test('both screens read the claim and use these words, never the stored status', () => {
  for (const path of ['pages/hub/poker-near-me/claim-venue.js', 'src/components/poker-near-me/VenueContributions.jsx']) {
    const source = read(path);
    assert.match(source, /venueClaimWords\(ownClaim\)\?\.title/, path);
    assert.match(source, /venueClaimHoldsTheForm\(ownClaim\)/, path);
    assert.doesNotMatch(source, /\{\s*(?:String\()?(?:ownClaim|claimReceipt)\.status/, path);
  }
  const page = read('pages/hub/poker-near-me/claim-venue.js');
  assert.match(page, /\/api\/poker\/venue-contributions\?venue_id=/);
  assert.match(page, /json\.access\?\.claim/);
});
