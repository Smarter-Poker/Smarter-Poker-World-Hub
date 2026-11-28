import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { metaPixelId, bootMetaPixel, trackMeta, trackMetaPageView } from '../src/lib/meta/pixel.js';
import { metaCapiEnabled, sendCompleteRegistration } from '../src/lib/meta/conversionsApi.mjs';

test('the pixel does nothing when NEXT_PUBLIC_META_PIXEL_ID is unset', () => {
  assert.equal(metaPixelId(), '');
  const windowStub = { document: { createElement() { throw new Error('script should not be created'); }, getElementsByTagName() { return []; } } };
  const previous = global.window;
  global.window = windowStub;
  try {
    assert.equal(bootMetaPixel(), '');
    assert.equal(trackMetaPageView(), false);
    assert.equal(trackMeta('CompleteRegistration', {}, 'evt-1'), false);
  } finally {
    global.window = previous;
  }
});

test('the conversions API no-ops unless the token and pixel id are both set', async () => {
  const previousToken = process.env.META_CAPI_TOKEN;
  const previousPixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  delete process.env.META_CAPI_TOKEN;
  delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
  try {
    assert.equal(metaCapiEnabled(), false);
    const skipped = await sendCompleteRegistration({ eventId: 'event-1234', email: 'a@b.co' }, async () => {
      throw new Error('fetch should not run');
    });
    assert.deepEqual(skipped, { sent: false, reason: 'unset' });
  } finally {
    if (previousToken === undefined) delete process.env.META_CAPI_TOKEN;
    else process.env.META_CAPI_TOKEN = previousToken;
    if (previousPixel === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    else process.env.NEXT_PUBLIC_META_PIXEL_ID = previousPixel;
  }
});

test('CompleteRegistration sends one event_id and a hashed email, never the raw address', async () => {
  const previousToken = process.env.META_CAPI_TOKEN;
  const previousPixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  process.env.META_CAPI_TOKEN = 'test-token';
  process.env.NEXT_PUBLIC_META_PIXEL_ID = '1234567890';
  let captured;
  try {
    const result = await sendCompleteRegistration(
      {
        eventId: 'event-12345678',
        email: 'Player@Example.com',
        eventSourceUrl: 'https://smarter.poker/auth/signup',
        clientIp: '203.0.113.8',
        userAgent: 'TestAgent',
      },
      async (url, init) => {
        captured = { url, body: JSON.parse(init.body) };
        return { ok: true, status: 200 };
      }
    );
    assert.equal(result.sent, true);
    assert.match(captured.url, /graph\.facebook\.com\/v21\.0\/1234567890\/events/);
    assert.match(captured.url, /access_token=test-token/);
    const event = captured.body.data[0];
    assert.equal(event.event_name, 'CompleteRegistration');
    assert.equal(event.event_id, 'event-12345678');
    assert.equal(event.user_data.em.length, 1);
    assert.equal(event.user_data.em[0].length, 64);
    assert.ok(!JSON.stringify(captured.body).includes('Player@Example.com'));
    assert.ok(!JSON.stringify(captured.body).toLowerCase().includes('player@example.com'));
  } finally {
    if (previousToken === undefined) delete process.env.META_CAPI_TOKEN;
    else process.env.META_CAPI_TOKEN = previousToken;
    if (previousPixel === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    else process.env.NEXT_PUBLIC_META_PIXEL_ID = previousPixel;
  }
});

test('signup, route changes, and the pixel id env are wired', () => {
  const app = readFileSync('pages/_app.js', 'utf8');
  const signup = readFileSync('pages/auth/signup.js', 'utf8');
  const callback = readFileSync('pages/auth/callback.js', 'utf8');
  const route = readFileSync('pages/api/meta/complete-registration.js', 'utf8');
  assert.match(app, /trackMetaPageView/);
  assert.match(app, /routeChangeComplete/);
  assert.match(signup, /reportSignupConversion/);
  assert.match(signup, /\.\.\.firstTouchMetadata\(\)/);
  assert.match(callback, /reportSignupConversion/);
  assert.match(route, /sendCompleteRegistration/);
  assert.match(readFileSync('next.config.js', 'utf8'), /https:\/\/connect\.facebook\.net/);
});
