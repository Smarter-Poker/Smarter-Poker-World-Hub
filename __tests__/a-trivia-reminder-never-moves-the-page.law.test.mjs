/**
 * A TRIVIA REMINDER NEVER MOVES THE PAGE (2026-12-26). The event countdown
 * appears after the page has painted, for 20 minutes before 1 PM and 8 PM. In
 * the page's own flow it pushed the questions down while a player was reading,
 * and failed the Trivia speed check on whatever pull request ran at that time.
 * The browser proof is e2e/trivia-performance-budget.spec.ts, with its clock
 * set inside those minutes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');

test('every countdown the banner draws is inside the floating dock', () => {
    const banner = read('src/components/trivia/TriviaUpcomingCountdownBanner.jsx');
    const drawn = banner.match(/<aside\b/g).length;
    assert.equal(drawn, 2);
    assert.equal(banner.match(/<TriviaReminderDock>\s*<aside\b/g)?.length, drawn);
});

test('the dock floats above the measured footer and is drawn once', () => {
    const css = read('src/components/trivia/TriviaReminderDock.module.css');
    assert.match(css, /position: fixed;/);
    assert.match(css, /bottom: calc\(max\(var\(--sp-footer-height, 0px\)/);
    const dock = read('src/components/trivia/TriviaReminderDock.jsx');
    assert.match(dock, /createPortal\(/);
    assert.match(dock, /entry\.set\(index === 0\)/);
});

test('the browser proof sets its clock inside the countdown window', () => {
    const spec = read('e2e/trivia-performance-budget.spec.ts');
    assert.match(spec, /clock\.install\(\{ time: new Date\('2026-12-26T18:45:00Z'\) \}\)/);
    assert.match(spec, /the event countdown never moves the page/);
});
