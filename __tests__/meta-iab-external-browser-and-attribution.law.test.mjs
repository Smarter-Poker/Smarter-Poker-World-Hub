import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectInAppBrowser } from '../src/lib/auth/inAppBrowser.mjs';
import { buildEscapeSignupUrl, buildAndroidChromeIntentUrl } from '../src/lib/signupEscapeUrl.mjs';
import { notifyOwnerOfIndependentSignup } from '../src/lib/acquisition/ownerNewUserAlert.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Law 1: detectInAppBrowser accurately identifies Android vs iOS inside Meta in-app browsers', () => {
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

test('Law 2: buildEscapeSignupUrl preserves invite, offer, fbclid, and utm params while stripping PII', () => {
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

test('Law 3: buildAndroidChromeIntentUrl generates a valid Chrome intent:// URI and fails closed on unsafe schemes', () => {
  const intent = buildAndroidChromeIntentUrl('https://smarter.poker/i/ZG9YGMZ?offer=chips25&utm_source=facebook');
  assert.ok(intent.startsWith('intent://smarter.poker/i/ZG9YGMZ?offer=chips25&utm_source=facebook#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='));
  assert.ok(intent.endsWith(';end'));

  assert.equal(buildAndroidChromeIntentUrl('javascript:alert(1)'), '');
  assert.equal(buildAndroidChromeIntentUrl('http://smarter.poker/i/ZG9YGMZ'), '');
  assert.equal(buildAndroidChromeIntentUrl('not-a-url'), '');
});

test('Law 4: /auth/signup and /auth/login both wire Android Chrome intent breakout and iOS Open In External Browser prompts', () => {
  const signup = read('pages/auth/signup.js');
  const login = read('pages/auth/login.js');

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

test('Law 5: ownerNewUserAlert suppresses false New Independent User alerts for matched Meta Lead Ad players', async () => {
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
