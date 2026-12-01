/**
 * THE EQUITY CALCULATOR LOADS ITS ENGINE ON DEMAND (2026-11-28)
 *
 * pages/hub/training/equity-calculator.js imported
 * src/lib/training/horseBrainTrainingAdapter.js at module scope, and the
 * adapter imports the src/lib/poker-engine brains: one 121 KB chunk (and, via
 * poker-engine/Deck.js, Node crypto) downloaded before first paint. The page
 * only needs the engine for its offline evaluation, which runs after a
 * calculation or when the browser goes offline, so it now loads it with
 * import() at those moments. The server simulation (/api/training/equity)
 * and the first result are unchanged.
 *
 * The route is in scripts/ci/mobile-budget.json, so a regression also fails
 * the measured mobile budget in Global Footer E2E.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClientImportGraph } from '../scripts/ci/lib/clientImportGraph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'pages/hub/training/equity-calculator.js';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('the equity calculator never statically imports the poker engine or its adapter', () => {
  const g = createClientImportGraph(ROOT).walk(PAGE);
  assert.ok(g.files.size > 20, `${PAGE}: graph has only ${g.files.size} files; the walker is broken`);
  for (const [file] of g.files) {
    const rel = g.rel(file);
    assert.ok(!/^src\/lib\/poker-engine\//.test(rel), `${PAGE} statically imports ${rel} (${g.chainTo(file)})`);
    assert.ok(!/^src\/lib\/training\/horseBrainTrainingAdapter/.test(rel), `${PAGE} statically imports ${rel} (${g.chainTo(file)})`);
  }
});

test('the adapter still loads on demand, from a calculation and from going offline', () => {
  const src = read(PAGE);
  assert.doesNotMatch(src, /^\s*import\s[^;]*horseBrainTrainingAdapter/m, 'module-scope import of the adapter is back');
  assert.match(src, /import\('\.\.\/\.\.\/\.\.\/src\/lib\/training\/horseBrainTrainingAdapter'\)/, 'the on-demand adapter import is gone');
  // The engine really is what the adapter pulls in, so this law tracks the right file.
  assert.match(read('src/lib/training/horseBrainTrainingAdapter.js'), /from '\.\.\/poker-engine\/brain\//);
  const calculate = src.slice(src.indexOf('const calculate = useCallback'));
  assert.match(calculate, /await loadHorseBrainAdapter\(\)/, 'the offline fallback no longer loads the engine');
  assert.match(src, /const handleOffline = \(\) => \{[\s\S]{0,120}loadHorseBrainAdapter\(\)/, 'going offline no longer warms the engine');
});

test('the equity calculator has a mobile budget row', () => {
  const routes = JSON.parse(read('scripts/ci/mobile-budget.json')).routes;
  const row = routes['/hub/training/equity-calculator'];
  assert.ok(row, 'the equity calculator is missing from scripts/ci/mobile-budget.json');
  assert.ok(row.jsKb > 0 && row.jsKb <= 900, `equity calculator jsKb budget ${row.jsKb} is not a real budget`);
});
