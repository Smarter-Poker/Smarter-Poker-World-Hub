/**
 * LAW: a calculator has ONE place where its numbers are computed.
 *
 * Why this exists (December 17 audit of every tool on /tools): almost every wrong
 * number had the same shape. The page, its Markdown twin, the share card, the MCP
 * tool and the stream command each carried their own copy of the arithmetic, so a
 * fix to one left the others wrong, and nothing compared them. This file pins the
 * structure that makes that class of defect impossible to reintroduce quietly:
 *
 *   1. every calculator on /tools has one module under src/lib/poker/tools/
 *   2. the page imports that module
 *   3. at least one machine surface imports the same module (never its own copy)
 *   4. every calculator is exercised by a law test that names it
 *   5. a query value of 0 is a value: no `Number(x) || <default>` inside a module
 *   6. claims that were retired because they were untrue do not come back in the
 *      catalogue copy (titles, feeds, embeds, crawler files)
 *
 * The numbers themselves are pinned by __tests__/calculator-audit-*.law.test.mjs
 * and __tests__/satellite-seat-math-is-exact-icm.law.test.mjs.
 * See docs/changelog/2026-12-17-every-calculator-audited.md.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_METHODS } from '../src/content/tools/toolMethods.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// A calculator whose module is not src/lib/poker/tools/<slug>.mjs says so here, with the reason.
const MODULE_OVERRIDE = {
  // Exact Malmuth-Harville seat math predates the tools/ directory.
  'satellite-calculator': 'src/lib/poker/satelliteIcm.mjs',
  // Static rule placards: there is no arithmetic to share.
  'mixed-game-placards': null,
};
// A page that renders through another page file: the import is checked there.
const PAGE_OVERRIDE = {
  'icm-calculator': 'pages/hub/training/icm-calculator.js',
  // The live odds page runs the interactive engine; the module feeds the machine
  // surfaces and the generated matchup tables, and the C1 law test compares the two.
  'poker-odds-calculator': null,
};
const SHARED_SURFACES = [
  'src/lib/seo/markdownIngestion.mjs',
  'src/lib/seo/solvedSpotEngine.js',
  'src/lib/mcp/mcpServer.mjs',
  'pages/api/stream/cmd.js',
];

const slugs = Object.keys(TOOL_METHODS);
const moduleFor = (slug) =>
  Object.prototype.hasOwnProperty.call(MODULE_OVERRIDE, slug) ? MODULE_OVERRIDE[slug] : `src/lib/poker/tools/${slug}.mjs`;

test('every calculator has exactly one math module, and it exists', () => {
  assert.ok(slugs.length >= 40, 'the method registry lost calculators');
  for (const slug of slugs) {
    const mod = moduleFor(slug);
    if (mod === null) continue;
    assert.ok(existsSync(path.join(root, mod)), `${slug}: no module at ${mod}. Put the arithmetic there, not in the page.`);
  }
});

test('every calculator page imports its module instead of carrying its own arithmetic', () => {
  for (const slug of slugs) {
    const mod = moduleFor(slug);
    if (mod === null) continue;
    const page = Object.prototype.hasOwnProperty.call(PAGE_OVERRIDE, slug) ? PAGE_OVERRIDE[slug] : `pages/tools/${slug}.js`;
    if (page === null) continue;
    assert.ok(read(page).includes(path.basename(mod)), `${page} does not import ${mod}`);
  }
});

test('every module is used by at least one machine surface, so the twins cannot drift', () => {
  const surfaces = SHARED_SURFACES.map((rel) => [rel, read(rel)]);
  for (const slug of slugs) {
    const mod = moduleFor(slug);
    if (mod === null) continue;
    const users = surfaces.filter(([, src]) => src.includes(path.basename(mod))).map(([rel]) => rel);
    assert.ok(users.length >= 1, `${mod} is imported by no Markdown, share-card, MCP or stream surface`);
  }
});

test('every calculator is named by a law test that checks its numbers', () => {
  const lawSources = readdirSync(path.join(root, '__tests__'))
    .filter((f) => /^calculator-audit-.*\.law\.test\.mjs$/.test(f) || f === 'satellite-seat-math-is-exact-icm.law.test.mjs')
    .map((f) => read(`__tests__/${f}`))
    .join('\n');
  for (const slug of slugs) {
    const mod = moduleFor(slug);
    const named = lawSources.includes(slug) || (mod && lawSources.includes(path.basename(mod)));
    assert.ok(named, `${slug} has no law test. Add one that compares it with an independent reference.`);
  }
});

test('zero is a value inside a calculator module', () => {
  // The two allowed lines default a COUNT that cannot be zero (players to the flop).
  const ALLOWED = new Set(['straddle-calculator.mjs:const n = clamp(Math.round(Number(playersToFlop) || 2), 2, 10);']);
  const dir = path.join(root, 'src/lib/poker/tools');
  const offenders = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs') && !n.includes('.generated') && !n.includes('.data.'))) {
    for (const line of readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      if (/Number\([^()]*\)\s*\|\|\s*[1-9]/.test(line) && !ALLOWED.has(`${f}:${line.trim()}`)) offenders.push(`${f}: ${line.trim()}`);
    }
  }
  assert.deepEqual(offenders, [], 'a typed 0 would be replaced by the default; use a finite-number check instead');
});

test('retired claims do not return in catalogue copy', () => {
  // Each phrase described something a tool never did. Left: the phrase. Right: why it was retired.
  const RETIRED = [
    ['Lock 88,000', 'satellite share card showed an invented lock stack'],
    ['3-Max Spin Push/Fold Nash', 'the heads-up chart is heads-up only'],
    ['1BB-25BB Nash', 'the generated Nash table covers 1 to 20 big blinds'],
    ['GTO C-Bet Analyzer', 'the board texture c-bet mix is a stated rule of thumb, not solver output'],
    ['GTO C-Bet Frequency Analyzer', 'same'],
    ['exact Monte Carlo', 'a sample is not exact; the odds tool says which it used'],
    ['Settlement Ledger', 'the Home Game Director has no settlement ledger'],
    ['Seat Draw & Ledger', 'the Home Game Director has no seat draw or ledger'],
    ['Returns solver C-bet frequency', 'the board texture guides carry no solver output'],
  ];
  const targets = [];
  const walk = (rel) => {
    for (const name of readdirSync(path.join(root, rel))) {
      const child = `${rel}/${name}`;
      if (statSync(path.join(root, child)).isDirectory()) walk(child);
      else if (/\.(js|jsx|mjs)$/.test(name)) targets.push(child);
    }
  };
  walk('pages');
  walk('src/lib/seo');
  walk('src/lib/mcp');
  targets.push('public/llms.txt', 'public/llms-full.txt', 'scripts/generate-llms-full.mjs');
  const hits = [];
  for (const rel of targets) {
    const src = read(rel);
    for (const [phrase, why] of RETIRED) if (src.includes(phrase)) hits.push(`${rel}: "${phrase}" (${why})`);
  }
  assert.deepEqual(hits, []);
});
