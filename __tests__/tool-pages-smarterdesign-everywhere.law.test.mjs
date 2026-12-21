/**
 * LAW: every /tools page is a #SmarterDesign page, with one image header.
 *
 * The pilot and five rollout batches (2026-12-17/18) moved every page under
 * pages/tools onto ToolPageShell. Each batch pinned its own pages; this law
 * pins the whole directory, so a NEW tools page cannot be added flat, and the
 * failure modes found while integrating cannot come back:
 *   - a page kept the old SmarterSeoMasthead scene under the shell's header,
 *     so it showed two header images (the odds template, 150 pages);
 *   - a header-art entry could name a file that does not exist.
 * The two pages that wrap a Training page (icm-calculator, poker-odds-calculator)
 * get their image header from that page and are listed with that reason.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_HEADER_ART, TOOL_HEADER_ART_EXTRA, TOOL_HEADER_ART_DIR } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// Pages that render a Training page which already has its own image header.
const WRAPS_A_TRAINING_PAGE = new Map([
  ['pages/tools/icm-calculator.js', 'renders pages/hub/training/icm-calculator.js'],
  ['pages/tools/poker-odds-calculator.js', 'renders pages/hub/poker-tools.js'],
]);
// Pages that reach the shell through one shared component.
const SHELL_VIA = new Map([
  ['pages/tools/preflop-ranges.js', 'src/components/seo/PreflopRangeMatrixHub.jsx'],
  ['pages/tools/preflop-ranges/[position].js', 'src/components/seo/PreflopRangeMatrixHub.jsx'],
]);

function walk(rel, out = []) {
  for (const name of readdirSync(path.join(root, rel))) {
    const child = `${rel}/${name}`;
    if (statSync(path.join(root, child)).isDirectory()) walk(child, out);
    else if (name.endsWith('.js')) out.push(child);
  }
  return out;
}

const pages = walk('pages/tools');

test('every /tools page renders through ToolPageShell', () => {
  assert.ok(pages.length >= 55, `found only ${pages.length} pages under pages/tools`);
  const flat = [];
  for (const rel of pages) {
    if (WRAPS_A_TRAINING_PAGE.has(rel)) continue;
    const src = read(SHELL_VIA.get(rel) || rel);
    if (!/<ToolPageShell\b/.test(src)) flat.push(rel);
  }
  assert.deepEqual(flat, [], 'build the page on src/components/tools/ToolPageShell.jsx');
});

test('a shell page never shows a second header image', () => {
  const doubled = [];
  for (const rel of pages) {
    const src = read(SHELL_VIA.get(rel) || rel);
    if (!/<ToolPageShell\b/.test(src)) continue;
    for (const m of src.matchAll(/<SmarterSeoMasthead\b[\s\S]*?\/>/g)) {
      if (!/showArt=\{false\}/.test(m[0])) doubled.push(rel);
    }
    if (/<(BankrollImageHeader|TrainingImageHeader)\b/.test(src)) doubled.push(rel);
  }
  assert.deepEqual(doubled, [], 'the shell already draws the image header; pass showArt={false} to a masthead kept for its stats');
});

test('every header-art entry names a seal and a scene that exist', () => {
  const all = { ...TOOL_HEADER_ART, ...TOOL_HEADER_ART_EXTRA };
  assert.ok(Object.keys(all).length >= 55, 'header-art map lost entries');
  const missing = [];
  for (const [slug, entry] of Object.entries(all)) {
    for (const part of ['seal', 'scene']) {
      const file = path.join(root, 'public', TOOL_HEADER_ART_DIR, `${entry.art}-${part}.webp`);
      if (!existsSync(file)) missing.push(`${slug}: ${entry.art}-${part}.webp`);
    }
    assert.ok(['specific', 'stand-in'].includes(entry.fit), `${slug}: fit must be specific or stand-in`);
  }
  assert.deepEqual(missing, []);
});
