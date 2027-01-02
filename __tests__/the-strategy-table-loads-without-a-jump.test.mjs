import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* The guest bar zeroes min-height on the page shells, so the loading card must
   hold its own screen of height or the summary under it jumps when the lobby
   arrives (e2e/trivia-performance-budget.spec.ts measures the real page). */
test('the strategy loading screen keeps the page summary below the first screen', () => {
  const css = readFileSync(
    new URL('../src/styles/worlds/trivia-console-strategy.css', import.meta.url),
    'utf8'
  );
  assert.match(
    css,
    /\.strategy-trivia-page \.trivia-console-standalone::after \{\s*content: '';\s*height: 100vh;\s*height: 100dvh;/
  );
});
