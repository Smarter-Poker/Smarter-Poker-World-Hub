/**
 * Poker Academy graduate first-seat funnel (2026-12-11).
 *
 * Pins: the funnel rows and their rates; graduation time; following each
 * graduate to a Club Arena seat and twenty hands after graduating; the Course
 * 1 completion summary; the card's once-per-browser anonymous events; and
 * the admin route and page sections.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  GRADUATE_FUNNEL_STEPS, buildCourse1Summary, buildGraduateFunnel, graduationTimes, loadGraduateFunnel,
} from '../src/lib/academy/academyGraduateFunnel.server.mjs';
import {
  FIRST_SEAT_PRESSED_EVENT, FIRST_SEAT_SEEN_EVENT, FIRST_SEAT_SENT_KEY, isPlainClick, recordFirstSeatStep,
} from '../src/lib/academy/firstSeatTracking.mjs';

const read = (p) => fs.readFileSync(p, 'utf8');

test('graduate funnel: five steps, each with its unit and both rates', () => {
  assert.deepEqual(GRADUATE_FUNNEL_STEPS.map((s) => s.key), ['graduated', 'saw_card', 'pressed', 'seated', 'hands_20']);
  assert.deepEqual(GRADUATE_FUNNEL_STEPS.map((s) => s.unit), ['Graduates', 'Browsers', 'Browsers', 'Graduates', 'Graduates']);
  const rows = buildGraduateFunnel({ graduated: 10, saw_card: 8, pressed: 4, seated: 2, hands_20: 1 });
  assert.deepEqual(rows.map((r) => r.count), [10, 8, 4, 2, 1]);
  assert.deepEqual(rows.map((r) => r.stepConversionPct), [100, 80, 50, 50, 50]);
  assert.deepEqual(rows.map((r) => r.overallConversionPct), [100, 80, 40, 20, 10]);
  assert.equal(rows[4].label, 'Finished 20 Hands');
  const empty = buildGraduateFunnel({});
  assert.deepEqual(empty.map((r) => r.count), [0, 0, 0, 0, 0]);
  assert.equal(empty[0].overallConversionPct, 0, 'no graduates is never shown as 100%');
});

test('graduation time is the earliest of the enrollment stamp and a passed capstone', () => {
  const t = graduationTimes(
    [{ user_id: 'a', graduated_at: '2026-12-05T00:00:00Z' }, { user_id: 'b', graduated_at: null }],
    [{ user_id: 'a', graded_at: '2026-12-04T00:00:00Z', passed: true }, { user_id: 'c', graded_at: '2026-12-06T00:00:00Z', passed: true },
      { user_id: 'd', graded_at: '2026-12-06T00:00:00Z', passed: false }],
  );
  assert.deepEqual([...t.keys()].sort(), ['a', 'c']);
  assert.equal(t.get('a'), Date.parse('2026-12-04T00:00:00Z'));
});

function fakeTables({ enrollments = [], capstones = [], seats = {}, hands = {}, events = {} } = {}) {
  const calls = [];
  const from = (table) => {
    const q = { table, eqs: {}, gtes: {}, contains: null, lim: null, head: false };
    const api = {
      select(_cols, opts) { if (opts?.head) q.head = true; return api; },
      eq(c, v) { q.eqs[c] = v; return api; },
      gte(c, v) { q.gtes[c] = v; return api; },
      not() { return api; },
      order() { return api; },
      contains(c, v) { q.contains = v; return api; },
      limit(n) { q.lim = n; return api; },
      range() { return api; },
      then(resolve) {
        calls.push(q);
        if (table === 'academy_funnel_events') return resolve({ count: events[q.eqs.event_type] || 0, error: null });
        if (table === 'academy_enrollments') return resolve({ data: enrollments, error: null });
        if (table === 'academy_assessment_attempts') return resolve({ data: capstones, error: null });
        if (table === 'table_seats') {
          const rows = (seats[q.eqs.user_id] || []).filter((at) => at >= q.gtes.joined_at).map((at, i) => ({ id: i }));
          return resolve({ data: rows.slice(0, q.lim), error: null });
        }
        if (table === 'hand_history') {
          const uid = q.contains?.[0]?.userId;
          const rows = (hands[uid] || []).filter((at) => at >= q.gtes.created_at).map((at, i) => ({ id: i }));
          return resolve({ data: rows.slice(0, q.lim), error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return api;
  };
  return { calls, from };
}

test('the graduate funnel follows each graduate to a seat and twenty hands after graduating', async () => {
  const grad = '2026-12-05T00:00:00.000Z';
  const before = '2026-12-01T00:00:00.000Z';
  const after = '2026-12-06T00:00:00.000Z';
  const db = fakeTables({
    enrollments: [{ user_id: 'a', graduated_at: grad }, { user_id: 'b', graduated_at: grad }, { user_id: 'c', graduated_at: grad }],
    capstones: [{ user_id: 'd', graded_at: grad, passed: true }],
    seats: { a: [after], b: [after], c: [before] },
    hands: { a: Array(25).fill(after), b: [...Array(19).fill(after), ...Array(30).fill(before)], c: Array(40).fill(before) },
    events: { first_seat_seen: 3, first_seat_pressed: 2 },
  });
  const out = await loadGraduateFunnel(db);
  assert.deepEqual(out.steps.map((r) => [r.key, r.count]), [['graduated', 4], ['saw_card', 3], ['pressed', 2], ['seated', 2], ['hands_20', 1]]);
  assert.equal(out.sampled, false);
  const handReads = db.calls.filter((c) => c.table === 'hand_history');
  assert.equal(handReads.length, 2, 'hands are read only for graduates who sat down');
  for (const call of handReads) assert.equal(call.lim, 20, 'each hand read stops at twenty rows');
  assert.ok(db.calls.filter((c) => c.table === 'academy_funnel_events').every((c) => c.head), 'card events are counted, never read');
});

test('Course 1 summary: through rate, lesson completion and the lessons that lose the most', () => {
  const funnel = [
    { order: 1, lessonId: 'a', title: 'One', reached: 100, completed: 80, stalledInLesson: 20, stoppedAfter: 10, dropOffPct: 12.5 },
    { order: 2, lessonId: 'b', title: 'Two', reached: 70, completed: 60, stalledInLesson: 10, stoppedAfter: 40, dropOffPct: 66.7 },
    { order: 3, lessonId: 'c', title: 'Three', reached: 20, completed: 15, stalledInLesson: 5, stoppedAfter: 0, dropOffPct: null },
  ];
  const s = buildCourse1Summary(funnel);
  assert.equal(s.lessons, 3);
  assert.equal(s.startedFirst, 100);
  assert.equal(s.completedLast, 15);
  assert.equal(s.throughPct, 15);
  assert.equal(s.lessonCompletionPct, Math.round((155 / 190) * 1000) / 10);
  assert.deepEqual(s.biggestLosses.map((r) => [r.lessonId, r.lost]), [['b', 50], ['a', 30], ['c', 5]]);
  assert.equal(s.biggestLosses[0].lostPct, Math.round((50 / 70) * 1000) / 10);
  assert.equal(buildCourse1Summary([]), null);
  assert.equal(buildCourse1Summary(null), null);
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('the card records seen and pressed once per browser through the telemetry queue', () => {
  const sent = [];
  const record = (event) => { sent.push(event); return true; };
  const storage = memoryStorage();
  assert.equal(recordFirstSeatStep(FIRST_SEAT_SEEN_EVENT, { record, storage }), true);
  assert.equal(recordFirstSeatStep(FIRST_SEAT_SEEN_EVENT, { record, storage }), false);
  assert.equal(recordFirstSeatStep(FIRST_SEAT_PRESSED_EVENT, { record, storage }), true);
  assert.equal(recordFirstSeatStep(FIRST_SEAT_PRESSED_EVENT, { record, storage }), false);
  assert.deepEqual(sent, [{ eventType: 'first_seat_seen' }, { eventType: 'first_seat_pressed' }], 'event type only: no user, no code');
  assert.deepEqual(JSON.parse(storage.getItem(FIRST_SEAT_SENT_KEY)), ['first_seat_seen', 'first_seat_pressed']);
  assert.equal(recordFirstSeatStep('other', { record, storage }), false);
  assert.equal(recordFirstSeatStep(FIRST_SEAT_SEEN_EVENT, { record: () => { throw new Error('x'); }, storage: memoryStorage() }), false);
  assert.equal(isPlainClick({ button: 0 }), true);
  assert.equal(isPlainClick({ button: 0, metaKey: true }), false, 'a new-tab click keeps its default');
});

test('both telemetry allowlists accept the two First Seat events', () => {
  for (const file of ['src/lib/academy/academyTelemetry.js', 'pages/api/training/academy/telemetry.js']) {
    const src = read(file);
    for (const event of ['first_seat_seen', 'first_seat_pressed']) assert.match(src, new RegExp(`'${event}',`), `${file} ${event}`);
  }
  const fn = read('src/lib/academy/academyGraduateFunnel.server.mjs');
  assert.doesNotMatch(fn.replace(/^\s*(\*|\/\/).*$/gm, ''), /is_horse/, 'horses are players');
});

test('the admin route and page carry the graduate funnel and the Course 1 summary', () => {
  const api = read('pages/api/admin/academy-analytics.js');
  assert.match(api, /graduateFunnel,/);
  assert.match(api, /course1Summary: buildCourse1Summary\(learning\.learningReport\?\.lessonFunnel\)/);
  const page = read('pages/admin/academy-analytics.js');
  for (const label of ['Graduate First Seat Funnel', 'Course 1 Completion And Drop-Off']) {
    assert.match(page, new RegExp(`aria-label="${label}"`), label);
  }
  assert.match(page, /data-graduate-step=\{step\.key\}/);
  assert.doesNotMatch(page, /academyGraduateFunnel\.server/, 'the client page never imports the server module');
});
