/**
 * META FACEBOOK LOGIN, PIXEL, CAPI & IN-APP BROWSER HARDENING FORTRESS
 * ───────────────────────────────────────────────────────────────────────────
 * Each test pins a concrete production defect or gap identified and fixed on
 * 2026-12-18 (App 838993589254717 / Verified Business Portfolio
 * 30085043304518637 / Dataset 1146750628163022) so none can silently regress.
 */
import test, { describe, beforeEach, afterEach } from 'node:test';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { DEFAULT_META_PIXEL_ID } from '../src/lib/meta/pixelId.mjs';
import {
  META_ACTIVATION_EVENTS,
  META_GRAPH_API_VERSION,
  sendCompleteRegistration,
  sendMetaActivationEvent,
  splitFullName,
  synthesizeFbc,
} from '../src/lib/meta/conversionsApi.mjs';
import {
  createMetaSignedRequest,
  verifyMetaSignedRequest,
} from '../src/lib/meta/signedRequest.mjs';
import {
  FACEBOOK_OAUTH_SCOPES,
  detectInAppBrowser,
  googleBlockedInAppMessage,
  resolveCampaignSignupCopy,
  shouldPromoteFacebookAuth,
} from '../src/lib/auth/inAppBrowser.mjs';
import {
  isExpiringMetaAvatarUrl,
  mirrorOAuthAvatar,
} from '../src/lib/auth/mirrorOAuthAvatar.mjs';
import {
  buildEscapeSignupUrl,
  buildAndroidChromeIntentUrl,
} from '../src/lib/signupEscapeUrl.mjs';
import { safeImageUrl } from '../src/lib/security/imageHosts.js';
import { notifyOwnerOfIndependentSignup } from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const META_ENV_KEYS = [
  'NEXT_PUBLIC_META_PIXEL_ID',
  'META_PIXEL_ID',
  'META_CAPI_TOKEN',
  'META_CAPI_TEST_EVENT_CODE',
];

describe('Law 1 & 2: Verified Meta Dataset ID & High-EMQ Conversions API', { concurrency: 1 }, () => {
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

  test('DEFAULT_META_PIXEL_ID targets the verified Smarter Poker portfolio dataset, never the orphaned legacy pixel', () => {
    assert.equal(DEFAULT_META_PIXEL_ID, '1146750628163022');
    assert.notEqual(DEFAULT_META_PIXEL_ID, '2162276821049992');
    assert.equal(META_GRAPH_API_VERSION, 'v25.0');
  });

  test('synthesizeFbc builds Meta-spec fb.1.<ts>.<fbclid> and rejects malformed click IDs', () => {
    assert.equal(
      synthesizeFbc('IwAR2abcDEF_123456', 1797638400000),
      'fb.1.1797638400000.IwAR2abcDEF_123456'
    );
    assert.equal(synthesizeFbc('', 1797638400000), '');
    assert.equal(synthesizeFbc('short', 1797638400000), '');
    assert.equal(synthesizeFbc('bad spaces!@#', 1797638400000), '');
  });

  test('CompleteRegistration hashes email, external_id, fn, ln, synthesizes fbc from fbclid, and never transmits raw PII', async () => {
    process.env.META_CAPI_TOKEN = 'secret-test-token';
    process.env.META_CAPI_TEST_EVENT_CODE = 'TEST9999';
    let captured;
    const res = await sendCompleteRegistration(
      {
        eventId: 'evt-emq-12345678',
        userId: '2d1cd6c3-5700-4af9-b2a1-999999999999',
        email: '  Alice.Poker@Example.COM ',
        firstName: ' Alice ',
        lastName: " O'Connor ",
        fbclid: 'IwZXh0bgNhZW0CMTAA_valid_click_id',
        leadId: '123456789012345',
        clientIp: '203.0.113.42',
        userAgent: 'TestBrowser/1.0',
      },
      async (url, init) => {
        captured = { url, body: JSON.parse(init.body) };
        return { ok: true, status: 200 };
      }
    );

    assert.equal(res.sent, true);
    assert.match(captured.url, /graph\.facebook\.com\/v25\.0\/1146750628163022\/events/);
    assert.equal(captured.body.test_event_code, 'TEST9999');

    const ev = captured.body.data[0];
    assert.equal(ev.event_name, 'CompleteRegistration');
    assert.equal(ev.user_data.em[0].length, 64);
    assert.equal(ev.user_data.external_id[0].length, 64);
    assert.equal(ev.user_data.fn[0].length, 64);
    assert.equal(ev.user_data.ln[0].length, 64);
    assert.match(ev.user_data.fbc, /^fb\.1\.\d+\.IwZXh0bgNhZW0CMTAA_valid_click_id$/);
    assert.equal(ev.user_data.lead_id, '123456789012345');

    const serialized = JSON.stringify(captured.body).toLowerCase();
    assert.ok(!serialized.includes('alice.poker@example.com'));
    assert.ok(!serialized.includes('2d1cd6c3-5700-4af9-b2a1-999999999999'));
    assert.ok(!serialized.includes('oconnor'));
  });

  test('explicit _fbc cookie takes precedence over synthesized fbclid', async () => {
    process.env.META_CAPI_TOKEN = 'secret-test-token';
    let captured;
    await sendCompleteRegistration(
      {
        eventId: 'evt-cookie-123456',
        fbc: 'fb.1.1700000000000.CookieClickId',
        fbclid: 'FallbackClickId12345',
      },
      async (_url, init) => {
        captured = JSON.parse(init.body);
        return { ok: true, status: 200 };
      }
    );
    assert.equal(captured.data[0].user_data.fbc, 'fb.1.1700000000000.CookieClickId');
  });

  test('sendMetaActivationEvent enforces allowlist and dispatches active-player signals', async () => {
    process.env.META_CAPI_TOKEN = 'secret-test-token';
    const rejected = await sendMetaActivationEvent({
      eventName: 'ArbitraryUnapprovedEvent',
      eventId: 'evt-bad-12345678',
    });
    assert.deepEqual(rejected, { sent: false, reason: 'unsupported_event' });

    for (const allowed of ['PhoneVerified', 'FirstHandPlayed', 'FirstDrillCompleted', 'FirstTriviaCompleted', 'StartTrial']) {
      assert.equal(META_ACTIVATION_EVENTS.has(allowed), true);
    }

    let captured;
    const ok = await sendMetaActivationEvent(
      {
        eventName: 'PhoneVerified',
        eventId: 'evt-phone-12345678',
        userId: '2d1cd6c3-5700-4af9-b2a1-999999999999',
        customData: { welcome: true, ignoredObj: { nested: 1 } },
      },
      async (_url, init) => {
        captured = JSON.parse(init.body);
        return { ok: true, status: 200 };
      }
    );
    assert.equal(ok.sent, true);
    assert.equal(captured.data[0].event_name, 'PhoneVerified');
    assert.deepEqual(captured.data[0].custom_data, { welcome: true, value: 10, currency: 'USD' });
  });

  test('splitFullName extracts firstName and lastName safely', () => {
    assert.deepEqual(splitFullName('Daniel Bekavac'), { firstName: 'Daniel', lastName: 'Bekavac' });
    assert.deepEqual(splitFullName('Mary Jane Watson'), { firstName: 'Mary', lastName: 'Watson' });
    assert.deepEqual(splitFullName('Cher'), { firstName: 'Cher', lastName: undefined });
    assert.deepEqual(splitFullName(''), { firstName: undefined, lastName: undefined });
  });
});

describe('Law 3: In-App Browser Detection, Facebook-First CTA, Google Guard & Scope Dedupe', () => {
  test('detectInAppBrowser classifies Meta IABs and WebViews while leaving Chrome/Safari unblocked', () => {
    const iosFb = detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/21G80 [FBAN/FBIOS;FBAV/478.0.0.45.106;]'
    );
    assert.equal(iosFb.isMetaIAB, true);
    assert.equal(iosFb.isFacebookIAB, true);
    assert.equal(iosFb.googleBlocked, true);
    assert.equal(iosFb.appName, 'Facebook');

    const androidMessenger = detectInAppBrowser(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/478.0.0.45.106;FBAN/MessengerForAndroid;]'
    );
    assert.equal(androidMessenger.isMetaIAB, true);
    assert.equal(androidMessenger.isMessengerIAB, true);
    assert.equal(androidMessenger.googleBlocked, true);
    assert.equal(androidMessenger.appName, 'Messenger');

    const ig = detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 345.0.0.0');
    assert.equal(ig.isMetaIAB, true);
    assert.equal(ig.isInstagramIAB, true);
    assert.equal(ig.googleBlocked, true);

    const androidWv = detectInAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36');
    assert.equal(androidWv.isInAppBrowser, true);
    assert.equal(androidWv.isMetaIAB, false);
    assert.equal(androidWv.googleBlocked, true);

    const safari = detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Version/17.6 Mobile/15E148 Safari/604.1');
    assert.equal(safari.isInAppBrowser, false);
    assert.equal(safari.googleBlocked, false);

    const chrome = detectInAppBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36');
    assert.equal(chrome.isInAppBrowser, false);
    assert.equal(chrome.googleBlocked, false);
  });

  test('shouldPromoteFacebookAuth and resolveCampaignSignupCopy activate for Meta traffic without altering organic flows', () => {
    assert.equal(shouldPromoteFacebookAuth({ userAgent: 'Chrome/130', query: {}, firstTouch: null }), false);
    assert.equal(shouldPromoteFacebookAuth({ userAgent: '[FBAN/FBIOS;]', query: {} }), true);
    assert.equal(shouldPromoteFacebookAuth({ userAgent: 'Chrome/130', query: { fbclid: 'IwAR123456' } }), true);
    assert.equal(shouldPromoteFacebookAuth({ userAgent: 'Chrome/130', query: { utm_source: 'facebook' } }), true);

    assert.equal(resolveCampaignSignupCopy({ query: {}, firstTouch: null, isMetaIAB: false }), null);
    const gtoCopy = resolveCampaignSignupCopy({ query: { utm_source: 'facebook', utm_campaign: 'gto_trainer_lead_ad' } });
    assert.match(gtoCopy.headline, /Training/i);
    const clubsCopy = resolveCampaignSignupCopy({ query: { utm_source: 'facebook', utm_campaign: 'poker_arena_clubs' } });
    assert.match(clubsCopy.headline, /Tables/i);
    const iabCopy = resolveCampaignSignupCopy({ isMetaIAB: true });
    assert.match(iabCopy.headline, /Facebook/i);

    const msg = googleBlockedInAppMessage(detectInAppBrowser('[FBAN/FBIOS;]'));
    assert.match(msg, /Continue With Facebook/i);
  });

  test('all three OAuth surfaces use deduplicated FACEBOOK_OAUTH_SCOPES and wire IAB guards', () => {
    assert.equal(FACEBOOK_OAUTH_SCOPES, 'public_profile');
    for (const rel of [
      'pages/auth/signup.js',
      'pages/auth/login.js',
      'src/components/seo/SmarterQuickSignupSheet.jsx',
    ]) {
      const src = readFileSync(rel, 'utf8');
      assert.match(src, /FACEBOOK_OAUTH_SCOPES/, `${rel} must use deduplicated FACEBOOK_OAUTH_SCOPES`);
      assert.doesNotMatch(src, /scopes:\s*provider === 'facebook'\s*\?\s*'email,public_profile'/, `${rel} must not pass duplicate email scope to GoTrue`);
      assert.match(src, /detectInAppBrowser/, `${rel} must detect Meta in-app browsers`);
      assert.match(src, /googleBlockedInAppMessage/, `${rel} must guard Google OAuth inside WebViews`);
      assert.match(src, /shouldPromoteFacebookAuth/, `${rel} must promote Facebook above Google for Meta traffic`);
    }
  });
});

describe('Law 4: Meta Signed Request Verification & Automated Compliance Webhooks', () => {
  test('verifyMetaSignedRequest accepts valid HMAC-SHA256 payloads and fails closed on tampering or misconfiguration', () => {
    const secret = 'unit-test-meta-app-secret-0123456789';
    const token = createMetaSignedRequest({ user_id: '10229988776655443', issued_at: 1797638400 }, secret);
    const ok = verifyMetaSignedRequest(token, secret);
    assert.equal(ok.ok, true);
    assert.equal(ok.userId, '10229988776655443');
    assert.equal(ok.issuedAt, 1797638400);

    // Wrong secret
    assert.equal(verifyMetaSignedRequest(token, 'wrong-secret').reason, 'invalid_signature');
    // Missing secret
    assert.equal(verifyMetaSignedRequest(token, '').reason, 'secret_unconfigured');
    // Tampered payload
    const [sig, payload] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: '99999999999999999' })
    ).toString('base64url');
    assert.equal(verifyMetaSignedRequest(`${sig}.${tamperedPayload}`, secret).reason, 'invalid_signature');
    // Bad algorithm
    const badAlg = createMetaSignedRequest({ algorithm: 'NONE', user_id: '10229988776655443' }, secret);
    assert.equal(verifyMetaSignedRequest(badAlg, secret).reason, 'unsupported_algorithm');
    // Invalid user_id
    const badUid = createMetaSignedRequest({ user_id: 'not-numeric-id' }, secret);
    assert.equal(verifyMetaSignedRequest(badUid, secret).reason, 'invalid_user_id');
    // Malformed
    assert.equal(verifyMetaSignedRequest('not-a-signed-request', secret).reason, 'malformed_signed_request');
    assert.equal(verifyMetaSignedRequest('', secret).reason, 'missing_signed_request');
  });

  test('data-deletion, deauthorize webhooks, status page, and strict RLS migration exist and fail closed', () => {
    const delApi = readFileSync('pages/api/auth/facebook-data-deletion.js', 'utf8');
    const deauthApi = readFileSync('pages/api/auth/facebook-deauthorize.js', 'utf8');
    const delPage = readFileSync('pages/data-deletion.js', 'utf8');
    const migration = readFileSync('supabase/migrations/20261218235500_meta_compliance_callbacks.sql', 'utf8');

    assert.match(delApi, /verifyMetaSignedRequest/);
    assert.match(delApi, /FACEBOOK_APP_SECRET/);
    assert.match(delApi, /https:\/\/smarter\.poker\/data-deletion\?code=/);
    assert.match(delApi, /confirmation_code/);
    assert.match(deauthApi, /verifyMetaSignedRequest/);
    assert.match(deauthApi, /FACEBOOK_APP_SECRET/);
    assert.match(delPage, /<SEOHead[\s\S]*canonical="\/data-deletion"/);
    assert.match(delPage, /\/api\/auth\/facebook-data-deletion\?code=/);
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.meta_compliance_callbacks FROM PUBLIC, anon, authenticated/);
    assert.match(migration, /fn_find_user_by_oauth_provider_id/);
  });
});

describe('Law 5: Permanent Meta OAuth Avatar Mirroring & SSRF Defense', () => {
  test('isExpiringMetaAvatarUrl accepts only HTTPS Meta avatar CDNs and blocks SSRF/evil hosts', () => {
    assert.equal(isExpiringMetaAvatarUrl('https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=123&ext=999'), true);
    assert.equal(isExpiringMetaAvatarUrl('https://graph.facebook.com/v25.0/12345/picture?type=large'), true);
    assert.equal(isExpiringMetaAvatarUrl('https://scontent-ord5-2.xx.fbcdn.net/v/t39.30808-1/photo.jpg'), true);

    assert.equal(isExpiringMetaAvatarUrl('http://platform-lookaside.fbsbx.com/pic.jpg'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://fbcdn.net.evil.example/pic.jpg'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://127.0.0.1/secret'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://user:pass@graph.facebook.com/pic.jpg'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://graph.facebook.com:8443/pic.jpg'), false);
    assert.equal(isExpiringMetaAvatarUrl('https://lh3.googleusercontent.com/a/avatar'), false);
  });

  test('mirrorOAuthAvatar uploads to avatars/<userId>/oauth-facebook.<ext> (covered by delete-account) and blocks SSRF redirects', async () => {
    const userId = '2d1cd6c3-5700-4af9-b2a1-999999999999';
    // Verify every closing route cleans up the exact bucket + folder prefix we upload into.
    assert.match(readFileSync('pages/api/auth/delete-account.js', 'utf8'), /await removeTheirPictures\(/);
    assert.match(readFileSync('src/lib/account/dataDeletion.mjs', 'utf8'), /await removeTheirPictures\(/);
    assert.match(
      readFileSync('src/lib/account/theirPictures.mjs', 'utf8'),
      /\{\s*bucket:\s*['"]avatars['"],\s*folder:\s*userId\s*\}/,
      'theirPictures() must cover avatars/<userId> so mirrored Facebook avatars are erased on closure'
    );

    const uploads = [];
    const fakeStorage = {
      from(bucket) {
        return {
          async upload(path, body, opts) {
            uploads.push({ bucket, path, body, size: body.length, opts });
            return { error: null };
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/${bucket}/${path}` } };
          },
        };
      },
    };

    const metaUrl = 'https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=12345';
    const result = await mirrorOAuthAvatar({
      avatarUrl: metaUrl,
      userId,
      storage: fakeStorage,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg; charset=utf-8']]),
        async arrayBuffer() {
          return sharp({ create: { width: 50, height: 50, channels: 3, background: '#a55' } }).jpeg().toBuffer();
        },
      }),
    });
    assert.equal(result.mirrored, true);
    assert.equal(result.path, `${userId}/oauth-facebook.jpg`);
    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].bucket, 'avatars');
    assert.match(result.url, new RegExp(`/avatars/${userId}/oauth-facebook\\.jpg$`));

    // SSRF redirect to internal metadata IP must be blocked
    const ssrfBlocked = await mirrorOAuthAvatar({
      avatarUrl: metaUrl,
      userId,
      storage: fakeStorage,
      fetchImpl: async () => ({
        ok: false,
        status: 302,
        headers: new Map([['location', 'http://169.254.169.254/latest/meta-data/']]),
      }),
    });
    assert.equal(ssrfBlocked.mirrored, false);
    assert.equal(ssrfBlocked.reason, 'disallowed_host');
    assert.equal(ssrfBlocked.url, metaUrl);

    // Non-image MIME rejected
    const badMime = await mirrorOAuthAvatar({
      avatarUrl: metaUrl,
      userId,
      storage: fakeStorage,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'text/html']]),
        async arrayBuffer() {
          return Buffer.from('<html></html>').buffer;
        },
      }),
    });
    assert.equal(badMime.mirrored, false);
    assert.equal(badMime.reason, 'not_a_photo');
    assert.equal(uploads.length, 1, 'only the real photo was stored');

    // 2026-12-30: Meta answers image/avif whatever we ask for, and 16 players
    // kept an expiring link because AVIF was not on a list of types. The bytes
    // decide, whatever type Meta names, and what is stored is always a JPEG.
    const pixels = () => sharp({ create: { width: 50, height: 50, channels: 3, background: '#a55' } });
    const answer = (bytes, type, status = 200) => async () => ({
      ok: status === 200, status, headers: new Map([['content-type', type]]), arrayBuffer: async () => bytes,
    });
    for (const [bytes, type] of [
      [await pixels().avif().toBuffer(), 'image/avif'], [await pixels().webp().toBuffer(), 'image/webp'],
      [await pixels().png().toBuffer(), 'application/octet-stream'], [await pixels().gif().toBuffer(), 'image/some-new-type'],
    ]) {
      const kept = await mirrorOAuthAvatar({ avatarUrl: metaUrl, userId, storage: fakeStorage, fetchImpl: answer(bytes, type) });
      assert.equal(kept.path, `${userId}/oauth-facebook.jpg`, type);
      assert.equal((await sharp(uploads.at(-1).body).metadata()).format, 'jpeg', type);
      assert.equal(uploads.at(-1).opts.contentType, 'image/jpeg');
    }
    const svg = await mirrorOAuthAvatar({ avatarUrl: metaUrl, userId, storage: fakeStorage,
      fetchImpl: answer(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>'), 'image/jpeg') });
    assert.equal(svg.reason, 'not_a_photo', 'a drawing labelled as a photo is not a photo');

    // No photo at Facebook, or a link past its signed end, is not a hiccup.
    const gone = await mirrorOAuthAvatar({ avatarUrl: metaUrl, userId, storage: fakeStorage, fetchImpl: answer(Buffer.from('{}'), 'application/json', 404) });
    assert.equal(gone.reason, 'photo_missing');
    let asked = 0;
    const expired = await mirrorOAuthAvatar({ avatarUrl: metaUrl + '&ext=1600000000', userId, storage: fakeStorage, fetchImpl: async () => { asked++; } });
    assert.deepEqual([expired.reason, asked], ['photo_missing', 0]);
    const busy = await mirrorOAuthAvatar({ avatarUrl: metaUrl, userId, storage: fakeStorage, fetchImpl: answer(Buffer.from(''), 'text/plain', 503) });
    assert.equal(busy.reason, 'http_503', 'a hiccup keeps the link and is tried again');
  });

  test('ensure-profile.js mirrors expiring Meta avatars on both signup and existing profile self-heal', () => {
    const src = readFileSync('pages/api/auth/ensure-profile.js', 'utf8');
    assert.match(src, /mirrorOAuthAvatar/);
    assert.match(src, /isExpiringMetaAvatarUrl/);
    assert.match(src, /needsAvatarHeal/);
    assert.match(src, /reason === 'photo_missing'\)[^]{0,160}\/avatars\/[^]{0,80}DEFAULT_POKER_AVATAR_PERSISTED/);
    assert.match(src, /resolveAndMaybeMirrorAvatar\(true, existingProfile\.arena_avatar_url\)/);
  });

  // CspViolationSpike 462463 (2026-12-22): sign-in stored a photo URL the
  // enforced policy refused to draw, on every page with an avatar fallback.
  test('both CSP headers let a page draw the Facebook photo a session carries, and nothing wider', async () => {
    const mod = { exports: {} };
    const requireFromRoot = createRequire(new URL('../next.config.js', import.meta.url));
    runInNewContext(readFileSync('next.config.js', 'utf8'), {
      module: mod,
      require: (name) => (name === '@ducanh2912/next-pwa' ? { default: () => (c) => c } : requireFromRoot(name)),
      __dirname: process.cwd(),
      process,
      console,
    });
    const headers = (await mod.exports.headers()).flatMap((rule) => rule.headers);
    for (const key of ['content-security-policy', 'content-security-policy-report-only']) {
      const imgSrcs = headers
        .filter((h) => h.key.toLowerCase() === key)
        .map((h) => h.value.split(';').map((d) => d.trim().split(/\s+/)).find(([name]) => name === 'img-src'))
        .filter(Boolean);
      assert.ok(imgSrcs.length > 0, `${key} declares img-src`);
      for (const [, ...sources] of imgSrcs) {
        assert.deepEqual(
          sources.filter((s) => /fbsbx|fbcdn/.test(s)),
          ['https://platform-lookaside.fbsbx.com', 'https://*.fbcdn.net'],
          `${key} allows Meta's avatar host and the CDN it redirects to`,
        );
      }
    }
    // Those URLs expire, so the shared venue-photo guard still refuses them.
    assert.equal(safeImageUrl('https://scontent-sea5-1.xx.fbcdn.net/v/photo.jpg'), null);
    assert.equal(safeImageUrl('https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1'), null);
  });
});

describe('Law 6 & 7: Phone-Only Facebook Recovery, Meta OG/Domain Tags & Ops Runbook', () => {
  test('callback.js handles phone-only Facebook accounts inline and forwards name fields to CAPI', () => {
    const cb = readFileSync('pages/auth/callback.js', 'utf8');
    assert.match(cb, /data-testid="oauth-no-email-recovery"/);
    assert.match(cb, /supabase\.auth\.updateUser\(\s*\{\s*email:\s*clean\s*\},\s*\{\s*emailRedirectTo:/);
    assert.match(cb, /supabase\.auth\.signOut\(\{\s*scope:\s*'local'\s*\}\)/);
    assert.match(cb, /fullName:\s*oauthFullName/);
  });

  test('Meta Sharing Debugger tags, verified domain meta tag, non-truncated OG description, and ops runbook are locked in', () => {
    const app = readFileSync('pages/_app.js', 'utf8');
    const home = readFileSync('pages/index.js', 'utf8');
    const seoHead = readFileSync('src/components/seo/SEOHead.js', 'utf8');
    const login = readFileSync('pages/auth/login.js', 'utf8');
    const runbook = readFileSync('docs/ops/meta-facebook-login-and-pixel.md', 'utf8');

    assert.match(app, /property="fb:app_id"\s+content="838993589254717"/);
    assert.match(app, /name="facebook-domain-verification"\s+content="4biffukm6rd9wm7ogpjnepwrimua7c"/);
    assert.match(app, /property="og:image:alt"/);
    assert.match(seoHead, /property="og:image:alt"/);

    // Homepage ogDescription must stay <= 155 chars so Meta Sharing Debugger never truncates mid-word,
    // while keeping canonical AEO description intact for the-entity-graph-is-connected.law.test.mjs.
    assert.match(seoHead, /property="og:description"\s+content=\{props\.ogDescription\}/);
    const ogDescMatch = home.match(/ogDescription="([^"]+)"/);
    assert.ok(ogDescMatch, 'pages/index.js must pass an ogDescription prop to SEOHead');
    assert.ok(ogDescMatch[1].length <= 155, `Homepage OG description must be <= 155 chars, got ${ogDescMatch[1].length}`);

    // Login invalid credentials message reminds OAuth users about Google/Facebook
    assert.match(login, /Magic Link, Google, Or Facebook/i);

    // Ops runbook locks in critical Meta invariants & Dec 2027 renewal
    assert.match(runbook, /838993589254717/);
    assert.match(runbook, /1146750628163022/);
    assert.match(runbook, /Require app secret` OFF/);
    assert.match(runbook, /December 2027/);

    // Activation CAPI wired into phone verification
    const verifyPhone = readFileSync('pages/hub/verify-phone.js', 'utf8');
    assert.match(verifyPhone, /reportMetaActivation\([\s\S]*eventName:\s*'PhoneVerified'/);
  });
});

describe('Law 8: Meta IAB External Browser Breakout (Android Chrome intent + iOS) & Meta Lead Alert Dedup', () => {
  test('detectInAppBrowser identifies Android vs iOS inside Meta in-app browsers', () => {
    const androidFb = detectInAppBrowser(
      'Mozilla/5.0 (Linux; Android 14; SM-S928U) AppleWebKit/537.36 [FBAN/FB4A;FBAV/472.0.0.0;]'
    );
    assert.equal(androidFb.isMetaIAB, true);
    assert.equal(androidFb.isFacebookIAB, true);
    assert.equal(androidFb.isAndroid, true);
    assert.equal(androidFb.isIOS, false);

    const iosIg = detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 345.0.0.0'
    );
    assert.equal(iosIg.isMetaIAB, true);
    assert.equal(iosIg.isInstagramIAB, true);
    assert.equal(iosIg.isIOS, true);
    assert.equal(iosIg.isAndroid, false);

    const empty = detectInAppBrowser('');
    assert.equal(empty.isAndroid, false);
    assert.equal(empty.isIOS, false);
  });

  test('buildEscapeSignupUrl preserves invite, offer, fbclid, and utm params while stripping PII', () => {
    const escaped = buildEscapeSignupUrl(
      'https://smarter.poker/auth/signup?invite=ZG9YGMZ&offer=chips25&fbclid=fb123&utm_source=facebook&email=leak@gmail.com&phone=5551234567&fullName=Jane',
      { inviteCode: 'ZG9YGMZ' }
    );
    assert.equal(escaped, 'https://smarter.poker/i/ZG9YGMZ?offer=chips25&fbclid=fb123&utm_source=facebook');
    assert.ok(!escaped.includes('leak@gmail.com'));
    assert.ok(!escaped.includes('5551234567'));

    const withFallbackOffer = buildEscapeSignupUrl('https://smarter.poker/auth/signup', {
      inviteCode: 'ZG9YGMZ',
      offer: 'ticket35',
    });
    assert.equal(withFallbackOffer, 'https://smarter.poker/i/ZG9YGMZ?offer=ticket35');
  });

  test('buildAndroidChromeIntentUrl generates a valid Chrome intent:// URI and fails closed on unsafe schemes', () => {
    const intent = buildAndroidChromeIntentUrl('https://smarter.poker/i/ZG9YGMZ?offer=chips25&utm_source=facebook');
    assert.ok(intent.startsWith('intent://smarter.poker/i/ZG9YGMZ?offer=chips25&utm_source=facebook#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='));
    assert.ok(intent.endsWith(';end'));

    assert.equal(buildAndroidChromeIntentUrl('javascript:alert(1)'), '');
    assert.equal(buildAndroidChromeIntentUrl('http://smarter.poker/i/ZG9YGMZ'), '');
    assert.equal(buildAndroidChromeIntentUrl('not-a-url'), '');
  });

  test('/auth/signup and /auth/login both wire Android Chrome intent breakout and iOS Open In External Browser prompts', () => {
    const signup = readFileSync('pages/auth/signup.js', 'utf8');
    const login = readFileSync('pages/auth/login.js', 'utf8');

    assert.match(signup, /buildAndroidChromeIntentUrl/);
    assert.match(signup, /data-testid="signup-iab-escape-banner"/);
    assert.match(signup, /data-testid="signup-iab-open-chrome-btn"/);
    assert.match(signup, /Open In External Browser/);
    assert.match(signup, /execCommand\('copy'\)/);

    assert.match(login, /buildEscapeSignupUrl/);
    assert.match(login, /buildAndroidChromeIntentUrl/);
    assert.match(login, /data-testid="login-iab-escape-banner"/);
    assert.match(login, /data-testid="login-iab-open-chrome-btn"/);
    assert.match(login, /Open In External Browser/);
  });

  test('ownerNewUserAlert suppresses false New Independent User alerts for matched Meta Lead Ad players', async () => {
    let notified = false;
    const mockSupabase = {
      from(table) {
        return {
          select() { return this; },
          eq() { return this; },
          limit() {
            if (table === 'meta_lead_ads_intake') {
              return Promise.resolve({ data: [{ leadgen_id: '1974319780644629' }], error: null });
            }
            return Promise.resolve({ data: [], error: null });
          },
          maybeSingle() {
            return Promise.resolve({ data: null, error: null });
          },
        };
      },
      auth: { admin: { updateUserById: async () => ({ error: null }) } },
    };

    const res = await notifyOwnerOfIndependentSignup(
      mockSupabase,
      {
        id: 'user-meta-lead-1',
        email: 'leadplayer@gmail.com',
        app_metadata: { provider: 'google' },
        user_metadata: { full_name: 'Meta Lead Player' },
      },
      {
        profile: { username: 'suavejio' },
        notifyFn: async () => { notified = true; return { ok: true }; },
        sendEmail: async () => { notified = true; return { ok: true }; },
      }
    );

    assert.equal(res.alerted, false);
    assert.equal(notified, false);
  });
});
