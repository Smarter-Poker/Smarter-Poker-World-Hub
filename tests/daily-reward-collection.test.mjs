import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const material = new URL('../public/rewards/daily-v2/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', material), 'utf8'));
const byId = new Map(catalog.index.map(entry => [entry.id, entry]));

test('each reward references a shipped WebP, and each named reward resolves once', () => {
  assert.equal(byId.size, catalog.index.length);
  for (const entry of byId.values()) {
    assert.match(entry.art, /^[a-z0-9]+$/);
    const image = readFileSync(new URL(entry.art + '.webp', material));
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
  }
});

test('every launch day, milestone, and later anniversary resolves to a real collection item', () => {
  assert.equal(catalog.arena.length, 28);
  for (let day = 1; day <= 28; day += 1) {
    assert.ok(byId.has('stamp-' + day));
    const options = catalog.arena[day-1].ids;
    assert.ok(options.length > 0);
    for (const id of options) assert.ok(byId.has('arena-' + id));
    for (const [, art] of catalog.cosmetics[day] || []) assert.ok(byId.has('cosmetic-' + art));
    const badge = catalog.badges[day];
    if (badge) assert.ok(byId.has('mission-' + badge[1]));
  }
  assert.ok(byId.has('mission-seal'));
  for (const track of ['hub','arena','missions']) {
    for (const milestone of [30,60,100,365,730]) assert.ok(byId.has(track + '-record-' + milestone));
  }
});
