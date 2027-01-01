/**
 * Dan, 2026-12-31: "when a map is clicked, it should open to full screen, not stay
 * tiny". Every Poker Near Me map uses one frame, so the rule lives there. The small
 * map also stops swallowing the finger that is scrolling the page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const frame = read('src/components/poker-near-me/MapSurfaceFrame.jsx');
const runtime = read('src/lib/poker-near-me/mapRuntime.js');
const pick = (source, name) => {
  const start = source.indexOf(`export function ${name}(`);
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}\n', start) + 2).replace('export ', '');
};
const run = (code, name, scope = {}) => vm.runInNewContext(`${code};${name}`, scope);

test('a tap on the map or a room opens it, a tap on a control does not', () => {
  const isMapTap = run(pick(frame, 'isMapTap'), 'isMapTap');
  const inside = (...names) => ({ closest: (list) => (list.split(',').some((one) => names.includes(one.trim())) ? {} : null) });
  assert.equal(isMapTap(inside('.pnm-leaflet-map')), true);
  assert.equal(isMapTap(inside('.pnm-leaflet-map', '.leaflet-marker-icon', '[role="button"]')), true);
  assert.equal(isMapTap(inside('.pnm-leaflet-map', '.leaflet-control', 'a')), false);
  assert.equal(isMapTap(inside('.pnm-leaflet-map', '.leaflet-popup')), false);
  assert.equal(isMapTap(inside('button')), false);
});

test('every map opens on a tap unless a tap places a pin', () => {
  assert.match(frame, /tapOpens = allowFullscreen/);
  assert.match(frame, /onClickCapture=\{openFromTap\}/);
  assert.match(frame, /Math\.hypot\([^)]*\) > 10\) return/, 'the end of a drag is not a tap');
  assert.match(read('src/components/maps/LeafletLocationPicker.jsx'), /tapOpens=\{false\}/);
  for (const file of ['src/components/poker-near-me/VenueMap.jsx', 'src/components/poker-near-me/VenueMapPanel.jsx',
    'src/components/poker-near-me/RoadTripPlanner.jsx', 'pages/hub/venues/[id].js']) {
    assert.doesNotMatch(read(file), /tapOpens/, file);
  }
});

test('on a touch screen the small map lets the page scroll and the full map pans', () => {
  let state = 'false'; let observe; const calls = [];
  const window = { matchMedia: () => ({ matches: true }), MutationObserver: class { constructor(run) { observe = run; } observe() {} disconnect() {} } };
  const follow = run(pick(runtime, 'isTouchMap') + ';' + pick(runtime, 'followMapFrame'), 'followMapFrame', { window });
  const map = { dragging: { enable: () => calls.push('on'), disable: () => calls.push('off') } };
  follow(map, { closest: () => ({ getAttribute: () => state }) });
  state = 'true'; observe();
  state = 'false'; observe();
  assert.deepEqual(calls, ['off', 'on', 'off']);
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'),
    /\[data-map-tap-opens='true'\]\[data-map-fullscreen='false'\][\s\S]{0,120}touch-action: pan-y !important/);
});

test('full screen shows every room, or the room that was tapped', () => {
  const settle = run(pick(runtime, 'settleFullScreenMap'), 'settleFullScreenMap');
  const calls = [];
  const map = { invalidateSize() {}, hasLayer: () => true, getZoom: () => 9,
    setView: (...a) => calls.push(['view', ...a]), fitBounds: (...a) => calls.push(['fit', a[0]]) };
  assert.equal(settle(map, [[1, 2]]), 'rooms');
  assert.equal(settle(map, [[1, 2]], { moved: true }), 'kept');
  assert.equal(settle({ ...map, _popup: { getLatLng: () => [3, 4] } }, [[1, 2]]), 'card');
  assert.equal(calls[0][0], 'fit');
  assert.equal(calls[1][2], 11);
});

test('up close the blackout around the country steps aside', () => {
  const map = read('src/components/poker-near-me/VenueMap.jsx');
  assert.match(map, /map\.getZoom\(\) >= 7 \? 'none' : ''/);
  assert.match(map, /pane\.style\.zIndex = '340'/, 'below the city names, which are at 350');
  assert.match(read('src/lib/poker-near-me/mapRuntime.js'), /pane\.style\.zIndex = '350'/);
});

test('a map with no area chosen offers to choose one', () => {
  assert.match(read('src/components/poker-near-me/MapTabPanel.jsx'), /onChooseArea=\{requestGpsLocation\}/);
  assert.match(read('src/components/poker-near-me/MapCoverageReadout.jsx'), /onChooseArea && <button[^>]*onClick=\{onChooseArea\}/);
});

test('the place and the distance on a map card wrap instead of colliding', () => {
  const css = read('src/styles/worlds/poker-near-me-console-map.css');
  const rule = (name) => css.split(`${name} {`)[1].split('}')[0];
  assert.match(rule('.pnm-map-dossier__identity-copy > span'), /flex-wrap: wrap/);
  assert.doesNotMatch(rule('.pnm-map-dossier__distance'), /margin-left: auto/);
});

test('the room card has one row of actions, a small close mark and a full-frame logo', () => {
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  const rule = (tail) => css.split(`${tail} {`)[1].split('}')[0];
  assert.match(rule('.pnm-map-dossier .pnm-map-dossier__actions'), /display: flex;\s*gap: 0;/);
  assert.match(rule('.leaflet-popup .leaflet-popup-close-button'), /background-size: 22px 22px !important/);
  assert.match(rule('.pnm-map-dossier .pnm-map-dossier__logo-machine img'), /position: static;[\s\S]*max-width: 114px;/);
  assert.match(css, /\.pnm-map-coverage--overlay:not\(:has\(button\)\) \{\s*width: auto !important/);
});

test('on a phone the small map keeps nothing over its rooms that the full map already has', () => {
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'),
    /data-map-tap-opens='true'\]\[data-map-fullscreen='false'\] :is\([^{]*\.leaflet-control-zoom[^{]*\{\s*display: none !important/);
});

test('a pin moves with the map, never 0.3 seconds behind it', () => {
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'),
    /\.leaflet-map-pane:not\(\.leaflet-zoom-anim,\.leaflet-cluster-anim\) \.leaflet-marker-icon \{transition:none\}/);
});

test('on a phone the map never reopens at an old zoom, and its header clears the clock', () => {
  const map = read('src/components/poker-near-me/VenueMap.jsx');
  assert.match(map, /setCameraMoved, \{ restore: !isTouchMap\(\) \}/);
  assert.match(map, /moved: cameraMovedRef\.current && !isTouchMap\(\)/);
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'),
    /display-mode: standalone[\s\S]{0,140}pnm-map-surface--fullscreen \.pnm-map-surface__header \{\s*padding-top: calc\(env\(safe-area-inset-top/);
});
