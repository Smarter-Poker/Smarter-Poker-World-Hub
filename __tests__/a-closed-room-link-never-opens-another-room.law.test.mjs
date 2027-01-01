import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findRetiredRoom } from '../src/lib/poker-near-me/retiredRoom.mjs';

const ROWS = [
  { id: 2263, slug: 'legends-poker-room', is_suppressed: true, canonical_venue_id: null },
  { id: 2802, slug: 'chicago-charitable-games', is_suppressed: true, canonical_venue_id: 3479 },
  { id: 3479, slug: 'ccg-poker', is_suppressed: false, canonical_venue_id: null },
];
const db = (error = null) => ({ from: () => {
  let rows = ROWS;
  const q = {
    select: () => q,
    in: (k, v) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
    eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; },
    limit: async (n) => ({ data: error ? null : rows.slice(0, n), error }),
  };
  return q;
} });

test('a closed room is reported gone, a merged room names the one kept, others are not ours to answer', async () => {
  assert.deepEqual(await findRetiredRoom(db(), ['legends-poker-room']), { id: 2263, keptAs: null });
  assert.deepEqual(await findRetiredRoom(db(), ['chicago-charitable-games']), { id: 2802, keptAs: 3479 });
  assert.equal(await findRetiredRoom(db(), ['ccg-poker']), null, 'a listed room is not retired');
  assert.equal(await findRetiredRoom(db(), ['never-existed']), null);
  assert.equal(await findRetiredRoom(db({ message: 'down' }), ['legends-poker-room']), null, 'an outage is not a closure');
});

test('the lookup answers before any name guessing, and the page shows the room as gone', () => {
  const api = readFileSync('pages/api/poker/venues.js', 'utf8');
  const asked = api.indexOf('await findRetiredRoom(sb, cleanSlugTokens)');
  assert.ok(asked > 0 && asked < api.indexOf('// Pass 3: Significant word overlap'));
  assert.match(api, /status\(410\)\.json\(\{ success: false, error: \{ code: 'GONE'/);
  const page = readFileSync('pages/hub/venues/[id].js', 'utf8');
  assert.match(page, /apiRes\.status === 410\) return \{ venue: null, notFound: false, gone: true \}/);
  assert.match(page, /viaApi\.gone\) confirmedGone = true/);
});
