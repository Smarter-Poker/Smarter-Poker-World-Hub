/**
 * Question-by-question round recap (2026-12-02): the recap lists each question
 * with the player's answer and the correct answer, from the server's settled
 * review only. Before the server releases a round it shows nothing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildRoundQuestionRows } from '../src/components/trivia/tournaments/roundQuestionRecapModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('rows carry the server verdict, the pick and the correct answer', () => {
    const rows = buildRoundQuestionRows([
        { position: 1, questionId: 'a', question: 'Q1', options: ['A', 'B', 'C', 'D'], correctIndex: 2, selectedIndex: 2, wasCorrect: true },
        { position: 2, questionId: 'b', question: 'Q2', options: ['A', 'B', 'C', 'D'], correctIndex: 0, selectedIndex: 3, wasCorrect: false },
        { position: 3, questionId: 'c', question: 'Q3', options: ['A', 'B', 'C', 'D'], correctIndex: 1, selectedIndex: null, wasCorrect: false, wasSkipped: true },
        null,
    ]);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map(r => r.result), ['correct', 'missed', 'skipped']);
    assert.deepEqual(rows.map(r => r.yourAnswer), ['C', 'D', '']);
    assert.deepEqual(rows.map(r => r.correctAnswer), ['C', 'A', 'B']);
    assert.equal(rows[2].resultLabel, 'No Answer');
    // A selected option never turns a server "wrong" into a "correct".
    assert.equal(buildRoundQuestionRows([{ options: ['A', 'B'], correctIndex: 0, selectedIndex: 0, wasCorrect: false }])[0].result, 'missed');
    assert.deepEqual(buildRoundQuestionRows(undefined), []);
    // Out-of-range indexes never print a wrong option.
    assert.equal(buildRoundQuestionRows([{ options: ['A'], correctIndex: 7, selectedIndex: -1, wasCorrect: false }])[0].correctAnswer, '');
});

test('the recap reads only the settled review route and shows nothing until the server releases it', () => {
    const component = read('src/components/trivia/tournaments/RoundQuestionRecap.jsx');
    assert.match(component, /\/api\/trivia\/session-review\?sessionId=/);
    assert.match(component, /if \(!response\.ok \|\| payload\?\.success !== true \|\| !Array\.isArray\(payload\.items\)\) return null;/);
    assert.match(component, /if \(!rows \|\| rows\.length === 0\) return null;/);
    assert.doesNotMatch(component, /nightly\/play|session-answer/, 'never the live answer path');
    const deck = read('src/components/trivia/tournaments/TournamentLiveDeck.jsx');
    assert.match(deck, /<RoundQuestionRecap sessionId=\{model\.sessionId\} \/>/);
    const css = read('src/components/trivia/tournaments/RoundQuestionRecap.module.css');
    assert.doesNotMatch(css, /gradient|border-radius|:hover/);
});
