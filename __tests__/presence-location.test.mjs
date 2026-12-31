// Where a signed-in person is (2026-12-31): the label is chosen from the
// route, never typed, and the same page is not said twice inside the resend
// window. @see src/lib/presenceLocation.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCATION_RESEND_MS,
  PAGE_LABEL_PATTERN,
  createLocationReporter,
  hubLocation,
} from '../src/lib/presenceLocation.mjs';

test('a route becomes a plain area and page', () => {
  assert.deepEqual(hubLocation('/hub'), { area: 'World Hub', page: 'Home' });
  assert.deepEqual(hubLocation('/hub/trivia/pvp?match=1'), { area: 'World Hub', page: 'Trivia' });
  assert.deepEqual(hubLocation('/hub/messenger'), { area: 'World Hub', page: 'Messenger' });
  assert.deepEqual(hubLocation('/hub/poker-academy/course-1'), { area: 'Poker Arena', page: 'Poker Academy' });
  assert.deepEqual(hubLocation('/hub/gto-trainer'), { area: 'Poker Arena', page: 'Training' });
  assert.deepEqual(hubLocation('/commander/cashier'), { area: 'Club Commander', page: 'Club Commander' });
  assert.deepEqual(hubLocation('/somewhere-new'), { area: 'World Hub', page: 'Home' });
});

test('no label carries anything from the address, and the database accepts every one', () => {
  for (const path of ['/hub/user/SomeName', '/hub/post/abc123', '/hub/venues/9', '/hub/help', '/']) {
    const { area, page } = hubLocation(path);
    assert.ok(['World Hub', 'Poker Arena', 'Club Commander'].includes(area));
    assert.match(page, PAGE_LABEL_PATTERN);
    assert.ok(!/SomeName|abc123|9/.test(page));
  }
});

test('a page is said once, again when it changes, again after the window, never with Active Status off', async () => {
  const sent = [];
  let clock = 1_000;
  let active = true;
  const report = createLocationReporter({
    send: async (area, page) => {
      sent.push(`${area}/${page}`);
      return { error: null };
    },
    activeStatus: () => active,
    now: () => clock,
  });
  assert.equal(await report('u', '/hub/trivia'), true);
  assert.equal(await report('u', '/hub/trivia'), false);
  assert.equal(await report('u', '/hub/messenger'), true);
  clock += LOCATION_RESEND_MS;
  assert.equal(await report('u', '/hub/messenger'), true);
  active = false;
  assert.equal(await report('u', '/hub/news'), false);
  assert.equal(await report(null, '/hub/news'), false);
  assert.deepEqual(sent, ['World Hub/Trivia', 'World Hub/Messenger', 'World Hub/Messenger']);
});

test('a report that did not land is said again', async () => {
  let calls = 0;
  const report = createLocationReporter({
    send: async () => ({ error: calls++ === 0 ? { message: 'offline' } : null }),
  });
  assert.equal(await report('u', '/hub'), false);
  assert.equal(await report('u', '/hub'), true);
});
