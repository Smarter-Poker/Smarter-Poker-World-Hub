/** LAW: an ad for the club lobby shows only once staff approve it (2027-01-01). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a lobby ad is approved on its own, by the staff the database knows', () => {
  const route = read('pages/api/club-arena/house-ads.js');
  assert.match(route, /'lobby_feature'/);
  assert.match(route, /PLATFORM_ADMIN_ROLES\.includes\(profile\?\.role\)/);
  const approve = route.slice(route.indexOf('b.approve === true'), route.indexOf('const patch = { updated_at: new Date().toISOString() };\n            if (b.headline'));
  assert.match(approve, /approved_at/);
  assert.match(approve, /return res\.status\(200\)/);
});
