/**
 * Owner direction 2026-11-29: "QUESTIONS SHOULD NEVER REPEAT FOR AT LEAST 60 DAYS."
 * The selector must never offer a question seen inside the exposure window, every roster
 * profile's window must be at least 60 days, and every solo start page must explain an
 * exhausted pool instead of reporting a connection error.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    NO_REPEAT_WINDOW_DAYS, NO_REPEAT_EXHAUSTED_MESSAGE, isNoRepeatExhausted, startErrorMessage,
} from '../src/lib/trivia/noRepeatPolicy.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the window is 60 days and the message says so', () => {
    assert.equal(NO_REPEAT_WINDOW_DAYS, 60);
    assert.match(NO_REPEAT_EXHAUSTED_MESSAGE, /60 Days/);
});

test('only the exhausted-pool refusal maps to the no-repeat message', () => {
    const exhausted = Object.assign(new Error('no_questions_available'), { status: 503 });
    assert.equal(isNoRepeatExhausted(exhausted), true);
    assert.equal(startErrorMessage(exhausted, 'fallback'), NO_REPEAT_EXHAUSTED_MESSAGE);
    assert.equal(startErrorMessage(new Error('session_create_failed'), 'fallback'), 'fallback');
    assert.equal(startErrorMessage(null, 'fallback'), 'fallback');
});

test('the selector migration excludes seen questions from both candidate queries', () => {
    const sql = read('supabase/migrations/20261129232817_trivia_questions_never_repeat_within_60_days.sql');
    const hits = sql.match(/AND NOT \(v_seen \? p\.question_id::text\)\) z;/g) || [];
    assert.equal(hits.length, 2);
    assert.match(sql, /exposure_window_days/);
});

test('every server-graded solo start page explains an exhausted pool', () => {
    for (const page of ['pages/hub/trivia/[mode].js', 'pages/hub/trivia/mixed.js', 'pages/hub/trivia/time-attack.js', 'pages/hub/trivia/endless.js']) {
        const src = read(page);
        assert.match(src, /from '\.\.\/\.\.\/\.\.\/src\/lib\/trivia\/noRepeatPolicy\.mjs'/, page);
        assert.match(src, /startErrorMessage\(e, /, page);
    }
});
