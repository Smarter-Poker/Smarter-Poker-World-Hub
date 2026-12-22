// LAW (2026-12-21): Trivia speed beacons fit under their cap, and a Trivia
// page does not move what it has already drawn while it loads.
//
// 1. Speed beacons (TRIVIA-RUM-BEACON-BUDGET-1). POST /api/trivia/rum-beacon
//    used the generic write cap, 30 a minute. A beacon has no session token,
//    so it is counted per network address, and one page visit can send more
//    than one. A card room on one Wi-Fi address passed 30 in ordinary use.
//    The collector now stops at a per-tab ceiling and the route's cap is that
//    ceiling times the tabs budgeted behind one address
//    (src/lib/trivia/rumBeaconBudget.mjs). The cap is still a cap.
//
// Run: node --experimental-vm-modules --test __tests__/trivia-beacon-cap-and-load-shift.law.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as limiter from '../src/lib/apiRateLimit.js';
import * as budget from '../src/lib/trivia/requestBudget.mjs';
import * as beaconBudget from '../src/lib/trivia/rumBeaconBudget.mjs';
import * as telemetry from '../src/lib/trivia/triviaRumTelemetry.mjs';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';

const { LIMITS } = limiter;
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// ── 1. Speed beacons ────────────────────────────────────────────────────────

// A browser tab, as far as the collector can tell: window, document, storage.
function fakeTab() {
    const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
    const map = new Map();
    return {
        window: listeners(),
        document: { ...listeners(), visibilityState: 'visible' },
        storage: {
            getItem: key => (map.has(key) ? map.get(key) : null),
            setItem: (key, value) => { map.set(key, String(value)); },
        },
    };
}

// Runs `body` with the collector seeing `tab` as its browser, then puts the
// process back exactly as it was.
async function inTab(tab, body) {
    const had = { window: 'window' in globalThis, document: 'document' in globalThis };
    const before = { window: globalThis.window, document: globalThis.document };
    globalThis.window = tab.window;
    globalThis.document = tab.document;
    try {
        return await body();
    } finally {
        for (const name of ['window', 'document']) {
            if (had[name]) globalThis[name] = before[name]; else delete globalThis[name];
        }
        telemetry.resetTriviaApiTimings();
    }
}

// One page visit's collector: it measures something, then the page is left.
function visit(tab, clock, sent, surface = 'daily') {
    const stop = telemetry.initTriviaRumTelemetry(surface, {
        sendBeacon: (url) => { sent.push({ url, at: clock.now }); return true; },
        storage: tab.storage,
        now: () => clock.now,
    });
    telemetry.recordTriviaApiTiming('/api/trivia/session-answer', 40, 200);
    stop();
}

test('the beacon cap is the tab ceiling times the tabs budgeted behind one address', () => {
    assert.equal(budget.RUM_BEACON_LIMIT.max,
        budget.RUM_BEACON_TAB_MAX_PER_WINDOW * budget.RUM_BEACON_SHARED_ADDRESS_TABS);
    assert.equal(budget.RUM_BEACON_LIMIT.windowMs, budget.RUM_BEACON_WINDOW_MS);
    assert.equal(budget.RUM_BEACON_LIMIT, beaconBudget.RUM_BEACON_LIMIT, 'one object for the sender and the route');
    assert.ok(budget.RUM_BEACON_SHARED_ADDRESS_TABS >= 10, 'a card room on one address is more than a few tabs');
    assert.ok(budget.RUM_BEACON_TAB_MAX_PER_WINDOW * 3 > LIMITS.write.max,
        'three tabs at the ceiling already pass the generic write cap the route used to have');

    // The numbers file imports nothing: every Trivia page loads it with the collector.
    assert.doesNotMatch(read('src/lib/trivia/rumBeaconBudget.mjs'), /^\s*import\s/m);
    // Wiring: the route and the collector both read the shared numbers.
    const route = read('pages/api/trivia/rum-beacon.js');
    assert.match(route, /applyRateLimit\(req, res, \{ \.\.\.RUM_BEACON_LIMIT, scope: 'trivia-rum-beacon', sampled: true \}\)/);
    assert.doesNotMatch(route, /LIMITS\./, 'no generic cap on the beacon route');
    assert.match(read('src/lib/trivia/triviaRumTelemetry.mjs'), /claimRumBeaconSlot\(/);
});

test('one tab never sends more beacons in a window than its ceiling, however many pages it visits', async () => {
    const tab = fakeTab();
    const clock = { now: 1_000_000 };
    const sent = [];
    const max = budget.RUM_BEACON_TAB_MAX_PER_WINDOW;
    await inTab(tab, async () => {
        // Three times the ceiling in page visits, one a second.
        for (let i = 0; i < max * 3; i++) { visit(tab, clock, sent); clock.now += 1_000; }
        assert.equal(sent.length, max, `the tab stops at ${max} beacons`);
        assert.ok(sent.every(b => b.url === telemetry.RUM_BEACON_ENDPOINT));

        // A reload loses the page's memory but not the tab's count.
        telemetry.resetTriviaApiTimings();
        visit(tab, clock, sent);
        assert.equal(sent.length, max, 'a reload does not start a new count');

        // Any window of the budget length holds at most the ceiling.
        clock.now = sent[0].at + budget.RUM_BEACON_WINDOW_MS;
        for (let i = 0; i < max * 3; i++) { visit(tab, clock, sent); clock.now += 1_000; }
        for (const first of sent) {
            const inWindow = sent.filter(b => b.at >= first.at && b.at - first.at < budget.RUM_BEACON_WINDOW_MS).length;
            assert.ok(inWindow <= max, `${inWindow} beacons inside one window`);
        }
        assert.ok(sent.length > max, 'beacons resume once the window has passed');
    });
});

test('a tab whose browser refuses storage is still held to the ceiling', async () => {
    const tab = fakeTab();
    tab.storage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    const clock = { now: 5_000_000 };
    const sent = [];
    await inTab(tab, async () => {
        for (let i = 0; i < budget.RUM_BEACON_TAB_MAX_PER_WINDOW + 5; i++) { visit(tab, clock, sent); clock.now += 500; }
        assert.equal(sent.length, budget.RUM_BEACON_TAB_MAX_PER_WINDOW);
    });
});

test('the slot rule counts only this window and never grows its record', () => {
    const max = budget.RUM_BEACON_TAB_MAX_PER_WINDOW;
    const full = Array.from({ length: max }, (_, i) => 1_000 + i);
    assert.equal(beaconBudget.claimRumBeaconSlot(full, 2_000).allowed, false);
    const later = beaconBudget.claimRumBeaconSlot(full, 1_000 + budget.RUM_BEACON_WINDOW_MS);
    assert.equal(later.allowed, true, 'the oldest beacon has left the window');
    assert.equal(later.sentTimes.length, max);
    assert.equal(beaconBudget.claimRumBeaconSlot('junk', 10).allowed, true, 'an unreadable record counts as empty');
    assert.equal(beaconBudget.claimRumBeaconSlot([], Number.NaN).allowed, false);
    assert.ok(beaconBudget.claimRumBeaconSlot([...full, ...full, ...full], 2_000).sentTimes.length <= max);
});

async function loadBeaconRoute() {
    return loadRoute('pages/api/trivia/rum-beacon.js', {
        imports: {
            apiRateLimit: limiter,
            requestBudget: budget,
            supabaseServerClient: { createClient: () => { throw new Error('no database in this test'); } },
        },
    });
}
const beacon = (address) => ({
    method: 'POST',
    url: '/api/trivia/rum-beacon',
    query: {},
    headers: { 'x-real-ip': address, 'content-type': 'application/json' },
    body: { surface: 'daily', lcpMs: 1200, inpMs: null, cls: 0.01, apiLatencies: [] },
});

test('a card room on one address has every beacon accepted, and the next one over the cap is refused', async () => {
    const route = await loadBeaconRoute();
    const address = '203.0.113.77';
    const tabs = budget.RUM_BEACON_SHARED_ADDRESS_TABS;
    const perTab = budget.RUM_BEACON_TAB_MAX_PER_WINDOW;
    for (let tab = 0; tab < tabs; tab++) {
        for (let n = 0; n < perTab; n++) {
            const res = fakeRes();
            await route.default(beacon(address), res);
            assert.equal(res.statusCode, 204, `tab ${tab + 1} beacon ${n + 1} of one address is accepted`);
        }
    }
    const over = fakeRes();
    await route.default(beacon(address), over);
    // 2026-12-21: past the cap a beacon is sampled out, not refused. Nothing
    // is stored, no "too many requests" is sent for a request nobody waits
    // on, and no Retry-After asks the browser to wait (RATELIMIT-SAMPLED-1).
    assert.equal(over.statusCode, 202, 'one beacon over the computed cap is not stored');
    assert.deepEqual(over.body, { ok: true, recorded: false, sampled: true });
    assert.equal(over.getHeader('retry-after'), undefined);

    const elsewhere = fakeRes();
    await route.default(beacon('203.0.113.78'), elsewhere);
    assert.equal(elsewhere.statusCode, 204, 'another address has its own count');
});

// ── 2. Load shift ───────────────────────────────────────────────────────────
// While a page's opening state is loading, its glass holds one short line. A
// button drawn under that line is pushed down the screen when the full content
// replaces the line. Measured on a phone (Pixel 5, signed out, cold):
//   /hub/trivia/endless   0.1019 before, 0.0008 after (fixed 2026-12-21)
//   /hub/trivia/settings  0.0348 before, 0.0008 after (this change)
// A browser test cannot run in this suite, so the rule is pinned in source:
// the console receives no action while the opening state is loading.

// The text of `const <name> = ...;` in a page, up to the first line that ends
// the statement.
function constSource(page, name) {
    const start = page.indexOf(`const ${name} = `);
    assert.notEqual(start, -1, `const ${name} is declared`);
    const end = page.indexOf(';\n', start);
    return page.slice(start, end);
}

test('Trivia Settings draws no console button while the account is still loading', () => {
    const page = read('pages/hub/trivia/settings.js');
    const action = constSource(page, 'consoleSecondaryAction');
    assert.match(action, /^const consoleSecondaryAction = accountBoundaryPending\s*\?\s*null\s*:\s*\{ label: 'Back To Trivia'/,
        'no button while accountBoundaryPending');
    // The loading line and the gate read the same condition.
    assert.match(page, /\{accountBoundaryPending \? \(\s*<p className="trivia-progress-state trivia-progress-state--loading" role="status">Loading Account Settings<\/p>/);
    // The console gets the gated action, and no other action is passed around it.
    const consoleProps = page.slice(page.indexOf('<TriviaConsole'), page.indexOf('<ResponsiveModeArt'));
    assert.match(consoleProps, /secondaryAction=\{consoleSecondaryAction\}/);
    assert.doesNotMatch(consoleProps, /secondaryAction=\{\{/, 'no always-on button object');
    assert.doesNotMatch(consoleProps, /primaryAction=/);
});

test('Endless draws no console plates while its opening state is still loading', () => {
    const page = read('pages/hub/trivia/endless.js');
    assert.match(constSource(page, 'openingStillLoading'), /gameState === 'ready' && isLoading && !showOutOfDiamonds$/);
    assert.match(constSource(page, 'consolePrimaryAction'), /openingStillLoading \? null : primaryAction$/);
    assert.match(constSource(page, 'consoleSecondaryAction'), /openingStillLoading \? null : secondaryAction$/);
    assert.match(page, /primaryAction=\{consolePrimaryAction\}/);
    assert.match(page, /secondaryAction=\{consoleSecondaryAction\}/);
    assert.doesNotMatch(page, /primaryAction=\{primaryAction\}|secondaryAction=\{secondaryAction\}/);
});
