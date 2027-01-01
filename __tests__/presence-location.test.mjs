// Where a signed-in person is (2026-12-31): the labels are chosen from the
// route, never typed; the same place is not said twice inside the resend
// window; idle and the focused window are decided by pure rules.
// @see src/lib/presenceLocation.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DETAIL_LABEL_PATTERN,
  DETAILS,
  FOCUS_KEY,
  FOCUS_STALE_MS,
  FUNCTION_NOT_FOUND,
  IDLE_AFTER_MS,
  LOCATION_RESEND_MS,
  PAGE_LABEL_PATTERN,
  PAGES,
  createLocationReporter,
  createLocationSender,
  hubLocation,
  isIdle,
  readFocus,
  windowMayReport,
  writeFocus,
} from '../src/lib/presenceLocation.mjs';

const AREAS = ['Club Arena', 'World Hub', 'Poker Arena', 'Club Commander'];

test('a route becomes a plain area, page and detail', () => {
  assert.deepEqual(hubLocation('/hub'), { area: 'World Hub', page: 'Home', detail: null });
  assert.deepEqual(hubLocation('/hub/trivia'), { area: 'World Hub', page: 'Trivia', detail: null });
  assert.deepEqual(hubLocation('/hub/trivia/pvp?match=1'), { area: 'World Hub', page: 'Trivia', detail: '1v1 Match' });
  assert.deepEqual(hubLocation('/hub/trivia/tournaments'), { area: 'World Hub', page: 'Trivia', detail: 'Tournament' });
  assert.deepEqual(hubLocation('/hub/messenger'), { area: 'World Hub', page: 'Messenger', detail: 'Inbox' });
  assert.deepEqual(hubLocation('/hub/social-media/'), { area: 'World Hub', page: 'Social', detail: 'Feed' });
  assert.deepEqual(hubLocation('/hub/friends'), { area: 'World Hub', page: 'Social', detail: 'Friends' });
  assert.deepEqual(hubLocation('/hub/reels/saved'), { area: 'World Hub', page: 'Video', detail: 'Reels' });
  assert.deepEqual(hubLocation('/hub/lives'), { area: 'World Hub', page: 'Video', detail: 'Lives' });
  assert.deepEqual(hubLocation('/hub/poker-academy/lessons/preflop'), { area: 'Poker Arena', page: 'Poker Academy', detail: 'Lessons' });
  assert.deepEqual(hubLocation('/hub/training/academy/course-2/exam'), { area: 'Poker Arena', page: 'Poker Academy', detail: 'Exam' });
  assert.deepEqual(hubLocation('/hub/gto-trainer'), { area: 'Poker Arena', page: 'Training', detail: 'GTO Trainer' });
  assert.deepEqual(hubLocation('/hub/training/icm-calculator'), { area: 'Poker Arena', page: 'Training', detail: 'ICM Calculator' });
  assert.deepEqual(hubLocation('/hub/training/study-group-finder'), { area: 'Poker Arena', page: 'Training', detail: 'Study Group Finder' });
  assert.deepEqual(hubLocation('/hub/commander/waitlist/41'), { area: 'Club Commander', page: 'Club Commander', detail: 'Waitlist' });
  assert.deepEqual(hubLocation('/commander/cashier'), { area: 'Club Commander', page: 'Club Commander', detail: null });
  assert.deepEqual(hubLocation('/somewhere-new'), { area: 'World Hub', page: 'Home', detail: null });
});

test('every entry of both tables is a label the database accepts', () => {
  assert.ok(PAGES.length > 10 && DETAILS.length > 100);
  for (const [, area, page] of PAGES) {
    assert.ok(AREAS.includes(area), area);
    assert.match(page, PAGE_LABEL_PATTERN);
  }
  for (const [route, label] of DETAILS) {
    assert.match(label, DETAIL_LABEL_PATTERN, `${route} -> ${label}`);
    // The route itself resolves to that label under a known page.
    const place = hubLocation(route);
    assert.equal(place.detail, label, route);
    assert.notEqual(place.page, 'Home', `${route} has a detail but no page`);
    assert.notEqual(place.detail, place.page, `${route} repeats its page`);
  }
});

test('no label carries anything from the address', () => {
  const secrets = ['SomeName', 'abc123', 'zq9x7', '41977', 'my-secret-slug'];
  for (const secret of secrets) {
    for (const path of [
      `/hub/user/${secret}`, `/hub/post/${secret}`, `/hub/venues/${secret}`, `/hub/social-media/${secret}`,
      `/hub/trivia/${secret}`, `/hub/trivia/quiz/${secret}`, `/hub/training/${secret}`, `/hub/training/play/${secret}`,
      `/hub/commander/waitlist/${secret}`, `/hub/commander/${secret}`, `/hub/${secret}`, `/${secret}`,
      `/hub/messenger?to=${secret}`, `/hub/help#${secret}`,
    ]) {
      const { area, page, detail } = hubLocation(path);
      assert.ok(AREAS.includes(area));
      assert.match(page, PAGE_LABEL_PATTERN);
      if (detail !== null) assert.match(detail, DETAIL_LABEL_PATTERN);
      assert.ok(!`${area}|${page}|${detail}`.includes(secret), path);
    }
  }
});

test('idle begins after three minutes without input', () => {
  assert.equal(IDLE_AFTER_MS, 180_000);
  const input = 1_000_000;
  assert.equal(isIdle(input, input), false);
  assert.equal(isIdle(input, input + IDLE_AFTER_MS - 1), false);
  assert.equal(isIdle(input, input + IDLE_AFTER_MS), true);
  assert.equal(isIdle(undefined, input), false);
});

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), map };
}

test('only the window last looked at reports, and a stale claim stops blocking', () => {
  const storage = memoryStorage();
  const t = 5_000_000;
  assert.equal(readFocus(storage), null);
  assert.equal(windowMayReport(readFocus(storage), 'a', t), true, 'no record silences nobody');
  assert.equal(writeFocus(storage, 'a', t), true);
  assert.deepEqual(JSON.parse(storage.map.get(FOCUS_KEY)), { id: 'a', at: t });
  assert.equal(windowMayReport(readFocus(storage), 'a', t + 1), true);
  assert.equal(windowMayReport(readFocus(storage), 'b', t + 1), false);
  assert.equal(windowMayReport(readFocus(storage), 'b', t + FOCUS_STALE_MS), false);
  assert.equal(windowMayReport(readFocus(storage), 'b', t + FOCUS_STALE_MS + 1), true);
  writeFocus(storage, 'b', t + 10);
  assert.equal(windowMayReport(readFocus(storage), 'a', t + 11), false, 'the newer focus takes over');
  writeFocus(storage, 'b', 0);
  assert.equal(windowMayReport(readFocus(storage), 'a', t + 12), true, 'a given-up claim blocks nobody');
});

test('blocked or damaged storage never throws and never silences the window', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readFocus(blocked), null);
  assert.equal(writeFocus(blocked, 'a', 1), false);
  assert.equal(readFocus(null), null);
  for (const junk of ['{', '"text"', '{"id":7,"at":1}', '{"id":"a"}', 'null']) {
    assert.equal(readFocus({ getItem: () => junk }), null, junk);
  }
  assert.equal(windowMayReport(null, 'a', 1), true);
});

function recorder({ active = () => true, may = () => true, clock = { at: 1_000 } } = {}) {
  const sent = [];
  const report = createLocationReporter({
    send: async (area, page, detail, idle) => {
      sent.push(`${area}/${page}/${detail}/${idle}`);
      return { error: null };
    },
    activeStatus: active,
    mayReport: may,
    now: () => clock.at,
  });
  return { sent, report, clock };
}

test('a place is said once, again when it changes, again after the window, never with Active Status off', async () => {
  let active = true;
  const { sent, report, clock } = recorder({ active: () => active });
  assert.equal(await report('u', '/hub/trivia'), true);
  assert.equal(await report('u', '/hub/trivia'), false);
  assert.equal(await report('u', '/hub/trivia/pvp'), true, 'a new detail is a change');
  assert.equal(await report('u', '/hub/messenger/requests'), true);
  clock.at += LOCATION_RESEND_MS;
  assert.equal(await report('u', '/hub/messenger/requests'), true);
  active = false;
  assert.equal(await report('u', '/hub/news'), false);
  assert.equal(await report('u', '/hub/news', { idle: true }), false);
  assert.equal(await report(null, '/hub/news'), false);
  assert.deepEqual(sent, [
    'World Hub/Trivia/null/false',
    'World Hub/Trivia/1v1 Match/false',
    'World Hub/Messenger/Message Requests/false',
    'World Hub/Messenger/Message Requests/false',
  ]);
});

test('going idle and coming back are each said at once', async () => {
  const { sent, report, clock } = recorder();
  assert.equal(await report('u', '/hub/reels', { idle: false }), true);
  clock.at += 15_000;
  assert.equal(await report('u', '/hub/reels', { idle: false }), false);
  clock.at += 15_000;
  assert.equal(await report('u', '/hub/reels', { idle: true }), true);
  assert.equal(await report('u', '/hub/reels', { idle: true }), false);
  clock.at += 1_000;
  assert.equal(await report('u', '/hub/reels', { idle: false }), true);
  assert.deepEqual(sent, ['World Hub/Video/Reels/false', 'World Hub/Video/Reels/true', 'World Hub/Video/Reels/false']);
});

test('a window that is not the one looked at says nothing, then speaks when it is', async () => {
  let mine = false;
  const { sent, report } = recorder({ may: () => mine });
  assert.equal(await report('u', '/hub/trivia'), false);
  mine = true;
  assert.equal(await report('u', '/hub/trivia'), true);
  assert.equal(sent.length, 1);
});

test('a report that did not land is said again', async () => {
  let calls = 0;
  const report = createLocationReporter({
    send: async () => ({ error: calls++ === 0 ? { message: 'offline' } : null }),
  });
  assert.equal(await report('u', '/hub'), false);
  assert.equal(await report('u', '/hub'), true);
});

test('the extra arguments are sent only when they say something', async () => {
  const calls = [];
  const send = createLocationSender(async (args) => { calls.push(args); return { error: null }; });
  await send('World Hub', 'Home', null, false);
  await send('World Hub', 'Trivia', '1v1 Match', false);
  await send('World Hub', 'Trivia', null, true);
  await send('World Hub', 'Trivia', '1v1 Match', true);
  assert.deepEqual(calls, [
    { p_area: 'World Hub', p_page: 'Home' },
    { p_area: 'World Hub', p_page: 'Trivia', p_detail: '1v1 Match' },
    { p_area: 'World Hub', p_page: 'Trivia', p_idle: true },
    { p_area: 'World Hub', p_page: 'Trivia', p_detail: '1v1 Match', p_idle: true },
  ]);
  for (const args of calls) assert.ok(!('p_table_id' in args), 'the World Hub has no table to name');
});

test('against the two-argument writer it retries once with the short form and stays on it', async () => {
  const calls = [];
  // Production before the five-argument function: any extra name is PGRST202.
  const send = createLocationSender(async (args) => {
    calls.push(args);
    return Object.keys(args).length > 2
      ? { error: { code: FUNCTION_NOT_FOUND, message: 'Could not find the function' } }
      : { error: null };
  });
  assert.deepEqual(await send('World Hub', 'Home', null, false), { error: null });
  assert.equal(calls.length, 1, 'a short call needs no retry');
  assert.deepEqual(await send('World Hub', 'Trivia', '1v1 Match', true), { error: null });
  assert.deepEqual(calls.slice(1), [
    { p_area: 'World Hub', p_page: 'Trivia', p_detail: '1v1 Match', p_idle: true },
    { p_area: 'World Hub', p_page: 'Trivia' },
  ]);
  await send('World Hub', 'Video', 'Reels', true);
  assert.deepEqual(calls[3], { p_area: 'World Hub', p_page: 'Video' }, 'remembered for the session');
  assert.equal(calls.length, 4);
});

test('another failure is not retried, and a failed short retry is reported as failed', async () => {
  let calls = 0;
  const other = createLocationSender(async () => { calls += 1; return { error: { code: '42501', message: 'denied' } }; });
  assert.equal((await other('World Hub', 'Trivia', '1v1 Match', false)).error.code, '42501');
  assert.equal(calls, 1);
  calls = 0;
  const gone = createLocationSender(async () => { calls += 1; return { error: { code: FUNCTION_NOT_FOUND } }; });
  assert.equal((await gone('World Hub', 'Trivia', '1v1 Match', false)).error.code, FUNCTION_NOT_FOUND);
  assert.equal(calls, 2, 'once, never a loop');
  assert.equal((await gone('World Hub', 'Home', null, false)).error.code, FUNCTION_NOT_FOUND);
  assert.equal(calls, 3);
});
