/**
 * LAW: the postflop and live cash tool pages (rollout batch R5) and the four
 * shared conversion components they render are #SMARTERDESIGN surfaces
 * (docs/SMARTERDESIGN.md) and stay that way.
 *
 * Why this exists: until 2026-12-17 these eleven pages were hand-styled with
 * 49 to 79 inline style objects each: flat dark boxes with 1px borders, flat
 * cyan buttons, uppercase metric labels, a breadcrumb row of their own and no
 * image header, and green / red / cyan used for inputs, pot sizes and table
 * columns that were neither gains nor losses. Four shared pieces they render
 * on every page (and that render on hub, learn and directory pages too) were
 * left flat by the pilot: FaqSection drew itself with inline style objects
 * and flat 1px question boxes, the unlock gate and conversion CTA uppercased
 * their eyebrow labels through SmarterSeoKit, the gate's welcome ribbon was an
 * inline-styled flat strip, and the fixed "Save Progress" bar was a flat box
 * with a flat cyan button. Batch R5 moved the pages onto ToolPageShell and
 * the .sd-* sources (page-only pieces in ToolPagesR5.module.css) and
 * converted the shared pieces at source. This law keeps:
 *
 *   1. every R5 page rendering through the shell with its own slug, the shell
 *      owning <main>, the breadcrumb and the one h1, and no inline style left;
 *   2. inputs and selects as console controls, results as .sd-metric tiles,
 *      every table stacking on phones with a label on every cell;
 *   3. green and red only on real gains and losses (EV signs);
 *   4. header art for every page whose seal and scene files exist;
 *   5. the batch stylesheet following the standard (local selectors, approved
 *      rims, no uppercase, no yellow / gold / purple / pink hues);
 *   6. the shared components converted at source, keeping their pinned
 *      behaviour: FaqSection's class stays exactly "faq-section", the sticky
 *      bar stays fixed and sits above the footer's published height.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
// Opening JSX tags by name, read brace-aware so `{a >= b}` inside an
// attribute does not end the tag early.
const openTags = (src, name) => {
  const tags = [];
  for (const m of src.matchAll(new RegExp(`<${name}\\b`, 'g'))) {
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
const hueOf = (hex) => {
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 0.12) return null; // greys carry no hue
  let h;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  return (h * 60 + 360) % 360;
};
const assertNoBannedHues = (css, where) => {
  const hexes = [...css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1]);
  for (const hex of hexes) {
    const h = hueOf(hex);
    if (h === null) continue;
    assert.ok(!(h >= 20 && h <= 70), `${where}: #${hex} is in the yellow/gold/amber band`);
    assert.ok(!(h >= 260 && h <= 345), `${where}: #${hex} is in the purple/violet/pink/magenta band`);
  }
  return hexes.length;
};

const R5_PAGES = [
  'side-pot-calculator',
  'board-texture-analyzer',
  'straddle-calculator',
  'multiway-all-in-calculator',
  'spr-calculator',
  'rake-calculator',
  'iso-calculator',
  '3bet-calculator',
  'multi-street-ev-calculator',
  'bluff-catching-calculator',
  'geometric-bet-calculator',
];
// Pages whose embed view (?embed=true) must keep the compact shell.
const EMBED_PAGES = [
  'board-texture-analyzer',
  'straddle-calculator',
  'multiway-all-in-calculator',
  'iso-calculator',
  'multi-street-ev-calculator',
  'bluff-catching-calculator',
];
const R5_CSS = 'src/components/tools/ToolPagesR5.module.css';

test('the R5 list is complete and every page file exists', () => {
  assert.ok(R5_PAGES.length >= 11, `expected the 11 R5 pages, found ${R5_PAGES.length}`);
  for (const slug of R5_PAGES) {
    assert.ok(existsSync(path.join(root, 'pages/tools', `${slug}.js`)), `pages/tools/${slug}.js is missing`);
  }
});

test('every R5 page renders through ToolPageShell with no inline style objects', () => {
  for (const slug of R5_PAGES) {
    const rel = `pages/tools/${slug}.js`;
    const src = read(rel);
    assert.match(src, /import ToolPageShell from '\.\.\/\.\.\/src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${slug}"`), `${rel} renders through the shell with its own slug`);
    assert.match(src, /helpAnswer=\{directAnswer\}/, `${rel}: the "?" carries the page's direct answer`);
    assert.match(src, /faqs=\{[A-Z_]+FAQS\}/, `${rel}: the help carries the page's FAQs`);
    assert.equal((src.match(/style=\{\{/g) || []).length, 0, `${rel}: converted surfaces use classes, not inline style objects`);
    assert.doesNotMatch(src, /textTransform/, `${rel}: labels are Title Case at source, not transformed`);
    assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
    assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
    assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1 from the heading prop`);
    assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
    assert.doesNotMatch(stripComments(src), /[\u2013\u2014~]/, `${rel}: no en or em dash or tilde`);
  }
  for (const slug of EMBED_PAGES) {
    const src = read(`pages/tools/${slug}.js`);
    assert.match(src, /embed=\{isEmbed\}/, `${slug}: the embed view keeps the compact shell`);
    assert.match(src, /intro=\{isEmbed \? null :/, `${slug}: no intro inside an embed`);
  }
});

test('R5 controls are console controls, results are metric tiles and tables stack', () => {
  for (const slug of R5_PAGES) {
    const rel = `pages/tools/${slug}.js`;
    const src = read(rel);
    assert.match(src, /className="sd-metric"/, `${rel}: results are .sd-metric tiles`);
    // The board texture readouts are classifications (words), not figures.
    if (slug !== 'board-texture-analyzer') assert.match(src, /sd-metric-unit/, `${rel}: headline figures carry their units`);
    else assert.match(src, /sd-metric-status/, `${rel}: word readouts use the status size`);
    for (const tag of openTags(src, 'input')) {
      if (/type="checkbox"/.test(tag)) continue;
      assert.match(tag, /className="sd-input"/, `${rel}: ${tag.slice(0, 80)}`);
    }
    for (const tag of openTags(src, 'select')) {
      assert.match(tag, /className=(\{'sd-select|"sd-select")/, `${rel}: ${tag.slice(0, 80)}`);
    }
    const tables = openTags(src, 'table');
    for (const table of tables) {
      assert.match(table, /className="sd-tool-table sd-stack"/, `${rel}: every table stacks on phones`);
    }
    for (const td of openTags(src, 'td')) {
      assert.match(td, /data-label="[^"]+"/, `${rel}: each stacked cell keeps its heading (${td.slice(0, 80)})`);
    }
    for (const button of openTags(src, 'button')) {
      assert.match(button, /className=\{?['"`]sd-button|className=\{'sd-button/, `${rel}: ${button.slice(0, 80)}`);
    }
    // Related links and shortcuts are console buttons.
    for (const link of openTags(src, 'Link')) {
      assert.match(link, /className="sd-button( sd-primary)?"/, `${rel}: ${link.slice(0, 80)}`);
    }
  }
  // The board texture presets expose their selection to assistive technology.
  assert.match(read('pages/tools/board-texture-analyzer.js'), /aria-pressed=\{analysis\.flopString\.toLowerCase\(\) === preset\.id\.toLowerCase\(\)\}/);
  // The side pot folded checkbox is a labelled 44px console row.
  assert.match(read('pages/tools/side-pot-calculator.js'), /<label className=\{r5\.check\}>/);
});

test('green and red appear only on real gains and losses', () => {
  for (const slug of R5_PAGES) {
    const src = read(`pages/tools/${slug}.js`);
    const uses = [...src.matchAll(/r5\.(gain|loss)/g)].length;
    if (!uses) continue;
    // Every use sits on an EV sign or an error line.
    for (const m of src.matchAll(/r5\.(gain|loss)/g)) {
      const line = src.slice(src.lastIndexOf('\n', m.index), src.indexOf('\n', m.index));
      assert.match(line, /isPositive|isProfitableCall|isPositiveEv|role="alert"|sd-tool-notice/, `${slug}: ${line.trim()}`);
    }
  }
});

test('every R5 page has header art whose seal and scene exist', () => {
  for (const slug of R5_PAGES) {
    const art = toolHeaderArtFor(slug);
    assert.ok(art, `${slug} has no header art entry`);
    assert.match(art.fit, /^(specific|stand-in)$/);
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
      assert.ok(existsSync(file), `${slug}: ${art.art}-${part}.webp does not exist`);
    }
  }
});

test('the R5 stylesheet follows the standard', () => {
  for (const slug of R5_PAGES) {
    assert.match(read(`pages/tools/${slug}.js`), /import r5 from '\.\.\/\.\.\/src\/components\/tools\/ToolPagesR5\.module\.css'/);
  }
  const css = stripComments(read(R5_CSS));
  for (const [, selector] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const part of selector.split(',')) {
      if (/^\s*(from|to|\d+%)\s*$/.test(part)) continue;
      assert.match(part.replace(/:global\([^)]*\)/g, ''), /\.[a-z]/i, `module selector without a local class: ${part.trim()}`);
    }
  }
  assert.doesNotMatch(css, /text-transform:\s*uppercase/);
  assert.doesNotMatch(css, /image-rendering/);
  for (const [, asset] of css.matchAll(/url\('\/images\/smarterdesign\/([^']+)'\)/g)) {
    assert.match(asset, /^chrome-(readout|row|stat|active-v2)\.webp$/, `unapproved rim asset ${asset}`);
  }
  assert.ok(assertNoBannedHues(css, R5_CSS) >= 15, 'expected the stylesheet colours');
});

test('the shared conversion components are converted at source and keep their behaviour', () => {
  // FaqSection: no inline style objects; the class names other sheets and
  // speakable selectors read are unchanged; presentation is global CSS.
  const faq = read('src/components/seo/FaqSection.js');
  assert.equal((faq.match(/style=\{/g) || []).length, 0, 'FaqSection draws itself from styles/tools-smarterdesign.css');
  assert.match(faq, /<section id=\{id\} className="faq-section" aria-labelledby=\{headingId\}>/);
  assert.match(faq, /className="faq-item"/);
  assert.match(faq, /className="faq-question"/);
  assert.match(faq, /className="faq-answer"/);
  assert.doesNotMatch(faq, /<details/, 'answers stay visible without a click');
  const toolsCss = stripComments(read('styles/tools-smarterdesign.css'));
  assert.match(toolsCss, /\.faq-section \{[^}]*chrome-readout\.webp/, 'the FAQ is a steel panel');
  assert.match(toolsCss, /\.faq-section \.faq-item \{[^}]*chrome-stat\.webp/, 'each question is a steel sub-panel');

  // Unlock gate and conversion CTA: Title Case labels, never uppercased.
  const kit = stripComments(read('src/components/seo/SmarterSeoKit.module.css'));
  for (const cls of ['eyebrowTag', 'unlockLockBadge', 'unlockRibbon']) {
    const rule = kit.match(new RegExp(`\\.${cls} \\{[^}]*\\}`));
    assert.ok(rule, `.${cls} exists`);
    assert.doesNotMatch(rule[0], /text-transform/, `.${cls} is Title Case at source`);
  }
  const gate = read('src/components/seo/SmarterAccountUnlockGate.jsx');
  assert.equal((gate.match(/style=\{/g) || []).length, 0, 'the gate has no inline style objects');
  assert.match(gate, /data-testid="unlock-gate-welcome-ribbon" className=\{styles\.unlockRibbon\}/);
  assert.match(read('src/components/seo/SmarterConversionCta.jsx'), /className=\{styles\.eyebrowTag\}/);

  // The fixed Save Progress bar: a steel panel, cobalt primary action, a
  // labelled 44px dismiss, fixed above the footer's published height.
  const sticky = read('src/components/seo/SmarterMobileStickyCta.jsx');
  assert.match(sticky, /import styles from '\.\/SmarterMobileStickyCta\.module\.css'/, 'its CSS ships with the bar, not in the _app budget');
  assert.match(sticky, /className=\{'smarterdesign sd-panel ' \+ styles\.bar\}/);
  assert.match(sticky, /className=\{'sd-button sd-primary ' \+ styles\.action\}/);
  assert.match(sticky, /aria-label="Dismiss Mobile Signup Bar"/);
  assert.equal((sticky.match(/style=\{\{/g) || []).length, 1, 'only the pinned 44px touch target stays inline');
  const stickyCss = stripComments(read('src/components/seo/SmarterMobileStickyCta.module.css'));
  const stickyRule = stickyCss.match(/\.bar\.bar \{[^}]*\}/);
  assert.ok(stickyRule, 'the bar has its rule');
  assert.match(stickyRule[0], /position: fixed;/);
  assert.match(stickyRule[0], /bottom: calc\(max\(var\(--sp-footer-height, 0px\), env\(safe-area-inset-bottom, 0px\)\) \+ 8px\);/, 'it sits on top of the footer, never over it');
  assert.match(read('src/components/ui/BottomNavBar.jsx'), /setProperty\('--sp-footer-height'/, 'the footer still publishes the height the bar reads');
  assertNoBannedHues(stickyCss, 'SmarterMobileStickyCta.module.css');
  assert.doesNotMatch(stickyCss, /text-transform:\s*uppercase/);

  assert.ok(assertNoBannedHues(toolsCss, 'styles/tools-smarterdesign.css') >= 20);
  assert.doesNotMatch(toolsCss + kit.replace(/\.(statLabel|sheetDivider|sheetTrustStrip) \{[^}]*\}/g, ''), /text-transform:\s*uppercase/);
});
