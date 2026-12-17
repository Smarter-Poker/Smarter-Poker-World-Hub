// Nightly Trivia retention screens (2026-12-06).
//  1. A knocked-out, paid or settled entrant gets a one-tap "Remind Me Tomorrow"
//     aimed at the NEXT Nightly's id, through the existing
//     /api/trivia/nightly-reminder toggle (it accepts any public_nightly id).
//  2. The same card follows the bracket live and shares the finish in one tap.
//  3. The World Hub plate and the /hub/trivia banner show the pool and how many
//     players are entered, from the one shared public schedule read.
//  4. "Play A 1v1 Now" is visible on the Nightly page before 8 PM CT and after
//     a knockout.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    knockedOutNextSteps,
    nextNightlyDayWord,
    nightlyPvpShortcutVisible,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { nightlyEventFacts } from '../src/lib/trivia/nightlyScheduleClient.mjs';
import { nightlyBannerContent } from '../src/components/trivia/nightlyBannerContent.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('pages/hub/trivia/tournaments.js');
const card = read('src/components/trivia/tournaments/NightlyKnockedOutNextSteps.jsx');
const button = read('src/components/trivia/NightlyReminderButton.jsx');
const plate = read('src/components/trivia/NightlyHubCountdown.jsx');

const TONIGHT = { tournamentId: 'tonight', scheduleKind: 'public_nightly', state: 'live', startsAt: '2026-12-07T02:00:00Z' };
const TOMORROW = { tournamentId: 'tomorrow', scheduleKind: 'public_nightly', state: 'scheduled', startsAt: '2026-12-08T02:00:00Z' };
const LATER = { tournamentId: 'later', scheduleKind: 'public_nightly', state: 'scheduled', startsAt: '2026-12-09T02:00:00Z' };
const INSTANCES = [TONIGHT, TOMORROW, LATER];
// 8:40 PM CT on Dec 6 (02:40 UTC Dec 7): knocked out in Round 3.
const KNOCKOUT_NOW = Date.parse('2026-12-07T02:40:00Z');
const knockedOut = { entered: true, entrant: { status: 'eliminated' } };

test('a knocked-out entrant is offered tomorrow by its real tournament id', () => {
    const steps = knockedOutNextSteps({
        viewState: 'eliminated', myRun: knockedOut, tournament: TONIGHT, instances: INSTANCES, nowMs: KNOCKOUT_NOW,
    });
    assert.equal(steps.next.tournamentId, 'tomorrow');
    assert.equal(steps.remindLabel, 'Remind Me Tomorrow');
    assert.equal(steps.remindOnLabel, 'Reminder Set For Tomorrow');
    assert.equal(steps.next.entered, false);
    assert.equal(steps.eliminated, true);
    assert.equal(steps.following, true);
    assert.equal(steps.followLabel, 'Follow The Bracket Live');
});

test('the day word follows the Chicago calendar, not the event that ended', () => {
    // Reading last night's settled bracket at noon CT: the next event is tonight.
    assert.equal(nextNightlyDayWord(TOMORROW.startsAt, Date.parse('2026-12-07T18:00:00Z')), 'Tonight');
    assert.equal(nextNightlyDayWord(TOMORROW.startsAt, KNOCKOUT_NOW), 'Tomorrow');
    assert.equal(nextNightlyDayWord(LATER.startsAt, KNOCKOUT_NOW), 'Tuesday');
    const settled = knockedOutNextSteps({
        viewState: 'settled', myRun: { entered: true, entrant: { status: 'eliminated' } },
        tournament: { ...TONIGHT, state: 'settled' }, instances: INSTANCES, nowMs: Date.parse('2026-12-07T18:00:00Z'),
    });
    assert.equal(settled.remindLabel, 'Remind Me Tonight');
    assert.equal(settled.followLabel, 'View The Final Bracket');
});

test('only finished runs get the card, and a missing next event is never invented', () => {
    for (const viewState of ['entered', 'advance', 'waiting', 'play', 'open', 'closed', 'champion']) {
        assert.equal(knockedOutNextSteps({ viewState, myRun: knockedOut, tournament: TONIGHT, instances: INSTANCES, nowMs: KNOCKOUT_NOW }), null, viewState);
    }
    assert.equal(knockedOutNextSteps({ viewState: 'eliminated', myRun: { entered: false }, tournament: TONIGHT, instances: INSTANCES, nowMs: KNOCKOUT_NOW }), null);
    const none = knockedOutNextSteps({ viewState: 'paid', myRun: knockedOut, tournament: TONIGHT, instances: [TONIGHT], nowMs: KNOCKOUT_NOW });
    assert.equal(none.next, null);
    assert.equal(none.remindLabel, 'Remind Me Next Nightly');
    assert.match(card, /The Next Nightly Is Not Published Yet/);
});

test('the reminder reuses the existing endpoint through NightlyReminderButton', () => {
    assert.match(card, /<NightlyReminderButton\s+tournamentId=\{steps\.next\.tournamentId\}/);
    assert.match(card, /offLabel=\{steps\.remindLabel\}/);
    assert.match(card, /onLabel=\{steps\.remindOnLabel\}/);
    assert.match(button, /\(offLabel \|\| 'Remind Me At 7:57 PM CT'\)/, 'default wording unchanged');
    assert.match(button, /\(onLabel \|\| '7:57 PM CT Reminder On'\)/);
    assert.match(button, /authedFetch\('\/api\/trivia\/nightly-reminder', \{/);
    assert.doesNotMatch(card, /fetch\(/, 'the card makes no request of its own');
});

test('the tournament page mounts the card from the schedule it already read', () => {
    assert.match(page, /import NightlyKnockedOutNextSteps, \{ NightlyPvpShortcut \} from '..\/..\/..\/src\/components\/trivia\/tournaments\/NightlyKnockedOutNextSteps';/);
    assert.match(page, /knockedOutNextSteps\(\{ viewState, myRun, tournament, instances: scheduleInstances, nowMs \}\)/);
    assert.match(page, /onFollowBracket=\{followBracket\}/);
    assert.match(page, /onShare=\{canShareResult \? \(\) => setShareCardOpen\(true\) : null\}/);
    const follow = page.slice(page.indexOf('const followBracket = useCallback'), page.indexOf('const entryDialogAction'));
    assert.match(follow, /setActiveTab\('bracket'\)/);
    assert.match(follow, /selectRound\(/);
});

test('the card follows the bracket, shares the finish and offers a 1v1 in one tap each', () => {
    assert.match(card, /label=\{steps\.followLabel\}/);
    assert.match(card, /label="Share My Finish"/);
    assert.match(card, /href=\{PVP_HREF\}/);
    assert.match(card, /const PVP_HREF = '\/hub\/trivia\/pvp';/);
    assert.match(card, />\s*Play A 1v1 Now\s*</);
    assert.match(card, /prefetch=\{false\}/);
    assert.match(card, /minHeight: '44px'/);
    assert.doesNotMatch(card, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    assert.doesNotMatch(card, /\bbots?\b/i);
});

test('the 1v1 shortcut shows before 8 PM CT and while watching, not mid-run', () => {
    for (const viewState of ['entered', 'countdown']) assert.equal(nightlyPvpShortcutVisible(viewState), false, viewState);
    for (const viewState of ['not-open', 'open', 'full', 'closed']) {
        assert.equal(nightlyPvpShortcutVisible(viewState), true, viewState);
    }
    for (const viewState of ['play', 'playing', 'advance', 'waiting', 'settling', 'eliminated']) {
        assert.equal(nightlyPvpShortcutVisible(viewState), false, viewState);
    }
    // 2026-12-17: the shortcut, like the result invitation, shows only while PvP is released.
    assert.match(page, /!knockedOutSteps && pvpEnabled && nightlyPvpShortcutVisible\(viewState\) \? <NightlyPvpShortcut \/> : null/);
});

test('entry points show the pool and the players entered, horses counted as players', () => {
    const facts = nightlyEventFacts({ prizePoolBasis: 'projected', projectedPrizePool: 23040, humansEntered: 12, horsesEntered: 244 });
    assert.equal(facts.poolLabel, '23,040 Projected Pool');
    assert.equal(facts.enteredLabel, '256 Entered');
    assert.deepEqual(nightlyEventFacts({ prizePoolBasis: 'actual', estimatedPrizePool: 0 }), { poolLabel: '', enteredLabel: '', entered: 0 });
    assert.deepEqual(nightlyEventFacts(null), { poolLabel: '', enteredLabel: '', entered: 0 });

    const now = Date.parse('2026-12-06T20:00:00Z');
    const base = { tournamentId: 't', startsAt: '2026-12-07T02:00:00Z', prizePoolBasis: 'projected', projectedPrizePool: 23040, state: 'registration' };
    assert.match(nightlyBannerContent({ ...base, humansEntered: 12 }, now).line, /^Starts In .+ \| 23,040 Projected Pool \| 12 Entered$/);
    assert.match(nightlyBannerContent(base, now).line, /Projected Pool$/, 'no count when nobody is entered yet');

    // One pool reading on every surface (2026-12-06 audit): never 'Projected'
    // when the projected figure is zero and the estimate is shown.
    const fallback = { ...base, projectedPrizePool: 0, estimatedPrizePool: 5000 };
    assert.equal(nightlyEventFacts(fallback).poolLabel, '5,000 Diamond Pool');
    assert.match(nightlyBannerContent(fallback, now).line, /\| 5,000 Diamond Pool$/);
    assert.match(plate, /const \{ event, countdown \} = useNextNightly\(\{ enabled: active \}\);/, 'same single shared read');
    assert.match(plate, /nightlyEventFacts\(event\)/);
    assert.doesNotMatch(plate, /fetch\(/);
});
