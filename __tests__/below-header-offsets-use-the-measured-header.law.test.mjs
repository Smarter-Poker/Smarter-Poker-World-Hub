/**
 * LAW: ANYTHING PLACED BELOW THE GLOBAL HEADER READS THE HEADER'S MEASURED
 * HEIGHT, NEVER A GUESS BUILT FROM THE STATUS-BAR INSET.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * UniversalHeader publishes its real rendered height, status-bar inset and
 * installed-app clearance included, as --sp-header-height on <html>.
 *
 * Incident (2026-12-02/03): the header grew by 32px on iPhone Home Screen
 * installs made under the old black-translucent setting, to keep its artwork
 * below the iOS blur. Ten surfaces did not move with it, because each had
 * guessed the header's bottom as `env(safe-area-inset-top) + N px`:
 * the News "new stories" pill, the Poker Near Me home-games filter, the
 * Training lobby dock (via --universal-header-height, a variable nothing
 * ever set), the Diamond wallet dialog, the tutorial card, the Reels feed
 * rail, the Leaks toasts, the Training install bar, the call screen (which
 * added the inset twice) and the News page (which added a second inset-sized
 * gap under the header's own clearance). Several were already wrong before
 * that day: the header is 58px to 168px tall depending on width, so any
 * fixed guess sits partly or wholly behind it on desktop.
 *
 * This law fails when a top offset combines the status-bar inset with a
 * literal of 40px or more without reading --sp-header-height, or when the
 * phantom --universal-header-height comes back. The allowlist holds the
 * remaining matches, each with the reason it is not a below-header offset.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'pages', 'styles', 'vendor/commander-shared/src'];
const SOURCE = /\.(js|jsx|ts|tsx|mjs|css)$/;
const TOP_PROPERTY =
  /(?:^|[\s{;'"(,])(top|inset|scroll-margin-top|scroll-margin-block-start|scroll-padding-top|scrollMarginTop|scrollPaddingTop)['"]?\s*:/;

// file -> why its inset-based offset is not a position below the global header
const ALLOWED = new Map([
  ['src/components/calls/CallScreen.jsx', 'full-screen call surface; the header is not shown'],
  ['src/components/social/GoLiveModal.jsx', 'full-screen live modal above every page chrome'],
  ['src/components/reels/ReelPublicationRecoveryBanner.module.css', 'also shown in the immersive viewer, where the header is not rendered'],
  ['src/styles/worlds/poker-near-me-console-menu.css', 'scroll padding inside the full-height command drawer, clearing its own sticky wells'],
  ['pages/hub/lives.js', 'page-owned top bar; the page does not render UniversalHeader'],
  ['pages/hub/magazine/[issue].js', 'page-owned masthead; the page does not render UniversalHeader'],
]);

function walk(dir, out) {
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (SOURCE.test(entry.name)) out.push(path);
  }
  return out;
}

const files = ROOTS.flatMap((root) => walk(root, []));

test('no top offset guesses the header bottom from the status-bar inset', () => {
  const offenders = [];
  for (const file of files) {
    if (ALLOWED.has(file)) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (!TOP_PROPERTY.test(line)) return;
      if (!line.includes('safe-area-inset-top') || line.includes('--sp-header-height')) return;
      const literals = [...line.matchAll(/(\d+(?:\.\d+)?)px/g)].map((match) => Number(match[1]));
      if (literals.some((value) => value >= 40)) offenders.push(`${file}:${index + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], 'use var(--sp-header-height) for anything that sits below the global header');
});

test('the phantom --universal-header-height variable never returns', () => {
  const offenders = files.filter((file) => readFileSync(file, 'utf8').includes('--universal-header-height'));
  assert.deepEqual(offenders, [], 'nothing sets --universal-header-height; read --sp-header-height');
});

test('the allowlist only names files that still need it', () => {
  for (const file of ALLOWED.keys()) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /safe-area-inset-top/, `${file} no longer uses the inset; remove it from the allowlist`);
  }
});

test('the measured height is still published by the header itself', () => {
  const header = readFileSync('src/components/ui/UniversalHeader.js', 'utf8');
  assert.match(header, /setProperty\('--sp-header-height', value\)/);
  assert.match(header, /new ResizeObserver/);
});

test('the Diamond store header reserve keeps the live header footprint on legacy installs', () => {
  const reserve = readFileSync('src/components/diamond-store/DiamondStoreShell.module.css', 'utf8');
  assert.match(
    reserve,
    /@supports \(-webkit-touch-callout: none\)\s*\{\s*@media \(display-mode: standalone\)\s*\{\s*\.globalHeaderReserve \{ padding-top: calc\(max\(env\(safe-area-inset-top, 0px\), 24px\) \+ min\(32px, env\(safe-area-inset-top, 0px\) \* 1000\)\); \}/
  );
});

test('the News page adds no second status-bar gap under the header clearance', () => {
  const news = readFileSync('src/components/news/NewsSmarterDesignStyles.js', 'utf8');
  const rule = news.match(/\.news-hub\.live-wire\.smarterdesign \{([^}]*)\}/);
  assert.ok(rule, 'News page rule missing');
  assert.doesNotMatch(rule[1], /padding-top:\s*env\(safe-area-inset-top/);
});
