import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimateDriveMinutes, formatDriveTime } from '../src/lib/poker-near-me/constants.mjs';
import {
  attachPokerClusterPicker,
  buildPokerClusterPickerPopupHtml,
  buildPokerVenuePopupHtml,
  CLUSTER_PICKER_MAX_VENUES,
  CLUSTER_PICKER_MIN_ZOOM,
} from '../src/components/poker-near-me/mapPresentation.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('estimateDriveMinutes and formatDriveTime handle edge cases and realistic tiers', () => {
  assert.equal(estimateDriveMinutes(null), null);
  assert.equal(estimateDriveMinutes(undefined), null);
  assert.equal(estimateDriveMinutes(''), null);
  assert.equal(estimateDriveMinutes(false), null);
  assert.equal(estimateDriveMinutes(NaN), null);
  assert.equal(estimateDriveMinutes(-3), null);
  assert.equal(formatDriveTime(null), '');
  assert.equal(formatDriveTime(-1), '');

  assert.equal(estimateDriveMinutes(0), 2);
  assert.equal(formatDriveTime(0.1), '~2 min');
  assert.ok(estimateDriveMinutes(4) >= 10 && estimateDriveMinutes(4) <= 15);
  assert.ok(estimateDriveMinutes(15) >= 25 && estimateDriveMinutes(15) <= 40);
  assert.match(formatDriveTime(60), /^~1h \d+m$/);
});

test('venue map dossiers include estimated drive time when distance is finite', () => {
  const htmlWithDist = buildPokerVenuePopupHtml({
    id: 3650,
    name: 'Rialto',
    city: 'Helena',
    state: 'MT',
    _distanceMi: 10,
  });
  assert.match(htmlWithDist, /10\.0 mi · ~\d+ min/);

  const htmlWithoutDist = buildPokerVenuePopupHtml({
    id: 3650,
    name: 'Rialto',
    city: 'Helena',
    state: 'MT',
  });
  assert.doesNotMatch(htmlWithoutDist, /~.*min/);
});

test('cluster room picker escapes untrusted text, uses safe fallbacks, and caps entries', () => {
  const venues = Array.from({ length: 8 }, (_, i) => ({
    id: 3650 + i,
    name: i === 0 ? '<img src=x onerror=alert(1)>Rialto' : `Room ${i + 1}`,
    city: 'Helena',
    state: 'MT',
    logo_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3650.png',
    _distanceMi: 1.5 + i,
  }));
  const html = buildPokerClusterPickerPopupHtml(venues);
  assert.doesNotMatch(html, /<img[^>]*\sonerror=/i);
  assert.doesNotMatch(html, /<img src=x/i);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;Rialto/);
  assert.match(html, /data-pnm-fallback="logo"/);
  assert.match(html, /cluster-zoom-trigger/);
  const buttons = html.match(/class="fsp-trigger /g) || [];
  assert.equal(buttons.length, CLUSTER_PICKER_MAX_VENUES);
});

test('attachPokerClusterPicker opens picker on small city clusters and zooms on large or zoomed-out clusters', () => {
  const listeners = {};
  const opened = [];
  let zoomed = 0;
  let currentZoom = CLUSTER_PICKER_MIN_ZOOM;

  const L = {
    popup(opts) {
      const p = { opts };
      p.setLatLng = (ll) => { p.latLng = ll; return p; };
      p.setContent = (html) => { p.html = html; return p; };
      p.openOn = (m) => { opened.push({ p, m }); return p; };
      return p;
    },
  };
  const map = {
    getZoom: () => currentZoom,
    getContainer: () => null,
    closePopup() {},
  };
  const clusterGroup = {
    on(evt, fn) { listeners[evt] = fn; },
    off(evt) { delete listeners[evt]; },
  };
  const detach = attachPokerClusterPicker({ L, map, clusterGroup, variant: 'primary' });

  const makeCluster = (count) => ({
    getLatLng: () => [46.588, -112.04],
    getAllChildMarkers: () => Array.from({ length: count }, (_, i) => ({
      options: { venueData: { id: 3650 + i, name: `Helena Room ${i + 1}`, city: 'Helena', state: 'MT' } },
    })),
    zoomToBounds() { zoomed += 1; },
  });

  // Small cluster at city zoom -> opens picker instead of blind zoom
  listeners.clusterclick({ layer: makeCluster(2) });
  assert.equal(opened.length, 1);
  assert.equal(zoomed, 0);
  assert.match(opened[0].p.html, /2 Nearby Poker Rooms/);

  // Large cluster at city zoom -> zooms to bounds
  listeners.clusterclick({ layer: makeCluster(CLUSTER_PICKER_MAX_VENUES + 1) });
  assert.equal(opened.length, 1);
  assert.equal(zoomed, 1);

  // Small cluster when zoomed out -> zooms to bounds
  currentZoom = CLUSTER_PICKER_MIN_ZOOM - 1;
  listeners.clusterclick({ layer: makeCluster(2) });
  assert.equal(opened.length, 1);
  assert.equal(zoomed, 2);

  detach();
  assert.equal(listeners.clusterclick, undefined);
});

test('VenueMap, VenueMapPanel, and VenueCard wire cluster picker and drive time cleanly', () => {
  for (const file of ['src/components/poker-near-me/VenueMap.jsx', 'src/components/poker-near-me/VenueMapPanel.jsx']) {
    const src = read(file);
    assert.match(src, /attachPokerClusterPicker/);
    assert.match(src, /zoomToBoundsOnClick:\s*false/);
    assert.match(src, /venueData:/);
  }
  const card = read('src/components/poker-near-me/VenueCard.js');
  assert.match(card, /formatDriveTime\(venue\.distance_mi\)/);
});
