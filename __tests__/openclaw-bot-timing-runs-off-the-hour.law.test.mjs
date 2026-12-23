/**
 * Two account scans keep their own quiet minutes. The bot-timing scan needs about 2.3 s of its 10 s statement limit when it runs
 * alone. At :00, where up to 38 jobs start together, it lost 42 runs in the five
 * days to 2026-12-22 (alerts 462626, 462627). The multi-account scan needs about 3 s
 * of its 18 s alone and averaged 9.5 s at :00 and :30 (alerts 460955, 462488).
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const src = fs.readFileSync(
  path.resolve(import.meta.dirname, '..', 'scripts', 'openclaw-cron-dispatcher.py'), 'utf8');

for (const [job, runs] of [['anti-cheat-bot-timing', 1], ['anti-cheat-multi-account', 2]]) {
  test(`${job} runs ${runs} time(s) an hour, away from the minutes other jobs share`, () => {
    const rows = [...src.matchAll(new RegExp(`^\\s*\\('/api/cron/${job}',\\s*dict\\(([^)]*)\\)\\)`, 'gm'))];
    assert.equal(rows.length, 1, 'exactly one schedule row');
    const minutes = (rows[0][1].match(/^minute='?([\d,]+)'?$/)?.[1] ?? '').split(',').map(Number);
    assert.equal(minutes.length, runs, `fixed minutes every hour, got: ${rows[0][1]}`);
    for (const m of minutes) {
      assert.ok(Number.isInteger(m) && m % 5 !== 0, `minute ${m} is shared with the every-5, 10, 15 and 30 minute jobs`);
    }
  });
}
