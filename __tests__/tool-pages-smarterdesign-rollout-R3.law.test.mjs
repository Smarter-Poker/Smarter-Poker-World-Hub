/**
 * LAW: the tournament-structure and home-game tool pages (rollout batch R3)
 * are #SMARTERDESIGN surfaces (docs/SMARTERDESIGN.md) and stay that way.
 *
 * Why this exists: until 2026-12-17 these eleven pages were hand-styled with
 * 30 to 84 inline style objects each: flat dark boxes, flat cyan buttons,
 * uppercase eyebrows, a breadcrumb row of their own and no image header, and
 * green / red / cyan used for things that were neither gains nor alarms. The
 * Home Game Director and Shot Clock TV clocks were flat boxes with a coloured
 * border. Batch R3 moved them onto ToolPageShell (the Cashier image header,
 * breadcrumb above it, help behind the one "?") and the .sd-* sources, with
 * the few page-only pieces (clock face, seats, payout ladder, reference
 * cards) in src/components/tools/ToolPagesR3.module.css. This law keeps:
 *
 *   1. every R3 page rendering through the shell with its own slug, and the
 *      shell owning <main>, the breadcrumb and the one h1;
 *   2. no inline style object left, except the Shot Clock countdown bar's
 *      width, the one value computed every second;
 *   3. inputs and selects as console controls, results as .sd-metric tiles,
 *      every table stacking on phones with a label on every cell, option
 *      buttons exposing their selection with aria-pressed;
 *   4. header art for every page whose seal and scene files exist;
 *   5. the batch stylesheet following the standard: local selectors, approved
 *      rims only, no uppercase, no yellow / gold / purple / pink hues;
 *   6. the clock pages keeping their clock, the printable kit keeping its
 *      print sheet and QR code, and embeds keeping the compact shell.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
// Opening JSX tags by name, read brace-aware so `{a >= b}` inside an
// attribute does not end the tag early.
const openTags = (src, name) => {
  const tags = [];
  const re = new RegExp(`<${name}\\b`, 'g');
  for (const m of src.matchAll(re)) {
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < src.length; i += 1) {
      const c = src[i];
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    tags.push(src.slice(m.index, i + 1));
  }
  return tags;
};
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const R3_PAGES = [
  'home-game-kit',
  'blind-structure-calculator',
  'chop-calculator',
  'payout-calculator',
  'satellite-calculator',
  'late-reg-calculator',
  'm-ratio-calculator',
  'bubble-factor-calculator',
  'mtt-grind-planner',
  'home-game-director',
  'shot-clock',
];
// The one inline style allowed: a width computed from the running clock.
const INLINE_STYLE_CAP = { 'shot-clock': 1 };
const R3_CSS = 'src/components/tools/ToolPagesR3.module.css';

test('the R3 list is complete and every page file exists', () => {
  assert.ok(R3_PAGES.length >= 11, `expected the 11 R3 pages, found ${R3_PAGES.length}`);
  for (const slug of R3_PAGES) {
    assert.ok(existsSync(path.join(root, 'pages/tools', `${slug}.js`)), `pages/tools/${slug}.js is missing`);
  }
});

test('every R3 page renders through ToolPageShell with no inline style objects', () => {
  for (const slug of R3_PAGES) {
    const rel = `pages/tools/${slug}.js`;
    const src = read(rel);
    assert.match(src, /import ToolPageShell from '\.\.\/\.\.\/src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${slug}"`), `${rel} renders through the shell with its own slug`);
    const inline = (src.match(/style=\{\{/g) || []).length;
    const cap = INLINE_STYLE_CAP[slug] || 0;
    assert.ok(inline <= cap, `${rel}: ${inline} inline style objects, at most ${cap} allowed`);
    assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
    assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
    assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1 from the heading prop`);
    assert.doesNotMatch(src, /textTransform/, `${rel}: Title Case at source, never transformed`);
    assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
    assert.doesNotMatch(stripComments(src), /[\u2013\u2014]/, `${rel}: no en or em dash`);
    // Results are metric tiles with values (the Shot Clock's result is its clock face).
    if (slug === 'shot-clock') {
      assert.match(src, /className=\{r3\.clock\}/, `${rel}: the countdown is the clock face`);
    } else {
      assert.match(src, /className=(["'])sd-metric\1|className=\{'sd-metric /, `${rel}: results are .sd-metric tiles`);
      assert.match(src, /sd-metric-value/, `${rel}: metric values`);
    }
    // Inputs and selects are console controls.
    for (const control of [...openTags(src, 'input'), ...openTags(src, 'select')]) {
      assert.match(control, /className="sd-(input|select)"/, `${rel}: ${control.replace(/\s+/g, ' ').slice(0, 80)}`);
    }
    // Every table stacks on phones and keeps each value next to its heading.
    for (const table of openTags(src, 'table')) {
      assert.match(table, /className=(?:"|\{')sd-tool-table sd-stack/, `${rel}: every table stacks on phones`);
    }
    for (const td of openTags(src, 'td')) {
      assert.match(td, /data-label=/, `${rel}: each stacked cell keeps its heading (${td.replace(/\s+/g, ' ').slice(0, 80)})`);
    }
    // Buttons are console buttons.
    for (const button of openTags(src, 'button')) {
      assert.match(button, /className="sd-button( sd-primary)?"/, `${rel}: console buttons (${button.replace(/\s+/g, ' ').slice(0, 80)})`);
    }
    // Related links are console buttons, not hand-painted pills.
    for (const link of openTags(src, 'Link')) {
      assert.match(link, /className="sd-button( sd-primary)?"/, `${rel}: links are console buttons (${link.slice(0, 80)})`);
    }
  }
});

test('option buttons expose their selection with aria-pressed', () => {
  const payout = read('pages/tools/payout-calculator.js');
  assert.match(payout, /className="sd-button"\s+aria-pressed=\{active\}/, 'payout curve buttons');
  const shot = read('pages/tools/shot-clock.js');
  assert.match(shot, /aria-pressed=\{primarySec === sec\}/, 'primary clock lengths');
  assert.match(shot, /aria-pressed=\{timeBankSec === tb\}/, 'time-bank lengths');
  assert.match(shot, /aria-pressed=\{soundEnabled\}/, 'audio toggle');
  assert.match(shot, /aria-pressed=\{isSelected\}/, 'active seat');
});

test('every R3 page has header art whose seal and scene exist', () => {
  for (const slug of R3_PAGES) {
    const art = toolHeaderArtFor(slug);
    assert.ok(art, `${slug} has no header art entry`);
    assert.match(art.fit, /^(specific|stand-in)$/, `${slug}: fit must say specific or stand-in`);
    assert.ok(art.shortTitle && art.shortTitle.length <= 24, `${slug}: a short header title`);
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
      assert.ok(existsSync(file), `${slug}: ${art.art}-${part}.webp does not exist`);
    }
  }
});

test('the clock pages keep a clock face, the kit keeps its print sheet, embeds stay compact', () => {
  const director = read('pages/tools/home-game-director.js');
  assert.match(director, /className=\{r3\.clock\}/, 'the Director TV clock is the clock face');
  assert.match(director, /className=\{r3\.clockTime\} role="timer"/, 'the clock digits are a timer');
  assert.match(director, /embed=\{isEmbed\}/, 'the Director embed renders the compact shell');
  const shot = read('pages/tools/shot-clock.js');
  assert.match(shot, /className=\{r3\.clock\} data-urgency=\{urgency\}/, 'the Shot Clock tells urgency by state, not by inline colour');
  assert.match(shot, /className=\{r3\.barFill\} style=\{\{ width: `\$\{progressPct\}%` \}\}/, 'the one inline style is the bar width');
  assert.match(shot, /className=\{r3\.clockTime\} role="timer"/);
  const kit = read('pages/tools/home-game-kit.js');
  assert.ok(kit.includes('/api/seo/qr?path=') && kit.includes('@media print'), 'the kit keeps its QR code and print sheet');
  assert.match(kit, /border-image: none !important/, 'printed panels drop the chrome rims');
  for (const slug of ['home-game-kit', 'chop-calculator', 'satellite-calculator', 'm-ratio-calculator', 'bubble-factor-calculator', 'home-game-director']) {
    assert.match(read(`pages/tools/${slug}.js`), /embed=\{isEmbed\}/, `${slug}: embeds render the compact shell`);
  }
});

test('the R3 stylesheet follows the colour, rim and copy rules', () => {
  const css = stripComments(read(R3_CSS));
  for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const part of selector.split(',')) {
      if (/^\s*(from|to|\d+%)\s*$/.test(part)) continue;
      assert.match(part.replace(/:global\([^)]*\)/g, ''), /\.[a-z]/i, `module selector without a local class: ${part.trim()}`);
    }
  }
  assert.doesNotMatch(css, /text-transform:\s*uppercase/, 'no uppercase transforms');
  assert.doesNotMatch(css, /image-rendering/, 'no crisp-edges or pixelated rendering');
  for (const [, asset] of css.matchAll(/url\('\/images\/smarterdesign\/([^']+)'\)/g)) {
    assert.match(asset, /^chrome-(readout|row|stat|active-v2)\.webp$/, `unapproved rim asset ${asset}`);
  }
  const hexes = [...css.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1].slice(0, m[1].length === 8 ? 6 : m[1].length));
  assert.ok(hexes.length >= 15, `expected the stylesheet's colours, found ${hexes.length}`);
  for (const hex of hexes) {
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min < 0.12) continue;
    let h;
    if (max === r) h = ((g - b) / (max - min)) % 6;
    else if (max === g) h = (b - r) / (max - min) + 2;
    else h = (r - g) / (max - min) + 4;
    h = (h * 60 + 360) % 360;
    assert.ok(!(h >= 20 && h <= 70), `#${hex} is in the yellow/gold/amber band`);
    assert.ok(!(h >= 260 && h <= 345), `#${hex} is in the purple/violet/pink/magenta band`);
  }
  // Only the R3 pages load it, so the site-wide _app budget never pays for it.
  assert.doesNotMatch(read('pages/_app.js'), /ToolPagesR3\.module\.css/);
  for (const slug of R3_PAGES) {
    assert.match(read(`pages/tools/${slug}.js`), /import r3 from '\.\.\/\.\.\/src\/components\/tools\/ToolPagesR3\.module\.css'/, `${slug} imports the batch stylesheet`);
  }
});
