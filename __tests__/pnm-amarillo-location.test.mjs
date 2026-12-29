import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function masterRow(name) {
  const lines = readFileSync('data/verified-venues-master.csv', 'utf8').split(/\r?\n/);
  const matches = lines.filter(line => line.startsWith(name + ','));
  assert.equal(matches.length, 1);
  return matches[0];
}

test('Amarillo Social Club keeps its listing and Western Street destination in both directories', () => {
  for (const dir of ['data', 'public/data']) {
    const { venues } = JSON.parse(readFileSync(`${dir}/poker-venue-directory-snapshot.json`, 'utf8'));
    const matches = venues.filter(v => v.id === 2905 || v.slug === 'amarillo-social-club');
    assert.equal(matches.length, 1);
    const [v] = matches;
    assert.equal(v.id, 2905);
    assert.equal(v.slug, 'amarillo-social-club');
    assert.deepEqual([v.address, v.city, v.state, v.zip], ['1375 N Western St', 'Amarillo', 'TX', '79124']);
    assert.equal(v.website, 'https://amarillosocialclub.com/');
    assert.equal(v.has_tournaments, true);
    assert.equal(v.location_quality.mappable, true);
    assert.ok(Math.abs(v.latitude - 35.22921) < 0.0005);
    assert.ok(Math.abs(v.longitude + 101.88454) < 0.0005);
  }
  assert.match(masterRow('Amarillo Social Club'), /^Amarillo Social Club,https:\/\/amarillosocialclub\.com\/,"?1375 N Western St"?,Amarillo,TX,[^,]*,[^,]*,Yes,/m);
});

test('Lincoln keeps one active Bally’s listing, its contact details and gaming floor notice', () => {
  for (const dir of ['data', 'public/data']) {
    const { venues } = JSON.parse(readFileSync(`${dir}/poker-venue-directory-snapshot.json`, 'utf8'));
    const matches = venues.filter(v => [1892, 3427, 3467].includes(v.id) || v.slug === 'ballys-lincoln');
    assert.equal(matches.length, 1);
    const [v] = matches;
    assert.deepEqual([v.id, v.slug, v.pokeratlas_slug], [3467, 'ballys-lincoln', 'lincoln']);
    assert.equal(v.name, "Bally's Lincoln Casino Resort");
    assert.deepEqual([v.address, v.city, v.state, v.zip], ['100 Twin River Road', 'Lincoln', 'RI', '02865']);
    assert.equal(v.website, 'https://casinos.ballys.com/lincoln/');
    assert.equal(v.phone.replace(/\D/g, ''), '8449225597');
    assert.match(v.about, /January 1, 2027/i);
    assert.match(v.about, /all gaming floors are smoke-free/i);
    assert.match(v.about, /enclosed smoking lounge.*level 1 near players club/i);
    assert.match(v.about, /Plume & Proof Cigar Bar remains open/i);
  }
  const row = masterRow("Bally's Lincoln Casino Resort");
  assert.ok(row.startsWith("Bally's Lincoln Casino Resort,https://casinos.ballys.com/lincoln/,100 Twin River Road,Lincoln,RI,(844) 922-5597,"));
  assert.ok(row.includes(',Yes,https://www.pokeratlas.com/poker-room/lincoln,'));
});

test('map searches use the street and ZIP, with a name fallback for missing streets', async () => {
  const { buildVenueAddress } = await import('../src/utils/openNativeMaps.js');
  const venue = { name: 'Amarillo Social Club', address: '1375 N Western St', city: 'Amarillo', state: 'TX', zip: '79124' };
  assert.equal(buildVenueAddress(venue), '1375 N Western St, Amarillo, TX 79124');
  assert.equal(buildVenueAddress({ ...venue, address: null, zip: null }), 'Amarillo Social Club, Amarillo, TX');
  assert.equal(buildVenueAddress({ ...venue, zip: null, zip_code: '79124' }), '1375 N Western St, Amarillo, TX 79124');
});
