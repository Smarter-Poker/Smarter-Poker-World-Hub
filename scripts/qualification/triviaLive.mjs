// Live proof of Trivia as a real signed-in player, at phone width, on
// https://smarter.poker. Plays only as the isolated Trivia PvP qualification
// fixture (scripts/ci/trivia-pvp-qa-identity.mjs), never the brand account,
// the owner or an admin. It holds no password and no service credential: the
// workflow's previous step mints one password-less session for the marked
// fixture and passes it here as a file. Does not publish, create accounts,
// schedule work or reveal credentials.
//
// TRIVIA_LIVE_MODE:
//   pvp      Join a 1v1 at the lowest stake, play every question by tapping, and
//            wait for the server's settled result.
//            With TRIVIA_PVP_LEAVE_EARLY=1 (the nightly check) the same run then
//            plays a second 10-diamond match, answers three questions and
//            leaves, and proves through the server (never the UI) that the
//            match stays open with the stake held and nothing recorded or
//            settled early. It records that match id in its report; the next
//            night's run reads it (TRIVIA_PVP_PRIOR_LEAVE_FILE) BEFORE opening
//            any page, so nobody polls the match in between, and proves the
//            hourly sweep settled it after its deadline on the committed
//            answers, never as a win for the leaver.
//   nightly  Enter tonight's Nightly through the real button (when not already
//            entered), check the alert card, keep the page open as a player
//            would, let Round 1 open by itself at 8:00 PM CT and tap an answer
//            for every question. Dispatch it shortly before 8 PM CT.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { assertTriviaPvpQaUser } from '../ci/trivia-pvp-qa-identity.mjs';

const base = 'https://smarter.poker';
const mode = String(process.env.TRIVIA_LIVE_MODE || '').trim();
assert(['pvp', 'nightly'].includes(mode), 'TRIVIA_LIVE_MODE must be pvp or nightly');
const evidence = process.env.TRIVIA_LIVE_EVIDENCE_DIR;
assert(evidence && path.isAbsolute(evidence), 'An explicit evidence directory is required');
fs.mkdirSync(evidence, { recursive: true });
const sessionFile = String(process.env.TRIVIA_PVP_SESSION_FILE || '').trim();
assert(sessionFile && path.isAbsolute(sessionFile), 'The minted fixture session file is required');

const leaveEarly = process.env.TRIVIA_PVP_LEAVE_EARLY === '1';
const priorLeaveFile = String(process.env.TRIVIA_PVP_PRIOR_LEAVE_FILE || '').trim();
assert(!leaveEarly || mode === 'pvp', 'TRIVIA_PVP_LEAVE_EARLY applies to pvp only');
assert(!leaveEarly || (process.env.TRIVIA_RUNBACK || 'none') === 'none', 'TRIVIA_PVP_LEAVE_EARLY runs after a plain match only');
assert(!priorLeaveFile || path.isAbsolute(priorLeaveFile), 'The prior leave-early record must be an absolute path');
// Answers the leaver commits before leaving. Few enough to leave most of the
// match unplayed, enough to prove the settlement counts what was committed.
const LEAVE_EARLY_ANSWERS = 3;
// The hourly trivia-pool-guard sweep (:30) settles a match at most an hour
// after its deadline; 15 minutes of slack covers the sweep's own run time.
const LEAVE_EARLY_SETTLE_WITHIN_MINUTES = 75;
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

// Observe only rendered copy and accessibility text, never transport fields or account data.
function observePlayerLabels() {
    const findings = new Set();
    const content = new Set();
    const states = new Set();
    const questions = new Set();
    const opponents = new Map();
    let samples = 0;
    function sample() {
        const root = document.querySelector('[data-pvp-state]');
        if (!root || !document.body) return;
        const state = root.dataset.pvpState;
        states.add(state);
        samples += 1;
        const question = root.querySelector('.trivia-pvp-options')?.getAttribute('aria-label');
        if (question) questions.add(question);
        if (state === 'playing' && question) {
            const label = root.querySelector('[data-pvp-opponent-name="playing"]');
            if (label?.getClientRects().length) opponents.set(question, label.innerText.trim());
        }
        const words = text => {
            const seen = new Map();
            for (const match of String(text || '').matchAll(/\b(?:humans?|horses?|house\s+players?)\b/gi)) {
                const word = match[0].toLowerCase().replace(/\s+/g, ' ');
                seen.set(word, (seen.get(word) || 0) + 1);
            }
            return seen;
        };
        const inspect = (text, source) => {
            for (const word of words(text).keys()) findings.add([state, source, word].join('/'));
        };
        // Poker knowledge is not a player label: "Horse racing" as an answer,
        // a HORSE event or "human professionals" facing Libratus. Only text the
        // page itself marks as served question content is set aside, counted
        // word for word, so the same word anywhere else on the page still fails.
        const served = new Map();
        for (const el of document.querySelectorAll('[data-question-content="true"]')) {
            if (!el.getClientRects().length || el.parentElement?.closest('[data-question-content="true"]')) continue;
            for (const [word, n] of words(el.innerText)) {
                served.set(word, (served.get(word) || 0) + n);
                content.add([state, word].join('/'));
            }
        }
        for (const [word, n] of words(document.body.innerText)) {
            if (n > (served.get(word) || 0)) findings.add([state, 'rendered', word].join('/'));
        }
        for (const el of document.querySelectorAll('[aria-label],[alt],[title],[placeholder]')) {
            if (!el.getClientRects().length || el.closest('[data-question-content="true"]')) continue;
            for (const attr of ['aria-label', 'alt', 'title', 'placeholder']) {
                inspect(el.getAttribute(attr) || '', attr);
            }
        }
    }
    const observer = new MutationObserver(sample);
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['aria-label', 'title', 'placeholder', 'alt', 'open', 'hidden', 'class', 'data-pvp-state'] });
    window.playedScreenNames = () => [...opponents.values()];
    window.readPlayerLabelProof = () => {
        sample();
        return { samples, states: [...states], questions: questions.size, findings: [...findings], questionContent: [...content] };
    };
}

async function checkMatchHistory(page, prior = null, taps = 20) {
    const names = await page.evaluate(() => window.playedScreenNames());
    const screenName = (await page.locator('[data-pvp-opponent-name="result"]').innerText()).trim();
    const board = page.locator('[data-pvp-board="result"]');
    await board.waitFor();
    const bounds = await page.locator('.trivia-pvp-layout--result .trivia-pvp-data-row dd').evaluateAll(nodes =>
        nodes.filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect().right));
    assert(bounds.length >= 5 && bounds.every(right=>right<=page.viewportSize().width+1),'Receipt amounts must fit at phone width');
    const stats = await board.innerText();
    const own = (await board.locator('.pvp-seat b').first().innerText()).match(/(\d+)\s*\/\s*(\d+)/);
    assert(own, 'Missing settled score');
    report.reviewedScore={correct:Number(own[1]),total:Number(own[2])};
    assert(report.reviewedScore.total>=1 && report.reviewedScore.total<=20);
    if (taps !== null) assert.equal(report.reviewedScore.total,taps);
    assert.equal((stats.match(/% Correct/gi) || []).length, 2, 'Both settled accuracies');
    assert(!/NaN|Pending|No Recorded Time/i.test(stats), 'Score or elapsed time missing');
    await page.locator('[data-pvp-season="ready"]').waitFor();
    await page.locator('[data-pvp-coach] summary').click();
    const series = page.locator('[data-pvp-series-tracker]');
    await series.locator('summary').click();
    await series.getByRole('button', { name: 'Best Of 5' }).click();
    await series.getByRole('button', { name: 'Best Of 5', pressed: true }).waitFor();
    await series.getByText(/Lifetime/i).waitFor();
    pass('Verified final scorecard, elapsed times, series, career and coaching');
    const result = page.locator('[aria-labelledby="pvp-receipts-title"]');
    await result.getByText('View Exact Reference IDs', { exact: true }).click();
    const reference = await result.locator('.trivia-pvp-data-row').filter({ hasText: /Settlement Reference/i })
        .locator('dd').innerText({ timeout: 10_000 });
    assert(reference.trim(), 'Missing settlement reference');
    report.matchLabels = await page.evaluate(() => window.readPlayerLabelProof());
    await page.reload({ waitUntil: 'domcontentloaded' });
    const history = page.locator('.trivia-pvp-history');
    const heading = history.locator('.trivia-pvp-history-head');
    await heading.waitFor({ timeout: 45_000 });
    if (!await history.locator('details').first().evaluate(el => el.open)) await heading.click();
    const row = history.locator('.trivia-pvp-history-list > li').filter({
        has: page.getByText(reference.trim(), { exact: true }),
    });
    await row.first().waitFor({ state: 'attached', timeout: 25_000 });
    assert.equal(await row.count(), 1, 'Expected one history row for the new settlement');
    const versus = await row.locator('summary strong').first().innerText();
    if (!await row.locator('details').first().evaluate(el => el.open)) await row.locator('summary').first().click();
    await row.getByText('View Exact Reference IDs', { exact: true }).click();
    await row.getByText(reference.trim(), { exact: true }).first().waitFor({ state: 'visible' });
    await row.getByText('Opponent Score', { exact: true }).waitFor();
    await row.scrollIntoViewIfNeeded();
    await shot(page, 'pvp-history-390-'+report.games.length);
    report.historyRows = await history.locator('.trivia-pvp-history-list > li').count();
    await history.getByRole('searchbox').fill(screenName);
    await history.getByRole('button', { name:'Search', exact:true }).click();
    await history.getByRole('status').filter({hasText:/Matches .* Diamonds/i}).waitFor();
    if (!await row.locator('details').first().evaluate(el => el.open)) await row.locator('summary').first().click();
    await row.getByRole('button', {name:'Review Questions',exact:true}).click();
    // The filter only exists for a mixture of right and wrong answers.
    // Single-question sudden death must still have exactly one review row.
    const reviewed = page.locator('article').filter({has:page.locator('.trivia-question-report-trigger')});
    await reviewed.first().waitFor();
    const score = report.reviewedScore;
    assert.equal(await reviewed.count(), score.total);
    const filters = page.getByRole('group',{name:'Filter Reviewed Questions'});
    assert.equal(await filters.count(),score.correct > 0 && score.correct < score.total ? 1 : 0);
    await page.locator('.trivia-question-report-trigger').first().click();
    await page.locator('.trivia-question-report-reasons').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.trivia-question-report-reasons').waitFor({state:'hidden'});
    await reviewed.first().waitFor();
    await page.keyboard.press('Escape');
    await history.getByRole('button',{name:'Clear',exact:true}).click();
    await row.first().waitFor({state:'attached'});
    pass('Searched history, reopened questions, opened and dismissed reporting without filing, cleared search');
    report.historyLabels = await page.evaluate(() => window.readPlayerLabelProof());
    pass('Reopened the settled match after reload and verified the exact reference in Match History');
    for (const audit of [report.matchLabels, report.historyLabels]) {
        assert(audit.samples > 0);
        assert.deepEqual(audit.findings, [], 'Unexpected player type in public copy');
    }
    assert(versus.trim() === 'Vs ' + screenName, 'History name differs from the score label');
    if (taps === null) {
        assert.equal(report.initialState,'result');
        assert(report.matchLabels.states.includes('result'));
        assert.equal(report.matchLabels.questions,0);
        pass('Restored settled score matches the exact number of reviewed questions');
        return;
    }
    for (const state of (prior ? ['playing', 'result'] : ['idle', 'searching', 'playing', 'result'])) {
        assert(report.matchLabels.states.includes(state), 'Missing state ' + state);
    }
    assert.equal(report.matchLabels.questions, taps);
    if (prior) assert.equal(screenName, prior, 'Different opponent after confirmation');
    assert(screenName && !/^(player|opponent|unknown)$/i.test(screenName), 'Result lacks a screen name');
    assert.equal(names.length, taps);
    assert(names.every(name => name === screenName), 'Screen name changed during gameplay');
    pass('Same non-placeholder screen name on every question, score and reopened match');
    pass('Player labels checked throughout matchmaking, all questions, settlement and history');
    return {screenName,reference:reference.trim()};

}

// Server reads as the fixture, with its own bearer token. Never the UI.
async function serverRead(pathname) {
    const response = await fetch(`${base}${pathname}`, {
        headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.success === false) {
        throw new Error(`leave-early-unknown: ${pathname} answered ${response.status} ${String(body?.error || '')}`);
    }
    return body;
}

async function findInHistory(matchId, pages = 5) {
    for (let page = 0; page < pages; page += 1) {
        const history = await serverRead(`/api/trivia/pvp/history?limit=20&offset=${page * 20}`);
        const item = (history.items || []).find((row) => row.matchId === matchId);
        if (item) return item;
        if ((history.items || []).length < 20) return null;
    }
    return null;
}

// Last night's leaver: settled by the sweep after its deadline, on the answers
// committed, and never as a win for the player who left. Runs before any page
// opens, because opening the PvP page resumes (and would settle) an open match.
async function verifyPriorLeave() {
    let prior = {};
    if (priorLeaveFile && fs.existsSync(priorLeaveFile)) prior = JSON.parse(fs.readFileSync(priorLeaveFile, 'utf8') || '{}');
    if (!prior.matchId) {
        report.priorLeave = { status: 'none' };
        pass('No earlier leave-early match to verify yet');
        return;
    }
    const item = await findInHistory(prior.matchId);
    const deadline = Date.parse(prior.deadlineAt);
    const late = Number.isFinite(deadline) ? Math.round((Date.now() - deadline) / 60_000) : null;
    if (!item) {
        throw new Error(`leave-early-unsettled: match ${prior.matchId} (left in run ${prior.runId || 'unknown'}) is not settled ${late} minutes after its deadline; its stake is still held`);
    }
    const settled = Date.parse(item.settledAt);
    report.priorLeave = { status: 'checked', matchId: prior.matchId, runId: prior.runId || null, outcome: item.outcome,
        decision: item.decision, forfeit: item.forfeit, myAnswerCount: item.myAnswerCount, myCorrect: item.myCorrect,
        opponentAnswerCount: item.opponentAnswerCount, net: item.net, deadlineAt: prior.deadlineAt, settledAt: item.settledAt };
    assert(item.settlementReference && Number.isFinite(settled), `leave-early-defect: match ${prior.matchId} has no settlement reference`);
    assert.notEqual(item.outcome, 'win', `leave-early-defect: the player who left match ${prior.matchId} was paid a ${item.forfeit ? 'forfeit ' : ''}win`);
    assert.equal(item.myAnswerCount, prior.answered, `leave-early-defect: match ${prior.matchId} settled on ${item.myAnswerCount} answers, the leaver committed ${prior.answered}`);
    // A player who never finished forfeits, and a forfeit records no score (side_state keeps the count).
    if (item.forfeit) assert.equal(item.myCorrect, null, `leave-early-defect: match ${prior.matchId} is a forfeit scored ${item.myCorrect}`);
    else assert(item.myCorrect !== null && item.myCorrect <= prior.answered, `leave-early-defect: match ${prior.matchId} scored ${item.myCorrect} for ${prior.answered} answers`);
    assert(Number.isFinite(deadline) && settled >= deadline - 1000, `leave-early-defect: match ${prior.matchId} settled before its deadline`);
    assert(settled - deadline <= LEAVE_EARLY_SETTLE_WITHIN_MINUTES * 60_000,
        `leave-early-unsettled: match ${prior.matchId} settled ${Math.round((settled - deadline) / 60_000)} minutes after its deadline; the hourly sweep should take at most ${LEAVE_EARLY_SETTLE_WITHIN_MINUTES}`);
    pass('Last night\'s leave-early match settled after its deadline on its committed answers, never as a win for the leaver', report.priorLeave);
}

// Play a second match, answer a few questions, leave, and check the server.
async function playLeaveEarly(context, crashes) {
    const page = await context.newPage();
    page.on('pageerror', (error) => crashes.push(error.message));
    await page.goto(`${base}/hub/trivia/pvp`, { waitUntil: 'domcontentloaded' });
    const root = page.locator('[data-pvp-state]');
    await root.first().waitFor({ timeout: 45_000 });
    const state = await root.first().getAttribute('data-pvp-state');
    if (['result', 'search_ended'].includes(state)) {
        await root.getByRole('button', { name: state === 'result' ? 'Play Again' : 'New Search', exact: true }).click();
    }
    await page.locator('[data-pvp-state="idle"]').waitFor({ timeout: 15_000 });
    const entry = page.getByRole('button', { name: /^Join For / });
    await entry.first().waitFor({ timeout: 45_000 });
    const stake = page.locator('.trivia-pvp-stake').first();
    if (await stake.getAttribute('data-affordable') !== 'true') {
        throw new Error('fixture-unfunded: the fixture cannot afford the second (leave-early) 10-diamond match');
    }
    assert.match(await entry.first().innerText(), /^Join For 10$/i);
    await entry.first().click();
    await page.locator('[data-pvp-state="playing"]').waitFor({ timeout: 90_000 });
    let answered = 0;
    const deadline = Date.now() + 4 * 60_000;
    while (answered < LEAVE_EARLY_ANSWERS && Date.now() < deadline) {
        const option = page.locator('button.trivia-pvp-answer:not([disabled])').first();
        if (await root.first().getAttribute('data-pvp-state') === 'playing'
            && await root.locator('[data-phase="race"] [role="timer"]').isVisible() && await option.count()) {
            await option.click();
            answered += 1;
            await sleep(1500);
            continue;
        }
        await sleep(500);
    }
    assert.equal(answered, LEAVE_EARLY_ANSWERS, `leave-early: tapped ${answered} answers before leaving`);
    await sleep(2500);
    await shot(page, 'pvp-leave-early-390');
    await page.close();
    const leftAt = new Date().toISOString();
    pass('Joined a second 1v1, answered three questions and left', { answered });

    // The server keeps the match open: stake held, nothing more recorded, nothing settled.
    let live = null;
    for (let i = 0; i < 10; i += 1) {
        live = await serverRead('/api/trivia/pvp/resume');
        if (live.match?.id && live.match.me?.answered >= LEAVE_EARLY_ANSWERS) break;
        await sleep(2000);
    }
    const match = live?.match;
    assert(match?.id, `leave-early-defect: no open match after leaving (state ${live?.state})`);
    report.leaveEarly = { matchId: match.id, answered: LEAVE_EARLY_ANSWERS, stake: match.stake, leftAt,
        deadlineAt: match.deadlineAt, kind: match.kind };
    const checkOpen = (dto, when) => {
        assert.notEqual(dto.state, 'result', `leave-early-defect: the match settled ${when}, before its deadline`);
        assert.equal(dto.match?.id, match.id, `leave-early-defect: another match is open ${when}`);
        assert.equal(dto.match.status, 'active', `leave-early-defect: match status ${dto.match.status} ${when}`);
        assert.equal(dto.match.me?.answered, LEAVE_EARLY_ANSWERS, `leave-early-defect: ${dto.match.me?.answered} answers recorded for the leaver ${when}`);
        assert.equal(dto.match.me?.finished, false, `leave-early-defect: the leaver is marked finished ${when}`);
    };
    checkOpen(live, 'right after leaving');
    assert.equal(match.stake, 10, 'leave-early: the stake must stay at the minimum 10');
    assert(Date.parse(match.deadlineAt) > Date.now(), 'leave-early-defect: the deadline already passed');
    await sleep(30_000);
    checkOpen(await serverRead('/api/trivia/pvp/resume'), '30 seconds after leaving');
    assert.equal(await findInHistory(match.id, 1), null, 'leave-early-defect: the left match already has a settlement');
    pass('The server keeps the left match open with the stake held, records nothing more and settles nothing early', report.leaveEarly);
    assert.deepEqual(crashes, []);
}

async function playPvp(page, crashes) {
    await page.addInitScript(observePlayerLabels);
    await page.goto(`${base}/hub/trivia/pvp`, { waitUntil: 'domcontentloaded' });
    const root = page.locator('[data-pvp-state]');
    await root.first().waitFor({ timeout: 45_000 });
    report.initialState = await root.first().getAttribute('data-pvp-state');
    await shot(page, 'pvp-entry-390');
    if (report.initialState === 'result') {
        const priorName = (await root.locator('[data-pvp-opponent-name="result"]').innerText()).trim();
        assert(priorName && !/^(player|opponent|unknown)$/i.test(priorName), 'Restored result lacks a screen name');
        await root.locator('.trivia-pvp-history-list > li').first().getByText('Vs ' + priorName, { exact: true }).waitFor({ state: 'attached' });
        pass('Restored result and latest history entry share a non-placeholder name');
    }
    const requested = process.env.TRIVIA_RUNBACK || 'none';
    if (requested === 'review_latest') {
        assert.equal(report.initialState,'result');
        report.games = [];
        await checkMatchHistory(page, null, null);
        assert.deepEqual(crashes, []);
        return;
    }
    const restore = requested.startsWith('restored_');
    const format = requested.replace(/^restored_/, '');
    const limits = { none:0, rematch:1, best_of_three:3, best_of_five:5, sudden_death:1 };
    assert(Object.hasOwn(limits,format));
    let prior = null;
    let first = restore ? 1 : 0;
    if (restore) {
        assert.equal(report.initialState,'result');
        assert(limits[format]);
        const offer = page.locator('[data-pvp-runback="available"],[data-pvp-runback="complete"]');
        await offer.waitFor();
        prior = (await root.locator('[data-pvp-opponent-name="result"]').innerText()).trim();
        if (await offer.getAttribute('data-pvp-runback') === 'complete') {
            // A player who left between games returns to the same series,
            // opponent and score. The next game is the only entry offered.
            const line = (await offer.getByText(/· Game \d+ · \d+ - \d+$/).innerText()).trim();
            const at = line.match(/^Best Of ([35]) · Game (\d+) · (\d+) - (\d+)$/i);
            assert(at, 'Unfinished series score missing: ' + line);
            assert.equal(Number(at[1]), limits[format], 'Restored series has another format');
            assert.equal(await offer.locator('[data-format]').count(), 0, 'An unfinished series must not offer another format');
            first = Number(at[2]) + 1;
            report.resumed = { game: first, wins: Number(at[3]), losses: Number(at[4]) };
            assert(first > 1 && first <= limits[format]);
        }
    } else {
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
        report.joinLabel = await join.first().innerText();
        assert.match(report.joinLabel, /^Join For 10$/i);
        await join.first().click();
        pass('Joined a 1v1 through the real button');
    }
    const receipts = new Set();
    report.games = [];
    for (let game=first;game<=limits[format];game++) {
        if (game) {
            const panel = page.locator('[data-pvp-runback]:not([data-pvp-runback="loading"])');
            await panel.waitFor();
            if (game === 1) await panel.locator('[data-format="'+format+'"]').click();
            else if (await panel.getByText(/Best Of [35] Complete/i).count()) break;
            const confirm = panel.locator('[data-pvp-confirm-game]');
            await confirm.waitFor();
            assert.match(await confirm.innerText(), /For 10 Diamonds$/i);
            await noOverflow(page);
            await confirm.scrollIntoViewIfNeeded();
            await shot(page,'pvp-confirm-'+game);
            const response = page.waitForResponse(res => res.url().endsWith('/api/trivia/pvp/runback') && res.request().method()==='POST');
            await confirm.click();
            const reply = await response;
            const dto = await reply.json();
            assert.equal(reply.status(),200,'Entry returned '+reply.status()+' '+String(dto.error || ''));
            assert.equal(dto.runback?.format,format);
            assert.equal(dto.runback?.opponentName,prior);
            assert.equal(dto.runback?.gameNumber,game);
            await page.locator('[data-pvp-state="playing"]').waitFor({timeout:60000});
        }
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
        await shot(page, 'pvp-result-390-'+game);
        report.matchLabels = await page.evaluate(() => window.readPlayerLabelProof());
        assert.equal(state, 'result', `1v1 ended in state ${state}`);
        report.answersTapped = answered;
        if (game && format==='sudden_death') assert(answered>0 && answered<=20);
        else assert.equal(answered, 20, 'Expected a tap for every question');
        const {screenName,reference}=await checkMatchHistory(page, prior, answered);
        prior=screenName;
        assert(!receipts.has(reference));
        receipts.add(reference);
        report.games.push({game,answered,format:game?format:'public',labels:report.matchLabels});
        assert(await root.getByRole('button', { name: 'Play Again', exact: true }).isVisible());
        assert.deepEqual(crashes, []);
        pass('A full 1v1 was played by tapping and reached a settled result', { answered });
    }
    if (limits[format]) {
        assert(report.games.length >= (report.resumed ? 1 : (restore?0:1)+Math.ceil(limits[format]/2)));
        await page.locator('[data-pvp-runback="complete"]').getByText(/Complete$/i).first().waitFor();
    }
}

let priorFailure = null;
try {
    const health = await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(20_000) })).json();
    report.health = { commitSha: health.commitSha, deploymentId: health.deploymentId };
    const minted = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    fs.rmSync(sessionFile, { force: true });
    const signedIn = await client.auth.setSession({ access_token: minted.access_token, refresh_token: minted.refresh_token });
    assert(!signedIn.error && signedIn.data?.session, 'The minted fixture session must be accepted');
    // Refuse before any page opens unless the server says this is the marked fixture.
    const who = await client.auth.getUser(signedIn.data.session.access_token);
    assert(!who.error && who.data?.user, 'The fixture session could not be read back');
    report.fixtureUserId = assertTriviaPvpQaUser(who.data.user);
    session = signedIn.data.session;
    pass('Isolated Trivia PvP fixture signed in without a password', { userId: report.fixtureUserId });
    // A settled match that looks wrong is reported at the end, after tonight's games. Stopping here
    // left no new match behind, so six nights (Dec 20 to 25) read the same one and played nothing.
    // One still unsettled stops now: opening the PvP page would settle it.
    if (leaveEarly) await verifyPriorLeave().catch((error) => { if (!report.priorLeave) throw error; priorFailure = error; });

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
    if (leaveEarly) await playLeaveEarly(context, crashes);
    if (priorFailure) throw priorFailure;
    report.status = 'passed';
} catch (error) {
    report.status = 'failed';
    report.error = priorFailure && error !== priorFailure ? `${priorFailure.message}; then ${error.message}` : error.message;
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    if (session) await client.auth.signOut({ scope: 'local' });
    report.completedAt = new Date().toISOString();
    fs.writeFileSync(path.join(evidence, `trivia-live-${mode}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ status: report.status, cases: report.cases.length, error: report.error }));
}
