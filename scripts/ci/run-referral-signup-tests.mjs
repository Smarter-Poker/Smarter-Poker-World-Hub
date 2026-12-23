/**
 * Runs every referral, invite and signup test there is, found by name.
 *
 * On 2026-12-22 the law that keeps a shared link's referrer had never run in a
 * required check: the workflow lists its tests by hand and nobody added it.
 * Twenty others were in the same state. A list can be forgotten, a name cannot.
 *
 * Tests that start their own PostgreSQL 17 run in that job's steps instead.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const DIR = new URL('../../__tests__/', import.meta.url);

export function referralSignupTests() {
    return readdirSync(DIR)
        .filter((name) => /(referr|invite|signup).*\.test\.mjs$/.test(name))
        .filter((name) => !/initdb/.test(readFileSync(new URL(name, DIR), 'utf8')))
        .sort();
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const files = referralSignupTests().map((name) => `__tests__/${name}`);
    console.log(`Running ${files.length} referral, invite and signup test files`);
    const run = spawnSync(process.execPath,
        ['--experimental-vm-modules', '--experimental-test-module-mocks', '--test', ...files], { stdio: 'inherit' });
    process.exit(run.status ?? 1);
}
