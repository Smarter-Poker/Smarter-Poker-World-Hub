import test from 'node:test';
import assert from 'node:assert/strict';
import { exactQuestionCards, questionCardTokens, trainingCardImage, trainingCardFallbackSource, trainingQuestionParagraphs, roundCompletion, recordedSeatStackBb } from '../src/lib/training/questionPresentation.mjs';

test('question phases retain recorded amounts and move the exact hero cards beside preflop', () => {
    const lines = trainingQuestionParagraphs({ heroCards: ['Kc', '6c'], question: '5-Handed Tournament, 22.25 BB Stacks, Bubble ICM (5 Left, 4 Paid: 43.12 / 24.76 / 17.9 / 14.22), 1 BB Ante. Preflop: You Raise To 2.25 BB From The Button, Everyone Else Folds, And The Big Blind Calls. Flop Ks 5d 4c (6 BB Pot): The Big Blind Checks, You Bet 2.5 BB, The Big Blind Raises To 7.5 BB. You Have Kc 6c (K6s). What Is Your Best Action?' });
    assert.equal(lines.length, 4);
    assert.match(lines[0], /22\.25 BB/);
    assert.doesNotMatch(lines[0], /43\.12/);
    assert.match(lines[1], /2\.25 BB From The Button With Kc 6c,/);
    assert.doesNotMatch(lines[2], /You Have|K6s/);
    assert.equal(lines[3], 'What Is Your Best Action?');
});
test('a payout-specific question retains its recorded payout list', () => {
    assert.match(trainingQuestionParagraphs({ scenario: { questionTopic: 'pay_jump' }, question: '5 Left, 4 Paid: 50 / 25 / 15 / 10. What Is The Pay Jump?' }).join(' '), /50 \/ 25 \/ 15 \/ 10/);
});
test('card presentation never invents suits and leaves ordinary words alone', () => {
    assert.deepEqual(exactQuestionCards('K6s'), []);
    assert.deepEqual(exactQuestionCards('Kc6c'), ['Kc', '6c']);
    assert.equal(trainingCardImage('Tc'), '/hub/club-arena/cards/4color/clubs_10.webp');
    assert.equal(questionCardTokens('As the hand ends').some(token => token.cards), false);
    assert.deepEqual(questionCardTokens('You hold Ac Kd. Flop Ks5d4c.').filter(token => token.cards).map(token => token.cards), [['Ac', 'Kd'], ['Ks', '5d', '4c']]);
});
test('round percentage counts only completed questions', () => {
    assert.equal(roundCompletion(1, 20, false).percent, 0);
    assert.equal(roundCompletion(1, 20, true).percent, 5);
    assert.equal(roundCompletion(20, 20, false).percent, 95);
    assert.equal(roundCompletion(20, 20, true).percent, 100);
});

test('round completion stays recorded while practicing an answered question again', () => {
    assert.equal(roundCompletion(1, 20, true).percent, 5);
    assert.equal(roundCompletion(1, 20, false, { _retryCount: 1 }).percent, 5);
    assert.equal(roundCompletion(1, 20, true, { _retryCount: 2 }).percent, 5);
    assert.equal(roundCompletion(2, 20, false, { _retryCount: 0 }).percent, 5);
});

test('signed later streets preserve the completed opening hand without counting twice', () => {
    const context = { receipt: 'issued-receipt', handOrdinal: 1, decisionOrdinal: 2, countsTowardCompletion: false };
    const turn = { scenario: { street: 'turn' }, _gradingContext: context };
    assert.equal(roundCompletion(1, 20, false, turn).percent, 5);
    assert.equal(roundCompletion(1, 20, true, turn).percent, 5);
    assert.equal(roundCompletion(1, 20, false, { _gradingContext: { ...context, decisionOrdinal: 3 } }).percent, 5);
    assert.equal(roundCompletion(1, 20, false, { scenario: { street: 'turn' } }).percent, 0);
    assert.equal(roundCompletion(1, 20, false, { _gradingContext: { ...context, receipt: '' } }).percent, 0);
    assert.equal(roundCompletion(1, 20, false, { _gradingContext: { ...context, decisionOrdinal: 1 } }).percent, 0);
    assert.equal(roundCompletion(1, 20, false, { _gradingContext: { ...context, handOrdinal: 2 } }).percent, 0);
});

test('optimized cards fall back only to the same Arena original, without a retry loop', () => {
    const source = trainingCardImage('Kc');
    assert.equal(trainingCardFallbackSource(source), '/hub/club-arena/cards/4color/clubs_k.png');
    assert.equal(trainingCardFallbackSource(trainingCardFallbackSource(source)), null);
    assert.equal(trainingCardFallbackSource('/cards/back.webp'), null);
});
test('seat stacks use recorded remaining chips and never fill missing seats', () => {
    const source = { bigBlindChips: 100, stackVector: [{ seat: 0, position: 'BTN', stackChips: 3000, committedChips: 225 }, { seat: 1, position: 'SB', stackChips: 1800, committedChips: 50 }] };
    assert.equal(recordedSeatStackBb(source, 'BTN'), 27.75);
    assert.equal(recordedSeatStackBb(source, 'SB'), 17.5);
    assert.equal(recordedSeatStackBb(source, 'BB'), null);
    assert.equal(recordedSeatStackBb({ bigBlindChips: 100, stackVector: [{ position: 'BB', stackChips: 10, committedChips: 20 }] }, 'BB'), null);
});
