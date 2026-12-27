import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const FOCUSED_TESTS = [
    '__tests__/trivia-console-contract.test.mjs',
    '__tests__/trivia-phase-9-challenge-knowledge.test.mjs',
    '__tests__/trivia-phase-10-art-provenance.test.mjs',
    '__tests__/trivia-phase-10-progress-account.test.mjs',
    '__tests__/trivia-ledger-phase-2.test.mjs',
    '__tests__/trivia-achievement-authority.test.mjs',
    '__tests__/page-preferences-merge-before-save.test.mjs',
    '__tests__/trivia-preferences-atomic-cas.test.mjs',
    '__tests__/trivia-phase-11-12-operations.test.mjs',
    '__tests__/trivia-phase-11-operations-authority.test.mjs',
    '__tests__/trivia-phase-12-historical-reconciliation.test.mjs',
    '__tests__/trivia-phase-12-cutover-readiness.test.mjs',
    '__tests__/trivia-pvp-engine-v2.test.mjs',
    '__tests__/trivia-tournament-containment.test.mjs',
    '__tests__/trivia-phase-11-ci-hardening.test.mjs',
    '__tests__/trivia-pwa-rollback.test.mjs',
];

const TRIVIA_ROUTES = [
    '/hub/trivia',
    '/hub/trivia/daily',
    '/hub/trivia/arcade',
    '/hub/trivia/history',
    '/hub/trivia/rules',
    '/hub/trivia/pro',
    '/hub/trivia/mtt',
    '/hub/trivia/cash',
    '/hub/trivia/icm',
    '/hub/trivia/gto',
    '/hub/trivia/endless',
    '/hub/trivia/mixed',
    '/hub/trivia/survival-game',
    '/hub/trivia/survival',
    '/hub/trivia/time-attack',
    '/hub/trivia/pvp',
    '/hub/trivia/tournaments',
    '/hub/trivia/achievements',
    '/hub/trivia/leaderboard',
    '/hub/trivia/settings',
    '/hub/trivia/stats',
    '/hub/trivia/study',
    '/hub/trivia/quiz',
    '/hub/trivia/quiz/icm-bubble-basics',
];

test('the maintained required gate runs each Phase 9-12 focused contract exactly once', () => {
    const workflow = read('.github/workflows/build-safety-gate.yml');
    assert.match(workflow, /name: "Trivia Phases 9-12 focused contracts"/);
    for (const file of FOCUSED_TESTS) {
        assert.equal(workflow.split(file).length - 1, 1, `${file} must run exactly once in the maintained gate`);
    }
});

test('the maintained gate runs the real Phase 12 migration once on its existing PostgreSQL 17 toolchain', () => {
    const workflow = read('.github/workflows/build-safety-gate.yml');
    const gatePath = 'scripts/trivia/p12-cutover-replica-tests/run.sh';
    assert.equal(workflow.split(gatePath).length - 1, 1);
    assert.ok(
        workflow.indexOf('Resolve Exact PostgreSQL 17 Training Test Binaries')
            < workflow.indexOf('Trivia Phase 12 PostgreSQL 17 Cutover Authority'),
        'the cutover gate must reuse the already-resolved PG17 binaries',
    );

    const runner = read(gatePath);
    assert.match(runner, /PostgreSQL 17/);
    assert.match(runner, /PHASE6_POSTGRES_BIN/);
    assert.match(runner, /trap cleanup EXIT INT TERM/);
    assert.match(runner, /p12pg\.\*/);
    assert.match(runner, /20261006014200_trivia_p12_competitive_cutover_authority\.sql/);
    assert.match(runner, /20_metrics_before\.sql/);
    assert.match(runner, /20261008153740_trivia_metrics_use_builtin_wall_clock\.sql/);
    assert.match(runner, /30_metrics_after\.sql/);
    assert.match(runner, /space_before_kb/);
    assert.match(runner, /before_kb < 524288/);
    assert.match(runner, /shared_memory_type=mmap/);
    assert.match(runner, /postgres-mmap-wrapper\.sh/);
    const bootstrapWrapper = read(
        'scripts/trivia/p12-cutover-replica-tests/postgres-mmap-wrapper.sh',
    );
    assert.match(bootstrapWrapper, /P12_REAL_POSTGRES/);
    assert.match(bootstrapWrapper, /shared_memory_type=mmap/);
    assert.match(bootstrapWrapper, /dynamic_shared_memory_type=mmap/);
    assert.match(runner, /space_peak_free_kb/);
    assert.match(runner, /space_after_kb/);

    const assertions = read('scripts/trivia/p12-cutover-replica-tests/10_assertions.sql');
    for (const contract of [
        /fresh active PvP settlement/,
        /future active tournament settlement/,
        /terminal orphan reconciliation must block cutover/,
        /zero-Diamond canary passed without settlement row/,
        /refunded paid tournament falsely certified/,
        /human-win, or horse-win PvP proof failed/,
        /wallet authorization after match creation falsely certified/,
        /operator holder authorized a public target/,
        /one-time bootstrap authorization was reused/,
        /standby masked the latest owner health/,
        /compatibility RPC did not enter canonical recovery fence/,
    ]) assert.match(assertions, contract);
});

test('the maintained gate runs the Phase 11 payout and Phase 9 solo migrations once on PostgreSQL 17', () => {
    const workflow = read('.github/workflows/build-safety-gate.yml');
    const resolvedPg17 = workflow.indexOf('Resolve Exact PostgreSQL 17 Training Test Binaries');
    const gates = [
        {
            name: 'Trivia Phase 11 Payout Control PostgreSQL 17 Authority',
            path: 'scripts/trivia/p11-payout-control-replica-tests/run.sh',
            migrations: [
                '20261006053300_trivia_p11_payout_control_authority.sql',
            ],
        },
        {
            name: 'Trivia Phase 9 Solo Authority PostgreSQL 17 Cutover',
            path: 'scripts/trivia/phase9-solo-authority-replica-tests/run.sh',
            migrations: [
                '20261006061400_trivia_phase9_retire_generic_lifeline_spend.sql',
                '20261006061500_trivia_phase9_paid_skip_and_endless_score_authority.sql',
                '20261006143500_trivia_phase9_fk_advisor_hardening.sql',
            ],
        },
    ];

    for (const gate of gates) {
        assert.equal(workflow.split(gate.path).length - 1, 1, `${gate.path} must run exactly once`);
        assert.ok(resolvedPg17 < workflow.indexOf(gate.name), `${gate.name} must reuse the resolved PG17 binaries`);

        const runner = read(gate.path);
        assert.match(runner, /PostgreSQL 17/);
        assert.match(runner, /PHASE6_POSTGRES_BIN/);
        assert.match(runner, /trap cleanup EXIT INT TERM/);
        const migrationPositions = gate.migrations.map((migration) => {
            assert.equal(runner.split(migration).length - 1, 1, `${migration} must be applied exactly once`);
            return runner.indexOf(migration);
        });
        for (let index = 1; index < migrationPositions.length; index += 1) {
            assert.ok(migrationPositions[index - 1] < migrationPositions[index], `${gate.name} migrations must remain ordered`);
        }
        assert.ok(migrationPositions.at(-1) < runner.indexOf('10_assertions.sql'), `${gate.name} must assert after migrations`);
    }
});

test('every rebuilt Trivia route has finite p75 Core Web Vitals and resource ceilings', () => {
    const registry = JSON.parse(read('scripts/ci/mobile-budget.json')).trivia;
    assert.ok(registry.samples >= 4, 'p75 needs at least four cold samples per route');
    assert.deepEqual(Object.keys(registry.routes), TRIVIA_ROUTES);
    assert.equal(registry.defaults.lcpMs, 2500);
    assert.equal(registry.defaults.inpMs, 200);
    assert.equal(registry.defaults.cls, 0.1);
    for (const key of ['jsKb', 'cssKb', 'imageKb', 'queryCount', 'jsHeapMb']) {
        assert.ok(Number.isFinite(registry.defaults[key]) && registry.defaults[key] > 0, `${key} must have a finite blocking ceiling`);
    }

    const spec = read('e2e/trivia-performance-budget.spec.ts');
    for (const contract of [
        /devices\['Pixel 5'\]/,
        /\.\.\.pixel5Context/,
        /function p75/,
        /largest-contentful-paint/,
        /layout-shift/,
        /durationThreshold:\s*16/,
        /performance\.eventCounts/,
        /JSHeapUsedSize/,
        /type !== 'script' && type !== 'stylesheet' && type !== 'image'/,
        /request\.resourceType\(\) === 'fetch'/,
        /produced no LCP entry/,
        /produced no trusted interaction timing/,
        /must measure its intended page/,
    ]) assert.match(spec, contract);
    assert.doesNotMatch(spec, /if \([^)]*lcp[^)]*>\s*0\)/i, 'a missing LCP cannot silently skip its assertion');
});

test('the existing production-build browser job owns Trivia budgets and installed-PWA rollback', () => {
    const workflow = read('.github/workflows/global-footer-e2e.yml');
    assert.match(workflow, /PWA_ENABLED:\s*'1'/, 'the maintained HTTP build must emit the real root worker without HTTPS-host impersonation');
    assert.doesNotMatch(workflow, /VERCEL:\s*'1'/, 'the loopback build must not embed HTTPS-only resource upgrades');
    assert.match(workflow, /name: Wait for server\s+id: production_server_ready/);
    const runWhenServerIsReady = /if: \$\{\{ !cancelled\(\) && steps\.production_server_ready\.outcome == 'success' \}\}/g;
    assert.equal(
        [...workflow.slice(workflow.indexOf('name: Trivia Phase 11 mobile p75 performance budgets'), workflow.indexOf('name: Verify Diamond Marketplace')).matchAll(runWhenServerIsReady)].length,
        3,
        'all three Trivia browser gates must still run after an unrelated browser suite fails when the production server is ready',
    );
    const triviaPerformanceStep = workflow.indexOf('name: Trivia Phase 11 mobile p75 performance budgets');
    const triviaPwaStep = workflow.indexOf('name: Trivia installed-PWA upgrade and rollback compatibility');
    const triviaRacesStep = workflow.indexOf('name: Trivia mounted-account and pending-result browser regressions');
    // The footer matrix runs in another job (2026-12-24), so it cannot delay this evidence.
    const trivia = workflow.slice(workflow.indexOf('\n  pnm-trivia-marketplace:\n'), workflow.indexOf('\n  video-library-phase5-live:\n'));
    assert.ok(
        triviaPerformanceStep >= 0 && triviaPwaStep > triviaPerformanceStep && triviaRacesStep > triviaPwaStep
            && trivia.includes('name: Trivia Phase 11 mobile p75 performance budgets')
            && !trivia.includes('name: Verify footer routes and geometry'),
        'scoped Trivia release evidence must run before the unrelated footer matrix',
    );
    assert.match(workflow, /trivia-performance-budget\.spec\.ts --project=trivia-performance/);
    assert.match(workflow, /trivia-pwa-rollback\.spec\.ts --project=trivia-pwa/);
    assert.equal(workflow.split('run: node scripts/trivia/browser-race-proof/run.cjs').length - 1, 1, 'actual browser race suite executes once');
    assert.match(workflow, /steps\.trivia_browser_races\.outputs\.evidence-directory/);
    assert.match(workflow, /TRIVIA_PVP_ENABLED:\s*'true'/);
    assert.match(workflow, /TRIVIA_TOURNAMENTS_ENABLED:\s*'true'/);

    const config = read('playwright.config.ts');
    assert.match(config, /name: 'trivia-performance'[\s\S]*?serviceWorkers: 'block'/);
    assert.match(config, /name: 'trivia-pwa'[\s\S]*?serviceWorkers: 'allow'/);

    const pwa = read('e2e/trivia-pwa-rollback.spec.ts');
    assert.match(pwa, /const TRIVIA_ART_CACHE = '\(trivia-art-\[0-9a-f\]\+\)'/);
    assert.doesNotMatch(pwa, /\.unregister\(\)/, 'unregister leaves the old controlling worker alive and cannot identify a new activation');
    assert.match(pwa, /activateRootWorker\(page, '\/sw\.js\?trivia-release=forward-candidate'/);
    assert.match(pwa, /activateRootWorker\(page, '\/sw\.js', ''\)/);
    const upgrade = pwa.slice(pwa.indexOf("test('installed Trivia PWA upgrades and rolls back"));
    assert.match(upgrade, /page\.goto\('\/manifest\.json'\)/, 'a worker with a page request in flight holds its replacement in "installed" for up to five minutes');
    assert.doesNotMatch(upgrade, /goto\('\/hub/, 'the upgrade must not start on a page that makes requests');
    assert.match(pwa, /was still "\$\{candidate\.state\}"/, 'a stuck worker names its state instead of hanging to the test limit');
    assert.match(pwa, /active\.state !== 'activated'/, 'cache assertions must wait for activate event.waitUntil to settle');
    assert.match(pwa, /trivia-art-prior-rejected/);
    assert.match(pwa, /trivia-art-forward-candidate/);
    assert.match(pwa, /static-assets/);
    assert.match(pwa, /_next\\\/static\\\/chunks\\\/pages/);
    assert.match(read('__tests__/trivia-pwa-rollback.test.mjs'), /triviaArtCacheName/, 'the rollback gate must bind the worker to the exact shipped art digest');
});

test('the Trivia performance project is pinned to Chromium for CDP metrics', () => {
    const config = read('playwright.config.ts');
    const projectStart = config.indexOf("name: 'trivia-performance'");
    const projectEnd = config.indexOf("name: 'trivia-pwa'", projectStart);
    assert.ok(projectStart >= 0 && projectEnd > projectStart, 'the Trivia performance project must remain independently configured');

    const project = config.slice(projectStart, projectEnd);
    assert.match(project, /\.\.\.devices\['Pixel 5'\]/, 'the CDP gate must use a Chromium mobile device profile');
    assert.match(project, /browserName:\s*'chromium'/, 'the CDP gate must explicitly launch Chromium');
    assert.doesNotMatch(project, /devices\['iPhone 13'\]/, 'a WebKit-default device profile would break newCDPSession');
});

test('approved shared chrome is responsive and below-fold lobby art waits for the viewport', async () => {
    const header = read('src/components/ui/UniversalHeader.js');
    const footer = JSON.parse(read('src/config/world-footer-navigation.json'))
        .worlds.find((world) => world.id === 'trivia')?.artwork;
    const bottomNav = read('src/components/ui/BottomNavBar.jsx');
    const frameCard = read('src/components/trivia/console/TriviaFrameCard.jsx');
    const footerBrowserGate = read('e2e/global-footer-visual.spec.ts');

    const headerSkin = read('src/components/ui/approvedHeaderSkin.js');
    const { approvedHeaderAssets, approvedHeaderCss, approvedHeaderSurfaceHeight } = await import(`data:text/javascript;base64,${Buffer.from(headerSkin).toString('base64')}`);
    assert.match(header, /<ApprovedHeaderSurface\b/);
    assert.equal(approvedHeaderSurfaceHeight, 'clamp(56px, 7vw, 92px)');
    assert.match(approvedHeaderCss, /\.approved-global-header,\s*\.approved-global-header__clearance\s*\{\s*--approved-header-surface-height: clamp\(56px, 7vw, 92px\);/);
    assert.ok(approvedHeaderCss.includes(`--sp-header-surface-height: ${approvedHeaderSurfaceHeight};`));
    assert.match(approvedHeaderCss, /\.sp-header-frame\s*\{[^}]*height: var\(--sp-header-surface-height\);/);
    assert.match(header, /\.approved-global-header__clearance\s*\{\s*height: calc\(var\(--approved-header-safe-top\) \+ var\(--approved-header-surface-height\)\);/);
    assert.doesNotMatch(header, /--approved-header-surface-height\s*:/);
    const headerArt = Object.values(approvedHeaderAssets);
    assert.equal(headerArt.length, 3, 'the complete native header has navigation, leather and action artwork');
    assert.ok(
        headerArt.reduce((total, formats) => total + statSync(join(ROOT, 'public', formats.avif)).size, 0) <= 75 * 1024,
        'the combined phone header assets must stay below the existing 75KB cap',
    );

    for (const relativePath of [
        ...headerArt.flatMap((formats) => Object.values(formats).map((url) => `public${url}`)),
        'public/images/footers/world-hub/footer-poker-trivia-v2-640.8127741cce.webp',
        'public/images/footers/world-hub/footer-poker-trivia-v2-960.ce11e590da.webp',
        'public/images/footers/world-hub/footer-poker-trivia-v2-1916.d526120ec9.webp',
    ]) {
        const hashToken = basename(relativePath).match(/\.([0-9a-f]{10})\.(?:avif|webp)$/)?.[1];
        assert.ok(hashToken, `${relativePath} carries a content hash`);
        const actualHash = createHash('sha256').update(readFileSync(join(ROOT, relativePath))).digest('hex');
        assert.equal(actualHash.slice(0, 10), hashToken, `${relativePath} bytes match its URL`);
    }

    assert.equal(footer?.src, '/images/footers/world-hub/footer-poker-trivia-v2.png');
    assert.match(footer?.sources?.[0]?.srcSet || '', /footer-poker-trivia-v2-640\.8127741cce\.webp 640w/);
    assert.ok(
        statSync(join(ROOT, 'public/images/footers/world-hub/footer-poker-trivia-v2-640.8127741cce.webp')).size <= 80 * 1024,
        'the phone footer derivative must stay below 80KB',
    );
    assert.match(bottomNav, /\(artwork\.sources \|\| \[\]\)\.map/);
    assert.match(footerBrowserGate, /const expectedIntrinsicHeight =/);
    assert.match(footerBrowserGate, /toBeLessThanOrEqual\(1\)/);
    assert.match(footerBrowserGate, /approvedArtworkPaths/);

    assert.match(frameCard, /new IntersectionObserver/);
    assert.match(frameCard, /CARD_ART_ROOT_MARGIN = '128px 0px'/);
    assert.match(frameCard, /src=\{artReady \? image : TRANSPARENT_PIXEL\}/);
    assert.match(frameCard, /src=\{artReady \? FRAME_ASSETS\[resolvedFamily\] : TRANSPARENT_PIXEL\}/);

    const responsiveArt = read('src/components/trivia/console/ResponsiveModeArt.jsx');
    assert.match(responsiveArt, /srcSet=\{ready \? art\.mobile\.webp : undefined\}/);
    assert.match(responsiveArt, /src=\{ready \? art\.mobile\.src : art\.preview\}/);
});

// The forecast is enforced by the existing Phase 11 required check.
test('30/90-day forecasts conserve journals, model depletion, refunds and daily limits', async () => {
    const { simulateTriviaEconomy } = await import('../src/lib/trivia/economySimulation.mjs');
    // Mechanics test pinned to the 10-Diamond tournament.nightly@1 economics it
    // was written against; the live @2 forecast is in trivia-p11-deadlock-and-sim.
    const config = { openingBalance: 20000, floor: 0, dailyCeiling: 3000, exposureCeiling: 3000,
        horseTarget: 140, tournamentRulesId: 'tournament.nightly@1' };
    for (const days of [30, 90]) {
        const horses = simulateTriviaEconomy({ ...config, days });
        assert.equal(horses.endingBalance, 20000 - days * 140);
        assert.equal(horses.blocked, 0);
        assert.equal(horses.variance, 0);
        assert.equal(horses.terminalEscrow, 0);
        const refunds = simulateTriviaEconomy({ ...config, days, humanEntrants: 8, refundEvery: 1 });
        assert.equal(refunds.endingBalance, 20000);
        assert.equal(refunds.rake, 0);
        assert.equal(refunds.refunds, days);
        const loss = simulateTriviaEconomy({ ...config, days, humanEntrants: 8, humanWinners: true });
        assert.equal(loss.admitted, 14);
        assert.equal(loss.endingBalance, 400);
        assert.equal(loss.blocked, days - 14);
        assert.equal(loss.sustainableAtRequestedVolume, false);
        const stress = simulateTriviaEconomy({ ...config, days, humanEntrants: 8,
            humanWinners: true, pvpPerDay: 40 });
        assert.ok(stress.blocked > 0);
        assert.ok(stress.minBalance >= 0);
        assert.equal(stress.variance, 0);
        assert.equal(stress.terminalEscrow, 0);
    }
});

// Regression guard (2026-11-27): PR #3136 added VipUpgradePrompt -> checkoutAuthorization
// (which imports getFreshAccessToken from authUtils) onto pages/hub/trivia/endless.js,
// breaking scripts/trivia/browser-race-proof/build.cjs in Global Footer E2E because
// fixture.jsx did not export getFreshAccessToken. Bundling here in required CI catches
// any fixture-export drift before merge in under a second.
test('Trivia browser-race-proof fixture bundles cleanly against current Trivia pages', async (t) => {
    const outDir = mkdtempSync(join(tmpdir(), 'trivia-race-bundle-check-'));
    t.after(() => rmSync(outDir, { recursive: true, force: true }));
    const require = createRequire(import.meta.url);
    const buildFixture = require('../scripts/trivia/browser-race-proof/build.cjs');
    await buildFixture(outDir);
    assert.ok(existsSync(join(outDir, 'bundle.js')), 'browser-race-proof must emit bundle.js');
    assert.ok(statSync(join(outDir, 'bundle.js')).size > 1000, 'bundle.js must be non-empty');
});
