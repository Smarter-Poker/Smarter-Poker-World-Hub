import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPokerVenueIcon, buildPokerVenuePopupHtml } from '../src/components/poker-near-me/mapPresentation.js';
import { getVenueLogoUrl } from '../src/components/poker-near-me/pnm-utils.js';
import { venuePlateUrl } from '../src/components/poker-near-me/venuePlates.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261229053342_pnm_verified_room_logos.sql');
const sources = JSON.parse(read('data/venue-logo-sources.json'));
const { venues } = JSON.parse(read('data/poker-venue-directory-snapshot.json'));

test('reviewed room logos require the original public listing and cannot overwrite an existing mark', () => {
  const updates = [...sql.matchAll(/UPDATE public\.poker_venues\s+SET ([\s\S]*?)\s+WHERE ([\s\S]*?);/gi)];
  assert.equal(updates.length, 2);
  for (const [, set, where] of updates) {
    assert.match(set, /logo_url = /);
    assert.doesNotMatch(set, /\b(?:latitude|longitude|lat|lng|slug|data_quality|is_active|is_suppressed)\s*=/);
    assert.match(where, /id = (?:2286|3666) AND slug = /);
    assert.match(where, /venue_type = '(?:poker_club|casino)'/);
    assert.match(where, /logo_url IS NULL/);
    assert.match(where, /is_active AND NOT is_suppressed AND NOT is_sandbox AND NOT is_claimed/);
    assert.match(where, /canonical_venue_id IS NULL AND retired_at IS NULL/);
    assert.match(where, /data_quality = 'scraped_verified'/);
  }
  assert.ok(sql.includes(sources['2286'].source_url));
  assert.ok(sql.includes(sources['3666'].found_on));
  assert.match(sql, /RAISE EXCEPTION/);
});

test('the directory, card and both map sizes use the reviewed Ace 1 and Atlantic City marks', () => {
  const leaflet = { divIcon: options => options };
  for (const [id, slug, feed, hash] of [
    [2286, 'corpus-christi-poker', 'ace-1-social-club-corpus-christi', '351d5a96'],
    [3666, 'tropicana-casino-atlantic-city', 'tropicana-atlantic-city', '9c74a2c1'],
  ]) {
    const room = venues.find(v => v.id === id);
    assert.equal(room?.slug, slug);
    assert.equal(room.name, sources[id].name);
    assert.equal(room.pokeratlas_slug, feed);
    assert.equal(venues.filter(v => v.pokeratlas_slug === feed).length, 1);
    assert.equal(venuePlateUrl(id), '/images/venues/plates/' + id + '.webp');
    const mirror = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/' + id + '-' + hash + '.png';
    assert.equal(room.logo_url, mirror);
    assert.equal(getVenueLogoUrl(room), mirror);
    assert.equal(getVenueLogoUrl({ ...room, logo_url: null }), null);
    assert.ok(sql.includes(mirror));
    for (const variant of ['compact', 'full']) {
      const pin = createPokerVenueIcon(leaflet, room, { variant });
      const popup = buildPokerVenuePopupHtml(room, { variant });
      for (const html of [pin.html, popup]) {
        assert.ok(html.includes('src="' + mirror + '"'));
        assert.ok(!html.includes(sources[id].source_url));
      }
    }
  }
});

test('source corrections preserve place identity, require exclusive ownership and cannot manufacture freshness', () => {
  const routes = read('supabase/migrations/20261229053925_pnm_confirmed_source_routes.sql');
  const mappings = [...routes.matchAll(/\((\d+), '([A-Z]{2})', '([^']+)', '([^']+)', '([^']+)'\)/g)];
  assert.equal(mappings.length, 8);
  assert.equal(new Set(mappings.map(row => row[5])).size, 8);
  for (const [, id, state, address, previous, destination] of mappings) {
    assert.notEqual(previous, destination);
    assert.ok(!['2803', '3479', '3480'].includes(id), 'rotating hosts need independent address evidence');
    const room = venues.find(v => String(v.id) === id);
    // The historical mapping remains attributable to its original address
    // after the room closes. Neither slug may move to another venue.
    if (id === '3122' || id === '3452') {
      const retirement = read('supabase/migrations/20261229211830_pnm_reviewed_inactive_rooms.sql');
      const proof = retirement.split('\n').find(line => line.startsWith('  (' + id + ','));
      assert.ok(proof?.includes("'" + state + "', '" + address + "'"), 'closure must match original location');
      assert.ok(proof.includes('Poker room closed') || proof.includes('Classic poker room closed'));
      assert.equal(room, undefined);
      assert.ok(!venues.some(v => [previous, destination].includes(v.pokeratlas_slug)));
      continue;
    }
    assert.ok(room, 'missing current venue for original mapping ' + id);
    assert.equal(room.state, state);
    assert.equal(room.address, address);
    assert.equal(room.pokeratlas_slug, destination);
  }
  assert.match(routes, /slug = r.destination AND venue_id <> r.id/);
  assert.match(routes, /v.state = r.state AND v.address = r.address/);
  assert.match(routes, /pokeratlas_slug = r.previous/);
  assert.doesNotMatch(routes, /(?:last_verified_at|last_scraped(?:_at)?|scrape_status|latitude|longitude)\s*=/i);
  assert.ok(!venues.some(v => v.id === 2430));
  const club = venues.find(v => v.id === 2930);
  assert.equal(club.hours, 'Sun-Mon Closed, Tue-Sat 12pm-2am');
  assert.equal(club.hours_weekday, null);
  assert.equal(club.hours_weekend, null);
});

test('Rimrock uses the reviewed host mark for its plate, pin and popup', () => {
  const room = venues.find(v => v.id === 3651);
  const mirror = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3651-c596b5b5.png';
  assert.equal(room.name, sources[3651].name);
  assert.equal(room.address, '6 Rimrock Lane');
  assert.equal(sources[3651].found_on, 'https://sanderscochamber.org/memberinfo');
  assert.equal(venuePlateUrl(3651), '/images/venues/plates/3651.webp');
  assert.equal(getVenueLogoUrl(room), mirror);
  const listing = read('supabase/migrations/20261229130000_pnm_reviewed_directory_hours.sql');
  assert.ok(listing.includes(mirror));
  assert.match(listing, /logo_url is null/);
  assert.doesNotMatch(listing, /(?:last_verified_at|last_scraped(?:_at)?|scrape_status)\s*=/i);
  for (const variant of ['compact', 'full']) {
    const pin = createPokerVenueIcon({divIcon: options => options}, room, {variant});
    assert.ok(pin.html.includes(mirror));
    assert.ok(buildPokerVenuePopupHtml(room, {variant}).includes(mirror));
  }
});
