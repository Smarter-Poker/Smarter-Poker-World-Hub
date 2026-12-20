/**
 * LAW & UNIT SUITE: Trivia Growth UI, Quiz Auto-Resume, Round Pings & Club Freerolls
 *
 * Verifies:
 *   1. Item 8: Round-open live toast & Web Notification dedupe (`tournamentId:roundNumber`
 *      in sessionStorage, Rounds 1..8, between-round permission opt-in pill).
 *   2. Item 9 (UI Half): `quizProgressStore.mjs` mid-quiz checkpointing (`sessionStorage`
 *      + `localStorage` same-day backup for `daily`, 12-hour TTL, clear on submit/restart,
 *      account isolation, zero persisted answer keys) and Daily/category auto-resume wiring
 *      with "Resumed At Question X Of Y", "Start Fresh" for non-daily modes, and the
 *      7+/10 (or 3 Dailies in 7 days) Free Tournament Seat Ticket callout.
 *   3. Item 10: `upcomingBannerModel.mjs` & `TriviaUpcomingCountdownBanner.jsx`
 *      20-minute pre-start + 2-minute late-open window across CST/CDT in America/Chicago
 *      for 1:00 PM CT and 8:00 PM CT tournaments, MM:SS clock, truthful value badges,
 *      and `dismissed:<date>:<slot>` persistence.
 *   4. Item 11: Post-quiz "Challenge A Friend" deep-link (`/hub/trivia/tournaments?tab=challenges&fromQuiz=1`)
 *      and 1-tap "Copy Challenge Link" / `navigator.share` on post-quiz score cards.
 *   5. Item 13: `?clubId=<uuid>` auto-switching to `club-nights`, pre-selecting the club,
 *      filtering club events, and 1-tap "Quick 5-Min Club Freeroll (10 Questions, 0 Fee)"
 *      preset + invite link copy.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from '@babel/parser';

import {
    DAILY_SEAT_TICKET_EARN_NOTE,
    QUIZ_PROGRESS_TTL_MS,
    clearQuizProgress,
    getChicagoDayKey,
    loadQuizProgress,
    saveQuizProgress,
} from '../src/lib/trivia/quizProgressStore.mjs';
import {
    buildUpcomingDismissKey,
    chicagoSlotEpochMs,
    dismissUpcomingBanner,
    evaluateUpcomingTriviaBanner,
    formatUpcomingMmSs,
    isUpcomingBannerDismissed,
    resolveUpcomingValueBadge,
} from '../src/lib/trivia/upcomingBannerModel.mjs';
import {
    buildRoundOpenDedupeKey,
    evaluateRoundOpenAlert,
    fireRoundOpenBrowserNotification,
    hasRoundOpenAlerted,
    markRoundOpenAlerted,
    markRoundOpenDismissed,
    shouldOfferRoundNotificationOptIn,
} from '../src/lib/trivia/roundOpenAlertModel.mjs';
import {
    QUICK_FREEROLL_ENTRY_FEE,
    QUICK_FREEROLL_LEAD_MS,
    QUICK_FREEROLL_QUESTION_COUNT,
    buildClubNightInviteUrl,
    buildQuickFiveMinFreerollDraft,
    filterClubNightItems,
    pickInitialHostClubId,
    resolveRequestedClubUuid,
} from '../src/lib/trivia/clubFreerollPresetModel.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function createMockStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
        clear: () => map.clear(),
        size: () => map.size,
    };
}

const SAMPLE_QUESTIONS = Array.from({ length: 10 }, (_, idx) => ({
    id: `q-${idx + 1}`,
    question: `Sample Question ${idx + 1}?`,
    options: ['Fold', 'Call', 'Raise', 'All-In'],
    category: 'gto_theory',
    correct_index: 2, // Must be stripped by saveQuizProgress!
}));

test('Item 9: quizProgressStore checkpoints mid-quiz progress, backs up daily to localStorage, strips answer keys, and expires after 12h or next day', () => {
    const sessionStore = createMockStorage();
    const localStore = createMockStorage();
    const nowMs = Date.parse('2026-12-19T18:00:00Z'); // 12:00 PM CST on 2026-12-19
    const dayKey = getChicagoDayKey(nowMs);
    assert.equal(dayKey, '2026-12-19');

    // Save Daily progress at Question 4 of 10 (index 3)
    const savedDaily = saveQuizProgress({
        userId: 'user-alpha',
        sessionId: '11111111-1111-4111-8111-111111111111',
        mode: 'daily',
        dayKey,
        questions: SAMPLE_QUESTIONS,
        currentIndex: 3,
        answers: [2, 1, 0],
        correctCount: 2,
        streak: 1,
        savedAt: nowMs,
    }, { sessionStorage: sessionStore, localStorage: localStore });

    assert.ok(savedDaily);
    assert.equal(savedDaily.currentIndex, 3);
    assert.equal('correct_index' in savedDaily.questions[0], false, 'answer keys are never persisted');
    assert.equal(sessionStore.size(), 1);
    assert.equal(localStore.size(), 1, 'daily backs up to localStorage for same-day tab closes');

    // Simulate tab close (sessionStorage wiped) -> daily still recovers from localStorage on same Chicago day!
    sessionStore.clear();
    const loadedFromBackup = loadQuizProgress({
        userId: 'user-alpha',
        mode: 'daily',
        nowMs: nowMs + 25 * 60 * 1000,
    }, { sessionStorage: sessionStore, localStorage: localStore });
    assert.ok(loadedFromBackup);
    assert.equal(loadedFromBackup.currentIndex, 3);
    assert.equal(loadedFromBackup.resumeLabel, 'Resumed At Question 4 Of 10');
    assert.equal(loadedFromBackup.canStartFresh, false, 'daily attempt cannot start fresh');

    // Different signed-in user never sees user-alpha's checkpoint
    assert.equal(
        loadQuizProgress({ userId: 'user-beta', mode: 'daily', nowMs }, { sessionStorage: sessionStore, localStorage: localStore }),
        null,
    );

    // Next Chicago calendar day invalidates Daily localStorage backup even under 12 hours
    const afterMidnightCst = Date.parse('2026-12-20T06:05:00Z'); // 00:05 AM CST next day
    assert.equal(
        loadQuizProgress({ userId: 'user-alpha', mode: 'daily', nowMs: afterMidnightCst }, { sessionStorage: sessionStore, localStorage: localStore }),
        null,
    );
    assert.equal(localStore.size(), 0, 'stale daily backup is cleaned immediately');

    // Category quiz checkpoints in sessionStorage only, supports Start Fresh, expires after 12h, and clears on submit
    saveQuizProgress({
        userId: 'user-alpha',
        sessionId: '22222222-2222-4222-8222-222222222222',
        mode: 'history',
        questions: SAMPLE_QUESTIONS,
        currentIndex: 6,
        answers: [0, 1, 2, 3, 1, 0],
        savedAt: nowMs,
    }, { sessionStorage: sessionStore, localStorage: localStore });
    assert.equal(localStore.size(), 0, 'non-daily mode writes only sessionStorage');

    const loadedCategory = loadQuizProgress({
        userId: 'user-alpha',
        mode: 'history',
        nowMs: nowMs + 60_000,
    }, { sessionStorage: sessionStore, localStorage: localStore });
    assert.ok(loadedCategory);
    assert.equal(loadedCategory.resumeLabel, 'Resumed At Question 7 Of 10');
    assert.equal(loadedCategory.canStartFresh, true);

    // Expired after 12 hours + 1 ms
    assert.equal(
        loadQuizProgress({
            userId: 'user-alpha',
            mode: 'history',
            nowMs: nowMs + QUIZ_PROGRESS_TTL_MS + 1,
        }, { sessionStorage: sessionStore, localStorage: localStore }),
        null,
    );

    // Explicit clear on submit/restart removes both storages immediately
    saveQuizProgress({
        userId: 'user-alpha',
        mode: 'daily',
        dayKey,
        questions: SAMPLE_QUESTIONS,
        currentIndex: 2,
        answers: [1, 2],
        savedAt: nowMs,
    }, { sessionStorage: sessionStore, localStorage: localStore });
    clearQuizProgress({ userId: 'user-alpha', mode: 'daily' }, { sessionStorage: sessionStore, localStorage: localStore });
    assert.equal(sessionStore.size(), 0);
    assert.equal(localStore.size(), 0);
    assert.match(DAILY_SEAT_TICKET_EARN_NOTE, /7\+\/10/);
    assert.match(DAILY_SEAT_TICKET_EARN_NOTE, /3 Dailies In 7 Days/);
});

test('Item 10: upcomingBannerModel activates in 20m pre-start and 2m late-open windows across CST/CDT, formats MM:SS, and remembers dismissed:<date>:<slot>', () => {
    const store = createMockStorage();

    // CST winter check (2026-12-19: UTC-6 -> 1:00 PM CST = 19:00 UTC, 8:00 PM CST = 2026-12-20T02:00 UTC)
    const matineeCstMs = chicagoSlotEpochMs(2026, 12, 19, 13, 0);
    const nightlyCstMs = chicagoSlotEpochMs(2026, 12, 19, 20, 0);
    assert.equal(new Date(matineeCstMs).toISOString(), '2026-12-19T19:00:00.000Z');
    assert.equal(new Date(nightlyCstMs).toISOString(), '2026-12-20T02:00:00.000Z');

    // CDT summer check (2026-07-15: UTC-5 -> 1:00 PM CDT = 18:00 UTC, 8:00 PM CDT = 2026-07-16T01:00 UTC)
    const matineeCdtMs = chicagoSlotEpochMs(2026, 7, 15, 13, 0);
    const nightlyCdtMs = chicagoSlotEpochMs(2026, 7, 15, 20, 0);
    assert.equal(new Date(matineeCdtMs).toISOString(), '2026-07-15T18:00:00.000Z');
    assert.equal(new Date(nightlyCdtMs).toISOString(), '2026-07-16T01:00:00.000Z');

    // Outside 20-minute window (25 minutes before 1:00 PM CST) -> null
    assert.equal(
        evaluateUpcomingTriviaBanner({ nowMs: matineeCstMs - 25 * 60_000, storage: store }),
        null,
    );

    // Inside 20-minute window (15 minutes before 1:00 PM CST) -> active with 15:00 countdown & First Entry Free
    const fifteenBeforeMatinee = evaluateUpcomingTriviaBanner({
        nowMs: matineeCstMs - 15 * 60_000,
        storage: store,
    });
    assert.ok(fifteenBeforeMatinee);
    assert.equal(fifteenBeforeMatinee.slot, 'matinee');
    assert.equal(fifteenBeforeMatinee.clockText, '15:00');
    assert.equal(fifteenBeforeMatinee.valueBadge, 'First Entry Free');
    assert.equal(fifteenBeforeMatinee.dismissKey, 'dismissed:2026-12-19:matinee');
    assert.equal(fifteenBeforeMatinee.href, '/hub/trivia/tournaments');

    // Value badge states from live tournament event DTO
    assert.equal(
        resolveUpcomingValueBadge({ signedIn: true, event: { viewer: { seatTicket: true, firstNightlyFree: false } } }),
        'Free Seat Ticket Ready',
    );
    assert.equal(
        resolveUpcomingValueBadge({ signedIn: true, event: { viewer: { firstNightlyFree: true } } }),
        'First Entry Free',
    );
    assert.equal(
        resolveUpcomingValueBadge({ signedIn: true, event: { viewer: { firstNightlyFree: false, seatTicket: false } } }),
        '23,040+ Diamond Prize Pool',
    );

    // First 2 minutes of late/open start remains active when joinable, hides past +2m
    const liveEvent = {
        tournamentId: 'tourn-8pm',
        state: 'registration',
        startsAt: new Date(nightlyCstMs).toISOString(),
        localDate: '2026-12-19',
        localStartTime: '20:00',
        seatsRemaining: 40,
        viewer: { seatTicket: true },
    };
    const oneMinAfterStart = evaluateUpcomingTriviaBanner({
        nowMs: nightlyCstMs + 60_000,
        event: liveEvent,
        signedIn: true,
        storage: store,
    });
    assert.ok(oneMinAfterStart);
    assert.equal(oneMinAfterStart.isLateOpen, true);
    assert.equal(oneMinAfterStart.valueBadge, 'Free Seat Ticket Ready');
    assert.equal(oneMinAfterStart.href, '/hub/trivia/tournaments?tournamentId=tourn-8pm');

    assert.equal(
        evaluateUpcomingTriviaBanner({
            nowMs: nightlyCstMs + 3 * 60_000,
            event: liveEvent,
            signedIn: true,
            storage: store,
        }),
        null,
    );

    // Per-instance dismissal (`dismissed:<date>:<slot>`) hides that slot only, leaving tonight's slot unaffected
    const matineeDismissKey = buildUpcomingDismissKey('2026-12-19', 'matinee');
    assert.equal(matineeDismissKey, 'dismissed:2026-12-19:matinee');
    dismissUpcomingBanner(matineeDismissKey, store);
    assert.equal(isUpcomingBannerDismissed(matineeDismissKey, store), true);
    assert.equal(
        evaluateUpcomingTriviaBanner({ nowMs: matineeCstMs - 10 * 60_000, storage: store }),
        null,
    );
    const tenBeforeNightly = evaluateUpcomingTriviaBanner({
        nowMs: nightlyCstMs - 10 * 60_000,
        storage: store,
    });
    assert.ok(tenBeforeNightly, 'dismissing matinee does not hide nightly');
    assert.equal(tenBeforeNightly.clockText, '10:00');
    assert.equal(formatUpcomingMmSs(125), '02:05');
});

test('Item 8: roundOpenAlertModel dedupes per tournamentId:roundNumber in sessionStorage, fires Web Notification once, and offers between-round opt-in', () => {
    const store = createMockStorage();
    const tId = '33333333-3333-4333-8333-333333333333';

    assert.equal(buildRoundOpenDedupeKey(tId, 1), `${tId}:1`);
    assert.equal(buildRoundOpenDedupeKey(tId, 8), `${tId}:8`);
    assert.equal(buildRoundOpenDedupeKey(tId, 0), '');
    assert.equal(buildRoundOpenDedupeKey(tId, 9), '');

    const myRun = {
        entered: true,
        entrant: { status: 'active' },
        current: {
            roundNumber: 3,
            phase: 'playing',
            deadlineAt: '2026-12-20T02:20:00Z',
            seat: { state: 'waiting' },
        },
    };
    const nowMs = Date.parse('2026-12-20T02:16:00Z');

    const firstEval = evaluateRoundOpenAlert({
        signedIn: true,
        tournamentId: tId,
        tournamentState: 'live',
        myRun,
        activeQuestion: null,
        nowMs,
        storage: store,
    });
    assert.ok(firstEval);
    assert.equal(firstEval.shouldFireTransition, true);
    assert.equal(firstEval.bannerVisible, true);
    assert.equal(firstEval.headline, 'Round 3 Is Open: Answer Your 10 Questions Before Time Runs Out');
    assert.equal(firstEval.actionLabel, 'Play Round 3');

    // Fire Web Notification once and mark alerted
    const notifications = [];
    function FakeNotification(title, options) {
        this.title = title;
        this.options = options;
        notifications.push(this);
    }
    FakeNotification.permission = 'granted';

    let activated = 0;
    const fired = fireRoundOpenBrowserNotification(firstEval, {
        NotificationImpl: FakeNotification,
        onActivate: () => { activated += 1; },
    });
    assert.equal(fired, true);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].title, 'Round 3 Is Open Now');
    notifications[0].onclick();
    assert.equal(activated, 1);

    markRoundOpenAlerted(store, firstEval.dedupeKey);
    assert.equal(hasRoundOpenAlerted(store, firstEval.dedupeKey), true);

    // Subsequent poll of the same round does NOT re-fire transition alert!
    const secondEval = evaluateRoundOpenAlert({
        signedIn: true,
        tournamentId: tId,
        tournamentState: 'live',
        myRun,
        activeQuestion: null,
        nowMs,
        storage: store,
    });
    assert.equal(secondEval.shouldFireTransition, false);
    assert.equal(secondEval.bannerVisible, true);

    // Dismissing hides the banner for Round 3, while Round 4 later fires fresh!
    markRoundOpenDismissed(store, firstEval.dedupeKey);
    const afterDismiss = evaluateRoundOpenAlert({
        signedIn: true,
        tournamentId: tId,
        tournamentState: 'live',
        myRun,
        activeQuestion: null,
        nowMs,
        storage: store,
    });
    assert.equal(afterDismiss.bannerVisible, false);

    const round4Eval = evaluateRoundOpenAlert({
        signedIn: true,
        tournamentId: tId,
        tournamentState: 'live',
        myRun: { ...myRun, current: { ...myRun.current, roundNumber: 4 } },
        activeQuestion: null,
        nowMs,
        storage: store,
    });
    assert.equal(round4Eval.shouldFireTransition, true);
    assert.equal(round4Eval.actionLabel, 'Play Round 4');

    // Between-round Notification.permission === 'default' opt-in pill
    assert.equal(
        shouldOfferRoundNotificationOptIn({
            signedIn: true,
            tournamentState: 'live',
            myRun: { entered: true, entrant: { status: 'active' }, current: { roundNumber: 3, phase: 'waiting_for_round', seat: { state: 'finished' } } },
            permission: 'default',
        }),
        true,
    );
    assert.equal(
        shouldOfferRoundNotificationOptIn({
            signedIn: true,
            tournamentState: 'live',
            myRun: { entered: true, entrant: { status: 'active' }, current: { roundNumber: 3, phase: 'waiting_for_round' } },
            permission: 'granted',
        }),
        false,
    );
});

test('Item 11 & Item 13: Post-quiz Challenge A Friend CTA and Club 5-Minute Freeroll preset + ?clubId= deep-link work end-to-end', () => {
    const clubAlpha = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Kings Club', canHost: true };
    const clubBeta = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Sharks Club', canHost: true };

    assert.equal(resolveRequestedClubUuid('AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'), clubAlpha.id);
    assert.equal(resolveRequestedClubUuid('not-a-uuid'), '');
    assert.equal(pickInitialHostClubId([clubAlpha, clubBeta], clubBeta.id, ''), clubBeta.id);

    const nowMs = Date.parse('2026-12-19T20:00:00.000Z');
    const draft = buildQuickFiveMinFreerollDraft({ club: clubBeta, nowMs });
    assert.equal(draft.clubId, clubBeta.id);
    assert.equal(draft.title, 'Sharks Club 5-Min Trivia Freeroll');
    assert.equal(draft.questionCount, QUICK_FREEROLL_QUESTION_COUNT);
    assert.equal(draft.questionCount, 10);
    assert.equal(draft.entryFee, QUICK_FREEROLL_ENTRY_FEE);
    assert.equal(draft.entryFee, 0);
    assert.equal(Date.parse(draft.scheduledStartIso) - nowMs, QUICK_FREEROLL_LEAD_MS);
    assert.equal(
        buildClubNightInviteUrl({ origin: 'https://smarter.poker', clubId: clubBeta.id, inviteCode: 'SHARK5' }),
        `https://smarter.poker/hub/trivia/tournaments?tab=club-nights&clubId=${clubBeta.id}&clubCode=SHARK5`,
    );

    const filtered = filterClubNightItems(
        [
            { id: 'n1', clubId: clubAlpha.id, inviteCode: 'KING1' },
            { id: 'n2', clubId: clubBeta.id, inviteCode: 'SHARK5' },
        ],
        { filterClubId: clubBeta.id },
    );
    assert.deepEqual(filtered.map((i) => i.id), ['n2']);

    // Verify JSX AST parse and UI hygiene across all touched World Hub files
    const touchedFiles = [
        'pages/hub/trivia/tournaments.js',
        'pages/hub/trivia/[mode].js',
        'pages/hub/trivia/quiz/[topic].js',
        'src/components/trivia/tournaments/RoundOpenLiveToast.jsx',
        'src/components/trivia/TriviaUpcomingCountdownBanner.jsx',
        'src/components/trivia/TriviaResult.jsx',
        'src/components/trivia/StrategyTrivia.jsx',
        'src/components/trivia/FriendChallengePanel.jsx',
        'src/components/trivia/ClubTriviaNightsPanel.jsx',
        'src/components/trivia/TriviaGame.jsx',
        'src/components/trivia/daily/DailyTriviaBroadcast.jsx',
    ];
    const stripComments = (code) => code
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
    for (const rel of touchedFiles) {
        const src = read(rel);
        assert.doesNotThrow(
            () => parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false }),
            `${rel} must parse cleanly`,
        );
        assert.doesNotMatch(stripComments(src), /[\u2014\u2013]/, `${rel} must contain zero em-dashes or en-dashes in UI code`);
    }

    // Post-quiz Challenge A Friend deep-link wired across solo results surfaces
    for (const rel of [
        'src/components/trivia/TriviaResult.jsx',
        'src/components/trivia/StrategyTrivia.jsx',
        'pages/hub/trivia/quiz/[topic].js',
    ]) {
        const src = read(rel);
        assert.match(src, /\/hub\/trivia\/tournaments\?tab=challenges&fromQuiz=1/, `${rel} links to ?tab=challenges&fromQuiz=1`);
        assert.match(src, /Challenge A Friend/, `${rel} renders Challenge A Friend CTA`);
    }
    assert.match(read('src/components/trivia/TriviaResult.jsx'), /Copy Challenge Link/);
    assert.match(read('src/components/trivia/FriendChallengePanel.jsx'), /fromQuiz === '1'/);

    // Tournaments ?clubId= auto-switches to club-nights & ClubTriviaNightsPanel offers 5-Min Freeroll preset
    assert.match(read('pages/hub/trivia/tournaments.js'), /router\.query\?\.clubId/);
    assert.match(read('pages/hub/trivia/tournaments.js'), /<RoundOpenLiveToast\b/);
    assert.match(read('src/components/trivia/ClubTriviaNightsPanel.jsx'), /Quick 5-Min Club Freeroll \(10 Questions, 0 Fee\)/);
    assert.match(read('src/components/trivia/ClubTriviaNightsPanel.jsx'), /data-quick-club-freeroll="true"/);
});
