/**
 * LAW: the non-calculator /tools pages of rollout batch R1 are #SMARTERDESIGN
 * surfaces (docs/SMARTERDESIGN.md) and stay that way.
 *
 * Why this exists: on 2026-12-17 the /tools directory, the embeds gallery, the
 * format quiz, the poker IQ test, the hand converter, the warmup routine, the
 * mixed game placards, the GTO leak finder and the preflop range matrix (both
 * /tools/preflop-ranges and every /tools/preflop-ranges/<position> page) were
 * hand-styled with about 590 inline style objects: flat dark boxes, flat cyan
 * buttons, uppercase eyebrows, and green and red used for things that were
 * neither gains nor losses. The pilot (tool-pages-smarterdesign-shell) moved
 * three calculators onto ToolPageShell; this batch moved these pages onto the
 * same shell and the .sd-* sources. This law keeps:
 *
 *   1. every page rendering through ToolPageShell with its own slug, and that
 *      slug owning header art whose seal and scene exist;
 *   2. no inline style object on a converted surface, except the two that are
 *      genuinely data: the leak finder's live progress width, and the
 *      copy-ready React snippet string the embeds page hands to webmasters;
 *   3. the shell owning <main>, the breadcrumb and the one h1;
 *   4. tables stacking on phones with every cell keeping its heading, inputs
 *      and selects as console controls, selection exposed with aria-pressed;
 *   5. the /tools directory listing every tool, each card clickable as a whole
 *      through one stretched title link (docs/SMARTERDESIGN.md, "Whole-card
 *      and image clickability");
 *   6. the batch stylesheets using only the approved chrome rims, no uppercase
 *      transform and no yellow, gold, amber, purple, violet, lavender, pink or
 *      magenta ink.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';
import extraR1 from '../src/content/tools/toolHeaderArtExtra/R1.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// file -> the slug it renders ToolPageShell with, and its allowed inline styles.
const PAGES = [
  { rel: 'pages/tools/index.js', slug: 'tools', inline: 0 },
  // Two style={{ live inside one template string: the React snippet the page
  // gives webmasters to paste. It is copy text, not a rendered surface.
  { rel: 'pages/tools/embeds.js', slug: 'embeds', inline: 2 },
  { rel: 'pages/tools/format-quiz.js', slug: 'format-quiz', inline: 0 },
  { rel: 'pages/tools/hand-converter.js', slug: 'hand-converter', inline: 0 },
  { rel: 'pages/tools/poker-iq-test.js', slug: 'poker-iq-test', inline: 0 },
  { rel: 'pages/tools/warmup-cooldown-routine.js', slug: 'warmup-cooldown-routine', inline: 0 },
  { rel: 'pages/tools/mixed-game-placards.js', slug: 'mixed-game-placards', inline: 0 },
  // The progress bar's width is the live progress percentage.
  { rel: 'pages/tools/gto-leak-finder/index.js', slug: 'gto-leak-finder', inline: 1 },
];
// The preflop pages render through PreflopRangeMatrixHub, which owns the shell.
const PREFLOP = {
  hub: 'src/components/seo/PreflopRangeMatrixHub.jsx',
  pages: ['pages/tools/preflop-ranges.js', 'pages/tools/preflop-ranges/[position].js'],
  slugs: ['preflop-ranges', 'preflop-ranges-position'],
};
const STYLESHEETS = [
  'src/components/tools/ToolPagesR1.module.css',
  'src/components/seo/PreflopRangeMatrixHub.module.css',
];

function assertArt(slug) {
  const art = toolHeaderArtFor(slug);
  assert.ok(art, `${slug} has no header art entry`);
  assert.match(art.fit, /^(specific|stand-in)$/, `${slug}: fit must say specific or stand-in`);
  assert.ok(art.shortTitle.length >= 3 && art.shortTitle.length <= 24, `${slug}: header title length`);
  assert.doesNotMatch(art.shortTitle, /[~\u2013\u2014]/, `${slug}: no tilde or dashes in the header title`);
  for (const part of ['seal', 'scene']) {
    const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
    assert.ok(existsSync(file), `${slug}: ${art.art}-${part}.webp does not exist`);
  }
}

function assertConvertedSurface(rel, src) {
  assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
  assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
  assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1`);
  assert.doesNotMatch(src, /<SmarterSeoMasthead\b/, `${rel}: the image header replaces the old masthead`);
  for (const table of src.match(/<table\b[^>]*>/g) || []) {
    assert.match(table, /className="sd-tool-table sd-stack/, `${rel}: every table stacks on phones`);
  }
  for (const td of src.match(/<td\b[^>]*>/g) || []) {
    assert.match(td, /data-label="/, `${rel}: each stacked cell keeps its heading (${td})`);
  }
  for (const control of src.match(/<(input|select)\b[^>]*>/g) || []) {
    assert.match(control, /className="sd-(input|select)"/, `${rel}: ${control.slice(0, 70)}`);
  }
  for (const textarea of src.match(/<textarea\b[\s\S]*?\/>/g) || []) {
    assert.match(textarea, /className=/, `${rel}: textareas are styled console fields`);
  }
  assert.doesNotMatch(src, /textTransform/, `${rel}: labels are Title Case at source`);
  assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
  assert.doesNotMatch(stripComments(src), /[\u2013\u2014]/, `${rel}: no en or em dash`);
}

test('R1 header art: every converted page owns art whose seal and scene exist', () => {
  const slugs = [...PAGES.map((p) => p.slug), ...PREFLOP.slugs];
  assert.ok(slugs.length >= 10, `expected at least 10 R1 slugs, found ${slugs.length}`);
  for (const slug of slugs) assertArt(slug);
  // R1 adds entries only for pages outside TOOL_METHODS; each one is used.
  const keys = Object.keys(extraR1);
  assert.ok(keys.length >= 9, `R1 art entries: ${keys.length}`);
  for (const key of keys) assert.ok(slugs.includes(key), `R1 art entry ${key} is not rendered by an R1 page`);
});

test('R1 pages render through ToolPageShell with no inline style objects on converted surfaces', () => {
  for (const { rel, slug, inline } of PAGES) {
    const src = read(rel);
    assert.match(src, /import ToolPageShell from '(\.\.\/)+src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${slug}"`), `${rel} renders through the shell as ${slug}`);
    assert.equal((src.match(/style=\{\{/g) || []).length, inline, `${rel}: inline style objects (allowed ${inline})`);
    assertConvertedSurface(rel, src);
  }
  // The single allowed inline style on the leak finder is the progress width.
  const leak = read('pages/tools/gto-leak-finder/index.js');
  assert.match(leak, /className=\{r1\.progressFill\} style=\{\{ width: `\$\{progressPct\}%` \}\}/);
  // Drills show real Arena playing cards, never drawn text cards.
  assert.match(leak, /<PlayingCard[\s\S]*?arena/);
  // The embeds page's two are on one line, inside the copy-ready React snippet string.
  const embeds = read('pages/tools/embeds.js');
  const embedInline = embeds.split('\n').filter((line) => line.includes('style={{'));
  assert.equal(embedInline.length, 1);
  assert.match(embedInline[0], /return `<div className="smarter-poker-widget">/);
});

test('the preflop range matrix renders through the shell for the index and every position page', () => {
  const hub = read(PREFLOP.hub);
  assert.match(hub, /import ToolPageShell from '\.\.\/tools\/ToolPageShell'/);
  assert.match(hub, /<ToolPageShell\s+slug=\{isPositionalRoute \? 'preflop-ranges-position' : 'preflop-ranges'\}/);
  assert.equal((hub.match(/style=\{\{/g) || []).length, 0, `${PREFLOP.hub}: no inline style objects`);
  assertConvertedSurface(PREFLOP.hub, hub);
  // The 13x13 matrix is the shell's hand grid: three cobalt steps plus fold, with a legend.
  assert.match(hub, /className="sd-hand-grid"/);
  assert.match(hub, /className="sd-hand-legend"/);
  assert.match(hub, /aria-pressed=\{isSelected\}/);
  // Six equal position columns so SB never clips on a 390px phone.
  assert.match(read('src/components/seo/PreflopRangeMatrixHub.module.css'), /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
  // ?embed passes through to the shell so the iframe stays compact.
  assert.match(hub, /embed=\{embed\}/);
  assert.match(read('pages/tools/preflop-ranges.js'), /embed=\{isEmbed\}/);
  for (const rel of PREFLOP.pages) {
    const src = read(rel);
    assert.equal((src.match(/style=\{\{/g) || []).length, 0, `${rel}: no inline style objects`);
    assertConvertedSurface(rel, src);
  }
  const quiz = read('pages/tools/preflop-ranges/[position].js');
  assert.match(quiz, /aria-pressed=\{viewMode === 'chart'\}/);
  assert.match(quiz, /className=\{'sd-hand-cell ' \+ styles\.cell/);
});

test('the /tools directory keeps every tool and category, and each card is clickable as a whole', () => {
  const src = read('pages/tools/index.js');
  const toolCount = (src.match(/^\s{4}href: '\/tools\//gm) || []).length;
  assert.ok(toolCount >= 52, `directory lists ${toolCount} tools`);
  assert.match(src, /'All 52 Tools',\s*'Equity & GTO',\s*'Tournaments & ICM',\s*'Live Cash & Bankroll',\s*'Home Game & Utilities',/);
  assert.match(src, /\{filteredTools\.map\(\(tool\) => \(/);
  // Category filters are console buttons that expose their state.
  assert.match(src, /aria-pressed=\{isActive\}\s*onClick=\{\(\) => setActiveCategory\(cat\)\}/);
  // The card's title link stretches over the card; the other links sit above it.
  assert.match(src, /<Link href=\{tool\.href\} className=\{r1\.toolLink\}>/);
  const css = read('src/components/tools/ToolPagesR1.module.css');
  assert.match(css, /\.toolCard \{[^}]*position: relative;[^}]*cursor: pointer;/);
  assert.match(css, /\.toolLink::after \{ content: ''; position: absolute; inset: 0; z-index: 1; \}/);
  assert.match(css, /\.toolMd \{\s*position: relative;\s*z-index: 2;/);
  assert.match(css, /\.toolLaunch\.toolLaunch \{\s*position: relative;\s*z-index: 2;/);
  assert.match(css, /\.toolCard:hover, \.toolCard:focus-within \{/);
});

test('the R1 stylesheets use the approved rims and follow the colour and copy rules', () => {
  let hexCount = 0;
  for (const rel of STYLESHEETS) {
    const css = stripComments(read(rel));
    assert.doesNotMatch(css, /text-transform:\s*uppercase/, `${rel}: no uppercase transforms`);
    assert.doesNotMatch(css, /image-rendering/, `${rel}: no crisp-edges or pixelated rendering`);
    for (const [, asset] of css.matchAll(/url\('\/images\/smarterdesign\/([^']+)'\)/g)) {
      assert.match(asset, /^chrome-(readout|row|stat|active-v2)\.webp$/, `${rel}: unapproved rim asset ${asset}`);
    }
    // CSS Modules need a local class in every selector.
    for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
      for (const part of selector.split(',')) {
        if (/^\s*(from|to|\d+%)\s*$/.test(part)) continue;
        assert.match(part.replace(/:global\([^)]*\)/g, ''), /\.[a-z]/i, `${rel}: selector without a local class: ${part.trim()}`);
      }
    }
    const hexes = [...css.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi)].map((m) => m[1]);
    hexCount += hexes.length;
    for (const hex of hexes) {
      const six = hex.length <= 4 ? hex.slice(0, 3).split('').map((c) => c + c).join('') : hex.slice(0, 6);
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(six.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max - min < 0.12) continue;
      let h;
      if (max === r) h = ((g - b) / (max - min)) % 6;
      else if (max === g) h = (b - r) / (max - min) + 2;
      else h = (r - g) / (max - min) + 4;
      h = (h * 60 + 360) % 360;
      assert.ok(!(h >= 20 && h <= 70), `${rel}: #${hex} is in the yellow/gold/amber band`);
      assert.ok(!(h >= 260 && h <= 345), `${rel}: #${hex} is in the purple/violet/pink/magenta band`);
    }
  }
  assert.ok(hexCount >= 20, `expected the stylesheets' colours, found ${hexCount}`);
});
