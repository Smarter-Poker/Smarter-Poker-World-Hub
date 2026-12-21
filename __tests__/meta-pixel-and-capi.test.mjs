import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { metaPixelId, bootMetaPixel, trackMeta, trackMetaPageView, trackMetaLead, trackMetaViewContent, metaPrivacyBlocked, resetMetaPixelForTests } from '../src/lib/meta/pixel.js';
import { DEFAULT_META_PIXEL_ID, resolveMetaPixelId } from '../src/lib/meta/pixelId.mjs';
import { metaCapiEnabled, metaCapiPixelId, sendCompleteRegistration } from '../src/lib/meta/conversionsApi.mjs';

const META_ENV_KEYS = [
  'NEXT_PUBLIC_META_PIXEL_ID',
  'META_PIXEL_ID',
  'META_CAPI_TOKEN',
  'META_CAPI_TEST_EVENT_CODE',
];

describe('meta pixel and conversions API', { concurrency: 1 }, () => {
  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    for (const k of META_ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of META_ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });
test('the pixel id defaults to the Smarter Poker dataset and can be overridden or switched off', () => {
  assert.equal(DEFAULT_META_PIXEL_ID, '1146750628163022');
  assert.equal(resolveMetaPixelId(undefined), '1146750628163022');
  assert.equal(resolveMetaPixelId(''), '1146750628163022');
  assert.equal(resolveMetaPixelId(' 1234567890\n'), '1234567890');
  assert.equal(resolveMetaPixelId('off'), '');
  assert.equal(resolveMetaPixelId('OFF'), '');
  assert.equal(resolveMetaPixelId('0'), '');
  assert.equal(resolveMetaPixelId('false'), '');
  assert.equal(resolveMetaPixelId('disabled'), '');
  assert.equal(resolveMetaPixelId('none'), '');
  assert.equal(resolveMetaPixelId('not-a-number'), '');
  assert.equal(metaPixelId(), '1146750628163022');
});

function fakeBrowser(extra = {}) {
  const calls = [];
  const scripts = [];
  const listeners = {};
  const beacons = [];
  const win = {
    location: { href: 'https://smarter.poker/hub/news' },
    addEventListener(type, fn) { listeners[type] = fn; },
    removeEventListener(type) { delete listeners[type]; },
    requestIdleCallback(fn) { fn(); },
    Image: class { set src(v) { beacons.push(v); } },
    navigator: { doNotTrack: '0' },
    document: {
      createElement() { const el = { set src(v) { scripts.push(v); } }; return el; },
      getElementsByTagName() { return []; },
      head: { appendChild() {} },
    },
    ...extra,
  };
  return { win, calls, scripts, listeners, beacons };
}

test('the script waits for the page, and nobody who leaves early goes uncounted', () => {
  const previous = global.window;
  const previousDocument = global.document;
  try {
    const stay = fakeBrowser();
    global.window = stay.win; global.document = stay.win.document;
    resetMetaPixelForTests();
    trackMetaPageView();
    assert.deepEqual(stay.scripts, [], 'not while the page is loading');
    stay.listeners.load();
    assert.equal(stay.scripts.length, 1);
    assert.equal(stay.listeners.pagehide, undefined, 'the script counts them from here on');
    assert.deepEqual(stay.beacons, [], 'so nobody is counted twice');

    const leave = fakeBrowser();
    global.window = leave.win; global.document = leave.win.document;
    resetMetaPixelForTests();
    trackMetaPageView();
    leave.listeners.pagehide();
    assert.equal(leave.beacons.length, 1);
    const sent = new URL(leave.beacons[0]);
    assert.equal(sent.origin + sent.pathname, 'https://www.facebook.com/tr');
    assert.equal(sent.searchParams.get('ev'), 'PageView');
    assert.equal(sent.searchParams.get('id'), '1146750628163022');
    leave.listeners.load();
    assert.deepEqual(leave.scripts, []);
  } finally {
    global.window = previous;
    global.document = previousDocument;
  }
});

test('the pixel loads fbevents.js once, inits the default id, and tracks events', async () => {
  const previous = global.window;
  const previousDocument = global.document;
  const { win, scripts, listeners } = fakeBrowser();
  global.window = win;
  global.document = win.document;
  resetMetaPixelForTests();
  try {
    assert.equal(bootMetaPixel(), '1146750628163022');
    listeners.load();
    assert.deepEqual(scripts, ['https://connect.facebook.net/en_US/fbevents.js']);
    assert.equal(trackMetaPageView(), true);
    assert.equal(trackMeta('CompleteRegistration', {}, 'evt-1'), true);
    assert.equal(trackMetaLead('newsletter'), true);
    assert.equal(trackMetaViewContent({ id: 'abc', kind: 'reel' }), true);
    assert.equal(trackMetaViewContent({ id: 'abc', kind: 'reel' }), false, 'ViewContent dedupes per id');
    assert.equal(trackMetaViewContent({ id: 'abc', kind: 'video' }), true, 'a video with the same id is separate');
    assert.equal(trackMetaViewContent({}), false);
    const queued = Array.from(win.fbq.queue, (args) => Array.from(args));
    assert.deepEqual(queued[0], ['init', '1146750628163022']);
    const names = queued.filter((q) => q[0] === 'track').map((q) => q[1]);
    assert.deepEqual(names, ['PageView', 'CompleteRegistration', 'Lead', 'ViewContent', 'ViewContent']);
    const vc = queued.find((q) => q[1] === 'ViewContent');
    assert.deepEqual(vc[2].content_ids, ['abc']);
    assert.equal(vc[2].content_type, 'reel');
    const lead = queued.find((q) => q[1] === 'Lead');
    assert.equal(lead[2].content_name, 'newsletter');
    assert.ok(lead[3] && lead[3].eventID, 'Lead carries an eventID for dedupe');
  } finally {
    global.window = previous;
    global.document = previousDocument;
  }
});

test('the pixel stays silent for Do Not Track and Global Privacy Control', async () => {
  const previous = global.window;
  const previousDocument = global.document;
  try {
    const dnt = fakeBrowser({ navigator: { doNotTrack: '1' } });
    global.window = dnt.win;
    global.document = dnt.win.document;
    resetMetaPixelForTests();
    assert.equal(metaPrivacyBlocked(), true);
    assert.equal(bootMetaPixel(), '', 'pages/_app.js calls boot directly, so DNT must stop the script');
    assert.deepEqual(dnt.scripts, []);
    assert.equal(trackMeta('PageView'), false);

    const windowDnt = fakeBrowser();
    windowDnt.win.doNotTrack = '1';
    global.window = windowDnt.win;
    global.document = windowDnt.win.document;
    resetMetaPixelForTests();
    assert.equal(metaPrivacyBlocked(), true);
    assert.equal(bootMetaPixel(), '');
    assert.deepEqual(windowDnt.scripts, []);

    const gpc = fakeBrowser({ navigator: { globalPrivacyControl: true } });
    global.window = gpc.win;
    global.document = gpc.win.document;
    resetMetaPixelForTests();
    assert.equal(metaPrivacyBlocked(), true);
    assert.equal(bootMetaPixel(), '');
    assert.deepEqual(gpc.scripts, []);
    assert.equal(trackMetaLead('newsletter'), false);
  } finally {
    global.window = previous;
    global.document = previousDocument;
  }
});

test('the conversions API no-ops unless META_CAPI_TOKEN is set', async () => {
  const previousToken = process.env.META_CAPI_TOKEN;
  const previousPixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const previousServerPixel = process.env.META_PIXEL_ID;
  delete process.env.META_CAPI_TOKEN;
  delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
  delete process.env.META_PIXEL_ID;
  const refuse = async () => {
    throw new Error('fetch should not run');
  };
  try {
    assert.equal(metaCapiPixelId(), '1146750628163022');
    assert.equal(metaCapiEnabled(), false);
    const skipped = await sendCompleteRegistration({ eventId: 'event-1234', email: 'a@b.co' }, refuse);
    assert.deepEqual(skipped, { sent: false, reason: 'unset' });

    process.env.META_CAPI_TOKEN = 'test-token';
    process.env.NEXT_PUBLIC_META_PIXEL_ID = 'off';
    assert.equal(metaCapiPixelId(), '');
    assert.equal(metaCapiEnabled(), false);
    const switchedOff = await sendCompleteRegistration({ eventId: 'event-1234', email: 'a@b.co' }, refuse);
    assert.deepEqual(switchedOff, { sent: false, reason: 'unset' });
  } finally {
    if (previousToken === undefined) delete process.env.META_CAPI_TOKEN;
    else process.env.META_CAPI_TOKEN = previousToken;
    if (previousPixel === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    else process.env.NEXT_PUBLIC_META_PIXEL_ID = previousPixel;
    if (previousServerPixel === undefined) delete process.env.META_PIXEL_ID;
    else process.env.META_PIXEL_ID = previousServerPixel;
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
    assert.match(captured.url, /graph\.facebook\.com\/v25\.0\/1234567890\/events/);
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
  assert.match(readFileSync('pages/hub/news.js', 'utf8'), /trackMetaLead\('newsletter'\)/);
  assert.match(readFileSync('pages/hub/home-games/[slug].js', 'utf8'), /trackMetaLead\('home_game_seat_request'\)/);
  assert.match(readFileSync('pages/hub/reels.js', 'utf8'), /trackMetaViewContent\(\{ id: activeReelId, kind: 'reel'/);
  assert.match(readFileSync('pages/hub/video-library/watch/[videoId]/[[...slug]].js', 'utf8'), /trackMetaViewContent\(\{ id: video\.videoId, kind: 'video'/);
  assert.match(signup, /reportSignupConversion/);
  assert.match(signup, /\.\.\.firstTouchMetadata\(\)/);
  assert.match(callback, /reportSignupConversion/);
  assert.match(route, /sendCompleteRegistration/);
  const nextConfig = readFileSync('next.config.js', 'utf8');
  assert.match(nextConfig, /https:\/\/connect\.facebook\.net/);
  assert.match(nextConfig, /imgSrcDirective\(\)\} https:\/\/www\.facebook\.com/);
  assert.doesNotMatch(readFileSync('src/lib/analytics.js', 'utf8'), /metaPixel|fbq|1146750628163022|2162276821049992/);
});
});
