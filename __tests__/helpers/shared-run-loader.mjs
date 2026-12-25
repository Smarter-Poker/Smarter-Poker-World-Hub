// Imports one part of the shared run into this process (see shared-run.mjs).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TESTS_DIR, sharedRunPart, sharedRunParts, sharedRunTestFiles } from './shared-run.mjs';

// Suites outside __tests__ that the shared run has always carried.
export const OUTSIDE_TESTS_DIR = [
    '../tests/shop-item-rules.test.mjs',
    '../tests/unchecked-money-rpc.test.mjs',
    '../tests/club-ledger-rpc-envelope.test.mjs',
    '../tests/spin-500x-retired.test.mjs',
    '../tests/no-stray-club-arena-build.test.mjs',
    '../tests/one-build-command.test.mjs',
    '../tests/spin-reserve-fund-contract.test.mjs',
];

/** Every specifier the shared run imports, relative to __tests__, in order. */
export function sharedRunSpecifiers() {
    return [...OUTSIDE_TESTS_DIR, ...sharedRunTestFiles().map((file) => `./${file}`)];
}

export function runSharedPart(part) {
    const parts = sharedRunParts();
    if (part > parts) throw new Error(`part ${part} of the shared run needs SHARED_RUN_PARTS; without it _test-guards-exist.test.mjs runs every file`);
    // Every file is imported BEFORE any test runs, as with the old static imports:
    // the first test below holds the run until the last import has finished, so
    // no test body runs while a later file is still being evaluated. A file that
    // fails to import fails that first test by name instead of stopping the run.
    const loadingEverySuite = (async () => {
        for (const specifier of sharedRunPart(sharedRunSpecifiers(), part, parts)) {
            await import(pathToFileURL(path.resolve(TESTS_DIR, specifier)).href);
            // Runs right after this file's own cases. A fake browser left on
            // globalThis makes a later server-render test believe it is in a
            // browser, and which test that breaks depends only on file order
            // (2026-12-22). Named here, then removed so one leak is one failure.
            test(`${specifier} leaves no browser window behind`, () => {
                const leaked = typeof globalThis.window;
                delete globalThis.window;
                assert.equal(leaked, 'undefined', `${specifier} set globalThis.window and did not remove it; restore it with t.after()`);
            });
        }
    })();
    test('the shared run imports every discovered test file before any test runs', () => loadingEverySuite);
}
