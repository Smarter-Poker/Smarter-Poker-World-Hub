/**
 * Trivia lobby cold mobile budget (Phase 11) law, 2026-12-03.
 *
 * Two regressions failed `e2e/trivia-performance-budget.spec.ts` for
 * `/hub/trivia` on main:
 *
 *  1. CLS 0.20 against 0.1. The Nightly countdown banner was imported with
 *     `dynamic(..., { ssr: false })` and rendered nothing until its schedule
 *     fetch resolved, then inserted ~170px above the lobby, pushing the whole
 *     page down. Fix: the banner renders on the server in one fixed geometry
 *     (standing 8 PM CT state while loading or when no event is upcoming).
 *  2. Browser query count 18 against 16. The lobby's speculative route
 *     prefetches started their timers at component mount (an idle callback
 *     capped at 1.2s and a 3.5s timer). On a slow cold load the `load` event
 *     arrives later than that, so ten prefetched pages and the stylesheets
 *     they pull in were counted in the first view. Fix: every speculative
 *     prefetch is counted from window `load` (runAfterLoadIdle), and lobby
 *     links never viewport-prefetch.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { runAfterLoadIdle, LOBBY_MODE_PREFETCH_DELAY_MS, LOBBY_SUBPAGE_PREFETCH_DELAY_MS } from '../src/lib/trivia/afterLoadIdle.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function fakeWindow({ readyState = 'loading', idle = true } = {}) {
    const listeners = new Map();
    const timers = [];
    const idles = [];
    const win = {
        document: { readyState },
        addEventListener: (name, fn) => listeners.set(name, fn),
        removeEventListener: (name) => listeners.delete(name),
        setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; },
        clearTimeout: (id) => { if (timers[id]) timers[id].live = false; },
        fireLoad() { win.document.readyState = 'complete'; listeners.get('load')?.(); },
        runTimers() { timers.filter(t => t.live).forEach(t => { t.live = false; t.fn(); }); },
        runIdle() { idles.filter(i => i.live).forEach(i => { i.live = false; i.fn(); }); },
        timers,
        idles,
    };
    if (idle) {
        win.requestIdleCallback = (fn, opts) => { idles.push({ fn, opts, live: true }); return idles.length - 1; };
        win.cancelIdleCallback = (id) => { if (idles[id]) idles[id].live = false; };
    }
    return win;
}

test('a speculative task never starts before window load, however long load takes', () => {
    const win = fakeWindow();
    let ran = 0;
    runAfterLoadIdle(() => { ran += 1; }, { delayMs: 2500, win });
    assert.equal(win.timers.length, 0, 'no timer may start counting at mount');
    win.runTimers(); win.runIdle();
    assert.equal(ran, 0);
    win.fireLoad();
    assert.equal(win.timers.length, 1);
    assert.equal(win.timers[0].ms, 2500, 'the delay is counted from load');
    win.runTimers();
    assert.equal(ran, 0, 'then it still waits for an idle slot');
    win.runIdle();
    assert.equal(ran, 1);
});

test('an already loaded page starts the delay at once; cancel stops every stage', () => {
    const loaded = fakeWindow({ readyState: 'complete', idle: false });
    let ran = 0;
    runAfterLoadIdle(() => { ran += 1; }, { delayMs: 10, win: loaded });
    loaded.runTimers();
    assert.equal(ran, 1, 'without requestIdleCallback it runs after the delay');

    for (const stage of ['before-load', 'in-delay', 'in-idle']) {
        const win = fakeWindow();
        let fired = 0;
        const cancel = runAfterLoadIdle(() => { fired += 1; }, { delayMs: 5, win });
        if (stage !== 'before-load') win.fireLoad();
        if (stage === 'in-idle') win.runTimers();
        cancel();
        win.fireLoad(); win.runTimers(); win.runIdle();
        assert.equal(fired, 0, `cancel during ${stage} prevents the task`);
    }
    assert.equal(typeof runAfterLoadIdle(() => {}, { win: null }), 'function', 'server render is a no-op');
});

test('the lobby prefetches are counted from load and stay clear of the first view', () => {
    assert.ok(LOBBY_MODE_PREFETCH_DELAY_MS >= 2000, 'the cold budget samples about 1.5s after load');
    assert.ok(LOBBY_SUBPAGE_PREFETCH_DELAY_MS > LOBBY_MODE_PREFETCH_DELAY_MS);

    const page = read('pages/hub/trivia/index.js');
    assert.match(page, /runAfterLoadIdle\(\(\) => \{\s*FREE_PREFETCH_ROUTES\.forEach/);
    assert.doesNotMatch(page, /requestIdleCallback\(runPrefetch/, 'no mount-anchored prefetch');
    const lobby = read('src/components/trivia/TriviaLobby.jsx');
    assert.match(lobby, /useEffect\(\(\) => runAfterLoadIdle\(\(\) => \{[\s\S]*?'\/hub\/trivia\/settings',[\s\S]*?LOBBY_SUBPAGE_PREFETCH_DELAY_MS/);
    assert.doesNotMatch(lobby, /}, 3500\);/, 'no mount-anchored 3.5s timer');

    // Every lobby link opts out of viewport prefetch.
    for (const [name, src] of [['pages/hub/trivia/index.js', page], ['NightlyCountdownBanner.jsx', read('src/components/trivia/NightlyCountdownBanner.jsx')]]) {
        const links = src.match(/<Link\b[\s\S]*?>/g) || [];
        assert.ok(links.length > 0, `${name} has links`);
        for (const link of links) assert.match(link, /prefetch=\{false\}/, `${name}: ${link.slice(0, 80)}`);
    }
});

test('the countdown banner is in the first paint and never changes size', async () => {
    const page = read('pages/hub/trivia/index.js');
    assert.doesNotMatch(page, /dynamic\(\s*\(\) => import\('[^']*NightlyCountdownBanner'\)/, 'never client-only');
    assert.match(page, /^import NightlyCountdownBanner from '\.\.\/\.\.\/\.\.\/src\/components\/trivia\/NightlyCountdownBanner';$/m);

    const src = read('src/components/trivia/NightlyCountdownBanner.jsx');
    assert.match(src, /gridTemplateRows: 'auto auto (?:44px|minmax\(44px, auto\))'/);
    assert.match(src, /height: `\$\{1\.3 \* NIGHTLY_BANNER_MAIN_LINES\}em`/, 'the main line has a fixed height');
    assert.match(src, /whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'/, 'the label is one line');
    assert.match(src, /visibility: content\.dismissible \? 'visible' : 'hidden'/, 'Dismiss keeps its space while hidden');
    assert.match(src, /nightlyServerOffsetMs\(result\.payload, result\.receivedAtMs\)/, 'counts down on server time');
    assert.doesNotMatch(src, /useState\(\(\) => Date\.now\(\)\)/, 'no device clock in the first render (hydration-stable)');

});

test('every banner state has the same three rows and stays truthful', async () => {
    const { nightlyBannerContent, NIGHTLY_BANNER_MAIN_LINES } = await import('../src/components/trivia/nightlyBannerContent.mjs');
    assert.equal(NIGHTLY_BANNER_MAIN_LINES, 2);
    const now = Date.parse('2026-12-03T07:00:00Z');
    const base = { tournamentId: 't 1', startsAt: '2026-12-04T02:00:00Z', prizePoolBasis: 'projected', projectedPrizePool: 23040 };
    const standing = nightlyBannerContent(null, now);
    assert.deepEqual([standing.state, standing.dismissible, standing.ctaHref], ['standing', false, '/hub/trivia/tournaments']);
    assert.match(standing.line, /8:00 PM CT/);
    const countdown = nightlyBannerContent({ ...base, state: 'registration' }, now);
    assert.equal(countdown.state, 'countdown');
    assert.match(countdown.line, /^Starts In .+ \| 23,040 Projected Pool$/);
    assert.equal(countdown.ctaHref, '/hub/trivia/tournaments?tournamentId=t%201');
    assert.equal(nightlyBannerContent({ ...base, state: 'live', prizePoolBasis: 'actual', estimatedPrizePool: 900 }, now).line, 'Single Elimination In Progress | 900 Diamond Pool');
    const free = nightlyBannerContent({ ...base, state: 'registration', viewer: { firstNightlyFree: true } }, now);
    assert.equal(free.ctaLabel, 'Enter Free Tonight');
    assert.equal(nightlyBannerContent({ ...base, state: 'registration', viewer: { entered: true, firstNightlyFree: true } }, now).ctaLabel, 'Open My Run');
    for (const c of [standing, countdown, free]) {
        for (const key of ['label', 'line', 'ctaHref', 'ctaLabel']) assert.equal(typeof c[key], 'string');
        assert.doesNotMatch(`${c.label} ${c.line} ${c.ctaLabel}`, /horse|[\u2014\u2013]/i);
    }
});

test('banner wording follows the event slot (8 PM Nightly and the 1 PM CT start from #3590)', async () => {
    const { nightlyBannerContent } = await import('../src/components/trivia/nightlyBannerContent.mjs');
    const now = Date.parse('2026-12-03T07:00:00Z');
    const nightly = { tournamentId: 'n', localStartTime: '20:00', startsAt: '2026-12-04T02:00:00Z', state: 'registration' };
    const matinee = { tournamentId: 'm', localStartTime: '13:00', startsAt: '2026-12-03T19:00:00Z', state: 'registration' };
    const n = nightlyBannerContent(nightly, now);
    assert.deepEqual([n.label, n.ctaLabel], ['Tonight At 8 PM CT', 'Enter Nightly']);
    assert.match(n.line, /\| 8 PM CT Nightly Bracket$/);
    const m = nightlyBannerContent(matinee, now);
    assert.deepEqual([m.label, m.ctaLabel], ['Today At 1 PM CT', 'Enter Matinee']);
    assert.match(m.line, /\| 1 PM CT Matinee Bracket$/);
    assert.equal(nightlyBannerContent({ ...matinee, viewer: { firstNightlyFree: true } }, now).ctaLabel, 'Enter Free Today');
    assert.equal(nightlyBannerContent({ ...matinee, state: 'live' }, now).label, 'Matinee Trivia Live Now');
    assert.equal(nightlyBannerContent({ ...matinee, state: 'held' }, now).label, 'Matinee Field Locked');
    const src = readFileSync(new URL('../src/components/trivia/nightlyBannerContent.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /'Tonight At 8 PM CT'|'8 PM CT Nightly Bracket'|'Enter Nightly'/, 'no hard-coded 8 PM slot wording for an event');
});
