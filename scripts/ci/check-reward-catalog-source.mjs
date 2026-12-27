#!/usr/bin/env node
/**
 * CHECK 9 source contract (2026-12-27).
 *
 * Production installed micro_task_streak_day at 10:45:58 UTC while main's
 * diamondRewards.js still lacked the key. CHECK 9 then disagreed with
 * production until the matching config merged. This check refuses that split
 * in source: every catalog write a NEW or CHANGED World Hub migration
 * declares must already match diamondRewards.js in the same tree. Historical
 * migrations are not replayed: later Club Arena and live-catalog updates
 * moved some amounts after those files landed. CHECK 9 itself is unchanged
 * and still compares the live table with that config.
 *
 *   node scripts/ci/check-reward-catalog-source.mjs [baseRef]
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REWARDS } from '../../src/config/diamondRewards.js';
import { compareDeclaredCatalog, declaredCatalogFromFiles, stripSqlComments } from './lib/reward-catalog-sql.mjs';
import { emitCheckFindings } from './lib/check-findings.mjs';
import { declaredObjects } from './check-migrations-applied.mjs';

const ROOT = process.cwd();
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function baseRef() {
    if (process.argv[2] && !process.argv[2].startsWith('-')) {
        try {
            git(['rev-parse', '--verify', process.argv[2]]);
            return process.argv[2];
        } catch {
            /* fall through to the same refs a pull request uses */
        }
    }
    const named = process.env.GITHUB_BASE_REF;
    if (named) {
        for (const ref of [`origin/${named}`, named]) {
            try {
                git(['rev-parse', '--verify', ref]);
                return ref;
            } catch {
                /* try the next form */
            }
        }
    }
    try {
        git(['rev-parse', '--verify', 'origin/main']);
        return 'origin/main';
    } catch {
        return 'HEAD~1';
    }
}

function changedMigrations(base) {
    const out = git(['diff', '--name-only', '--diff-filter=AM', `${base}...HEAD`, '--', 'supabase/migrations']);
    return out ? out.split('\n').filter((name) => name.endsWith('.sql')) : [];
}

const base = baseRef();
let files = [];
try {
    files = changedMigrations(base);
} catch (error) {
    console.error(`[catalog-source] cannot diff against ${base}: ${error.message}`);
    emitCheckFindings('reward-catalog-source', [`cannot diff against ${base}`]);
    process.exit(2);
}

if (!files.length) {
    console.log(`[catalog-source] OK — no new catalog migrations against ${base}.`);
    emitCheckFindings('reward-catalog-source', []);
    process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), 'catalog-source-'));
let parsed;
try {
    const names = [];
    for (const file of files) {
        const name = file.split('/').pop();
        writeFileSync(join(dir, name), readFileSync(join(ROOT, file)));
        names.push(name);
    }
    parsed = declaredCatalogFromFiles(dir, names);
} finally {
    rmSync(dir, { recursive: true, force: true });
}

const problems = [...parsed.problems, ...compareDeclaredCatalog(parsed.rows, REWARDS)];
// CHECK 17 requires a new table, column or function to exist in production
// before the pull request merges. The streak migration of 2026-12-27 created
// micro_task_offer_alerts and inserted micro_task_streak_day in the same file,
// so satisfying CHECK 17 published the catalog row while main's config still
// lacked the key. A catalog write therefore ships in its own migration, and
// that file is installed only after the matching config is on main.
for (const file of files) {
    const sql = stripSqlComments(readFileSync(join(ROOT, file), 'utf8'));
    if (!/(?:insert\s+into|update)\s+(?:public\.)?diamond_reward_catalog/i.test(sql)) continue;
    const objects = declaredObjects(sql);
    if (objects.tables.length || objects.columns.length || objects.fns.length) {
        problems.push(
            `${file}: a diamond_reward_catalog write cannot share a migration with a table, column or function CHECK 17 requires before merge`,
        );
    }
}
if (problems.length) {
    console.error('CATALOG SOURCE DRIFT — a migration this change adds cannot land as written.');
    for (const problem of problems) console.error(`  ${problem}`);
    console.error('Match src/config/diamondRewards.js, and keep a catalog write out of any migration CHECK 17 requires before merge.');
    emitCheckFindings('reward-catalog-source', problems);
    process.exit(1);
}

console.log(`[catalog-source] OK — ${parsed.rows.size} catalog actions in ${files.length} changed migration(s) match diamondRewards.js.`);
emitCheckFindings('reward-catalog-source', []);
