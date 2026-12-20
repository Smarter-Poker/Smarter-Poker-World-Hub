/**
 * LAW: the odds, outs and preflop all-in tool pages (rollout batch R2) are
 * #SMARTERDESIGN surfaces (docs/SMARTERDESIGN.md), and stay that way.
 *
 * Why this exists: until 2026-12-17 these nine pages (six calculators and
 * three dynamic templates that generate the 150 hand-vs-hand odds pages, the
 * push/fold spot guides and the PLO matchup guides) were hand-styled with
 * 680 inline style objects: flat dark boxes, flat cyan buttons, uppercase
 * eyebrows, green and red used for things that were neither gains nor losses,
 * and hand grids whose middle step was a green tint. The pilot law
 * (tool-pages-smarterdesign-shell.law.test.mjs) pins three pages; this file
 * pins the R2 batch the same way so a later edit cannot quietly put the flat
 * look back:
 *
 *   1. every page renders through ToolPageShell with its own slug or template
 *      id, and that id owns header art whose seal and scene files exist;
 *   2. no inline style object is left, except the two equity-bar widths on
 *      the odds template, which are the matchup's own data;
 *   3. tables stack on phones with every cell keeping its heading, inputs and
 *      selects are console controls, and there is no h1, <main> or
 *      breadcrumb of the page's own (the shell owns them);
 *   4. the hand grids with a middle frequency step use the hatched steel-blue
 *      step from ToolPagesR2.module.css with a legend, and each cell still
 *      states its action in words for screen readers;
 *   5. the batch stylesheet uses only approved rims and no yellow, gold,
 *      amber, purple, violet, lavender, pink or magenta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';
import R2_ART from '../src/content/tools/toolHeaderArtExtra/R2.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// page file -> [shell id, allowed inline style objects (with the reason)]
const R2_PAGES = {
  'pages/tools/plo-bet-calculator.js': ['plo-bet-calculator', 0],
  'pages/tools/push-fold-calculator.js': ['push-fold-calculator', 0],
  'pages/tools/blind-vs-blind-calculator.js': ['blind-vs-blind-calculator', 0],
  'pages/tools/who-wins-calculator.js': ['who-wins-calculator', 0],
  'pages/tools/outs-calculator.js': ['outs-calculator', 0],
  'pages/tools/plo-outs-calculator.js': ['plo-outs-calculator', 0],
  // The equity bar's two widths are the matchup's win and tie shares.
  'pages/tools/odds/[matchup].js': ['odds-matchup', 2],
  'pages/tools/push-fold/[slug].js': ['push-fold-spot', 0],
  'pages/tools/plo-matchups/[slug].js': ['plo-matchup', 0],
};
const TEMPLATE_IDS = ['odds-matchup', 'push-fold-spot', 'plo-matchup'];
const CSS = 'src/components/tools/ToolPagesR2.module.css';

test('every R2 page renders through ToolPageShell with art whose seal and scene exist', () => {
  const pages = Object.entries(R2_PAGES);
  assert.ok(pages.length >= 9, `expected the nine R2 pages, found ${pages.length}`);
  for (const [rel, [id]] of pages) {
    assert.ok(existsSync(path.join(root, rel)), `${rel} is missing`);
    const src = read(rel);
    assert.match(src, /import ToolPageShell from '(\.\.\/)+src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${id}"`), `${rel} renders through the shell as ${id}`);
    const art = toolHeaderArtFor(id);
    assert.ok(art, `${id} has no header art`);
    assert.match(art.fit, /^(specific|stand-in)$/);
    assert.ok(art.shortTitle.length >= 3 && art.shortTitle.length <= 24, `${id}: header title length`);
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
      assert.ok(existsSync(file), `${id}: ${art.art}-${part}.webp does not exist`);
    }
  }
  // The batch's own art file names exactly the three templates.
  assert.deepEqual(Object.keys(R2_ART).sort(), [...TEMPLATE_IDS].sort());
});

test('R2 pages carry no flat inline styling and keep the shell structure', () => {
  for (const [rel, [, allowed]] of Object.entries(R2_PAGES)) {
    const src = read(rel);
    const code = stripComments(src);
    assert.equal((src.match(/style=\{\{/g) || []).length, allowed, `${rel}: inline style objects (allowed ${allowed})`);
    assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
    assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
    assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1`);
    assert.doesNotMatch(code, /textTransform|text-transform/, `${rel}: Title Case at source, never uppercased`);
    assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
    assert.doesNotMatch(code, /[\u2013\u2014~]/, `${rel}: no en dash, em dash or tilde`);
    assert.match(src, /className="sd-metric"/, `${rel}: results are .sd-metric tiles`);
    for (const table of src.match(/<table\b[^>]*>/g) || []) {
      assert.match(table, /className="sd-tool-table sd-stack/, `${rel}: every table stacks on phones`);
    }
    for (const td of src.match(/<td\b[^>]*>/g) || []) {
      assert.match(td, /data-label=/, `${rel}: each stacked cell keeps its heading (${td})`);
    }
    // Every text, number and select control is a console field (the outs
    // slider is a range input with its own class).
    const controls = code.match(/<(input|select)\b[\s\S]*?\/?>/g) || [];
    for (const control of controls) {
      if (/type="range"/.test(control)) {
        assert.match(control, /className=\{r2\.range\}/, `${rel}: the slider uses the batch range style`);
      } else {
        assert.match(control, /className="sd-(input|select)"/, `${rel}: ${control.slice(0, 80)}`);
      }
    }
  }
});

test('three-step hand grids use the hatched mid step, a legend and words for screen readers', () => {
  const bvb = read('pages/tools/blind-vs-blind-calculator.js');
  assert.match(bvb, /' ' \+ r2\.mid/, 'limp, call and check cells take the mid step');
  assert.match(bvb, /<i className=\{r2\.swatchMid\} \/>/, 'the legend shows the mid step');
  assert.match(bvb, /<span className="sd-hand-action">/, 'each cell keeps its action word');
  const spot = read('pages/tools/push-fold/[slug].js');
  assert.match(spot, /PUSH_FOLD_MATRIX_RANKS/);
  assert.match(spot, /isShove \? ' ' \+ r2\.mid/, 'shove-only cells take the mid step');
  assert.match(spot, /className=\{r2\.swatchMid\}/, 'the legend shows the mid step');
  assert.match(spot, /<span className=\{r2\.srOnly\}>\{action\}<\/span>/, 'each cell states its action for screen readers');
  assert.match(spot, /role="gridcell"/);
  const css = stripComments(read(CSS));
  assert.match(css, /\.scale :global\(\.sd-hand-cell\)\.mid \{[^}]*repeating-linear-gradient/, 'the mid step is hatched, not a tint alone');
  assert.match(css, /\.legend i\.swatchMid \{[^}]*repeating-linear-gradient/);
});

test('the R2 stylesheet uses approved rims and none of the banned hues', () => {
  const css = stripComments(read(CSS));
  for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const part of selector.split(',')) {
      assert.match(part.replace(/:global\([^)]*\)/g, ''), /\.[a-z]/i, `module selector without a local class: ${part.trim()}`);
    }
  }
  assert.doesNotMatch(css, /text-transform:\s*uppercase/);
  for (const [, asset] of css.matchAll(/url\('\/images\/smarterdesign\/([^']+)'\)/g)) {
    assert.match(asset, /^chrome-(readout|row|stat|active-v2)\.webp$/, `unapproved rim asset ${asset}`);
  }
  const hexes = [...css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1]);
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
  // Green and red only for money won or lost: the two classes, used on EV values.
  for (const rel of Object.keys(R2_PAGES)) {
    const src = read(rel);
    for (const m of src.matchAll(/r2\.(gain|loss)/g)) {
      const around = src.slice(Math.max(0, m.index - 160), m.index);
      assert.match(around, /isDirectCallProfitable|isProfitableCall|isProfitableFlopCall/, `${rel}: ${m[0]} marks a profitable or losing call only`);
    }
  }
});
