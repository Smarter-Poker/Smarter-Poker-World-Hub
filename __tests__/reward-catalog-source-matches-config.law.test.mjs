// LAW (2026-12-27): a migration cannot declare a diamond_reward_catalog row
// that src/config/diamondRewards.js does not already match.
//
// Why it broke: production installed micro_task_streak_day at
// 2026-12-27T10:45:58Z (migration 20261227104558) while main's config still
// lacked the key. CHECK 9 then disagreed with production, Live Drift opened,
// and every open pull request failed CHECK 9 until the matching config merged.
// CHECK 9 stays the live comparison. This law is the source half: the config
// and the declared catalog cannot diverge in the same tree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REWARDS } from '../src/config/diamondRewards.js';
import { compareDeclaredCatalog, declaredCatalogFromMigrations } from '../scripts/ci/lib/reward-catalog-sql.mjs';

test('a new catalog migration must match diamondRewards.js in the same tree', () => {
    // CHECK 8 discovers every __tests__ file, including on the shallow tests
    // shards. Those checkouts have no origin/main and no HEAD~1, so this law
    // builds its own two-commit repository instead of diffing the runner.
    const dir = mkdtempSync(join(tmpdir(), 'catalog-match-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    try {
        git('init', '-q', '-b', 'main');
        mkdirSync(join(dir, 'supabase/migrations'), { recursive: true });
        writeFileSync(join(dir, 'keep'), 'main');
        git('add', '-A'); git('commit', '-qm', 'main');
        git('checkout', '-qb', 'change');
        writeFileSync(join(dir, 'supabase/migrations/20261227120000_streak.sql'), `
INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('micro_task_streak_day', 5, 1, false, false, 'daily', true);
`);
        git('add', '-A'); git('commit', '-qm', 'change');
        const ran = spawnSync(process.execPath, [resolve('scripts/ci/check-reward-catalog-source.mjs'), 'main'], { cwd: dir, encoding: 'utf8' });
        assert.equal(ran.status, 0, ran.stdout + ran.stderr);
        assert.match(ran.stdout, /CHECK_FINDINGS_JSON:/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
    const streak = readFileSync('supabase/migrations/20261227120000_micro_task_progress_alerts_and_daily_streak.sql', 'utf8');
    assert.match(streak, /\('micro_task_streak_day', 5, 1, false, false, 'daily', true\)/);
    assert.equal(REWARDS.micro_task_streak_day.diamonds, 5);
    assert.equal(REWARDS.player_profile_survey.diamonds, 1000);
});

test('a catalog insert with no matching config key fails the source contract', () => {
    const dir = mkdtempSync(join(tmpdir(), 'catalog-source-'));
    try {
        mkdirSync(join(dir, 'supabase/migrations'), { recursive: true });
        writeFileSync(join(dir, 'supabase/migrations/20261227120000_missing_config.sql'), `
INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('micro_task_streak_day', 5, 1, false, false, 'daily', true);
`);
        const { rows, problems } = declaredCatalogFromMigrations(join(dir, 'supabase/migrations'));
        assert.deepEqual(problems, []);
        const drift = compareDeclaredCatalog(rows, {});
        assert.equal(drift.length, 1);
        assert.match(drift[0], /micro_task_streak_day: declared in a migration, MISSING/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('CHECK 9 still compares the live catalog and is not weakened', () => {
    const drift = readFileSync('scripts/check-reward-catalog-drift.mjs', 'utf8');
    assert.match(drift, /in diamond_reward_catalog, MISSING from the config/);
    assert.match(drift, /in config, MISSING from diamond_reward_catalog/);
    assert.match(drift, /emitCheckFindings\('reward-catalog-drift'/);
    const gate = readFileSync('.github/workflows/build-safety-gate.yml', 'utf8');
    assert.match(gate, /node scripts\/ci\/check-reward-catalog-source\.mjs/);
    assert.match(gate, /node scripts\/ci\/only-new-problems\.mjs scripts\/check-reward-catalog-drift\.mjs/);
    const sourceStep = gate.split('CHECK 9 source:')[1]?.split('CHECK 9:')[0] ?? '';
    assert.match(sourceStep, /check-reward-catalog-source\.mjs/);
    assert.doesNotMatch(sourceStep, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('a catalog write cannot share a migration with a CHECK 17 object', () => {
    const dir = mkdtempSync(join(tmpdir(), 'catalog-share-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    try {
        git('init', '-q', '-b', 'main');
        mkdirSync(join(dir, 'supabase/migrations'), { recursive: true });
        mkdirSync(join(dir, 'src/config'), { recursive: true });
        mkdirSync(join(dir, 'scripts/ci/lib'), { recursive: true });
        writeFileSync(join(dir, 'src/config/diamondRewards.js'), 'export const REWARDS = { micro_task_streak_day: { diamonds: 5, maxPerDay: 1, countsTowardDailyCap: false, lifetime: false } };\n');
        writeFileSync(join(dir, 'keep'), 'main');
        git('add', '-A'); git('commit', '-qm', 'main');
        git('checkout', '-qb', 'change');
        writeFileSync(join(dir, 'supabase/migrations/20261227120000_combined.sql'), `
CREATE TABLE public.micro_task_offer_alerts (user_id uuid PRIMARY KEY);
INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('micro_task_streak_day', 5, 1, false, false, 'daily', true);
`);
        git('add', '-A'); git('commit', '-qm', 'change');
        const checker = resolve('scripts/ci/check-reward-catalog-source.mjs');
        const ran = spawnSync(process.execPath, [checker, 'main'], { cwd: dir, encoding: 'utf8' });
        assert.equal(ran.status, 1, ran.stdout + ran.stderr);
        assert.match(ran.stdout + ran.stderr, /cannot share a migration with a table, column or function CHECK 17 requires before merge/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
