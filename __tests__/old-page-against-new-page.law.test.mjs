/**
 * LAW: THE OLD PAGE AND THE NEW PAGE ARE COMPARED OVER EQUAL WHOLE DAYS, AND
 * SMALL NUMBERS STATE NO DIFFERENCE. Page opens are stored one row a day, so the
 * change day, which held both pages, is counted for neither.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { MIN_AT_STEP, MIN_OPENED, PAGE_CHANGED_ON, readComparison, shapeComparison } from '../src/lib/offerwall/funnel.mjs';

const sql = readFileSync(new URL('../supabase/migrations/20261226001837_micro_task_page_comparison.sql', import.meta.url), 'utf8');
const side = (first, last, opened, partner, survey) => ({ first_day: first, last_day: last, opened_promotions: opened, opened_task: 7, partner, survey });
const steps = (started, finished, paid) => ({ started, finished, paid });
const RAW = {
  days: 3, changed_on: '2026-12-25', opened_promotions_tracked_since: '2026-12-01', opened_task_tracked_since: '2026-12-25',
  periods: {
    before: side('2026-12-22', '2026-12-24', 300, steps(12, 3, 1), steps(9, 8, 5)),
    after: side('2026-12-26', '2026-12-28', 250, steps(25, 9, 6), steps(4, 4, 4)),
  },
};
const row = (view, group, id) => view.groups.find((item) => item.id === group).rows.find((item) => item.id === id);

test('partner tasks and our own survey are told apart, and nothing small is called a change', () => {
  const view = shapeComparison(RAW);
  assert.deepEqual([view.days, view.before, view.after], [3, { from: '2026-12-22', to: '2026-12-24' }, { from: '2026-12-26', to: '2026-12-28' }]);
  assert.equal(row(view, 'partner', 'started').compare, '4.0% Then 10.0% Of Players Who Opened');
  assert.deepEqual([row(view, 'partner', 'paid').before, row(view, 'partner', 'paid').after], [1, 6]);
  for (const [group, id] of [['partner', 'finished'], ['partner', 'paid'], ['survey', 'started'], ['survey', 'paid']]) {
    assert.equal(row(view, group, id).compare, 'Not Enough Data Yet', `${group} ${id}`);
  }
  const few = structuredClone(RAW);
  few.periods.after.opened_promotions = MIN_OPENED - 1;
  assert.equal(row(shapeComparison(few), 'partner', 'started').compare, 'Not Enough Data Yet');
  assert.ok(MIN_OPENED >= 100 && MIN_AT_STEP >= 10);
});

test('a count nobody kept is not a zero, and a half-kept one is never compared', () => {
  const view = shapeComparison(RAW);
  assert.deepEqual([row(view, 'page', 'opened_task').before, row(view, 'page', 'opened_task').after], [null, 7]);
  const late = shapeComparison({ ...RAW, opened_promotions_tracked_since: '2026-12-23' });
  assert.deepEqual([row(late, 'page', 'opened_promotions').before, row(late, 'page', 'opened_promotions').note], [300, 'Counted Since December 23']);
  assert.equal(row(late, 'partner', 'started').compare, 'Not Enough Data Yet', 'the old side holds fewer days of opens');
});

test('before one full day has passed there is nothing to compare, and an unread count says so', async () => {
  const early = shapeComparison({ days: 0, periods: {} });
  assert.deepEqual([early.days, early.groups, early.baseline.openedPromotions, early.baseline.paidBySurvey], [0, [], 329, 5]);
  assert.equal(shapeComparison(null), null);
  let asked;
  assert.equal((await readComparison({ rpc: async (name, args) => { asked = [name, args]; return { data: RAW, error: null }; } })).days, 3);
  assert.deepEqual(asked, ['fn_micro_task_page_comparison', { p_changed_on: PAGE_CHANGED_ON }]);
  assert.equal(await readComparison({ rpc: async () => ({ data: null, error: { message: 'no function' } }) }), null);
});

test('the counting function skips the change day and today, and only the server may call it', () => {
  assert.match(sql, /SELECT 'before' AS period, p_changed_on - days AS first_day, p_changed_on - 1 AS last_day/);
  assert.match(sql, /SELECT 'after', p_changed_on \+ 1, p_changed_on \+ days/);
  assert.match(sql, /::date - p_changed_on - 1, 0\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_micro_task_page_comparison\(date, integer\) FROM PUBLIC, anon, authenticated/);
  assert.doesNotMatch(sql, /is_horse/, 'horses are players');
});
