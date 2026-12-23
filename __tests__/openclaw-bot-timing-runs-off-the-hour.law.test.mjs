/**
 * The bot-timing scan needs about 2.3 s of its 10 s statement limit when it runs
 * alone. At :00, where up to 38 jobs start together, it lost 42 runs in the five
 * days to 2026-12-22 (alerts 462626, 462627). It keeps its own quiet minute.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const src = fs.readFileSync(
  path.resolve(import.meta.dirname, '..', 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

test('the bot-timing scan runs hourly, away from the minutes other jobs share', () => {
  const rows = [...src.matchAll(/^\s*\('\/api\/cron\/anti-cheat-bot-timing',\s*dict\(([^)]*)\)\)/gm)];
  assert.equal(rows.length, 1, 'exactly one schedule row');
  const minute = Number(rows[0][1].match(/^minute=(\d+)$/)?.[1]);
  assert.ok(Number.isInteger(minute), `one fixed minute every hour, got: ${rows[0][1]}`);
  assert.notEqual(minute % 5, 0, `minute ${minute} is shared with the every-5, 10, 15 and 30 minute jobs`);
});
