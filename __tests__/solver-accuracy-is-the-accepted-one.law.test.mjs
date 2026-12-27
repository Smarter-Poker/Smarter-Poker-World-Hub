/**
 * LAW: the solver accuracy we publish is the one we enforce (2026-12-23).
 *
 * What broke: author, press, methodology and comparison pages said every
 * solution was accurate to 0.05% of the pot over 10,000+ iterations. The
 * training contract accepts exploitability up to 1% of the pot, and the solves
 * on file were run to 0.5%. The figure was typed by hand on nine files and
 * nothing tied it to the contract. The same author pages gave our Zenodo
 * deposits four titles the deposits do not have.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const files = ['pages', 'src/components/seo', 'src/content', 'src/lib/seo', 'src/lib/mcp'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
  .map((f) => path.join(dir, String(f))).filter((f) => /\.(js|jsx|mjs)$/.test(f) && !/corrections\//.test(f)));

test('no page claims a tighter solve than the contract accepts', () => {
  assert.match(read('src/lib/training/pioV31Question.mjs'), /exploitability_at_most_1pct_pot/, 'if the contract changes, change the copy with it');
  const hits = files.filter((f) => /(<=? ?)?0\.05% ?(Of Pot|Pot|Exploitab|CFR|Of The Starting Pot)|10,000\+ (CFR )?Iterations/i.test(read(f)));
  assert.deepEqual(hits, []);
  assert.match(read('src/content/authors.js'), /At Most 1% Of The Pot/);
});

test('a dataset is called by the title on its deposit', () => {
  // Read on zenodo.org, 2026-12-23.
  const TITLES = {
    '10.5281/zenodo.24115647': 'Smarter.Poker 2026 Open Quantitative Poker Research & Live Cardroom Benchmark Datasets',
    '10.5281/zenodo.24115454': 'Poker Floor Rules Reference (TDA & RROP Citations), 15 Game Variants & 80-Term Quantitative Glossary Corpus (2026)',
  };
  const rows = [...read('src/content/authors.js').matchAll(/doi: '([^']+)',\s*title: '([^']+)'/g)];
  assert.ok(rows.length >= 4);
  for (const [, doi, title] of rows) assert.equal(title, TITLES[doi], doi);
});
