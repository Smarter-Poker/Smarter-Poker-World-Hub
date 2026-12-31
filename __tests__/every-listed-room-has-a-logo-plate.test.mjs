// EVERY LISTED ROOM HAS A LOGO PLATE, OR A RECORDED REASON IT DOES NOT.
//
// 2026-12-01: 170 of the 536 rooms the directory lists showed a monogram.
// 74 PokerAtlas rooms were listed that day, Caesars Palace, MGM Grand, Mohegan
// Sun and other suppressed rooms were relisted, and nothing produced a logo for
// any of them: the plate builder read data/all-venues.json, a September
// export, and only ever drew logos already in our storage. Rooms kept arriving
// through pnm_ migrations and nobody noticed they had no mark.
//
// The directory snapshot (data/poker-venue-directory-snapshot.json) is
// refreshed after every pnm_ migration, so a newly listed room reaches this
// test in the same change that lists it. It must then either have a plate
// (scripts/mirror_venue_logos.py from a reviewed source, then
// scripts/build_venue_logo_plates.py) or an entry in data/venue-logo-gaps.json
// saying why no correct mark exists. A wrong logo is never the fix.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hasVenuePlate, VENUE_PLATE_TONES } from '../src/components/poker-near-me/venuePlates.js';

const ROOT = process.cwd();
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const snapshot = read('data/poker-venue-directory-snapshot.json');
const gaps = read('data/venue-logo-gaps.json').rooms;
const sources = read('data/venue-logo-sources.json');
const NOT_ROOMS = new Set(['series', 'tour', 'home_game']);
const listed = (snapshot.venues || []).filter((v) => !NOT_ROOMS.has(v.venue_type) && !v.is_home_game);

test('the snapshot lists rooms to check', () => {
  assert.ok(listed.length >= 500, `expected the full directory, found ${listed.length} rooms`);
});

test('every listed room has a logo plate or a recorded reason', () => {
  const missing = listed
    .filter((v) => !hasVenuePlate(v.id) && !Object.hasOwn(gaps, String(v.id)))
    .map((v) => `${v.id} ${v.name}`);
  assert.deepEqual(missing, [],
    'these listed rooms show a monogram with no recorded reason. Mirror a reviewed logo '
    + '(data/venue-logo-sources.json, scripts/mirror_venue_logos.py, a pnm_ migration for logo_url, '
    + 'scripts/build_venue_logo_plates.py --only <id>) or record why none exists in data/venue-logo-gaps.json');
});

test('a gap entry is for a listed room that really has no plate, with a reason', () => {
  const ids = new Set(listed.map((v) => String(v.id)));
  const entries = Object.entries(gaps);
  // A fully sourced directory legitimately has no gaps. Require exact parity,
  // including the empty case, so a missing entry cannot pass silently.
  assert.deepEqual(Object.keys(gaps).sort(), listed.filter(v => !hasVenuePlate(v.id)).map(v => String(v.id)).sort());
  for (const [id, why] of entries) {
    assert.ok(ids.has(id), `${id} is not listed any more: remove it from data/venue-logo-gaps.json`);
    assert.ok(!hasVenuePlate(id), `${id} has a plate now: remove it from data/venue-logo-gaps.json`);
    assert.ok(typeof why === 'string' && why.length > 20, `${id} needs a real reason`);
    assert.ok(!why.includes('—'), `${id}: no em dashes in recorded copy`);
  }
});

test('every reviewed venue mark has a verified source and is in use', () => {
  const entries = Object.entries(sources);
  assert.ok(entries.length > 0, 'the source list is read');
  const byId = new Map(listed.map((v) => [String(v.id), v]));
  for (const [id, s] of entries) {
    if (s.kind === 'operator profile') {
      assert.equal(id, '3650');
      assert.equal(byId.get(id)?.address, '52 N Last Chance Gulch St');
      assert.equal(byId.get(id)?.phone, '(406) 442-1890');
      assert.equal(s.operator, 'https://www.facebook.com/rialto.bar.montana');
      assert.equal(s.found_on, 'https://www.nightclubs1.com/US/Helena/798539330224710/Rialto-Bar');
      assert.equal(s.source_url, 'https://graph.facebook.com/798539330224710/picture?type=large');
    } else if (s.kind === 'chamber member listing') {
      assert.equal(id, '3651');
      assert.equal(byId.get(id)?.website, 'https://www.rimrocklodgemontana.com/poker');
      assert.equal(s.found_on, 'https://sanderscochamber.org/memberinfo');
      assert.equal(s.source_url, 'https://images.squarespace-cdn.com/content/v1/69420b85a09699586d04fdaa/9cc640d5-ff78-47d4-b77d-0b5ce1085c7c/ezgif-5e93d3ccadfe7baa.jpg');
    } else if (s.kind === 'club booking page') {
      // The club's website and its CardOpz page link to each other.
      assert.equal(id, '3739');
      assert.equal(byId.get(id)?.website, 'https://lakeeriepokerroom.com/');
      assert.equal(s.found_on, 'https://lakeerie.cardopz.com/');
      assert.equal(s.source_url, 'https://itcsproduction.blob.core.windows.net/lakeerie/cardroom/logo.png');
    } else assert.ok(['official website', 'PokerAtlas listing image'].includes(s.kind), `${id}: unknown source kind ${s.kind}`);
    assert.match(s.source_url, /^https:\/\//, `${id}: source must be an https URL`);
    assert.match(s.reviewed, /^\d{4}-\d{2}-\d{2}$/, `${id}: record the day it was checked by eye`);
    if (s.kind === 'PokerAtlas listing image') {
      assert.match(s.found_on, /^https:\/\/www\.pokeratlas\.com\/poker-room\//, `${id}: PokerAtlas page`);
      assert.match(s.source_url, /^https:\/\/pokeratlas-images-production\.s3\.amazonaws\.com\//, `${id}: PokerAtlas image`);
    }
    assert.ok(!Object.hasOwn(gaps, id), `${id} cannot be both sourced and a gap`);
    const venue = byId.get(id);
    if (venue) {
      assert.ok(hasVenuePlate(id), `${id} ${venue.name} has a reviewed source but no plate`);
      const committed = /^https:\/\/smarter\.poker\/images\/venues\/logos\/([a-z0-9-]+-([0-9a-f]{8})\.png)$/.exec(venue.logo_url || '');
      if (committed) {
        // A reviewed logo may live in this repository instead of the mirror.
        // Its name still carries its content hash, so it cannot be swapped.
        const bytes = fs.readFileSync(path.join(ROOT, 'public/images/venues/logos', committed[1]));
        assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 8), committed[2],
          `${id} ${venue.name}: the committed logo does not match the hash in its name`);
      } else {
        assert.match(String(venue.logo_url || ''), new RegExp(`/venue-logos/${id}-[0-9a-f]{8}\\.png$`),
          `${id} ${venue.name}: logo_url must point at its mirrored, content-hashed copy`);
      }
    }
  }
});

test('plate tones are the four the builder writes', () => {
  const tones = Object.values(VENUE_PLATE_TONES);
  assert.ok(tones.length > 0);
  for (const t of tones) assert.ok(['light', 'dark', 'own', 'art'].includes(t), t);
});

// 2026-12-30: two new Revo rooms were given the artwork mirrored for the Dover
// branch, with the word Dover in it. A mirrored file belongs to one room.
test('a mirrored logo is never borrowed by another room', () => {
  const borrowed = listed.filter((v) => {
    const owner = /\/venue-logos\/(\d+)-[0-9a-f]{8}\.png$/.exec(v.logo_url || '');
    return owner && owner[1] !== String(v.id);
  }).map((v) => `${v.id} ${v.name}: ${v.logo_url}`);
  assert.deepEqual(borrowed, [], 'mirror the room\'s own mark under its own id');
});
