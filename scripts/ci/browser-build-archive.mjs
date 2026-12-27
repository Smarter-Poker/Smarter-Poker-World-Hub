#!/usr/bin/env node
/**
 * Packs the production build for the browser gates, and restores it
 * (2026-12-24). The build writes .next and generated files under public/, all
 * git-ignored, so what git calls ignored outside node_modules IS the build
 * output: nothing has to be listed here and nothing can be forgotten.
 *
 * This repository is public, so anyone signed in to GitHub can download the
 * archive. Packing refuses if any file holds a private value named in
 * PRIVATE_ENV, or if one of those values is too short to look for reliably.
 * Env files are never packed. A restore refuses an archive from another commit.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PRIVATE_ENV = ['SUPABASE_SERVICE_ROLE_KEY'];

function* filesUnder(path) {
    const at = lstatSync(path);
    if (at.isFile()) yield path;
    if (!at.isDirectory() || path.replace(/\/$/, '') === '.next/cache') return;
    for (const name of readdirSync(path)) yield* filesUnder(join(path, name));
}

function refusePrivateValues(paths) {
    for (const name of PRIVATE_ENV) {
        const value = process.env[name] ?? '';
        if (value === '' || value === 'placeholder') continue;
        if (value.length < 20) throw new Error(`${name} is too short to search for`);
        for (const path of paths) {
            for (const file of filesUnder(path)) {
                if (readFileSync(file).includes(value)) throw new Error(`${file} contains ${name}; this build must not be shared`);
            }
        }
    }
}

const [mode, dir] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const archive = join(dir ?? '', 'build.tar');
const stamp = join(dir ?? '', 'commit');
const commit = git('rev-parse', 'HEAD').trim();

if (mode === 'pack') {
    const outputs = git('ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z')
        .split('\0')
        .filter((path) => path && !/^(node_modules|playwright-report|test-results)\//.test(path) && !/(^|\/)\.env/.test(path));
    if (!outputs.includes('.next/') || !existsSync('.next/BUILD_ID')) throw new Error('there is no finished production build to pack');
    refusePrivateValues(outputs);
    mkdirSync(dir, { recursive: true });
    // zstd is on every hosted runner; tar recognises either when it unpacks.
    const compress = spawnSync('zstd', ['--version']).status === 0 ? 'zstd -T0 -3' : 'gzip -1';
    execFileSync('tar', [`--use-compress-program=${compress}`, '--exclude=.next/cache', '-cf', archive, '--', ...outputs], { stdio: 'inherit' });
    writeFileSync(stamp, commit);
    console.log(`packed ${outputs.join(' ')}: ${Math.round(statSync(archive).size / 1048576)} MB`);
} else if (mode === 'restore') {
    const from = readFileSync(stamp, 'utf8').trim();
    if (from !== commit) throw new Error(`this build is from ${from}, not ${commit}`);
    execFileSync('tar', ['-xf', archive], { stdio: 'inherit' });
    if (!existsSync('.next/BUILD_ID')) throw new Error('the archive holds no production build');
    console.log(`restored the build of ${from}`);
} else {
    console.error('usage: browser-build-archive.mjs pack|restore <dir>');
    process.exit(2);
}
