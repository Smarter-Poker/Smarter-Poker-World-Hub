import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Only Git's skip-worktree entries may supply bytes absent from a sparse checkout.
// Ordinary modifications still come from disk and real deletions stay deleted.
export function trackedInputs(root) {
  const list = (...args) => execFileSync('git', ['ls-files', '-z', ...args], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }).split('\0').filter(Boolean);
  const deleted = new Set(list('--deleted'));
  const sparse = new Map();
  const allTrackedFiles = [];
  for (const entry of list('-t', '--stage')) {
    const tab = entry.indexOf('\t');
    const [tag, , oid, stage] = entry.slice(0, tab).split(' ');
    if (tab < 0 || stage !== '0') throw new Error('Cannot validate an unresolved Git index');
    const file = entry.slice(tab + 1);
    if (deleted.has(file)) continue;
    allTrackedFiles.push(file);
    if (tag === 'S') sparse.set(file, oid);
  }
  const readFile = file => sparse.has(file)
    ? execFileSync('git', ['cat-file', 'blob', sparse.get(file)], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    : readFileSync(join(root, file), 'utf8');
  return { allTrackedFiles, sparse, readFile };
}
