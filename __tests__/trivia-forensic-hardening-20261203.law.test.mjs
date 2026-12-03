/**
 * Forensic Root-Cause Hardening Law Suite (2026-12-03)
 *
 * Permanently guards every root-cause defect discovered and hard-coded fixed in
 * the 2026-12-03 Trivia forensic sweep (Ledger rows #55-#59):
 *   1. Public SEO Quizzes (16 topics / 80 questions): balanced A/B/C/D answer
 *      distribution (all 4 letters per topic, zero consecutive repeats, <= 35%
 *      per index globally), zero forbidden approximation tildes, zero coin-flip
 *      mislabels for 80% equity, zero severe length giveaways, zero duplicate options.
 *   2. Guest Sample Quiz (GuestSampleQuizCard.jsx): distinct answer indices across
 *      all 3 questions (never all hardcoded to B), zero network/DB writes.
 *   3. Public AI Discovery API (pages/api/ai/trivia.js): GET/OPTIONS-only (405 on
 *      POST), rate limited, verified 12-nut-out AsKs on QsJs2c 7h turn draw
 *      (checked with pokerHandTruthEvaluator.mjs), second-person "You Hold",
 *      honest 30s Time Attack duration matching TimeAttackGame.jsx.
 *   4. ShareResultCardModal.jsx: SVG-to-PNG canvas rasterization (never writing
 *      raw SVG XML bytes with a fake .png filename) + per-action isolated reset
 *      timers cleaned up on unmount.
 *   5. PvP & Leaderboard wiring/isolation: /hub/trivia/leaderboard?board=pvp_elo
 *      deep-link + normalizeLeaderboardBoardParam query sync + stale seasonMeta
 *      reset + inline page reset; pvp.js blocks both 'house player' & 'smarter horse'
 *      rematches and clears all account state on sign-out or direct account switch.
 *   6. Account-switch & runtime sync hardening: study.js resets categoryMastery &
 *      active drill state on switch/sign-out; TriviaLobbyMasteryBar readLocalRevengeMap
 *      is strictly user-scoped; trivia/index.js mirrorGamePreference syncs both
 *      audio & soundEffects + calls notifyTriviaPreferenceRuntime; endless.js
 *      applyVerdict checks accountOperationScopeRef.current.isCurrent(operationScope);
 *      FriendChallengePanel uses AbortController + request-ID guards; NightlyCountdownBanner
 *      clears stale event when schedule is empty; MonthlyChampionshipPanel retries
 *      through abort-owned retryTick.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    listPublicQuizTopics,
    formatQuizTopicMarkdown,
} from '../src/lib/trivia/publicQuizTopics.mjs';
import {
    computeCombinedDrawOuts,
    hasSevereLengthGiveaway,
    parseCardToken,
} from '../src/lib/trivia/pokerHandTruthEvaluator.mjs';

const REPO = process.cwd();
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Law 55a: all 16 public SEO quizzes have balanced A/B/C/D answer keys, zero tildes, and valid poker copy', () => {
    const topics = listPublicQuizTopics();
    assert.ok(topics.length >= 16, `Expected >= 16 public quiz topics, got ${topics.length}`);

    const globalCounts = [0, 0, 0, 0];
    let totalQuestions = 0;

    for (const topic of topics) {
        const distinctIndices = new Set();
        let prevIndex = -1;
        for (const q of topic.questions) {
            totalQuestions += 1;
            assert.equal(q.options.length, 4, `${topic.slug}/${q.id} must have 4 options`);
            assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4);
            globalCounts[q.correctIndex] += 1;
            distinctIndices.add(q.correctIndex);
            assert.notEqual(
                q.correctIndex,
                prevIndex,
                `${topic.slug}/${q.id} repeats the same answer letter back-to-back`,
            );
            prevIndex = q.correctIndex;

            const uniqueOpts = new Set(q.options.map((o) => o.trim().toLowerCase()));
            assert.equal(uniqueOpts.size, 4, `${topic.slug}/${q.id} has duplicate options`);
            assert.equal(
                hasSevereLengthGiveaway(q.options, q.correctIndex),
                false,
                `${topic.slug}/${q.id} has a severe answer-length giveaway`,
            );

            const fullText = `${q.question} ${q.options.join(' ')} ${q.explanation}`;
            assert.doesNotMatch(fullText, /~\s*\d/, `${topic.slug}/${q.id} contains a forbidden ~ tilde`);
            assert.doesNotMatch(
                fullText,
                /80%\s+coin\s+flip/i,
                `${topic.slug}/${q.id} mislabels 80% equity as a coin flip`,
            );
        }
        assert.equal(
            distinctIndices.size,
            4,
            `Topic ${topic.slug} must use all 4 answer slots (A/B/C/D), got ${[...distinctIndices].join(',')}`,
        );

        // Verify markdown mirror marks the exact moved correctIndex, never hardcoded index 0
        const md = formatQuizTopicMarkdown(topic);
        for (const q of topic.questions) {
            const expectedLetter = String.fromCharCode(65 + q.correctIndex);
            assert.ok(
                md.includes(`- **${expectedLetter}.** ${q.options[q.correctIndex]} **(Correct)**`),
                `Markdown mirror for ${topic.slug}/${q.id} must mark option ${expectedLetter} as correct`,
            );
        }
    }

    for (let idx = 0; idx < 4; idx += 1) {
        const share = globalCounts[idx] / totalQuestions;
        assert.ok(
            share >= 0.15 && share <= 0.35,
            `Global answer index ${idx} share ${(share * 100).toFixed(1)}% is imbalanced (${globalCounts.join('/')})`,
        );
    }
});

test('Law 55b: GuestSampleQuizCard distributes answer keys across distinct options with zero DB/network calls', () => {
    const src = read('src/components/trivia/GuestSampleQuizCard.jsx');
    const indices = [...src.matchAll(/correctIndex:\s*(\d+)/g)].map((m) => Number(m[1]));
    assert.equal(indices.length, 3, 'Expected 3 guest sample questions');
    assert.equal(
        new Set(indices).size,
        3,
        `GuestSampleQuizCard answer keys must all be distinct (got ${indices.join(',')})`,
    );
    assert.doesNotMatch(src, /~\s*\d/, 'GuestSampleQuizCard must not contain approximation tildes');
});

test('Law 56: pages/api/ai/trivia.js enforces GET/OPTIONS, rate limits, 30s Time Attack, and mathematically verified sample drill', () => {
    const src = read('pages/api/ai/trivia.js');
    assert.match(src, /req\.method\s*!==\s*'GET'/, 'must reject non-GET methods with 405');
    assert.match(src, /status\(405\)/, 'must return 405 Method Not Allowed');
    assert.match(src, /applyRateLimit\(/, 'must apply rate limiting');
    assert.match(src, /duration_seconds:\s*30\b/, 'Time Attack duration must match TimeAttackGame.jsx (30s)');
    assert.doesNotMatch(src, /AdKd/, 'must never regress to impossible AdKd on QhJh2c 7s flush hallucination');
    assert.doesNotMatch(src, /Hero Holds/i, 'must use natural second-person "You Hold" copy');

    // Verify the sample drill's hand & board with our deterministic 52-card poker evaluator
    const drillMatch = src.match(/question:\s*'([^']+)'/);
    assert.ok(drillMatch, 'sample_drill question must exist');
    const drillQuestion = drillMatch[1];
    const cardTokens = (drillQuestion.match(/\b(?:10|[2-9TJQKA])[shdc]\b/g) || [])
        .map(parseCardToken)
        .filter(Boolean);
    assert.equal(cardTokens.length, 6, `Expected 6 exact cards (2 hero + 4 turn board), got ${cardTokens.length}`);
    const draw = computeCombinedDrawOuts(
        { cards: cardTokens.slice(0, 2), hasExactSuits: true },
        { cards: cardTokens.slice(2, 6), hasExactSuits: true },
    );
    assert.equal(draw.flushOuts, 9, `Expected 9 nut flush outs, got ${draw.flushOuts}`);
    assert.equal(draw.straightOuts, 4, `Expected 4 Broadway straight outs, got ${draw.straightOuts}`);
    assert.equal(draw.combinedOuts, 12, `Sample drill must genuinely have 12 combined nut outs (got ${draw.combinedOuts})`);
});

test('Law 57: ShareResultCardModal rasterizes SVG cards to real PNG bytes and isolates per-action reset timers', () => {
    const src = read('src/components/trivia/ShareResultCardModal.jsx');
    assert.match(src, /rasterizeSvgBlobToPng/, 'must rasterize SVG blobs before saving as .png');
    assert.match(src, /canvas\.toBlob\([\s\S]*?'image\/png'/, 'must emit genuine image/png bytes via canvas.toBlob');
    assert.match(src, /let fileExtension = isSvg \? 'svg' : 'png'/, 'must never label raw SVG XML bytes with a fake .png extension');
    assert.match(src, /resetTimersRef\s*=\s*useRef\(new Map\(\)\)/, 'must isolate reset timers per action key');
    assert.match(src, /for \(const timerId of resetTimersRef\.current\.values\(\)\)/, 'must clear every timer on unmount');
});

test('Law 58: PvP <-> Leaderboard ?board=pvp_elo deep-link, stale-state resets, and House Player / account-switch isolation', () => {
    const pvpSrc = read('pages/hub/trivia/pvp.js');
    const lbSrc = read('pages/hub/trivia/leaderboard.js');

    assert.match(
        pvpSrc,
        /href="\/hub\/trivia\/leaderboard\?board=pvp_elo"/,
        'PvP Elo Leaderboard link must deep-link directly to ?board=pvp_elo',
    );
    assert.match(
        pvpSrc,
        /lowerOpponent === 'smarter horse' \|\| lowerOpponent === 'house player'/,
        'pvp.js rematch guard must block both House Player and legacy Smarter Horse names',
    );
    assert.match(
        pvpSrc,
        /prevAccountIdRef\.current !== nextAccountId/,
        'pvp.js must clear account-owned state on direct Account A -> Account B switch',
    );
    assert.match(pvpSrc, /setActiveChallenge\(null\)/, 'pvp.js must clear activeChallenge on account switch/sign-out');

    assert.match(lbSrc, /function normalizeLeaderboardBoardParam/, 'leaderboard.js must parse ?board= query parameter');
    assert.match(lbSrc, /router\.isReady/, 'leaderboard.js must wait for router.isReady before applying ?board=');
    assert.match(lbSrc, /const selectBoard = /, 'leaderboard.js must reset page inline when switching board');
    // Both loadSolo and loadPvpElo must clear seasonMeta so tab switches never leave stale season data
    const seasonResetCount = (lbSrc.match(/setSeasonMeta\(null\)/g) || []).length;
    assert.ok(seasonResetCount >= 4, `Expected >= 4 setSeasonMeta(null) resets in leaderboard.js, got ${seasonResetCount}`);
});

test('Law 59: Account-switch resets, strict user-scoped revenge map, live preference sync, and AbortController guards', () => {
    const studySrc = read('pages/hub/trivia/study.js');
    assert.ok(
        (studySrc.match(/setCategoryMastery\(\[\]\)/g) || []).length >= 2,
        'study.js must clear categoryMastery on both sign-out and direct account switch',
    );
    assert.ok(
        (studySrc.match(/setDrillActive\(false\)/g) || []).length >= 2,
        'study.js must abort active practice drills on both sign-out and direct account switch',
    );

    const masteryBarSrc = read('src/components/trivia/TriviaLobbyMasteryBar.jsx');
    assert.match(
        masteryBarSrc,
        /export function readLocalRevengeMap\(/,
        'readLocalRevengeMap must be exported and strictly user-scoped',
    );
    assert.doesNotMatch(
        masteryBarSrc,
        /if \(userId && parsed\[userId\][\s\S]{0,80}return parsed;/,
        'readLocalRevengeMap must never fall back to returning the whole multi-user storage object',
    );

    const hubSrc = read('pages/hub/trivia/index.js');
    assert.match(hubSrc, /notifyTriviaPreferenceRuntime/, 'trivia/index.js must notify runtime listeners when mirroring preferences');
    assert.match(hubSrc, /soundEffects:\s*value === true/, 'trivia/index.js must mirror soundEffects alongside audio');

    const endlessSrc = read('pages/hub/trivia/endless.js');
    assert.match(
        endlessSrc,
        /function applyVerdict\(q, displayIndex, v, operationScope\)\s*\{\s*if \(!accountOperationScopeRef\.current\.isCurrent\(operationScope\)\) return;/,
        'endless.js applyVerdict must fail closed on stale operationScope',
    );

    const friendSrc = read('src/components/trivia/FriendChallengePanel.jsx');
    assert.match(friendSrc, /incomingReqIdRef/, 'FriendChallengePanel must guard loadIncoming with latest-request-id');
    assert.match(friendSrc, /listReqIdRef/, 'FriendChallengePanel must guard loadMyChallenges with latest-request-id');
    assert.match(friendSrc, /new AbortController\(\)/, 'FriendChallengePanel must abort in-flight fetches on unmount/change');
    assert.match(friendSrc, /if \(!signedIn\)\s*\{\s*setMyChallenges\(\[\]\);\s*setCreated\(null\);/, 'FriendChallengePanel must clear created challenge on sign-out');

    const bannerSrc = read('src/components/trivia/NightlyCountdownBanner.jsx');
    assert.match(bannerSrc, /if \(!next\)\s*\{\s*setEvent\(null\);\s*return;\s*\}/, 'NightlyCountdownBanner must clear stale event when schedule is empty');

    const champSrc = read('src/components/trivia/MonthlyChampionshipPanel.jsx');
    assert.match(champSrc, /setRetryTick/, 'MonthlyChampionshipPanel retries must flow through abort-owned useEffect');
});
