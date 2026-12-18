/**
 * LAW: HubPageSummary is a #SmarterDesign block on every page, from one dress.
 *
 * Until 2026-12-18 the component chose between three inline style objects by
 * page key (flat default, console, #SmarterDesign). A page got the steel
 * standard only if its key was named in a list, so most of the 115 pages that
 * render it kept flat 1px cards after their own pages were rebuilt. The
 * component now has one dress, built from the shared kit classes in
 * styles/smarterdesign.css, and this law refuses each way back:
 *   - a second dress, a page-key list, or inline styles in the component;
 *   - dropping a kit class (scope, steel-rim panel, section title, tile);
 *   - uppercase text-transform, rounded corners, a colour literal (green,
 *     yellow or anything else that is not a kit token) or a see-through tile
 *     in its stylesheet;
 *   - a page passing its own dress into the component;
 *   - a stylesheet outside the two reasoned ones restyling the block;
 *   - a CSS import in the component. The first release shipped the layout as
 *     a CSS module, one more stylesheet module in the chunk graph of 115
 *     pages. Two of the three production builds that contained it ran out of
 *     memory on Vercel's 8 GB machine. The cause was not isolated (that build
 *     runs at its limit), so the one variable the release added was removed:
 *     the layout is a section of the global styles/tools-smarterdesign.css.
 * Record: docs/changelog/2026-12-18-hub-summary-on-smarterdesign.md
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const COMPONENT = 'src/components/seo/HubPageSummary.js';
const SHEET = 'styles/tools-smarterdesign.css';
const KIT = 'styles/smarterdesign.css';
const src = read(COMPONENT);
// Everything after the copy table: the lookup helpers and the render.
const render = src.slice(src.indexOf('export default function HubPageSummary('));
const code = src.slice(src.indexOf('const PATH_ALIAS_MAP'));
// The block's layout is one marked section of the shared global sheet.
const sheetFile = read(SHEET);
const sectionStart = sheetFile.indexOf('/* ── HubPageSummary ');
const sectionEnd = sheetFile.indexOf('/* ── End HubPageSummary ');
const sheet = stripComments(sheetFile.slice(sectionStart, sectionEnd));
const kit = read(KIT);

function walk(rel, keep, out = []) {
  for (const name of readdirSync(path.join(root, rel))) {
    if (name === 'node_modules' || name === 'api' || name.startsWith('.')) continue;
    const child = `${rel}/${name}`;
    if (statSync(path.join(root, child)).isDirectory()) walk(child, keep, out);
    else if (keep.test(name)) out.push(child);
  }
  return out;
}

test('the component is built from the shared #SmarterDesign kit classes', () => {
  assert.ok(render.length > 500, 'could not find the HubPageSummary render');
  const kitMap = src.match(/export const HUB_SUMMARY_KIT_CLASSES = Object\.freeze\(\{([\s\S]*?)\}\);/);
  assert.ok(kitMap, 'HUB_SUMMARY_KIT_CLASSES must name the kit classes the block is built from');
  for (const [key, cls] of [['scope', 'smarterdesign'], ['panel', 'sd-panel'], ['title', 'sd-section-title'], ['tile', 'sd-metric']]) {
    assert.match(kitMap[1], new RegExp(`${key}:\\s*'${cls}'`), `kit class ${cls} dropped from HUB_SUMMARY_KIT_CLASSES`);
    assert.match(render, new RegExp(`HUB_SUMMARY_KIT_CLASSES\\.${key}\\b`), `the render no longer uses the ${cls} kit class`);
    // The class has to exist in the shared sheet, and _app has to ship that sheet.
    assert.match(kit, new RegExp(`\\.${cls}\\b[^{}]*\\{`), `${KIT} no longer defines .${cls}`);
  }
  assert.match(read('pages/_app.js'), /^import '\.\.\/styles\/smarterdesign\.css';$/m, 'pages/_app.js must import styles/smarterdesign.css');
  assert.match(read('pages/_app.js'), /^import '\.\.\/styles\/tools-smarterdesign\.css';$/m, 'pages/_app.js must import styles/tools-smarterdesign.css (the block layout)');
  assert.match(kit, /\.sd-masthead, \.sd-panel[^{]*\{[^}]*border-image:\s*url\('\/images\/smarterdesign\/chrome-readout\.webp'\)/, '.sd-panel lost its steel rim');
  assert.match(kit, /\.sd-metric \{[^}]*border-image:\s*url\('\/images\/smarterdesign\/chrome-stat\.webp'\)/, '.sd-metric lost its chrome-stat rim');
  assert.match(kit, /\.sd-metric \{[^}]*background:\s*var\(--sd-navy/, '.sd-metric must keep a solid ground');
});

test('the component has one dress: no inline styles, no page-key list, no second style set', () => {
  assert.doesNotMatch(render, /\bstyle=\{/, 'HubPageSummary must not carry inline styles; use the kit classes and its CSS module');
  for (const banned of ['defaultStyles', 'consoleStyles', 'smarterDesignStyles', 'usesConsoleDress', 'usesSmarterDesignDress', 'CONSOLE_DRESS_PAGES']) {
    assert.ok(!code.includes(banned), `${banned} is back: the block has one dress for every page`);
  }
  assert.doesNotMatch(code, /borderRadius|textTransform|boxShadow|backdropFilter/, 'style-object properties in the component: styling lives in the CSS module');
  // The dress never depends on the page: no class is chosen by key.
  assert.doesNotMatch(render, /className=\{[^}]*\?[^}]*:/, 'a class chosen by condition is a second dress');
  assert.match(render, /data-hub-summary=\{page\}/, 'the render sweep finds the block by data-hub-summary');
});

test('the component imports no stylesheet: its layout is one section of the global sheet', () => {
  assert.doesNotMatch(src, /^import\s+[^;]*\.css['"];?$/m,
    'HubPageSummary must not import CSS. A CSS module here enters the chunk graph of all 115 pages; on 2026-12-18 two of three production builds that had one ran out of memory. Put layout in the HubPageSummary section of styles/tools-smarterdesign.css');
  assert.ok(sectionStart > 0 && sectionEnd > sectionStart, `${SHEET} lost its HubPageSummary section markers`);
  for (const hook of ['sd-hub-summary', 'sd-hub-summary__head', 'sd-hub-summary__title', 'sd-hub-summary__lead', 'sd-hub-summary__list', 'sd-hub-summary__tile', 'sd-hub-summary__link', 'sd-hub-summary__text', 'sd-hub-summary__terms', 'sd-hub-summary__legal']) {
    assert.match(render, new RegExp(`\\b${hook}\\b`), `the render lost its ${hook} class`);
    assert.match(sheet, new RegExp(`\\.${hook}\\b`), `the sheet lost its .${hook} rule`);
  }
  // Every rule of the section is scoped to the block.
  for (const m of sheet.matchAll(/(^|})\s*([^{}]+)\{/g)) {
    for (const sel of m[2].split(',')) assert.match(sel.trim(), /^\.sd-hub-summary\b/, `rule not scoped to the block: ${sel.trim()}`);
  }
});

test('the stylesheet uses kit tokens only: no uppercase, no rounded corners, no colour literal, nothing see-through', () => {
  assert.doesNotMatch(sheet, /text-transform:\s*(uppercase|lowercase)/i, 'forward-facing text is Title Case at source, never transformed');
  assert.doesNotMatch(sheet, /font-variant(-caps)?:\s*(all-)?small-caps/i);
  for (const m of sheet.matchAll(/border-radius:\s*([^;]+);/g)) assert.match(m[1].trim(), /^0(px)?$/, `rounded corner in ${SHEET}: ${m[0]}`);
  assert.doesNotMatch(sheet, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\b(green|yellow|gold|lime|amber|lightblue|skyblue|powderblue)\b/i,
    `${SHEET} carries a colour literal. Read a kit token (var(--sd-...)) instead, so no green, yellow or off-palette blue can arrive here`);
  for (const m of sheet.matchAll(/color:\s*([^;]+);/g)) assert.match(m[1].trim(), /^var\(--sd-[a-z-]+\)$/, `colour must be a kit token: ${m[0]}`);
  assert.doesNotMatch(sheet, /\bopacity:|backdrop-filter|background(-color)?:\s*(transparent|none)/, 'a tile or panel must stay solid: nothing shows through it');
  assert.doesNotMatch(sheet, /\bbackground(-color|-image)?:/, 'grounds come from .sd-panel and .sd-metric, not from this sheet');
  assert.doesNotMatch(sheet, /\bborder(-image)?:/, 'rims come from .sd-panel and .sd-metric, not from this sheet');
  // Nothing wider than the screen: tracks may shrink to the container.
  assert.match(sheet, /grid-template-columns:\s*repeat\(auto-fit, minmax\(min\(100%, 280px\), 1fr\)\)/, 'link tiles must be able to shrink below 280px');
  assert.match(sheet, /\.sd-hub-summary \.sd-hub-summary__link \{[^}]*min-height:\s*44px/, 'each link keeps a 44px touch target');
});

test('no page dresses the block itself, and every page that imports it renders it', () => {
  const pages = walk('pages', /\.(js|jsx|tsx)$/);
  const users = pages.filter((rel) => /<HubPageSummary[\s/>]/.test(read(rel)));
  assert.ok(users.length >= 110, `expected about 115 pages rendering HubPageSummary, found ${users.length}`);
  const dressed = [];
  for (const rel of users) {
    for (const m of read(rel).matchAll(/<HubPageSummary\b([^>]*)\/>/g)) {
      const props = [...m[1].matchAll(/\b([a-zA-Z]+)=/g)].map((p) => p[1]);
      for (const p of props) if (!['page', 'path', 'as'].includes(p)) dressed.push(`${rel}: ${p}`);
    }
  }
  assert.deepEqual(dressed, [], 'HubPageSummary takes page, path and as only; its look is not a page decision');
});

test('only the two reasoned stylesheets restyle the block', () => {
  // Poker Near Me prints it inside its painted panel, so the block's own frame
  // stands down there; the Trivia help sheet removes the outer padding only.
  const ALLOWED = new Set([
    SHEET,
    'src/styles/worlds/poker-near-me-lobby.css',
  ]);
  const offenders = [...walk('src', /\.(css|js|jsx)$/), ...walk('styles', /\.css$/), ...walk('pages', /\.(js|jsx)$/)]
    .filter((rel) => rel !== COMPONENT && !ALLOWED.has(rel))
    .filter((rel) => /sd-hub-summary|data-hub-summary/.test(read(rel)));
  assert.deepEqual(offenders, [], 'restyle HubPageSummary at its source, not from another file');
  const trivia = read('src/components/trivia/TriviaLobby.module.css');
  assert.doesNotMatch(trivia, /\.helpSummary :global\(section\)/, 'a descendant selector here strips the padding and ground from the panels inside the summary');
  // The same rule in the shared Trivia help sheet (every other Trivia page).
  assert.doesNotMatch(read('src/styles/worlds/trivia-console.css'), /\.tc-help-body section\b/, 'use .tc-help-body > section: the panels inside the summary keep their padding and solid ground');
});
