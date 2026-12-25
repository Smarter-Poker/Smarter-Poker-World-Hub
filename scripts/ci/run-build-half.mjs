#!/usr/bin/env node
/**
 * Runs one half of `npm run build`, read from package.json, so there is still
 * exactly one build command (2026-12-24).
 *
 *   contracts   `prebuild` and every test `build` runs before it touches next
 *   app         the generated assets, then `build` from patch-next.js on, then
 *               `postbuild`
 *
 * Three browser jobs each ran the whole command on the same commit. Two of its
 * five minutes are tests that need no browser and no build, so they now run
 * once, beside the build instead of in front of it.
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SEAM = ' && node scripts/patch-next.js && ';
const ASSETS = 'node scripts/copy-reader-assets.mjs';

export function buildHalves(scripts) {
    const parts = (scripts.build ?? '').split(SEAM);
    if (parts.length !== 2 || !parts[1].includes('next build')) {
        throw new Error(`scripts.build must contain exactly one "${SEAM.trim()}", followed by next build`);
    }
    if (/next build/.test(parts[0])) throw new Error('scripts.build runs next build before patch-next.js');
    if (!scripts.prebuild?.split(' && ').includes(ASSETS)) throw new Error(`scripts.prebuild must run "${ASSETS}"`);
    return {
        contracts: [scripts.prebuild, parts[0]],
        app: [ASSETS, 'node scripts/patch-next.js', parts[1], scripts.postbuild].filter(Boolean),
    };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    const commands = buildHalves(scripts)[process.argv[2]];
    if (!commands) {
        console.error('usage: run-build-half.mjs contracts|app');
        process.exit(2);
    }
    const env = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}` };
    for (const command of commands) {
        const { status, signal } = spawnSync('bash', ['-c', command], { stdio: 'inherit', env });
        if (status !== 0) {
            console.error(`::error::build ${process.argv[2]} failed (${signal ?? status})`);
            process.exit(status || 1);
        }
    }
}
