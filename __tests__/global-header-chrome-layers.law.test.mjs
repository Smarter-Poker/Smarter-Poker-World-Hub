/**
 * GLOBAL HEADER CHROME LAYERING & FRAMED SUPPRESSION LAW (2026-12-15)
 *
 * Pins three cross-platform top-chrome invariants on World Hub:
 *   1. UniversalHeader natively suppresses its header and clearance spacer when
 *      embedded inside Club Arena's same-origin HubFrame (`data-ca-hub-frame="true"`),
 *      preventing duplicate global headers and zeroing --sp-header-height.
 *   2. UniversalHeader publishes both --sp-header-height and --ca-global-header-height
 *      (cross-repo parity) and tracks window.visualViewport resizes.
 *   3. OfflineBar and GuestConversionBar sit visibly BELOW UniversalHeader
 *      (never above it and never hidden underneath it at scrollY = 0) without
 *      double-counting .approved-global-header__clearance.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('UniversalHeader natively suppresses duplicate header inside Club Arena HubFrame and publishes parity CSS vars', () => {
  const src = read('src/components/ui/UniversalHeader.js');
  assert.match(src, /export function isClubArenaHubFrame\(\)/);
  assert.ok(src.includes("data-ca-hub-frame"), 'must detect Club Arena HubFrame marker');
  assert.ok(src.includes('if (framedInClubArena) return null;'), 'GlobalHeaderSlot must suppress framed header');
  assert.ok(
    src.includes("!(isMounted && isClubArenaHubFrame())"),
    'UniversalHeader must suppress clearance spacer inside Club Arena HubFrame',
  );
  assert.ok(
    src.includes("root.style.setProperty('--ca-global-header-height', value)"),
    'UniversalHeader must publish --ca-global-header-height alongside --sp-header-height',
  );
  assert.ok(src.includes('window.visualViewport'), 'UniversalHeader must track visualViewport resizes');

  // Execute isClubArenaHubFrame directly against synthetic window contexts
  const fnStart = src.indexOf('export function isClubArenaHubFrame()');
  const fnEnd = src.indexOf('\nexport function GlobalHeaderSlot', fnStart);
  const isClubArenaHubFrame = new Function(
    'window',
    `${src.slice(fnStart, fnEnd).replace(/^export /, '')}\nreturn isClubArenaHubFrame();`,
  );
  const topWin = {};
  topWin.self = topWin;
  topWin.top = topWin;
  assert.equal(isClubArenaHubFrame(topWin), false, 'top-level page is not framed');
  assert.equal(
    isClubArenaHubFrame({ self: {}, top: topWin, frameElement: { getAttribute: () => null } }),
    false,
    'ordinary iframe without data-ca-hub-frame is not suppressed',
  );
  assert.equal(
    isClubArenaHubFrame({
      self: {},
      top: topWin,
      frameElement: { getAttribute: (k) => (k === 'data-ca-hub-frame' ? 'true' : null) },
    }),
    true,
    'same-origin Club Arena HubFrame triggers native header suppression',
  );
});

test('OfflineBar anchors below --sp-header-height rather than hiding behind UniversalHeader', () => {
  const src = read('src/components/ui/OfflineBar.jsx');
  assert.match(
    src,
    /top:\s*'calc\(var\(--sp-header-height,\s*env\(safe-area-inset-top,\s*0px\)\)\s*\+\s*8px\)'/,
  );
  assert.match(src, /zIndex:\s*1000\b/);
  assert.doesNotMatch(src, /\u2014/, 'OfflineBar must contain zero em dashes');
});

test('GuestConversionBar clears UniversalHeader at scrollY=0 without double header clearance', () => {
  const src = read('src/components/seo/GuestConversionBar.jsx');
  const start = src.indexOf('.sd-guest-bar--below-header {');
  assert.ok(start > -1, '.sd-guest-bar--below-header rule exists');
  const block = src.slice(start, src.indexOf('}', start));
  assert.match(block, /top:\s*var\(--sp-header-height/);
  assert.match(block, /margin-top:\s*var\(\s*--sp-header-height/);
  assert.match(
    src,
    /:global\(body:has\(\.sd-guest-bar--below-header\)\s+\.approved-global-header__clearance\)\s*\{\s*display:\s*none;\s*\}/,
  );
});
