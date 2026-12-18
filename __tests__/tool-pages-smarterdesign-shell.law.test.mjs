/**
 * LAW: the /tools calculator pages are #SMARTERDESIGN surfaces
 * (docs/SMARTERDESIGN.md), and stay that way.
 *
 * Why this exists: on 2026-12-17 all calculator pages under pages/tools were
 * hand-styled with inline style objects (flat dark boxes, flat cyan buttons,
 * uppercase eyebrows, green and red used for things that were neither gains
 * nor losses), had no image header, and their three shared components (the
 * preset and share bar, the cloud-save bar and the citation box) each drew
 * their own flat look. The owner's standard is that nothing looks cheap or
 * flat: steel rims, cobalt selection, the Cashier image header with the one
 * painted "?". The pilot moved three pages onto ToolPageShell and the shared
 * components onto the .sd-* sources. This law keeps:
 *
 *   1. every calculator slug owning header art whose seal and scene exist,
 *      with an honest specific / stand-in label;
 *   2. the shell rendering the Cashier header with its breadcrumb above it;
 *   3. the converted pages free of inline style objects;
 *   4. the shared components on the .sd-* classes, selection exposed with
 *      aria-pressed, and the standard's colour rules in the new stylesheet.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_METHODS } from '../src/content/tools/toolMethods.mjs';
import { TOOL_HEADER_ART, TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const PILOT_PAGES = [
  'heads-up-push-fold-calculator',
  'pot-odds-calculator',
  'poker-tax-calculator',
];
const SHARED = {
  presets: 'src/components/tools/CalculatorShareAndPresets.js',
  saveBar: 'src/components/seo/SmarterCalculatorSaveBar.jsx',
  citation: 'src/components/seo/CitationBacklinkBox.js',
  alertBar: 'src/components/seo/SmarterScheduleAlertBar.jsx',
  embedBox: 'src/components/seo/SmarterScheduleEmbedBox.jsx',
  aiLauncher: 'src/components/seo/AiPromptLauncher.js',
};

test('every calculator slug has header art whose seal and scene files exist', () => {
  const slugs = Object.keys(TOOL_METHODS);
  // 46 method entries on 2026-12-17; fewer means a moved folder, not a pass.
  assert.ok(slugs.length >= 46, `found only ${slugs.length} calculator slugs in TOOL_METHODS`);
  for (const slug of slugs) {
    const art = toolHeaderArtFor(slug);
    assert.ok(art, `${slug} has no entry in src/content/tools/toolHeaderArt.mjs`);
    assert.match(art.fit, /^(specific|stand-in)$/, `${slug}: fit must say specific or stand-in`);
    assert.ok(typeof art.shortTitle === 'string' && art.shortTitle.trim().length >= 3, `${slug}: a header title`);
    assert.ok(art.shortTitle.length <= 24, `${slug}: header title "${art.shortTitle}" is too long for the phone header`);
    assert.doesNotMatch(art.shortTitle, /[~\u2013\u2014]/, `${slug}: no tilde or dashes in the header title`);
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${art.art}-${part}.webp`);
      assert.ok(existsSync(file), `${slug}: ${art.art}-${part}.webp does not exist`);
    }
  }
  // No art entry for a page that has no method entry: the map follows the pages.
  for (const slug of Object.keys(TOOL_HEADER_ART)) {
    assert.ok(Object.prototype.hasOwnProperty.call(TOOL_METHODS, slug), `art for unknown slug ${slug}`);
  }
  // The label is honest: an art pair can be the specific match for one tool at most.
  const specificByArt = new Map();
  for (const [slug, { art, fit }] of Object.entries(TOOL_HEADER_ART)) {
    if (fit !== 'specific') continue;
    assert.ok(!specificByArt.has(art), `${art} is called specific for both ${specificByArt.get(art)} and ${slug}`);
    specificByArt.set(art, slug);
  }
});

test('ToolPageShell renders the Cashier header with the breadcrumb above it and help behind the "?"', () => {
  const shell = read('src/components/tools/ToolPageShell.jsx');
  assert.match(shell, /import BankrollImageHeader from '\.\.\/bankroll\/BankrollImageHeader'/);
  assert.match(shell, /toolHeaderArtFor\(slug\)/);
  assert.match(shell, /className=\{'smarterdesign sd-tool-page ' \+ styles\.page/, 'the page body sits in the .smarterdesign scope');
  assert.match(shell, /import styles from '\.\/ToolPageShell\.module\.css'/, 'the layout ships with the shell, not in _app');
  // Breadcrumb first, then the header: never a return link inside the frame.
  const crumb = shell.indexOf('aria-label="Breadcrumb"');
  const header = shell.indexOf('<BankrollImageHeader');
  assert.ok(crumb > 0 && header > crumb, 'the breadcrumb row renders above the image header');
  // The header element runs to its own closing line (`          />`), past the help JSX.
  const headerEnd = shell.indexOf('\n          />', header);
  assert.ok(headerEnd > header, 'the image header element closes on its own line');
  const headerJsx = shell.slice(header, headerEnd);
  assert.doesNotMatch(headerJsx, /Breadcrumb|Back To/, 'nothing navigational inside the image header');
  // The help carries the page's own answer, its method and its FAQs.
  assert.match(headerJsx, /faqs=\{faqs\}/);
  assert.match(headerJsx, /helpAnswer/);
  assert.match(headerJsx, /method\.method/);
  assert.match(headerJsx, /section=\{`tool-\$\{slug\}`\}/, 'help never falls back to a Bankroll guide that shares the art name');
  // The page keeps its own h1 (its SEO heading); the header title is not a second h1.
  assert.match(headerJsx, /heading="p"/);
  assert.match(shell, /<h1 id=\{`\$\{slug\}-title`\} className=\{'sd-tool-h1 ' \+ styles\.h1\}>\{heading\}<\/h1>/);
  // Embedded pages stay compact: no breadcrumb and no header.
  assert.match(shell, /\{!embed && \(\s*<nav aria-label="Breadcrumb"/);
  assert.match(shell, /\{!embed && art && \(\s*<BankrollImageHeader/);
});

test('the pilot pages render through ToolPageShell and carry no inline style objects', () => {
  for (const slug of PILOT_PAGES) {
    const rel = `pages/tools/${slug}.js`;
    const src = read(rel);
    assert.match(src, /import ToolPageShell from '\.\.\/\.\.\/src\/components\/tools\/ToolPageShell'/, `${rel} imports the shell`);
    assert.match(src, new RegExp(`<ToolPageShell\\s+slug="${slug}"`), `${rel} renders through the shell with its own slug`);
    assert.equal((src.match(/style=\{\{/g) || []).length, 0, `${rel}: converted surfaces use classes, not inline style objects`);
    assert.doesNotMatch(src, /<main\b/, `${rel}: the shell owns <main>`);
    assert.doesNotMatch(src, /aria-label="Breadcrumb"/, `${rel}: the shell owns the breadcrumb`);
    assert.equal((src.match(/<h1\b/g) || []).length, 0, `${rel}: the shell renders the one h1 from the heading prop`);
    // Results are metric tiles with units; tables stack on phones.
    assert.match(src, /className="sd-metric"/, `${rel}: results are .sd-metric tiles`);
    assert.match(src, /sd-metric-value/, `${rel}: metric values`);
    for (const table of src.match(/<table\b[^>]*>/g) || []) {
      assert.match(table, /className="sd-tool-table sd-stack/, `${rel}: every table stacks on phones`);
    }
    const tds = src.match(/<td\b[^>]*>/g) || [];
    for (const td of tds) assert.match(td, /data-label="/, `${rel}: each stacked cell keeps its heading (${td})`);
    // Inputs and selects are console controls.
    for (const control of src.match(/<(input|select)\b[^>]*>/g) || []) {
      assert.match(control, /className="sd-(input|select)"/, `${rel}: ${control.slice(0, 60)}`);
    }
    assert.doesNotMatch(src, /&apos;/, `${rel}: no &apos; in JSX text`);
    assert.doesNotMatch(stripComments(src), /[\u2013\u2014]/, `${rel}: no en or em dash`);
  }
  // The heads-up grid keeps its action word for every cell (screen readers on phones).
  const hu = read('pages/tools/heads-up-push-fold-calculator.js');
  assert.match(hu, /className=\{'sd-hand-cell' \+ \(cell\.active \? ' is-active' : ''\)\}/);
  assert.match(hu, /<span className="sd-hand-action">/);
});

test('the shared calculator components use the .sd-* sources', () => {
  for (const [name, rel] of Object.entries(SHARED)) {
    const src = read(rel);
    assert.match(src, /className=(["'`{])[^>]*smarterdesign sd-panel/, `${name}: root is a .smarterdesign steel panel`);
    assert.match(src, /sd-button/, `${name}: console buttons`);
  }
  const presets = read(SHARED.presets);
  assert.equal((presets.match(/style=\{\{/g) || []).length, 0, 'CalculatorShareAndPresets: no inline style objects');
  assert.match(presets, /className="sd-button"\s+aria-pressed=\{isActive\}/, 'selected preset is cobalt and exposed with aria-pressed');
  assert.match(presets, /className="sd-button sd-primary"/, 'the main share action is the primary');
  assert.doesNotMatch(presets, /textTransform/, 'labels are Title Case at source, not transformed');
  const citation = read(SHARED.citation);
  assert.equal((citation.match(/style=\{\{/g) || []).length, 0, 'CitationBacklinkBox: no inline style objects');
  assert.match(citation, /className="sd-button sd-primary"/);
  const saveBar = read(SHARED.saveBar);
  assert.equal((saveBar.match(/style=\{\{/g) || []).length, 0, 'SmarterCalculatorSaveBar: no inline style objects');
  assert.match(saveBar, /className="sd-save-milestone"/);
  assert.match(read(SHARED.alertBar), /className="sd-button sd-primary"/);
  assert.equal((read(SHARED.aiLauncher).match(/style=\{\{/g) || []).length, 0, 'AiPromptLauncher: no inline style objects');
  // The embed box keeps only the two values its own law pins (square corner, 44px).
  const embedInline = read(SHARED.embedBox).match(/style=\{\{[^}]*\}\}/g) || [];
  assert.deepEqual(embedInline, ['style={{ borderRadius: 0 }}', 'style={{ minHeight: 44 }}']);
});

test('the tools stylesheets load where they belong and follow the colour and copy rules', () => {
  const app = read('pages/_app.js');
  const sd = app.indexOf("import '../styles/smarterdesign.css';");
  const tools = app.indexOf("import '../styles/tools-smarterdesign.css';");
  assert.ok(sd > 0 && tools > sd, 'tools-smarterdesign.css loads right after smarterdesign.css');
  // The shell's layout is a CSS module: no page-only rule in the global sheet.
  assert.doesNotMatch(app, /ToolPageShell\.module\.css/);
  const globalCss = stripComments(read('styles/tools-smarterdesign.css'));
  assert.doesNotMatch(globalCss, /\.sd-(tool-page|tool-main|hand-|input|select|stack)/, 'page-only rules live in ToolPageShell.module.css');
  const moduleCss = stripComments(read('src/components/tools/ToolPageShell.module.css'));
  // CSS Modules need a local class in every selector: each rule hangs off .page/.main/etc.
  for (const [, selector] of moduleCss.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const part of selector.split(',')) {
      if (/^\s*(from|to|\d+%)\s*$/.test(part)) continue;
      assert.match(part.replace(/:global\([^)]*\)/g, ''), /\.[a-z]/i, `module selector without a local class: ${part.trim()}`);
    }
  }
  const css = globalCss + '\n' + moduleCss;
  assert.doesNotMatch(css, /text-transform:\s*uppercase/, 'no uppercase transforms');
  assert.doesNotMatch(css, /image-rendering/, 'no crisp-edges or pixelated rendering');
  // Every rim is one of the approved nine-slice chrome assets.
  for (const [, asset] of css.matchAll(/url\('\/images\/smarterdesign\/([^']+)'\)/g)) {
    assert.match(asset, /^chrome-(readout|row|stat|active-v2)\.webp$/, `unapproved rim asset ${asset}`);
  }
  // No yellow, gold, amber, purple, violet, lavender, pink or magenta ink:
  // every literal colour is checked by hue.
  const hexes = [...css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1]);
  assert.ok(hexes.length >= 20, `expected the stylesheet's colours, found ${hexes.length}`);
  for (const hex of hexes) {
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min < 0.12) continue; // greys and near-greys carry no hue
    let h;
    if (max === r) h = ((g - b) / (max - min)) % 6;
    else if (max === g) h = (b - r) / (max - min) + 2;
    else h = (r - g) / (max - min) + 4;
    h = (h * 60 + 360) % 360;
    assert.ok(!(h >= 20 && h <= 70), `#${hex} is in the yellow/gold/amber band`);
    assert.ok(!(h >= 260 && h <= 345), `#${hex} is in the purple/violet/pink/magenta band`);
  }
});
