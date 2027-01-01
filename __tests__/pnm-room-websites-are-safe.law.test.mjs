import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Sites players were sent to from a room page on 2026-12-30 that were not the
// room's: broken into, for sale, or somebody else's business.
// fortunepokerlacey.com was gone that day and is back: fortunegamingnw.com/lacey, the
// casino's own page, links to it (read 2027-01-01).
const NEVER = ['deepstackpokercardroom.com', 'gardengatetyrone.com', 'paramountsocial.com', 'hugedomains.com',
  'harkins.com', 'dictionary.cambridge.org', 'cardgames.io', 'river.com'];

test('no listed room links players to a site that is not its own', () => {
  const { venues } = JSON.parse(readFileSync(new URL('../data/poker-venue-directory-snapshot.json', import.meta.url), 'utf8'));
  assert.ok(venues.length > 400);
  const wrong = venues.filter((v) => {
    try {
      const host = new URL(v.website).hostname.toLowerCase().replace(/^www\./, '');
      return NEVER.includes(host);
    } catch { return false; }
  });
  assert.deepEqual(wrong.map((v) => `${v.id} ${v.name} ${v.website}`), []);
});
