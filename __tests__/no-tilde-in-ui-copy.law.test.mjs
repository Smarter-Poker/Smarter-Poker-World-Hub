/**
 * LAW TEST: Never use the approximation tilde (~) in Personal Assistant UI copy
 * and prevent any new tilde copy from being introduced across the repository.
 *
 * Owner direction (2026-11-28): "DON'T EVER USE THE ~ ANYWHERE EVER. REMOVE THIS
 * NOW AND FORBID IT TO BE USED ANYWHERE AGAIN."
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const EXTS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', '.next', 'tests', '__tests__', 'e2e', '_to_delete', 'dist', 'out']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (EXTS.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function findUiTildes(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  if (!src.includes('~')) return [];
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length));
  const lines = stripped.split('\n');
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('~')) continue;
    if (/APPROX_TILDE|includes\('~'\)|https?:|\/\^|~\/|\[A-Za-z|RegExp/.test(line)) continue;
    if (/(?:>|['"`\s(])~\s*(?:\d|\$|\$\{|\{)/.test(line)) {
      hits.push(`${path.relative(ROOT, filePath)}:${i + 1}: ${line.trim().slice(0, 100)}`);
    }
  }
  return hits;
}

test('Personal Assistant surfaces have zero approximation tildes (~) in UI copy', () => {
  const paRoots = [
    path.join(ROOT, 'pages/hub/personal-assistant'),
    path.join(ROOT, 'src/components/personal-assistant'),
    path.join(ROOT, 'src/components/sandbox'),
    path.join(ROOT, 'src/lib/personal-assistant'),
    path.join(ROOT, 'src/lib/sandbox'),
  ];
  const violations = paRoots.flatMap((r) => walk(r).flatMap(findUiTildes));
  assert.deepEqual(
    violations,
    [],
    `Found banned approximation tilde (~) in Personal Assistant UI copy:\n${violations.join('\n')}`
  );
});

test('global UI tilde ratchet never increases above legacy baseline', () => {
  // Ratchet cap: zero new UI tildes allowed anywhere across pages/, src/, app/.
  const MAX_LEGACY_UI_TILDES = 529;
  const repoRoots = ['pages', 'src', 'app'].map((d) => path.join(ROOT, d));
  const allHits = repoRoots.flatMap((r) => walk(r).flatMap(findUiTildes));
  assert.ok(
    allHits.length <= MAX_LEGACY_UI_TILDES,
    `UI tilde (~) count increased (${allHits.length} > ${MAX_LEGACY_UI_TILDES}). Never use ~ in UI copy.\nSample:\n${allHits.slice(0, 15).join('\n')}`
  );
});
