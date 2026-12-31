/**
 * LAW: THE GLOBAL HEADER USES OPAQUE BACKING WITHOUT LEGACY STATUS-BAR OVERRIDES.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Incident (2026-11-28, Dan's iPhone screenshot of /hub):
 *   On mobile, the global header regressed and appeared heavily blurred/faded
 *   across the upper ~85% of the bar (top chrome rail, Back, Hub,
 *   Smarter.Poker, avatar, wallet, VIP, messenger, bell) while the bottom rail
 *   stayed sharp.
 *
 * Follow-up (2026-12-02): the owner still sees this in the Home Screen app
 * after the November change to status-bar-style="black". The live header has
 * no CSS blur. That metadata value was not a guarantee against the native
 * iOS top-edge effect, so this test must not claim that it was.
 *
 * WebKit recommends removing the legacy status-bar key so the native host
 * derives its color from the page:
 * https://bugs.webkit.org/show_bug.cgi?id=317153#c2
 * Below-safe-area Home Screen blur is separately reported at:
 * https://bugs.webkit.org/show_bug.cgi?id=301994#c20
 *
 * This law protects the page-side contract we control:
 *   - The global document/app do not reinstate a status-bar style override.
 *   - Both real header wrappers back their safe-area bands with #000000.
 *   - No backdrop filter, filter, mask or reduced opacity on the header's
 *     resting wrapper, frame or artwork rules.
 *   - Both html and body in src/index.css declare explicit opaque backgrounds.
 * Actual native iOS Home Screen appearance still requires a device check;
 * source assertions and a desktop WebKit/Chromium fixture cannot prove it.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBody(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`);
  const match = stripComments(css).match(re);
  assert.ok(match, `expected CSS rule for ${selector}`);
  return match[1];
}

test('global document and app leave status-bar presentation to the native host', () => {
  for (const path of ['pages/_document.js', 'pages/_app.js']) {
    assert.doesNotMatch(
      stripComments(read(path)),
      /apple-mobile-web-app-status-bar-style/i,
      `${path} must not reinstate the legacy status-bar presentation override`
    );
  }
});

test('both shared-header consumers keep opaque backing and unfiltered artwork', () => {
  const headerSource = read('src/components/ui/UniversalHeader.js');
  const commanderSource = read('vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx');
  const skinSource = read('src/components/ui/approvedHeaderSkin.js');
  const headerRule = ruleBody(headerSource, '.approved-global-header');
  const commanderRule = ruleBody(commanderSource, '.cmd-approved-header');
  const frameRule = ruleBody(skinSource, '.sp-header-frame');
  const iconRule = ruleBody(skinSource, '.sp-header-icon');
  const navRule = ruleBody(skinSource, '.sp-header-nav-art');

  for (const [name, body] of [
    ['.approved-global-header', headerRule],
    ['.cmd-approved-header', commanderRule],
  ]) {
    assert.match(body, /background:\s*#000000\s*;/,
      `${name} must provide opaque black backing across its safe-area padding`);
  }

  for (const [name, body] of [
    ['.approved-global-header', headerRule],
    ['.cmd-approved-header', commanderRule],
    ['.sp-header-frame', frameRule],
    ['.sp-header-icon', iconRule],
    ['.sp-header-nav-art', navRule],
  ]) {
    assert.doesNotMatch(
      body,
      /(?:-webkit-)?backdrop-filter\s*:/i,
      `${name} must not apply a backdrop filter to the header surface`
    );
    assert.doesNotMatch(
      body,
      /(?:^|;|\s)filter\s*:/i,
      `${name} must not declare CSS filter at rest`
    );
    assert.doesNotMatch(
      body,
      /(?:-webkit-)?mask(?:-image)?\s*:/i,
      `${name} must not mask/fade the header artwork`
    );
    assert.doesNotMatch(
      body,
      /opacity\s*:\s*0?\.[0-9]+/i,
      `${name} must never reduce header opacity below 1 at rest`
    );
  }
});

test('src/index.css gives both html and body explicit opaque dark backgrounds', () => {
  const css = stripComments(read('src/index.css'));
  const htmlRule = ruleBody(css, 'html');
  const bodyRule = ruleBody(css, 'body');

  assert.match(
    htmlRule,
    /background(?:-color)?\s*:\s*#[0-9a-f]{3,6}\s*;/i,
    'html must declare an explicit opaque background color'
  );
  assert.match(
    bodyRule,
    /background(?:-color)?\s*:\s*#[0-9a-f]{3,6}\s*;/i,
    'body must declare an explicit opaque background color so Safari edge sampling never sees transparent body'
  );
});

test('legacy translucent Home Screen installs keep the artwork below the native blur band', () => {
  // Root cause (2026-12-02): a Home Screen icon keeps the status-bar
  // presentation it was installed with. Icons added under black-translucent
  // run the page beneath the status bar, and iOS 26+ blurs about 43pt past it
  // whatever the page paints. Only there (standalone, inset above 0, iOS) the
  // opaque backing grows by 32px; with inset 0 the term must be 0.
  const clearance = /calc\(max\(env\(safe-area-inset-top, 0px\), 24px\) \+ min\(32px, env\(safe-area-inset-top, 0px\) \* 1000\)\)/;
  const block = (source) => {
    const start = source.indexOf('@supports (-webkit-touch-callout: none)');
    assert.notEqual(start, -1, 'iOS-only legacy-install clearance block is missing');
    return source.slice(start, start + 900);
  };
  const hub = block(read('src/components/ui/UniversalHeader.js'));
  assert.match(hub, /@media \(display-mode: standalone\)/);
  // Owner, 2026-12-30: the header starts exactly where the blur ends. A new
  // icon has no blur and a zero inset, so there the Hub adds nothing at all.
  const hubClearance = /calc\(env\(safe-area-inset-top, 0px\) \+ min\(32px, env\(safe-area-inset-top, 0px\) \* 1000\)\)/;
  assert.match(hub, new RegExp(`--approved-header-safe-top:\\s*${hubClearance.source}`),
    'the spacer and the header must grow together');
  assert.match(hub, new RegExp(`\\.approved-global-header\\s*\\{\\s*padding-top:\\s*${hubClearance.source}`));
  const commander = block(read('vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx'));
  assert.match(commander, /@media \(display-mode: standalone\)/);
  assert.match(commander, new RegExp(`\\.cmd-approved-header\\s*\\{\\s*padding-top:\\s*${clearance.source}`));
});


test('the wordmark track is centred: both side tracks of the header frame are identical', () => {
  // Owner, 2026-12-02: "Smarter.Poker should be directly in the middle" and
  // the left controls larger. Identical side tracks centre the wordmark; their
  // shared minimum keeps every action button at its touch-target width, so a
  // narrow screen gives up wordmark width, never targets or the centre line.
  const skin = read('src/components/ui/approvedHeaderSkin.js');
  const tracks = [...skin.matchAll(/grid-template-columns:\s*(minmax\(calc\(var\(--sp-header-action-count\) \* (\d+)px \+ (?:\d+px|var\(--sp-header-phone-room, 6px\))\), 100fr\)) minmax\(0, var\(--sp-header-brand-track, \d+fr\)\) (minmax\([^;]+\));/g)];
  assert.equal(tracks.length, 2, 'the base rule and the phone rule each declare the three tracks');
  for (const [, left, , right] of tracks) assert.equal(left, right, 'left and right tracks must be identical');
  assert.deepEqual(tracks.map((track) => track[2]), ['44', '24'], 'desktop keeps 44px targets, phones 24px');
});
