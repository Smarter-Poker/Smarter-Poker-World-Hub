/**
 * Dress rehearsal against real production DTO shapes (read 2026-12-02).
 * The redesigned page was built on hand-written fixtures. This drives the
 * API projection and every model the new screens use with what the engine
 * actually returns, so a shape difference fails here and not during an event.
 * It is a shape rehearsal: no real account played on a real phone.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { findForbiddenKeys, projectNightlyDto } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import {
    buildLiveDeckModel,
    buildPostRoundRecap,
    buildRoundRecapModel,
    chooseTournamentInstance,
    formatTieBreakReason,
    nextNightlyAfter,
    participantLabel,
    tournamentViewState,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';

const RAW = JSON.parse(readFileSync(new URL('./fixtures/trivia-nightly-production-dto-shapes-20261202.json', import.meta.url), 'utf8'));
const dto = Object.fromEntries(['schedule', 'summary', 'bracket', 'results', 'receipt']
    .map(action => [action, projectNightlyDto(action, RAW[action])]));
dto.myRun = projectNightlyDto('my-run', RAW.myRun);

test('every real DTO survives the browser projection with no answer key', () => {
    for (const [action, value] of Object.entries(dto)) {
        assert.equal(value.success, true, `${action} projects`);
        assert.deepEqual(findForbiddenKeys(value), [], `${action} carries no forbidden key`);
        assert.doesNotMatch(JSON.stringify(value), /horse|participantKind|"human/i, `${action} never says which entrant is a horse`);
    }
    assert.equal(dto.myRun.entrant.status, 'eliminated');
    assert.equal(dto.myRun.history.length, 2);
    assert.equal(dto.summary.tournament.tournamentId, RAW.summary.tournament.tournamentId);
});

test('schedule: the stored name gains its zone and tomorrow is the next event', () => {
    const names = dto.schedule.instances.map(i => i.name);
    assert.deepEqual(names, ['Tonight At 8 PM CT - Trivia Nightly Dec 2, 2026', 'Tonight At 8 PM CT - Trivia Nightly Dec 3, 2026']);
    const nowMs = Date.parse('2026-12-03T04:47:21Z');
    const chosen = chooseTournamentInstance(dto.schedule.instances, null);
    assert.ok(chosen && chosen.tournamentId);
    const tomorrow = dto.schedule.instances[1];
    assert.equal(tournamentViewState({ tournament: tomorrow, nowMs }), 'open', 'registration opened 24 hours before the start');
    const deck = buildLiveDeckModel({ tournament: tomorrow, nowMs, signedIn: true });
    assert.equal(deck.clock.label, 'Starts In');
    assert.equal(deck.clock.seconds, 76_359);
    assert.equal(deck.cta.label, 'Enter For 100 Diamonds');
    assert.deepEqual(deck.stats.map(s => `${s.label}=${s.value}`), ['Projected Prize Pool=23,040', 'Players=0 / 256', 'Entry=100']);
    const next = nextNightlyAfter(dto.schedule.instances, { tournamentId: dto.schedule.instances[0].tournamentId, startsAt: dto.schedule.instances[0].startsAt });
    assert.equal(next.tournamentId, tomorrow.tournamentId);
    assert.equal(next.label, 'Thursday, Dec 3 At 8:00 PM CT');
});

test('a real eliminated run renders the deck and the recap from server values only', () => {
    const tournament = dto.summary.tournament;
    const state = tournamentViewState({ tournament, myRun: dto.myRun, receipt: dto.receipt, nowMs: Date.parse(RAW.myRun.serverTime) });
    assert.equal(state, 'eliminated');
    const deck = buildLiveDeckModel({ tournament, summary: dto.summary, myRun: dto.myRun, receipt: dto.receipt, viewState: state, nowMs: Date.parse(RAW.myRun.serverTime), signedIn: true });
    assert.equal(deck.statusLabel, 'Eliminated');
    assert.equal(deck.clock, null);
    assert.equal(deck.cta, null);
    assert.equal(deck.stats[1].value, '141 / 256');

    const recap = buildPostRoundRecap({ myRun: dto.myRun, summary: dto.summary, receipt: dto.receipt });
    assert.equal(recap.result, 'lost');
    assert.equal(recap.roundNumber, 2);
    assert.equal(recap.opponentName, 'River Lane', 'the opponent shows under its own name, with no label');
    const model = buildRoundRecapModel({ recap, myRun: dto.myRun });
    assert.equal(model.myCorrect, 1);
    assert.equal(model.opponentCorrect, 8);
    assert.equal(model.pips.filter(p => p === 'correct').length, 1);
    assert.equal(model.pips.filter(p => p === 'missed').length, 9);
    assert.deepEqual(model.stats.map(s => `${s.label}=${s.value}`), ['Accuracy=10%', 'Rounds Cleared=1 Of 8', 'Decision=More Correct Answers'],
        'the engine value "score" reads as a plain decision, not as the raw word');
    assert.equal(model.nextLabel, 'Your Run Ends Here. The Bracket Plays On.');
    assert.doesNotMatch(JSON.stringify([deck, recap, model]), /\bHorses?\b/);
});

test('bracket, results and ledger counts read real entrants without a Horse label', () => {
    const seats = dto.bracket.items.flatMap(item => item.seats);
    assert.ok(seats.length >= 3);
    for (const seat of seats) assert.doesNotMatch(participantLabel(seat), /horse/i);
    for (const row of dto.results.items) assert.doesNotMatch(participantLabel(row), /horse/i);
    assert.equal(dto.bracket.items[0].isBye, true);
});

test('every reason the engine stores for a decided round has its own words', () => {
    // SELECT DISTINCT decided_reason in production, 2026-12-18, plus 'seed', which the engine can also write.
    const labels = {
        score: ['Decided By More Correct Answers', false],
        response_time: ['Tie-Break: Faster Total Answer Speed', true],
        completion: ['Tie-Break: Earlier Round Completion', true],
        seed: ['Tie-Break: Higher Tournament Seed', true],
        bye: ['Top Seed First-Round Bye', false],
        no_show: ['Decided By No-Show Rule', false],
        double_no_show: ['Tie-Break: Better Seed On Double No-Show', true],
    };
    for (const [reason, [label, isTieBreak]] of Object.entries(labels)) {
        assert.deepEqual(formatTieBreakReason(reason), { label, isTieBreak }, reason);
    }
});

test('a receipt keeps the seat-ticket mark the database sends', () => {
    // trivia_tournament_receipt_v1, read 2026-12-18: without the mark the page says First Nightly Free.
    const raw = { ...RAW.receipt, entry: { ...RAW.receipt.entry, fundingSource: 'promo_treasury', seatTicket: true } };
    assert.equal(projectNightlyDto('receipt', raw).entry.seatTicket, true);
});
