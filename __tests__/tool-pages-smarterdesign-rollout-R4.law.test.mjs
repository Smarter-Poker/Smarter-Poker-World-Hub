/**
 * LAW: rollout batch R4 of the /tools #SMARTERDESIGN conversion (the bankroll,
 * results and money tools) stays on the approved shell and classes.
 *
 * Why this exists: on 2026-12-17 these twelve calculators were hand-styled
 * with inline style objects (flat dark boxes, flat cyan buttons, uppercase
 * metric labels, green and red used for figures that were neither gains nor
 * losses, a grade painted from a five-colour map). They were moved onto
 * ToolPageShell and the .sd-* classes the pilot pages use
 * (__tests__/tool-pages-smarterdesign-shell.law.test.mjs). A later edit that
 * pastes an inline style object back, rebuilds a breadcrumb or h1 by hand,
 * drops a stacked cell's heading, or colours a non-money figure green or red
 * fails here instead of quietly bringing the flat look back.
 *
 * Green and red come only from src/components/tools/toolResultInk.module.css
 * (.gain / .loss), and only for a signed money or winrate result, a loss
 * limit or an error.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
// An opening JSX tag, read past `>` inside {expressions} (arrow functions,
// comparisons) up to two brace levels deep.
const openTags = (src, name) =>
  src.match(new RegExp(`<${name}\\b(?:[^>{]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*>`, 'g')) || [];
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const R4_PAGES = [
  'variance-calculator',
  'bounty-calculator',
  'mystery-bounty-tracker',
  'poker-winrate-calculator',
  'staking-calculator',
  'winrate-confidence-calculator',
  'bankroll-calculator',
  'shot-taking-calculator',
  'promo-ev-calculator',
  'poker-trip-planner',
  'table-selection-calculator',
  'session-planner',
];

// Pages whose results include a signed gain or loss and so use the result inks.
const INK_PAGES = new Set([
  'variance-calculator',
  'poker-winrate-calculator',
  'staking-calculator',
  'promo-ev-calculator',
  'poker-trip-planner',
  'table-selection-calculator',
  'session-planner',
]);

test('batch R4 lists every page it converted', () => {
  assert.ok(R4_PAGES.length >= 12, `only ${R4_PAGES.length} pages listed`);
  for (const slug of R4_PAGES) {
    assert.ok(existsSync(path.join(root, 'pages/tools', `${slug}.js`)), `pages/tools/${slug}.js is missing`);
  }
});

test('every R4 page has header art whose seal and scene exist', () => {
  for (const slug of R4_PAGES) {
    const art = toolHeaderArtFor(slug);
    assert.ok(art, `${slug} has no header art entry`);
    assert.match(art.fit, /^(specific|stand-in)$/);
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
      assert.ok(existsSync(file), `${slug}: ${art.art}-${part}.webp does not exist`);
    }
  }
});

test('every R4 page renders through ToolPageShell with no inline style objects', () => {
  for (const slug of R4_PAGES) {
    const rel = `pages/tools/${slug}.js`;
    const src = read(rel);
    const code = stripComments(src);
    assert.match(src, /import ToolPageShell from '\.\.\/\.\.\/src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${slug}"`), `${rel} renders through the shell with its own slug`);
    assert.match(src, /helpAnswer=\{/, `${rel}: the "?" help carries the page's answer`);
    assert.match(src, /faqs=\{[A-Z_]+FAQS\}/, `${rel}: the "?" help carries the page's FAQs`);
    // No value here is truly dynamic: every surface is a class.
    assert.equal((src.match(/style=\{\{/g) || []).length, 0, `${rel}: converted surfaces use classes, not inline style objects`);
    assert.doesNotMatch(code, /style=\{/, `${rel}: no style prop at all`);
    assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
    assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
    assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1`);
    assert.match(src, /className="sd-metric"/, `${rel}: results are .sd-metric tiles`);
    assert.match(src, /sd-metric-value/, `${rel}: metric values`);
    assert.match(src, /className="sd-panel sd-tool-panel"/, `${rel}: steel panels`);
    for (const table of openTags(src, 'table')) {
      assert.match(table, /className="sd-tool-table sd-stack/, `${rel}: every table stacks on phones`);
    }
    for (const td of openTags(src, 'td')) {
      assert.match(td, /data-label=/, `${rel}: each stacked cell keeps its heading (${td})`);
    }
    for (const control of [...openTags(src, 'input'), ...openTags(src, 'select')]) {
      assert.match(control, /className="sd-(input|select)"/, `${rel}: ${control.slice(0, 80)}`);
    }
    for (const button of openTags(src, 'button')) {
      assert.match(button, /className="sd-button/, `${rel}: buttons are console buttons (${button.slice(0, 80)})`);
    }
    assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
    assert.doesNotMatch(code, /[\u2013\u2014]/, `${rel}: no en or em dash`);
    assert.doesNotMatch(code, /~/, `${rel}: no tilde`);
    assert.doesNotMatch(code, /uppercase/i, `${rel}: Title Case at source, never uppercased`);
    // Hex colours belong to the stylesheets, not the page.
    assert.doesNotMatch(code, /['"`]#[0-9a-f]{3,8}['"`]/i, `${rel}: no literal colours in the page`);
  }
});

test('green and red mark only gains, losses and errors, through the result inks', () => {
  const css = read('src/components/tools/toolResultInk.module.css');
  assert.match(css, /\.gain\.gain\s*\{\s*color:\s*var\(--sd-green/);
  assert.match(css, /\.loss\.loss\s*\{\s*color:\s*var\(--sd-red/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /:global/, 'the inks are local classes');
  for (const slug of R4_PAGES) {
    const src = read(`pages/tools/${slug}.js`);
    const usesInk = /import ink from '\.\.\/\.\.\/src\/components\/tools\/toolResultInk\.module\.css'/.test(src);
    assert.equal(usesInk, INK_PAGES.has(slug), `${slug}: result inks ${INK_PAGES.has(slug) ? 'expected' : 'not expected'}`);
    if (usesInk) assert.match(src, /ink\.(gain|loss)/, `${slug}: imports the inks and uses them`);
    // The shell's .sd-cell-value rule outranks the ink, so an inked cell never carries it.
    for (const td of openTags(src, 'td')) {
      if (/ink\./.test(td)) assert.doesNotMatch(td, /sd-cell-value/, `${slug}: an inked cell drops .sd-cell-value (${td})`);
    }
  }
  // The table grade is a tier, not a gain: it is never painted from a colour map.
  const table = read('pages/tools/table-selection-calculator.js');
  assert.doesNotMatch(table, /TIER_COLORS|gradeColor/);
});

test('embed-capable R4 pages hand the embed flag to the shell', () => {
  for (const slug of R4_PAGES) {
    const src = read(`pages/tools/${slug}.js`);
    if (!/const isEmbed = /.test(src)) continue;
    assert.match(src, /embed=\{isEmbed\}/, `${slug}: the shell drops the breadcrumb and header in an embed`);
  }
});
