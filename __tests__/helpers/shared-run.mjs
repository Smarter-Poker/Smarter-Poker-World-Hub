// SHARED-RUN-DISCOVERS-ITS-TESTS-1
//
// Which test files __tests__/_test-guards-exist.test.mjs imports into the one
// shared process that required CI CHECK 8 runs.
//
// Until 2026-12-21 that was a hand-kept list of about 1,070 import lines, and
// every new test added one more line at the same place, so nearly every pull
// request that added a test conflicted with every other one there. Now every
// __tests__/*.test.mjs is imported, in name order, except:
//   - the shared run itself;
//   - files listed in shared-run-exclusions.json with the reason they must not
//     run in one process with the others (process.exit() on import, or their
//     own workflow step or npm script with its own database, browser or build).
//
// Reads the directory only; changes no process state.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TESTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHARED_RUN_FILE = '_test-guards-exist.test.mjs';
export const EXCLUSIONS_FILE = 'helpers/shared-run-exclusions.json';

export function sharedRunExclusions(dir = TESTS_DIR) {
    return JSON.parse(fs.readFileSync(path.join(dir, EXCLUSIONS_FILE), 'utf8')).files;
}

/** File names (relative to __tests__) the shared run imports, in name order. */
export function sharedRunTestFiles(dir = TESTS_DIR, { exclusions = sharedRunExclusions(dir), names = fs.readdirSync(dir) } = {}) {
    return names
        .filter((name) => name.endsWith('.test.mjs') && name !== SHARED_RUN_FILE && !Object.hasOwn(exclusions, name))
        .sort();
}
