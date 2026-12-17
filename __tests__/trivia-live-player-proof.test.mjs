// The Trivia live player proof plays Nightly and 1v1 on production as the
// isolated Trivia PvP fixture, at phone width, by tapping the real buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const workflow = read('.github/workflows/global-footer-e2e.yml');
const proof = read('scripts/qualification/triviaLive.mjs');

test('the proof is manual-only and never also runs the footer contract', () => {
    assert.match(workflow, /trivia_live:\n\s+description:[^\n]+\n\s+type: choice\n\s+default: none\n\s+options: \[none, pvp, nightly\]/);
    assert.match(workflow, /if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.trivia_live == 'pvp' \|\| inputs\.trivia_live == 'nightly'\) \}\}/);
    // Every pull-request browser job (the required gates, the Poker Near Me,
    // Trivia and Marketplace job split out on 2026-12-10, and the footer job)
    // stands down when the live proof is dispatched.
    for (const job of ['  required-browser-gates:', '  pnm-trivia-marketplace:', '  footer:']) {
        const start = workflow.indexOf(job);
        assert.ok(start >= 0, `${job.trim()} job missing`);
        const header = workflow.slice(start, workflow.indexOf('\n    steps:', start));
        assert.match(header, /\(inputs\.trivia_live == '' \|\| inputs\.trivia_live == 'none'\)/, `${job.trim()} must not also run during the live proof`);
    }
    assert.equal((workflow.match(/\(inputs\.trivia_live == '' \|\| inputs\.trivia_live == 'none'\)/g) || []).length, 3);
});

test('the proof plays only as the isolated fixture and holds only the publishable key', () => {
    // 2026-12-17: the shared brand-account password is gone from this job. A
    // separate mint step holds the service credential and signs the isolated
    // fixture in password-less; the proof step itself never holds it
    // (__tests__/trivia-pvp-proof-uses-an-isolated-player.law.test.mjs).
    const job = workflow.slice(workflow.indexOf('  trivia-live:'), workflow.indexOf('  trivia-crowd:'));
    assert.doesNotMatch(job, /TEST_USER_EMAIL|TEST_USER_PASSWORD|E2E_TRIVIA/);
    const proofStep = job.slice(job.indexOf('Play Trivia On Production'));
    assert.doesNotMatch(proofStep.slice(0, proofStep.indexOf('run: node scripts/qualification/triviaLive.mjs')), /SUPABASE_SERVICE_ROLE_KEY/);
    assert(proof.indexOf('assertTriviaPvpQaUser(who.data.user)') < proof.indexOf('chromium.launch()'));
    assert.doesNotMatch(proof, /signInWithPassword/);
});

test('the proof plays through real controls at phone width', () => {
    assert.match(proof, /viewport: \{ width: 390, height: 844 \}/);
    assert.match(proof, /getByRole\('button', \{ name: \/\^Enter \(For\|Free\)\/ \}\)/);
    assert.match(proof, /\.tt-options button:not\(\[disabled\]\)/);
    assert.match(proof, /getByRole\('button', \{ name: \/\^Join For \/ \}\)/);
    assert.match(proof, /button\.trivia-pvp-answer:not\(\[disabled\]\)/);
    assert.match(proof, /assert\(answered >= 10/);
    assert.match(proof, /assert\.equal\(state, 'result'/);
});

test('nightly mode runs a 100-viewer crowd rehearsal in its own job, off the player\'s address', async () => {
    const crowd = workflow.slice(workflow.indexOf('  trivia-crowd:'));
    assert.match(crowd, /if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.trivia_live == 'nightly' \}\}/);
    assert.match(crowd, /TRIVIA_CROWD_CLIENTS: '100'/);
    assert.match(crowd, /TRIVIA_CROWD_MAX_WAIT_MINUTES: '25'/);
    assert.match(crowd, /run: node scripts\/qualification\/triviaCrowd\.mjs/);
    const live = workflow.slice(workflow.indexOf('  trivia-live:'), workflow.indexOf('  trivia-crowd:'));
    assert.doesNotMatch(live, /triviaCrowd/);
    const { summarize, percentile } = await import('../scripts/qualification/triviaCrowd.mjs');
    assert.equal(percentile([1, 2, 3, 4, 100], 95), 100);
    const ok = summarize([{ path: '/a', status: 200, ms: 100 }, { path: '/a', status: 429, ms: 5 }], 2, 10);
    assert.equal(ok.pass, true);
    assert.equal(ok.throttled, 1);
    assert.equal(summarize([{ path: '/a', status: 502, ms: 100 }], 1, 10).pass, false);
    assert.equal(summarize([{ path: '/a', status: 0, ms: 100 }, { path: '/a', status: 200, ms: 1 }], 1, 10).pass, false);
});

test('the proof waits for the next question, never for a disabled state, after each tap', () => {
    assert.match(proof, /const before = await counter\.textContent\(\)/);
    assert.ok(proof.includes("return now !== prev || !document.querySelector('section.tt-play');"));
    const loop = proof.slice(proof.indexOf('while (Date.now() < deadline)'), proof.indexOf('async function playPvp'));
    assert.ok(loop.includes("document.querySelector('section.tt-play')"));
    assert.ok(loop.includes('!tapped.has(before)'));
    assert.doesNotMatch(loop, /await run[.]getAttribute/);
    assert.doesNotMatch(proof, /return disabled > 0 \|\| enabled === 0 \|\| n === 0;/);
});

test('live PvP handles terminal screens, requires an affordable idle quote and waits for the race', () => {
    const pvp = proof.slice(proof.indexOf('async function playPvp'));
    const click = pvp.indexOf('await join.first().click()');
    assert.ok(click > 0);
    const entry = pvp.slice(0, click);
    assert.ok(entry.includes("['result', 'search_ended'].includes(report.initialState)"));
    assert.ok(entry.includes("'Play Again' : 'New Search'"));
    assert.ok(entry.includes('[data-pvp-state="idle"]'));
    assert.ok(entry.includes("getAttribute('data-affordable'), 'true'"));
    assert.ok(entry.includes("getAttribute('aria-checked'), 'true'"));
    assert.ok(pvp.slice(click, pvp.indexOf('await option.click()')).includes('[data-phase="race"] [role="timer"]'));
});

test('Nightly waits through reading and observes a positive countdown for each distinct question', () => {
    const loop = proof.slice(proof.indexOf('async function playNightly'), proof.indexOf('async function playPvp'));
    assert.ok(loop.indexOf("clock.phase !== 'race'") < loop.indexOf('await option.click()'));
    assert.ok(loop.includes("assert.equal(clock.seconds, null, 'Countdown during narration')"));
    assert.ok(loop.includes('timings.every(t => t.observedRead && t.first > t.next && t.next > 0)'));
    assert.ok(loop.includes('assert.equal(timings.length, 10)'));
});

test('live PvP verifies the same settlement after reload and scans each rendered phase', () => {
    assert.match(proof, /page\.addInitScript\(observePlayerLabels\)/);
    assert.match(proof, /document\.body\.innerText/);
    assert.match(proof, /await page\.reload\([\s\S]+reference\.trim\(\), \{ exact: true \}/);
    assert.match(proof, /await checkMatchHistory\(page, prior, answered\)/);
    assert.match(proof, /assert\.deepEqual\(audit\.findings, \[\]/);
    assert.match(proof, /assert\.equal\(report\.matchLabels\.questions, taps\)/);
    assert.match(proof, /else assert\.equal\(answered, 20/);
    assert.match(proof, /assert\.equal\(screenName, prior/);
    assert.match(proof, /assert\(!receipts\.has\(reference\)\)/);
    assert.match(proof, /For 10 Diamonds\$/);
    assert.equal(proof.match(/await join\.first\(\)\.click\(\)/g)?.length, 1);
});

test('served question content is counted out of the player label scan and nothing else is', () => {
    // 2026-12-16: a best-of-five game served "Horse racing" as an answer about
    // the 1973 Harville model and the scan called it a player label. Question
    // copy is poker knowledge; the scoreboard, history and receipts are not.
    const scan = proof.slice(proof.indexOf('function observePlayerLabels'), proof.indexOf('async function checkMatchHistory'));
    assert.match(scan, /querySelectorAll\('\[data-question-content="true"\]'\)/);
    assert.match(scan, /words\(el\.innerText\)/);
    assert.match(scan, /words\(document\.body\.innerText\)/);
    assert.match(scan, /if \(n > \(served\.get\(word\) \|\| 0\)\) findings\.add/);
    assert.match(scan, /!el\.getClientRects\(\)\.length \|\| el\.parentElement\?\.closest/);
    assert.doesNotMatch(scan, /trivia-pvp-layout|data-pvp-board|trivia-pvp-history|article/);
    const marked = file => (readFileSync(new URL(file, import.meta.url), 'utf8').match(/data-question-content="true"/g) || []).length;
    assert.equal(marked('../src/components/trivia/pvp/PvpCompetitiveExperience.jsx'), 2);
    assert.equal(marked('../src/components/trivia/pvp/PvpMatchCenter.jsx'), 3);
    assert.equal(marked('../src/components/trivia/PostSettlementReviewDrawer.jsx'), 4);
    const board = readFileSync(new URL('../src/components/trivia/pvp/PvpCompetitiveExperience.jsx', import.meta.url), 'utf8');
    for (const line of board.split('\n').filter(row => /data-pvp-opponent-name|data-pvp-board|trivia-pvp-history/.test(row))) {
        assert.doesNotMatch(line, /data-question-content/);
    }
});

test('an interrupted series resumes at its recorded game, never as a new format', () => {
    const start = proof.indexOf('if (restore) {');
    const block = proof.slice(start, proof.indexOf('} else {', start));
    assert.match(block, /data-pvp-runback="available"\],\[data-pvp-runback="complete"/);
    assert.match(block, /\[data-format\]'\)\.count\(\), 0/);
    assert.match(block, /first = Number\(at\[2\]\) \+ 1/);
    assert.doesNotMatch(block, /\.click\(|fetch\(/);
    assert.match(proof, /for \(let game=first;game<=limits\[format\];game\+\+\)/);
    assert.match(proof, /assert\.equal\(dto\.runback\?\.gameNumber,game\)/);
});

test('review-only mode cannot enter a match and counts every played row even without mixed outcomes',()=>{
    const start=proof.indexOf("if (requested === 'review_latest')");
    const end=proof.indexOf('const restore =',start);
    assert(start>0 && end>start && end<proof.indexOf('await join.first().click()'));
    const block=proof.slice(start,end);
    assert.match(block,/await checkMatchHistory\(page, null, null\);[\s\S]*return;/);
    assert.doesNotMatch(block,/\.click\(|fetch\(/);
    assert.match(proof,/assert.equal\(await reviewed.count\(\), score.total\)/);
    assert.match(proof,/score.correct > 0 && score.correct < score.total \? 1 : 0/);
    assert.match(proof,/if \(taps !== null\) assert.equal\(report.reviewedScore.total,taps\)/);
});
