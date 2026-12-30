// LAW (2026-11-28, rebuilt 2026-12-24): the browser gates block a merge, the
// check that carries them always reports, and the app is built once for all of
// them.
//
// Why it broke. "Chromium and WebKit footer contract" was not required, so
// merges broke it three times in one day unnoticed. The most important gates
// moved to "Required browser gates" on 2026-11-28, which then built the app a
// second time, and a third job built it a third time: 21 to 28 minutes on every
// pull request, a docs-only one included. The owner made the full footer suite
// required on 2026-12-22; its name was written here and in the scripts, but
// never added to main's ruleset, and nothing compared the two.
//
// Now one job builds, every gate runs in a part beside the others, and the one
// name main requires adds them up. These assertions keep that honest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browserGates } from './helpers/browser-gates.mjs';
import { browserScope, changesTheApp } from '../scripts/ci/browser-gates-scope.mjs';
import { buildHalves } from '../scripts/ci/run-build-half.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const { workflow: wf, required, parts, steps } = browserGates();
const partKeys = Object.keys(wf.jobs).filter((key) => key.startsWith('browser-'));
const ALWAYS = ['browser-contracts', 'browser-build'];
const gated = partKeys.filter((key) => !ALWAYS.includes(key));
const runners = Object.entries(wf.jobs).filter(([, job]) => job.needs === 'browser-build').map(([key]) => key);

const verdict = (app, results) => spawnSync('bash', ['-c', required.steps[0].run], {
    encoding: 'utf8',
    env: { ...process.env, PARTS: JSON.stringify(Object.fromEntries(Object.entries(results).map(([key, result]) => [key, { result, outputs: key === 'browser-build' && app !== undefined ? { app } : {} }]))) },
}).status;
const all = (result) => Object.fromEntries(partKeys.map((key) => [key, ALWAYS.includes(key) ? 'success' : result]));

test('the required name only adds up its parts, and names every part', () => {
    assert.equal(required.name, 'Required browser gates', 'the ruleset matches this exact name');
    assert.equal(required.steps.length, 1, 'a gate goes in a part, never in the job that adds them up');
    assert.deepEqual([...required.needs].sort(), [...partKeys].sort(), 'a part missing from `needs` can fail without blocking a merge');
    assert.match(required.if, /always\(\) && /, 'a failed part would otherwise skip this job, and a skipped required check counts as passed');
    assert.match(required.if, /github\.event_name != 'workflow_dispatch'/);
    assert.ok(JSON.parse(read('scripts/ci/required-checks.json')).includes('Required browser gates'));
});

test('it can never be skipped by a paths filter', () => {
    const on = wf.on ?? wf[true];
    assert.ok(on && 'pull_request' in on, 'the workflow must run on pull requests');
    assert.equal(on.pull_request?.paths, undefined);
    assert.equal(on.pull_request?.['paths-ignore'], undefined);
});

test('it passes only when every gate passed, or when none was needed', () => {
    assert.equal(verdict('true', all('success')), 0);
    assert.equal(verdict('false', all('skipped')), 0);
    for (const key of partKeys) {
        for (const result of ['failure', 'cancelled', 'skipped']) {
            assert.notEqual(verdict('true', { ...all('success'), [key]: result }), 0, `${key} ${result} must fail`);
        }
    }
    for (const key of gated) assert.notEqual(verdict('false', { ...all('skipped'), [key]: 'failure' }), 0, key);
    for (const key of ALWAYS) assert.notEqual(verdict('false', { ...all('skipped'), [key]: 'failure' }), 0, key);
    for (const app of [undefined, '', 'yes']) assert.notEqual(verdict(app, all('skipped')), 0, `app=${app} is not an answer`);
    assert.notEqual(verdict('true', all('skipped')), 0, 'skipped gates pass only when none was needed');
    assert.notEqual(verdict('true', {}), 0);
});

test('only a change that cannot reach a page skips the browsers', () => {
    for (const files of [['docs/x.md'], ['CLAUDE.md', '.agent/audits/a.md'], ['supabase/migrations/1_a.sql', '__tests__/a.test.mjs'], ['supabase/history/a.json', 'tests/a.test.mjs', '.husky/pre-push'], ['.github/workflows/stale.yml']]) {
        assert.equal(changesTheApp(files), false, files.join());
    }
    for (const file of ['pages/index.js', 'src/a.css', 'public/a.svg', 'data/a.json', 'next.config.js', 'middleware.ts', 'package.json', 'package-lock.json',
        'playwright.config.ts', 'e2e/a.spec.ts', 'scripts/copy-reader-assets.mjs', 'vendor/commander-shared/a.js', '.github/workflows/global-footer-e2e.yml',
        'content/a.md', 'src/docs/a.md', 'src/tests/a.js', 'scripts/ci/a.mjs', 'scripts/a.mjs', 'supabase/functions/a.ts', 'pages/docs/a.md', 'a-new-folder/a.txt']) {
        assert.equal(changesTheApp(['docs/x.md', file]), true, `${file} must run the browser gates`);
    }
    for (const unreadable of [[], undefined, null]) assert.equal(changesTheApp(unreadable), true, 'could not tell runs everything');
});

test('the app is built once, and every browser job uses that build', () => {
    const builders = Object.entries(wf.jobs).filter(([, job]) => job.steps.some((s) => /npm run build|next build|run-build-half\.mjs app/.test(s.run ?? ''))).map(([key]) => key);
    assert.deepEqual(builders, ['browser-build'], 'a second build is five more minutes on every pull request');
    // 2026-12-26: two jobs that nobody required ended last. Agents waited for them
    // by hand, and #4922 merged while Home Games was red.
    assert.deepEqual(runners.sort(), [...gated].sort(), 'a job that uses this build is a part of the required check, or nobody reads it');
    for (const key of runners) {
        const job = wf.jobs[key];
        if (key === 'browser-poker-near-me') {
            assert.ok(job.if.includes("(needs.browser-build.outputs.app == 'true' || needs.browser-build.outputs.app == 'pnm') &&"));
        } else assert.match(job.if, /needs\.browser-build\.outputs\.app == 'true' && /, key);
        const restore = job.steps.find((s) => s.id === 'production_build');
        assert.match(restore.run, /browser-build-archive\.mjs restore[\s\S]*node scripts\/patch-next\.js/, key);
    }
    for (const key of gated) {
        assert.ok(!parts[key]['continue-on-error'], key);
        // GitHub answers for a matrix only when every copy of it passed.
        if (parts[key].strategy) assert.equal(parts[key].strategy['fail-fast'], false, `${key}: one failure must not hide the others`);
        assert.doesNotMatch(parts[key].if, /merge_group/, `${key} must run in the merge queue`);
    }
});

test('the two halves are exactly the one build command, with nothing lost', () => {
    const { scripts } = JSON.parse(read('package.json'));
    const { contracts, app } = buildHalves(scripts);
    const flat = (list) => list.flatMap((c) => c.split(' && '));
    assert.deepEqual(new Set([...flat(contracts), ...flat(app)]), new Set(flat([scripts.prebuild, scripts.build, scripts.postbuild])));
    assert.ok(!flat(contracts).some((c) => /next build/.test(c)) && flat(app).some((c) => /next build/.test(c)));
    assert.throws(() => buildHalves({ ...scripts, build: 'next build' }), /exactly one/);
    assert.throws(() => buildHalves({ ...scripts, prebuild: 'true' }), /prebuild must run/);
    const contractsJob = wf.jobs['browser-contracts'];
    assert.equal(contractsJob.needs, undefined, 'the tests never wait for the build');
    assert.ok(contractsJob.steps.some((s) => s.run === 'node scripts/ci/run-build-half.mjs contracts' && s.if === "steps.tier.outputs.tier != 'simple'"), 'a change that decides something runs these tests');
});

test('a build that holds a private value is never shared, and another commit is never restored', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-build-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
    const run = (mode, secret) => spawnSync('node', [path.join(REPO, 'scripts/ci/browser-build-archive.mjs'), mode, path.join(dir, 'out')], { cwd: dir, encoding: 'utf8', env: { ...process.env, SUPABASE_SERVICE_ROLE_KEY: secret } });
    try {
        git('init', '-q');
        fs.writeFileSync(path.join(dir, '.gitignore'), '.next\n.env*\nout\npublic/sw.js\nnode_modules\n');
        git('add', '-A');
        git('commit', '-qm', 'a');
        assert.notEqual(run('pack', '').status, 0, 'no build, nothing to share');
        for (const d of ['.next/server', '.next/cache', 'public', 'node_modules']) fs.mkdirSync(path.join(dir, d), { recursive: true });
        const put = (file, text) => fs.writeFileSync(path.join(dir, file), text);
        put('.next/BUILD_ID', 'x'); put('.next/server/page.js', 'fine'); put('.next/cache/big', 'cache'); put('public/sw.js', 'sw'); put('node_modules/m', 'm'); put('.env.local', 'KEY=1');
        const secret = 'not-a-real-key-only-a-test-value';
        const packed = run('pack', secret);
        assert.equal(packed.status, 0, packed.stderr);
        const listed = execFileSync('tar', ['-tf', path.join(dir, 'out/build.tar')], { encoding: 'utf8' });
        assert.match(listed, /\.next\/server\/page\.js/);
        assert.match(listed, /public\/sw\.js/);
        assert.doesNotMatch(listed, /node_modules|\.env|\.next\/cache\/big/);
        fs.rmSync(path.join(dir, '.next'), { recursive: true });
        assert.equal(run('restore').status, 0);
        assert.equal(fs.readFileSync(path.join(dir, '.next/server/page.js'), 'utf8'), 'fine');
        put('.next/server/page.js', `x${secret}x`);
        const refused = run('pack', secret);
        assert.notEqual(refused.status, 0);
        assert.match(refused.stderr, /must not be shared/);
        assert.ok(!refused.stderr.includes(secret), 'the refusal never prints the value');
        git('commit', '-q', '--allow-empty', '-m', 'b');
        assert.match(run('restore').stderr, /this build is from/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    const pack = wf.jobs['browser-build'].steps.find((s) => /archive\.mjs pack/.test(s.run ?? ''));
    assert.equal(pack.env.SUPABASE_SERVICE_ROLE_KEY, '${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}', 'the packer needs the value to look for it');
});

test('every gate the owner made required runs once, in a required part', () => {
    const gates = [
        /029-bankroll-toke-smarterdesign\.spec\.ts/, /videoLibraryOneFrameBrowser\.mjs/, /e2e\/mobile-budget\.spec\.ts/, /worldHubLayoutBrowser\.mjs/,
        /038-hub-routes-zero-pageerror-canary/, /zap-gate\.mjs/, /personalAssistantBrowser\.mjs/, /videoLibraryOwnerToolsBrowser\.mjs/, /videoLibraryLearningBrowser\.mjs/,
        /videoLibraryChannelsBrowser\.mjs/, /videoLibraryPersonalBrowser\.mjs/, /025-horses-console-phase9/, /036-preflop-charts/, /032-image-header-help/,
        /home-games-live-seats\.spec\.ts e2e\/home-games-320\.spec\.ts/, /trivia-performance-budget/, /trivia-pwa-rollback/, /browser-race-proof\/run\.cjs/, /05-diamond-store/, /pnm-smarterdesign-render/,
        /024-world-menu-mobile-phase3/, /test e2e\/022-world-menu-visual\.spec\.ts e2e\/023/,
    ];
    for (const gate of gates) assert.equal(steps.filter((s) => gate.test(s.run ?? '')).length, 1, `${gate} must run exactly once in the required parts`);
    // Home Games alone turns retries off: a seat that shows up on the second try is the defect.
    assert.doesNotMatch(steps.map((s) => s.run ?? '').join('\n').replace('home-games-webkit --workers=2 --retries=0', ''), /--retries/, 'each spec keeps its own playwright.config.ts policy');
    const budget = parts[steps.find((s) => /mobile-budget\.spec/.test(s.run ?? '')).part];
    assert.equal(budget.steps.filter((s) => /playwright test/.test(s.run ?? '')).length, 1, 'a load budget must not be measured beside another gate');
});

// 2026-12-25: a pull request waits for its slowest part. Four parts held two
// unrelated suites each and took 6.5 to 8.6 minutes; split, none does.
test('suites that ran one after another stay in separate parts', () => {
    const partOf = (gate) => steps.find((s) => gate.test(s.run ?? ''))?.part;
    for (const [a, b] of [
        [/--grep "\$FOOTER_POSITION_CONTRACT"/, /--grep-invert "\$FOOTER_POSITION_CONTRACT"/],
        [/029-bankroll-toke-smarterdesign/, /036-preflop-charts/],
        [/personalAssistantBrowser\.mjs/, /videoLibraryOwnerToolsBrowser\.mjs/],
        [/022-world-menu-visual/, /024-world-menu-mobile-phase3/],
    ]) {
        assert.ok(partOf(a) && partOf(b), `${a} and ${b} must both run`);
        assert.notEqual(partOf(a), partOf(b), `${a} and ${b} in one part make every pull request wait for both`);
    }
    const render = wf.jobs['browser-poker-near-me'];
    const shards = render.strategy.matrix.shard;
    assert.deepEqual(shards, shards.map((_, i) => i + 1));
    const run = render.steps.find((s) => /pnm-smarterdesign-render/.test(s.run ?? '')).run;
    assert.ok(run.includes(`--shard=\${{ matrix.shard }}/${shards.length}`), 'a shard total that disagrees with the matrix silently drops tests');
});

test('the footer spec is partitioned, never duplicated or dropped', () => {
    const footer = steps.filter((s) => /global-footer-visual\.spec\.ts/.test(s.run ?? ''));
    assert.equal(footer.length, 2);
    const [position, rest] = footer;
    assert.match(position.run, /--project=footer-chromium --project=footer-webkit/);
    assert.match(position.run, /--grep "\$FOOTER_POSITION_CONTRACT"/);
    assert.match(rest.run, /--grep-invert "\$FOOTER_POSITION_CONTRACT"/);
    const expr = position.env.FOOTER_POSITION_CONTRACT;
    assert.equal(rest.env.FOOTER_POSITION_CONTRACT, expr);
    const spec = read('e2e/global-footer-visual.spec.ts');
    const named = expr.split('|');
    assert.ok(named.length >= 3);
    for (const part of named) assert.ok(spec.includes(part), `no test in the footer spec matches "${part}"`);
});

// 2026-12-26: World Hub order takes 170 to 230 seconds by itself. With five
// more gates behind it, its part took 390 and every pull request waited for it.
test('World Hub order shares its part with nothing but the one-frame check', () => {
    const gates = wf.jobs['browser-home'].steps.map((step) => step.run ?? '').filter((run) => /playwright test|scripts\/qualification\//.test(run));
    assert.deepEqual(gates, [
        'node scripts/qualification/worldHubLayoutBrowser.mjs',
        'node scripts/qualification/videoLibraryOneFrameBrowser.mjs',
    ], 'put a new gate in another part: this one is already as long as the rest');
});

test('simple venue edits require their rendered shards without starting unrelated browsers', () => {
    const link = 'src/components/poker-near-me/VenueWarmupAndSessionCard.jsx';
    assert.equal(browserScope('simple', [link, '__tests__/a.test.mjs']), 'pnm');
    assert.equal(browserScope('simple', ['pages/hub/venues/[id].js']), 'pnm');
    assert.equal(browserScope('simple', ['pages/hub/poker-near-me/[pnmTab].js']), 'pnm');
    assert.equal(browserScope('simple', ['pages/hub/elsewhere.js']), 'false');
    assert.equal(browserScope('full', [link, 'pages/hub/verify-phone.js']), 'true');
    assert.equal(browserScope('full', []), 'true');
    const key = 'browser-poker-near-me';
    const passes = { ...all('skipped'), [key]: 'success' };
    assert.equal(verdict('pnm', passes), 0);
    for (const result of ['skipped', 'cancelled', 'failure']) {
        assert.notEqual(verdict('pnm', { ...passes, [key]: result }), 0);
    }
    assert.notEqual(verdict('pnm', { ...passes, 'browser-build': 'failure' }), 0);
    assert.notEqual(verdict('pnm', { ...passes, 'browser-home': 'failure' }), 0);
    assert.equal(wf.jobs['browser-build'].steps.filter(s => s.if?.includes("steps.scope.outputs.app == 'pnm'")).length, 2);
});
