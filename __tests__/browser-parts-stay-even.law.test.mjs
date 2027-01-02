// NO BROWSER PART RUNS LONG, AND EVERY SUITE HAS A MEASURED TIME (2026-12-26).
//
// A pull request waits for its slowest browser part, and each part spends about
// 90 seconds getting ready. Every new suite used to get whichever part was handy
// (390 seconds of tests in one on December 25) or a machine of its own (fifteen
// on December 26, while the longest ran for 370). GitHub gives this account 40
// machines at once and one pull request used 44 checks, so with several open the
// parts waited up to 13 minutes for a machine.
//
// SECONDS is the median of 45 passing runs on December 26 and 27. A new suite
// adds its own line, from its first green run, to the part with the most room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browserGates } from './helpers/browser-gates.mjs';

const LIMIT = 260;
const SECONDS = {
    'e2e/global-footer-visual.spec.ts --project=footer-chromium --project=footer-webkit --workers=1 --grep "': 169,
    'e2e/global-footer-visual.spec.ts --project=footer-chromium --project=footer-webkit --workers=1 --grep-invert "': 176,
    'worldHubLayoutBrowser.mjs': 174,
    'videoLibraryOneFrameBrowser.mjs': 21,
    'e2e/041-first-sign-in-flow.spec.ts': 106,
    'zap-gate.mjs': 151,
    'e2e/trivia-authenticated-e2e.spec.ts': 14,
    'e2e/038-hub-routes-zero-pageerror-canary.spec.ts': 12,
    'e2e/meta-growth-hardening.spec.ts': 10,
    'e2e/029-bankroll-toke-smarterdesign.spec.ts': 149,
    'e2e/039-reddit-entry-responsive.spec.ts': 3,
    'e2e/032-image-header-help.spec.ts': 33,
    'e2e/mobile-budget.spec.ts': 90,
    'e2e/loading-jump.spec.ts': 55,
    'personalAssistantBrowser.mjs': 158,
    'videoLibraryLearningBrowser.mjs': 33,
    'videoLibraryPersonalBrowser.mjs': 53,
    'e2e/022-world-menu-visual.spec.ts': 138,
    'videoLibraryOwnerToolsBrowser.mjs': 53,
    'videoLibraryChannelsBrowser.mjs': 43,
    'e2e/024-world-menu-mobile-phase3.spec.ts': 193,
    'e2e/036-preflop-charts.spec.ts': 60,
    'e2e/trivia-performance-budget.spec.ts': 149,
    'e2e/trivia-pwa-rollback.spec.ts': 23,
    'browser-race-proof/run.cjs': 6,
    'e2e/05-diamond-store.spec.ts': 5,
    'e2e/025-horses-console-phase9.spec.ts': 61,
    'e2e/home-games-live-seats.spec.ts': 187,
    'e2e/pnm-smarterdesign-render.spec.ts': 523,
    '--project=pnm-pictures': 19,
};
const isSuite = (step) => /playwright test|scripts\/qualification\/|browser-race-proof|zap-gate/.test(step.run ?? '');

/** Seconds of tests in each part that uses the build, and every suite with no measured time. */
export function load({ parts }) {
    const seconds = {};
    const unmeasured = [];
    const seen = new Set();
    for (const [key, job] of Object.entries(parts)) {
        if (job.needs !== 'browser-build') continue;
        const copies = job.strategy?.matrix?.shard?.length ?? 1;
        seconds[key] = 0;
        for (const step of job.steps.filter(isSuite)) {
            const name = Object.keys(SECONDS).find((suite) => step.run.includes(suite));
            if (!name) unmeasured.push(`${key}: ${step.name}`);
            else {
                seen.add(name);
                seconds[key] += SECONDS[name] / copies;
            }
        }
    }
    return { seconds, unmeasured, gone: Object.keys(SECONDS).filter((name) => !seen.has(name)) };
}

test('every suite has a measured time, and no part is longer than the limit', () => {
    const { seconds, unmeasured, gone } = load(browserGates());
    assert.deepEqual(unmeasured, [], 'add the median of its passing runs to SECONDS');
    assert.deepEqual(gone, [], 'a suite in SECONDS no longer runs');
    assert.ok(Object.keys(seconds).length >= 10);
    for (const [key, total] of Object.entries(seconds)) {
        assert.ok(total <= LIMIT, `${key} tests for ${total} seconds: move a suite to the part with the most room (${JSON.stringify(seconds)})`);
    }
});

test('two parts are never open where one would do', () => {
    const { seconds } = load(browserGates());
    // Alone on purpose: a load budget, World Hub order (2026-12-26) and the two
    // footer halves, whose slowest runs are twice their median.
    const alone = ['browser-performance', 'browser-home', 'browser-footer', 'browser-footer-routes'];
    const shared = Object.entries(seconds).filter(([key]) => !alone.includes(key));
    for (const [a, first] of shared) for (const [b, second] of shared) {
        if (a < b) assert.ok(first + second > LIMIT, `${a} and ${b} fit on one machine`);
    }
});

test('it notices a suite nobody measured and a part that grew', () => {
    const step = (run) => ({ name: run, run: `npx playwright test ${run}` });
    const part = (...runs) => ({ needs: 'browser-build', steps: runs.map(step) });
    const grown = load({ parts: { a: part('e2e/024-world-menu-mobile-phase3.spec.ts', 'e2e/029-bankroll-toke-smarterdesign.spec.ts'), b: part('e2e/new.spec.ts') } });
    assert.ok(grown.seconds.a > LIMIT);
    assert.deepEqual(grown.unmeasured, ['b: e2e/new.spec.ts']);
});
