/**
 * CHECK 2: a React hook that a file imports must be used in that file.
 *
 * This was a grep loop in build-safety-gate.yml that could not fail. It counted
 * with `$(grep -c ... || echo 0)`. When nothing matches, `grep -c` prints 0 AND
 * exits 1, so the count became "0<newline>0", `[ "$COUNT" -eq 0 ]` answered
 * "integer expression expected" instead of true, and the only case the check
 * looks for was the one case it could never see. Four real ones had built up.
 *
 * Used means named anywhere in the code after the imports: called, passed on
 * (`const useIsoLayoutEffect = isBrowser ? useLayoutEffect : useEffect`), or
 * read (`useStore.getState()`). A mention in a comment does not count.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const IMPORT = /^[ \t]*import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"][^'"]+['"]/gm;

/** The local names of the hooks this source imports and never uses. */
export function unusedHooks(source) {
  // Drop the lines that are comments, and nothing else. Cutting from `/*` to
  // `*/` ate real code after accept="video/*" and called used hooks unused. A
  // hook named only in a trailing comment is missed, which costs nothing.
  const code = source.replace(/^[ \t]*(?:\/\/|\/\*|\*|\{\/\*).*$/gm, '');
  const names = [...code.matchAll(IMPORT)].flatMap(([, list]) => list.split(','))
    .map((part) => part.trim().split(/\s+as\s+/).pop())
    .filter((name) => /^use[A-Z]\w*$/.test(name));
  const body = code.replace(IMPORT, '');
  return [...new Set(names)].filter((name) => !new RegExp(`\\b${name}\\b`).test(body));
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) yield path;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let read = 0;
  let bad = 0;
  for (const root of ['pages', 'src']) {
    for (const file of sources(root)) {
      read += 1;
      for (const hook of unusedHooks(readFileSync(file, 'utf8'))) {
        bad += 1;
        console.error(`::error file=${file}::Hook '${hook}' is imported but never used`);
      }
    }
  }
  if (read === 0) {
    console.error('::error::CHECK 2 read no files, so it cannot say anything about them.');
    process.exit(1);
  }
  if (bad > 0) {
    console.error(`${bad} unused hook import(s). Remove the import or use the hook.`);
    process.exit(1);
  }
  console.log(`All imported hooks are used (${read} files read).`);
}
