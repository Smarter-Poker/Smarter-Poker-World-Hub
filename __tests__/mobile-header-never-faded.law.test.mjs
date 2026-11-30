/**
 * LAW: THE MOBILE GLOBAL HEADER NEVER APPEARS FADED OR BLURRED ON iOS.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Incident (2026-11-28, Dan's iPhone screenshot of /hub):
 *   On mobile, the global header regressed and appeared heavily blurred/faded
 *   across the upper ~85% of the bar (top chrome rail, Back, Hub,
 *   Smarter.Poker, avatar, wallet, VIP, messenger, bell) while the bottom rail
 *   stayed sharp.
 *
 * Root causes fixed at source:
 *   1. pages/_document.js declared
 *      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />.
 *      On iOS 26+, black-translucent extends the standalone webview under the
 *      status bar and activates Apple's Liquid Glass progressive top blur
 *      (~38-40pt past safe-area-inset-top), washing out the header artwork.
 *      Fixed to opaque "black".
 *   2. UniversalHeader.js painted .approved-global-header with a navy-blue
 *      background (#07141f, introduced by PR #3018) instead of pure #000000
 *      matching the approved artwork canvas, tinting the top status band into
 *      a bluish haze. Fixed to #000000.
 *   3. src/index.css declared an opaque background only on html, leaving body
 *      transparent to WebKit's edge color sampler. Fixed by declaring an
 *      explicit opaque background on body as well.
 *
 * What this law pins so it cannot regress again:
 *   - pages/_document.js uses apple-mobile-web-app-status-bar-style="black"
 *     (never "black-translucent").
 *   - .approved-global-header backs its safe-area band with pure #000000 and
 *     never applies backdrop-filter, -webkit-backdrop-filter, filter,
 *     mask-image, or opacity < 1 to the header, picture, or artwork.
 *   - Both html and body in src/index.css declare explicit opaque backgrounds.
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

test('pages/_document.js uses opaque black iOS status bar style (never black-translucent)', () => {
  const doc = read('pages/_document.js');
  assert.match(
    doc,
    /<meta\s+name="apple-mobile-web-app-status-bar-style"\s+content="black"\s*\/>/,
    'pages/_document.js must set apple-mobile-web-app-status-bar-style to "black"'
  );
  assert.doesNotMatch(
    doc,
    /apple-mobile-web-app-status-bar-style["']?\s+content=["']black-translucent["']/,
    'black-translucent triggers iOS 26 progressive top-edge blur over the mobile header'
  );
});

test('UniversalHeader keeps pure black backing and never blurs, filters, masks, or dims the header artwork', () => {
  const headerSource = read('src/components/ui/UniversalHeader.js');
  const skinSource = read('src/components/ui/approvedHeaderSkin.js');
  const headerRule = ruleBody(headerSource, '.approved-global-header');
  const frameRule = ruleBody(skinSource, '.sp-header-frame');
  const iconRule = ruleBody(skinSource, '.sp-header-icon');
  const navRule = ruleBody(skinSource, '.sp-header-nav-art');

  assert.match(
    headerRule,
    /background:\s*#000000\s*;/,
    '.approved-global-header must back the status-bar area with pure #000000 (not translucent or bluish haze)'
  );

  for (const [name, body] of [
    ['.approved-global-header', headerRule],
    ['.sp-header-frame', frameRule],
    ['.sp-header-icon', iconRule],
    ['.sp-header-nav-art', navRule],
  ]) {
    assert.doesNotMatch(
      body,
      /(?:-webkit-)?backdrop-filter\s*:/i,
      `${name} must not declare backdrop-filter (trips iOS 26 Liquid Glass top blur)`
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
