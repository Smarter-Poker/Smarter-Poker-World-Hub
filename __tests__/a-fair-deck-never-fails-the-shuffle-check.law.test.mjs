/**
 * The shuffle check failed a fair deck about 1 run in 50. From 2026-12-22 it
 * ran inside the required TypeScript Check, so it blocked unrelated pull
 * requests at random (#4663). A random check must state how often chance alone
 * fails it, and must still catch a deck that is not fair.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { SAMPLES, MAX_DEVIATION, firstCardDeviation, falseAlarmRate } =
    createRequire(import.meta.url)('../tests/helpers-shuffle-uniformity.cjs');

test('chance alone almost never fails the check', () => {
    assert.ok(falseAlarmRate(10000, 0.25) > 0.01, 'the old sample and limit are the defect');
    assert.ok(falseAlarmRate(SAMPLES, MAX_DEVIATION) < 1e-8, `false alarms: ${falseAlarmRate()}`);
});

test('the limit is no looser than the one it replaced', () => {
    assert.ok(MAX_DEVIATION < 0.25);
});

test('a deck that favours one card by a fifth is refused', () => {
    const extra = Math.floor((SAMPLES / 52) * 0.2);
    const skewed = firstCardDeviation((t) => (t < extra ? 0 : t % 52));
    assert.ok(skewed > MAX_DEVIATION, `deviation ${skewed}`);
    assert.ok(firstCardDeviation((t) => t % 52) < MAX_DEVIATION);
});

test('the dealer test uses the shared check', () => {
    const source = readFileSync(new URL('../tests/orb9-dealer-engine.test.js', import.meta.url), 'utf8');
    assert.match(source, /firstCardDeviation\(/);
    assert.match(source, /maxDev < MAX_DEVIATION/);
    assert.doesNotMatch(source, /maxDev < 0\.\d/);
});
