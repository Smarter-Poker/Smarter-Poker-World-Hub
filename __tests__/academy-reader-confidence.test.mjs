import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import renderer, { act } from 'react-test-renderer';
import { createElement, loadJsx } from './helpers/render-jsx.mjs';
import { calibration, confidenceKey, dueAt, readRecall, recallPlan, recordRecall } from '../src/lib/academy/readerConfidence.mjs';

const day = 86_400_000;
const now = Date.UTC(2026, 9, 2);
const key = confidenceKey('learner');
const item = { topic: 'meet-the-cards', page: 7, kind: 'practice', right: false, rating: 'sure' };
function storage() {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
}

test('misses survive retries and only due, confident correct answers lengthen review spacing', () => {
  const db = storage();
  const miss = recordRecall(key, item, now, db);
  const correct = { ...item, right: true };
  assert.deepEqual(recordRecall(key, correct, now + 1, db), miss);
  let row = miss;
  for (const days of [1, 3, 7, 14, 30, 30]) {
    assert.equal(dueAt(row), row.at + days * day);
    row = recordRecall(key, correct, dueAt(row), db);
  }
  const unsure = recordRecall(key, { ...correct, rating: 'unsure' }, dueAt(row), db);
  assert.equal(dueAt(unsure), unsure.at + day);
  const later = recordRecall(key, correct, dueAt(unsure), db);
  assert.equal(recordRecall(key, item, later.at + day, db).level, 0);
  assert.equal(readRecall(key, db).length, 1);
});

test('prioritize a confident miss and route to an earned page in the chosen language', () => {
  const db = storage();
  recordRecall(key, { ...item, topic: 'lesson-c2-a-2', rating: 'unsure' }, now - 1, db);
  recordRecall(key, { ...item, kind: 'check', right: true, page: 8 }, now, db);
  recordRecall(key, item, now, db);
  const rows = readRecall(key, db);
  const plan = recallPlan(rows, now + day, 'es');
  assert.equal(plan.sure, 2);
  assert.equal(plan.right, 1);
  assert.equal(plan.due, 3);
  assert.equal(plan.target, '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1&step=7&lang=es');
  assert.equal(recallPlan(rows, now + day - 1).target, '/hub/training/academy/course-2/unit-a?lesson=lesson-c2-a-2');
  assert.equal(recallPlan(rows, now).due, 0);
});

test('guest, malformed, blocked and other-account storage cannot expose ratings or arbitrary links', () => {
  const db = storage();
  assert.equal(recordRecall(confidenceKey(null), item, now, db), null);
  assert.equal(recordRecall(key, { ...item, rating: 'maybe' }, now, db), null);
  assert.equal(recordRecall(key, { ...item, topic: '//outside.test' }, now, db), null);
  recordRecall(key, item, now, db);
  assert.deepEqual(readRecall(confidenceKey('second'), db), []);
  db.setItem(key, '{');
  assert.deepEqual(readRecall(key, db), []);
  db.setItem(key, '[null,{}]');
  assert.deepEqual(readRecall(key, db), []);
  assert.equal(recordRecall(key, item, now, { setItem() { throw Error(); } }), null);
});

test('confidence is optional and bilingual, keeps a first miss after correction and never controls progression', async () => {
  const canvas = readFileSync('src/components/training/academy/LessonCanvas.jsx', 'utf8');
  assert.match(canvas, /role="progressbar"[\s\S]*?aria-valuenow=\{pageNumber\} aria-valuemax=\{pages.length\}/);
  assert.match(canvas, /owner=\{readerUserId\} topic=\{authoredKey\}[\s\S]*?correct=\{choice === null \? null : choice === answer\}/);
  const { default: Panel } = await loadJsx('src/components/training/academy/ReaderConfidence.jsx');
  const original = globalThis.window;
  const db = storage();
  globalThis.window = Object.assign(new EventTarget(), { localStorage: db });
  let view;
  try {
    for (const lang of ['en', 'es']) {
      const panel = correct => createElement(Panel, { owner: lang, topic: item.topic, page: 7, kind: 'practice', lang, correct });
      await act(async () => { view = renderer.create(panel(null)); });
      assert.equal(view.root.findByType('select').props.value, '');
      await act(async () => view.update(panel(true)));
      assert.deepEqual(readRecall(confidenceKey(lang), db), []);
      await act(async () => view.unmount());
      await act(async () => { view = renderer.create(panel(null)); });
      await act(async () => view.root.findByType('select').props.onChange({ target: { value: 'sure' } }));
      await act(async () => view.update(panel(false)));
      assert.match(JSON.stringify(view.toJSON()), lang === 'es' ? /Compara Tu Idea/ : /Check Your Assumption/);
      await act(async () => view.update(panel(true)));
      assert.equal(readRecall(confidenceKey(lang), db)[0].right, false);
      await act(async () => view.unmount());
    }
  } finally {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
});

test('review dashboard keeps confident mistakes separate and prioritizes them when due', () => {
  const db = storage();
  recordRecall(key, { ...item, kind:'check', page:8, rating:'unsure',right:true }, now, db);
  recordRecall(key, item, now + 1, db);
  const rows = readRecall(key,db);
  const early = calibration(rows,now,'en');
  assert.equal(early.nextAt, now + day);
  assert.equal(early.due,0);
  assert.equal(early.confidentMisses,1);
  assert.equal(early.unsureRight,1);
  const due = calibration(rows,now+day+2,'es');
  assert.equal(due.due,2);
  assert.match(due.target,/step=7&lang=es$/);
  assert.equal(calibration([],now,'en').nextAt,null);
});
