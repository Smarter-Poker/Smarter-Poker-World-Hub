/**
 * LAW: embed mode is read in one place, and every embed link we hand out works.
 *
 * Why (2026-12-18): CalculatorShareAndPresets, the variance and outs embed
 * boxes and other snippets gave visitors `?embed=1`, while 29 pages switched
 * to embed mode only on `?embed=true`. Every pasted embed showed the full
 * page. Each page compared the query string itself, so the two sides drifted
 * apart with nothing to compare them. Now one function
 * (src/lib/seo/embedMode.mjs) accepts both spellings, and this test fails if a
 * file compares `.embed` on its own again or if any snippet in the code hands
 * out an embed value the function would refuse.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEmbedQuery } from '../src/lib/seo/embedMode.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(rel, out = []) {
  for (const name of readdirSync(path.join(root, rel))) {
    const child = `${rel}/${name}`;
    if (statSync(path.join(root, child)).isDirectory()) walk(child, out);
    else if (/\.(js|jsx|mjs)$/.test(name)) out.push(child);
  }
  return out;
}

const files = [...walk('pages'), ...walk('src')];

test('both embed spellings are accepted, and nothing else', () => {
  for (const v of ['1', 'true', 'TRUE', ' 1 ', ['1']]) assert.equal(isEmbedQuery(v), true, String(v));
  for (const v of [undefined, null, '', '0', 'false', 'yes', 'embed']) assert.equal(isEmbedQuery(v), false, String(v));
});

test('no page or component compares the embed query on its own', () => {
  assert.ok(files.length > 3000, `scan read only ${files.length} files`);
  const offenders = [];
  for (const rel of files) {
    if (rel === 'src/lib/seo/embedMode.mjs') continue;
    const src = readFileSync(path.join(root, rel), 'utf8');
    if (/\.embed\s*[!=]==?\s*['"`]/.test(src)) offenders.push(rel);
  }
  assert.deepEqual(offenders, [], 'read the flag with isEmbedQuery from src/lib/seo/embedMode.mjs');
});

test('every embed link the code hands out switches the page into embed mode', () => {
  const values = new Set();
  for (const rel of files) {
    const src = readFileSync(path.join(root, rel), 'utf8');
    // Links to /tools pages only: Club Arena embeds the notifications page with
    // its own ?embed=ca, read by that page and unrelated to calculator embeds.
    for (const m of src.matchAll(/\/tools\/[^\s'"`]*?[?&]embed=([A-Za-z0-9]+)/g)) values.add(m[1]);
  }
  assert.ok(values.size >= 1, 'found no embed links at all');
  for (const v of values) assert.equal(isEmbedQuery(v), true, `an embed link uses embed=${v}, which no page accepts`);
});

test('the calculator shell reads the flag itself when a page does not pass it', () => {
  const shell = readFileSync(path.join(root, 'src/components/tools/ToolPageShell.jsx'), 'utf8');
  assert.match(shell, /isEmbedQuery\(router\?\.query\?\.embed\)/);
});
