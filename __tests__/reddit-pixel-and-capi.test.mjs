import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveRedditPixelId, REDDIT_PIXEL_ID_PLACEHOLDER } from '../src/lib/reddit/pixelId.mjs';
import { buildSignUpPayload, describeSignUpProbe, isQaSignupEmail, sendRedditSignUp, redditCapiEnabled } from '../src/lib/reddit/conversionsApi.mjs';
import { parseFirstTouch } from '../src/lib/acquisition/firstTouch.mjs';

const REDDIT_ENV_KEYS = ['REDDIT_CAPI_TOKEN', 'REDDIT_PIXEL_ID', 'NEXT_PUBLIC_REDDIT_PIXEL_ID'];

function withRedditEnv(overrides, fn) {
  const previous = {};
  for (const key of REDDIT_ENV_KEYS) previous[key] = process.env[key];
  try {
    for (const [key, value] of Object.entries(overrides)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    return fn();
  } finally {
    for (const key of REDDIT_ENV_KEYS) {
      if (previous[key] == null) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

describe('reddit pixel and conversions API', { concurrency: 1 }, () => {
  test('the pixel id is off by default, off for the placeholder, and accepts real ids', () => {
    assert.equal(resolveRedditPixelId(undefined), '');
    assert.equal(resolveRedditPixelId(''), '');
    assert.equal(resolveRedditPixelId(REDDIT_PIXEL_ID_PLACEHOLDER), '');
    assert.equal(resolveRedditPixelId('off'), '');
    assert.equal(resolveRedditPixelId('a2_abc123def456'), 'a2_abc123def456');
    assert.equal(resolveRedditPixelId(' t2_xyz789 '), 't2_xyz789');
    assert.equal(resolveRedditPixelId('<script>'), '');
  });

  test('the browser pixel loads pixel.js once, inits, and queues PageVisit, SignUp and ViewContent', async () => {
    process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID = 'a2_testpixel01';
    const scripts = [];
    global.window = {
      navigator: { doNotTrack: '0' },
    };
    global.document = {
      createElement() { return { set src(v) { scripts.push(v); } }; },
      getElementsByTagName() { return []; },
      head: { appendChild() {} },
    };
    const m = await import('../src/lib/reddit/pixel.js');
    m.resetRedditPixelForTests();
    assert.equal(m.bootRedditPixel(), 'a2_testpixel01');
    assert.deepEqual(scripts, ['https://www.redditstatic.com/ads/pixel.js']);
    assert.equal(m.trackRedditPageVisit(), true);
    assert.equal(m.trackRedditSignUp('conv-12345678'), true);
    assert.equal(m.trackRedditViewContent({ id: 'r1', kind: 'reel' }), true);
    assert.equal(m.trackRedditViewContent({ id: 'r1', kind: 'reel' }), false, 'deduped per id');
    const q = window.rdt.callQueue.map((a) => Array.from(a));
    assert.equal(q[0][0], 'init');
    assert.equal(q[0][1], 'a2_testpixel01');
    assert.deepEqual(q.slice(1).map((x) => x[1]), ['PageVisit', 'SignUp', 'ViewContent']);
    assert.deepEqual(q[2][2], { conversionId: 'conv-12345678' });
    delete global.window; delete global.document; delete process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID;
  });

  test('Do Not Track / GPC keep the pixel off', async () => {
    process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID = 'a2_testpixel01';
    global.window = { navigator: { globalPrivacyControl: true } };
    const m = await import('../src/lib/reddit/pixel.js');
    m.resetRedditPixelForTests();
    assert.equal(m.bootRedditPixel(), '');
    assert.equal(m.trackRedditPageVisit(), false);
    delete global.window; delete process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID;
  });

  test('CAPI is a no-op without a token, and builds a v3 SIGN_UP payload with hashed email and click id', async () => {
    await withRedditEnv({
      REDDIT_CAPI_TOKEN: null,
      REDDIT_PIXEL_ID: null,
      NEXT_PUBLIC_REDDIT_PIXEL_ID: null,
    }, async () => {
      assert.equal(redditCapiEnabled(), false);
      assert.deepEqual(await sendRedditSignUp({ conversionId: 'conv-12345678' }), { sent: false, reason: 'unset' });
      const p = buildSignUpPayload({ conversionId: 'conv-12345678', email: ' A@B.co ', clickId: 'abc123', clientIp: '1.2.3.4', userAgent: 'UA' }, 1700000000000);
      const e = p.data.events[0];
      assert.equal(e.type.tracking_type, 'SIGN_UP');
      assert.equal(e.action_source, 'WEBSITE');
      assert.equal(e.metadata.conversion_id, 'conv-12345678');
      assert.equal(e.click_id, 'abc123');
      assert.equal(e.event_at, 1700000000000);
      assert.equal(e.user.ip_address, '1.2.3.4');
      assert.equal(e.user.user_agent, 'UA');
      assert.match(e.user.email, /^[a-f0-9]{64}$/);
      assert.equal(buildSignUpPayload({ conversionId: 'bad' }), null);
    });
  });

  test('a probe describes the SignUp body and does not include the hash or token', () => {
    withRedditEnv({ REDDIT_CAPI_TOKEN: 'tok', REDDIT_PIXEL_ID: 'a2_testpixel01' }, () => {
      const probe = describeSignUpProbe({
        conversionId: 'conv-12345678',
        email: 'a@b.co',
        clickId: 'abc123',
        clientIp: '1.2.3.4',
        userAgent: 'UA',
      });
      assert.equal(probe.ok, true);
      assert.equal(probe.sent, false);
      assert.equal(probe.dryRun, true);
      assert.equal(probe.ready, true);
      assert.equal(probe.conversionId, 'conv-12345678');
      assert.equal(probe.hasClickId, true);
      assert.equal(probe.hasEmailHash, true);
      assert.equal(probe.hasIp, true);
      assert.equal(probe.hasUserAgent, true);
      assert.equal(probe.trackingType, 'SIGN_UP');
      assert.equal(JSON.stringify(probe).includes('tok'), false);
      assert.equal(isQaSignupEmail(' StartQA@smarter-poker-qa.invalid '), true);
      assert.equal(isQaSignupEmail('player@example.com'), false);
    });
  });

  test('CAPI posts to the v3 endpoint with a bearer token when configured', async () => {
    await withRedditEnv({ REDDIT_CAPI_TOKEN: 'tok', REDDIT_PIXEL_ID: 'a2_testpixel01' }, async () => {
      let seen;
      const r = await sendRedditSignUp({ conversionId: 'conv-12345678' }, async (url, init) => { seen = { url, init }; return { ok: true, status: 200 }; });
      assert.equal(r.sent, true);
      assert.equal(seen.url, 'https://ads-api.reddit.com/api/v3/pixels/a2_testpixel01/conversion_events');
      assert.equal(seen.init.headers.Authorization, 'Bearer tok');
    });
  });

  test('first touch keeps the Reddit click id (rdt_cid) with its case', () => {
    const rec = parseFirstTouch('?utm_source=reddit&utm_medium=paid&utm_campaign=bankroll_challenge&utm_content=v1&rdt_cid=AbC123', '/auth/signup');
    assert.equal(rec.rdt_cid, 'AbC123');
    const bare = parseFirstTouch('?rdt_cid=XyZ9', '/');
    assert.equal(bare.rdt_cid, 'XyZ9');
  });

  test('wiring: _app PageVisit, signup SignUp + server call, CSP hosts', () => {
    const app = readFileSync(new URL('../pages/_app.js', import.meta.url), 'utf8');
    assert.match(app, /trackRedditPageVisit/);
    const reg = readFileSync(new URL('../src/lib/meta/completeRegistration.js', import.meta.url), 'utf8');
    assert.match(reg, /trackRedditSignUp\(eventId\)/);
    assert.match(reg, /\/api\/reddit\/sign-up/);
    const cfg = readFileSync(new URL('../next.config.js', import.meta.url), 'utf8');
    for (const h of ['https://www.redditstatic.com', 'https://alb.reddit.com', 'https://pixel-config.reddit.com']) assert.ok(cfg.includes(h), h);
  });
});
