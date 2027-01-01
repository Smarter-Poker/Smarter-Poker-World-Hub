/**
 * LAW: THE RETIRED BUY-IN SENDS PEOPLE TO A FUNCTION THAT EXISTS (2027-01-01).
 * It named fn_atomic_buyin, which nothing called and Club Arena dropped (20270101090559).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import handler from '../pages/api/club-arena/buyin.js';

test('the 410 names the conversion in use, and nothing names the dropped one', async () => {
  const said = {};
  await handler({}, {
    setHeader() {},
    status(code) { said.code = code; return this; },
    json(body) { Object.assign(said, body); return this; },
  });
  assert.equal(said.code, 410);
  assert.match(said.message, /atomic_table_buyin/);
  assert.match(said.message, /fn_micro_task_convert_diamonds/);
  const text = readFileSync(new URL('../pages/api/club-arena/buyin.js', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /fn_atomic_buyin/);
});
