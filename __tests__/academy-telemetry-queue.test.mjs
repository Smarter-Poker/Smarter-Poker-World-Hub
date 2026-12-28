import assert from 'node:assert/strict';
import test from 'node:test';

const KEY = 'sp_academy_funnel_queue_v1';
let moduleId = 0;

function browser(t) {
  let now = Date.UTC(2026, 11, 3);
  const entries = new Map();
  const timers = new Map();
  const calls = [];
  let listeners;
  let nextTimer = 0;
  let fetchResponse = () => ({ status: 200 });
  const sessionStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
  t.mock.method(Date, 'now', () => now);
  t.after(() => { delete globalThis.window; });

  async function open(storage = sessionStorage) {
    if (globalThis.window) listeners.pagehide?.();
    listeners = {};
    globalThis.window = {
      sessionStorage: storage,
      navigator: { onLine: true },
      addEventListener: (type, callback) => { listeners[type] = callback; },
      setTimeout(callback, delay) {
        timers.set(++nextTimer, { at: now + delay, callback });
        return nextTimer;
      },
      clearTimeout: (id) => timers.delete(id),
      async fetch(path, options) {
        assert.equal(path, '/api/training/academy/telemetry');
        assert.equal(options.method, 'POST');
        assert.equal(options.keepalive, true);
        calls.push({ at: now, payload: JSON.parse(options.body) });
        return fetchResponse();
      },
    };
    return import(`../src/lib/academy/academyTelemetry.js?testPage=${++moduleId}`);
  }

  async function advance(ms) {
    const end = now + ms;
    await Promise.resolve();
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].callback();
      await Promise.resolve();
      await Promise.resolve();
    }
    now = end;
  }

  return {
    open, calls, advance, entries,
    setResponse(fn) { fetchResponse = fn; },
    notify(type) { listeners[type]?.(); },
  };
}

test('all 100 rapid lesson views arrive in order across full navigations with fewer than 30 POSTs per rolling minute', async (t) => {
  const b = browser(t);
  let page = await b.open();
  const ids = [];
  for (let phase = 1; phase <= 5; phase++) {
    for (let course = 1; course <= 4; course++) {
      page = await b.open();
      for (let lesson = 1; lesson <= 5; lesson++) {
        const lessonId = `lesson-${phase}-${course}-${lesson}`;
        ids.push(lessonId);
        assert.equal(page.recordAcademyFunnelEvent({ eventType: 'lesson_view', lessonId }), true);
        b.notify('pageshow');
      }
    }
  }
  assert.equal(b.calls.length, 1);
  await b.advance(300000);
  const deliveredIds = b.calls.flatMap(({ payload }) =>
    Array.isArray(payload.events) ? payload.events.map((e) => e.lessonId) : [payload.lessonId]
  );
  assert.deepEqual(deliveredIds, ids);
  assert.ok(b.calls.length <= 10, `100 rapid events should batch into <= 10 POSTs (got ${b.calls.length})`);
  for (const { at } of b.calls) {
    assert.ok(b.calls.filter((call) => call.at >= at && call.at < at + 60000).length < 30);
  }
  assert.equal(page.getAcademyFunnelSessionSummary().counts.lesson_view, 100);
  assert.deepEqual(JSON.parse(b.entries.get(KEY)).pending, []);
});

test('only explicit 429 retries, respects both Retry-After formats across reload and stops after three attempts', async (t) => {
  const b = browser(t);
  const page = await b.open();
  let attempts = 0;
  b.setResponse(() => {
    attempts++;
    if (attempts === 4) throw new Error('outcome unknown');
    return { status: 429, headers: { get: () => attempts === 1 ? '70' : new Date(Date.now() + 80000).toUTCString() } };
  });
  page.recordAcademyFunnelEvent({ eventType: 'exam_submit' });
  page.recordAcademyFunnelEvent({ eventType: 'lab_complete' });
  await b.advance(0);
  await b.open();
  await b.advance(69999);
  assert.equal(b.calls.length, 1);
  await b.advance(1);
  await b.advance(80000);
  assert.equal(b.calls.length, 3);
  await b.advance(79999);
  assert.equal(b.calls.length, 3);
  await b.advance(1);
  await b.advance(300000);
  const sentTypes = b.calls.flatMap(({ payload }) =>
    Array.isArray(payload.events) ? payload.events.map((e) => e.eventType) : [payload.eventType]
  );
  assert.equal(sentTypes.filter((t) => t === 'exam_submit').length, 3);
  assert.ok(sentTypes.includes('lab_complete'));
  assert.deepEqual(JSON.parse(b.entries.get(KEY)).pending, []);
});

test('bounded offline queue persists only structural data and resumes on online', async (t) => {
  const b = browser(t);
  const page = await b.open();
  window.navigator.onLine = false;
  const allowed = page.ACADEMY_TELEMETRY_EVENT_TYPES;
  for (const eventType of allowed) {
    assert.equal(page.recordAcademyFunnelEvent({
      eventType, phaseId: 'phase-1', courseId: 'course-1-2', lessonId: 'lesson-1-2-3',
      labId: 'private-name', questionId: 'person@example.com', result: 'private-text',
      durationSec: 1.25, email: 'person@example.com', name: 'Private Name',
    }), true);
  }
  assert.equal(page.recordAcademyFunnelEvent({ eventType: 'private-name' }), false);
  for (let i = allowed.length; i < 256; i++) page.recordAcademyFunnelEvent({ eventType: 'exam_submit' });
  assert.equal(page.recordAcademyFunnelEvent({ eventType: 'exam_submit' }), false);
  assert.equal(b.calls.length, 0);
  const raw = b.entries.get(KEY);
  assert.doesNotMatch(raw, /private|example|@|email|name/i);
  const items = JSON.parse(raw).pending;
  assert.equal(items.length, 256);
  assert.deepEqual(items[0].payload, {
    eventType: 'lesson_view', phaseId: 'phase-1', courseId: 'course-1-2',
    lessonId: 'lesson-1-2-3', durationSec: 1.3,
  });
  window.navigator.onLine = true;
  b.notify('online');
  assert.equal(b.calls.length, 1);
});

test('blocked session storage still delivers every allowed event in memory and drops permanent rejections', async (t) => {
  const b = browser(t);
  const denied = () => { throw new Error('Storage unavailable'); };
  const page = await b.open({ getItem: denied, setItem: denied });
  b.setResponse(() => ({ status: 400 }));
  for (const eventType of page.ACADEMY_TELEMETRY_EVENT_TYPES) {
    assert.equal(page.recordAcademyFunnelEvent({ eventType }), true);
  }
  await b.advance(60000);
  const deliveredTypes = b.calls.flatMap(({ payload }) =>
    Array.isArray(payload.events) ? payload.events.map((e) => e.eventType) : [payload.eventType]
  );
  assert.deepEqual(deliveredTypes, page.ACADEMY_TELEMETRY_EVENT_TYPES);
});

test('an in-flight POST survives navigation without being replayed or overwriting events from the next page', async (t) => {
  const b = browser(t);
  const firstPage = await b.open();
  let finish;
  b.setResponse(() => new Promise((resolve) => { finish = resolve; }));
  firstPage.recordAcademyFunnelEvent({ eventType: 'lesson_view', lessonId: 'lesson-1-1-1' });
  const nextPage = await b.open();
  nextPage.recordAcademyFunnelEvent({ eventType: 'lesson_view', lessonId: 'lesson-1-1-2' });
  finish({ status: 429, headers: { get: () => '15' } });
  await new Promise((resolve) => setImmediate(resolve));
  b.setResponse(() => ({ status: 200 }));
  await b.advance(14999);
  assert.equal(b.calls.length, 1);
  await b.advance(3001);
  const deliveredLessonIds = b.calls.flatMap(({ payload }) =>
    Array.isArray(payload.events) ? payload.events.map((e) => e.lessonId) : [payload.lessonId]
  );
  assert.deepEqual(deliveredLessonIds, ['lesson-1-1-1', 'lesson-1-1-1', 'lesson-1-1-2']);
});
