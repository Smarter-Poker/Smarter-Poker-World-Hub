import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Amarillo Social Club keeps its listing and Western Street destination in both directories', () => {
  for (const dir of ['data', 'public/data']) {
    const { venues } = JSON.parse(readFileSync(`${dir}/poker-venue-directory-snapshot.json`, 'utf8'));
    const matches = venues.filter(v => v.id === 2905 || v.slug === 'amarillo-social-club');
    assert.equal(matches.length, 1);
    const [v] = matches;
    assert.equal(v.id, 2905);
    assert.equal(v.slug, 'amarillo-social-club');
    assert.deepEqual([v.address, v.city, v.state, v.zip], ['1375 N Western St', 'Amarillo', 'TX', '79124']);
    assert.equal(v.location_quality.mappable, true);
    assert.ok(Math.abs(v.latitude - 35.22921) < 0.0005);
    assert.ok(Math.abs(v.longitude + 101.88454) < 0.0005);
  }
  const master = readFileSync('data/verified-venues-master.csv', 'utf8');
  assert.match(master, /^Amarillo Social Club,-,"?1375 N Western St"?,Amarillo,TX,/m);
});

test('map searches use the street and ZIP, with a name fallback for missing streets', async () => {
  const { buildVenueAddress } = await import('../src/utils/openNativeMaps.js');
  const venue = { name: 'Amarillo Social Club', address: '1375 N Western St', city: 'Amarillo', state: 'TX', zip: '79124' };
  assert.equal(buildVenueAddress(venue), '1375 N Western St, Amarillo, TX 79124');
  assert.equal(buildVenueAddress({ ...venue, address: null, zip: null }), 'Amarillo Social Club, Amarillo, TX');
  assert.equal(buildVenueAddress({ ...venue, zip: null, zip_code: '79124' }), '1375 N Western St, Amarillo, TX 79124');
});
