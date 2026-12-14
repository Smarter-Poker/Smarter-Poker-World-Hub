// Manually invoked live proof of Trivia as a real signed-in player, at phone
// width, on https://smarter.poker. Uses the existing CI test identity; does not
// publish, create accounts, schedule work or reveal credentials.
//
// TRIVIA_LIVE_MODE:
//   pvp      Join a 1v1 at the lowest stake, play every question by tapping, and
//            wait for the server's settled result.
//   nightly  Enter tonight's Nightly through the real button (when not already
//            entered), check the alert card, keep the page open as a player
//            would, let Round 1 open by itself at 8:00 PM CT and tap an answer
//            for every question. Dispatch it shortly before 8 PM CT.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';

const base = 'https://smarter.poker';
const mode = String(process.env.TRIVIA_LIVE_MODE || '').trim();
assert(['pvp', 'nightly'].includes(mode), 'TRIVIA_LIVE_MODE must be pvp or nightly');
const evidence = process.env.TRIVIA_LIVE_EVIDENCE_DIR;
assert(evidence && path.isAbsolute(evidence), 'An explicit evidence directory is required');
fs.mkdirSync(evidence, { recursive: true });
const email = String(process.env.TEST_USER_EMAIL || '').trim();
assert(isDedicatedProbeAccount(email), 'The configured CI identity must be a dedicated probe or platform service');
assert(process.env.TEST_USER_PASSWORD, 'Existing CI test password is required');

const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } });
const report = { startedAt: new Date().toISOString(), base, mode, mockedRequests: false, cases: [], status: 'running' };
const pass = (name, observations = {}) => { report.cases.push({ name, status: 'passed', ...observations }); console.log(`PASS ${name}`); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let browser;
let session;

async function shot(page, name) {
    await page.screenshot({ path: path.join(evidence, `${name}.png`) }).catch(() => {});
}

async function noOverflow(page) {
    const g = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
    assert(g.scrollWidth <= g.width + 1, `horizontal overflow ${JSON.stringify(g)}`);
    return g;
}

async function playNightly(page, crashes) {
    await page.goto(`${base}/hub/trivia/tournaments`, { waitUntil: 'domcontentloaded' });
    const run = page.locator('section.tt-run');
    await run.waitFor({ timeout: 45_000 });
    const enter = run.getByRole('button', { name: /^Enter (For|Free)/ });
    if (await enter.count()) {
        await enter.first().click();
        await page.waitForFunction(() => {
            const s = document.querySelector('section.tt-run')?.getAttribute('data-view-state');
            return s && !['open', 'not-open', 'closed'].includes(s);
        }, null, { timeout: 45_000 });
        pass('Entered tonight\'s Nightly through the real button');
    } else {
        pass('Already entered tonight\'s Nightly', { viewState: await run.getAttribute('data-view-state') });
    }
    const viewState = await run.getAttribute('data-view-state');
    if (viewState === 'entered') {
        const card = page.locator('[data-nightly-entered-alert]');
        await card.first().waitFor({ timeout: 15_000 });
        pass('Entered player sees the turn-on-alerts card', { mode: await card.first().getAttribute('data-nightly-entered-alert') });
    }
    await shot(page, 'nightly-entered-390');
    await noOverflow(page);

    // Keep the page open and visible; the page itself must open Round 1.
    const deadline = Date.now() + 25 * 60_000;
    let answered = 0;
    const tapped = new Set();
    const timings = [];
    report.timings = timings;
    let sample;
    let lastState = '';
    while (Date.now() < deadline) {
        // The play stage unmounts My Run. A locator waiting for that
        // absent panel can sit out an entire 20-second question.
        const state = await page.evaluate(() => document.querySelector('section.tt-play')
            ? 'play' : document.querySelector('section.tt-run')?.getAttribute('data-view-state') || '');

        if (state !== lastState) { console.log(`view-state ${state}`); lastState = state; }
        if (['eliminated', 'paid', 'champion', 'settled', 'advance', 'waiting', 'settling'].includes(state) && answered > 0) break;
        const option = page.locator('section.tt-play .tt-options button:not([disabled])').first();
        if (await option.count()) {
            // Wait for the NEXT question, not for a disabled state: the stage
            // moves straight to the next question after the server records an
            // answer, so waiting for disabled buttons sat out the following
            // question's whole 20-second clock (2026-12-06: 5 taps, 5 expiries).
            const counter = page.locator('.trivia-play-topbar__count').first();
            const before = await counter.textContent().catch(() => '');
            const clock = await page.evaluate(() => {
                const show = document.querySelector('section.tt-play [data-phase]');
                const text = show?.querySelector('[role="timer"]')?.textContent || '';
                return { phase: show?.dataset.phase, seconds: /^\d+$/.test(text) ? Number(text) : null };
            });
            if (!sample || sample.question !== before) {
                sample = { question: before, observedRead: false, first: null, next: null };
                timings.push(sample);
            }
            if (clock.phase === 'read') {
                sample.observedRead = true;
                assert.equal(clock.seconds, null, 'Countdown during narration');
            }
            if (clock.phase !== 'race' || clock.seconds === null) {
                await sleep(100);
                continue;
            }
            sample.first ??= clock.seconds;
            if (sample.first === clock.seconds && clock.seconds > 2) {
                await sleep(100);
                continue;
            }
            sample.next = clock.seconds;
            assert(before && !tapped.has(before), 'Expected a distinct question before tapping');
            tapped.add(before);
            await option.click();
            answered += 1;
            await page.waitForFunction((prev) => {
                const now = document.querySelector('.trivia-play-topbar__count')?.textContent || '';
                return now !== prev || !document.querySelector('section.tt-play');
            }, before, { timeout: 25_000, polling: 100 });
            continue;
        }
        await sleep(state === 'play' ? 150 : 1000);
    }
    await shot(page, 'nightly-after-round-390');
    assert(answered >= 10, `answered ${answered} questions; Round 1 has 10`);
    assert.equal(timings.length, 10);
    assert(timings.every(t => t.observedRead && t.first > t.next && t.next > 0), 'Expected reading then a decreasing timer for every question');
    assert.deepEqual(crashes, []);
    pass('Round 1 opened by itself and every question was answered by tapping', { answered, finalViewState: lastState });
}

async function playPvp(page, crashes) {
    await page.goto(`${base}/hub/trivia/pvp`, { waitUntil: 'domcontentloaded' });
    const root = page.locator('[data-pvp-state]');
    await root.first().waitFor({ timeout: 45_000 });
    report.initialState = await root.first().getAttribute('data-pvp-state');
    await shot(page, 'pvp-entry-390');
    // A prior settled match or expired search survives signing out.
    // Return to the quote without accepting a rematch or duplicating a join.
    if (['result', 'search_ended'].includes(report.initialState)) {
        const label = report.initialState === 'result' ? 'Play Again' : 'New Search';
        await root.getByRole('button', { name: label, exact: true }).click();
    }
    await page.locator('[data-pvp-state="idle"]').waitFor({ timeout: 15_000 });
    const join = page.getByRole('button', { name: /^Join For / });
    await join.first().waitFor({ timeout: 45_000 });
    await shot(page, 'pvp-idle-390');
    await noOverflow(page);
    const stakes = page.locator('.trivia-pvp-stake');
    assert.equal(await stakes.first().getAttribute('aria-checked'), 'true', 'Expected default first stake');
    assert.equal(await stakes.first().getAttribute('data-affordable'), 'true', 'Test identity cannot afford entry');
    assert(await join.first().isEnabled(), 'Server quote unavailable for entry');
    await join.first().click();
    pass('Joined a 1v1 through the real button');
    const deadline = Date.now() + 8 * 60_000;
    let answered = 0;
    let state = '';
    while (Date.now() < deadline) {
        state = await root.first().getAttribute('data-pvp-state').catch(() => '');
        if (state === 'result') break;
        const option = page.locator('button.trivia-pvp-answer:not([disabled])').first();
        if (state === 'playing' && await root.locator('[data-phase="race"] [role="timer"]').isVisible() && await option.count()) {
            await option.click();
            answered += 1;
            await sleep(1500);
            continue;
        }
        await sleep(2000);
    }
    await shot(page, 'pvp-result-390');
    assert.equal(state, 'result', `1v1 ended in state ${state}`);
    assert(answered > 0, 'no 1v1 question was answered');
    assert(await root.getByRole('button', { name: 'Play Again', exact: true }).isVisible());
    assert.deepEqual(crashes, []);
    pass('A full 1v1 was played by tapping and reached a settled result', { answered });
}

try {
    const health = await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(20_000) })).json();
    report.health = { commitSha: health.commitSha, deploymentId: health.deploymentId };
    const signedIn = await client.auth.signInWithPassword({ email, password: process.env.TEST_USER_PASSWORD });
    assert(!signedIn.error && signedIn.data?.session, 'Configured CI test authentication must succeed');
    session = signedIn.data.session;
    pass('Dedicated configured test identity signed in');

    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', isMobile: true, hasTouch: true });
    await context.addInitScript(({ authSession }) => { localStorage.setItem('smarter-poker-auth', JSON.stringify(authSession)); }, { authSession: session });
    const page = await context.newPage();
    const crashes = [];
    page.on('pageerror', (error) => crashes.push(error.message));

    await page.goto(`${base}/hub/trivia`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    await noOverflow(page);
    pass('Trivia home loads signed in at 390px without overflow');

    if (mode === 'nightly') await playNightly(page, crashes);
    else await playPvp(page, crashes);
    report.status = 'passed';
} catch (error) {
    report.status = 'failed';
    report.error = error.message;
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    if (session) await client.auth.signOut({ scope: 'local' });
    report.completedAt = new Date().toISOString();
    fs.writeFileSync(path.join(evidence, `trivia-live-${mode}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ status: report.status, cases: report.cases.length, error: report.error }));
}
