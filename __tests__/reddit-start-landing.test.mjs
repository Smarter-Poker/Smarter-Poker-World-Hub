import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFirstTouch } from '../src/lib/acquisition/firstTouch.mjs';
import { US_COUNTRY } from '../src/lib/countries.js';
import { validatePasswordLocal } from '../src/lib/passwordStrength.js';
import { defaultSignupNext } from '../src/lib/signupExperience.mjs';
import {
  START_US_COUNTRY,
  birthdateError,
  cleanAlias,
  emailSignupMetadata,
  followupMetadata,
  oauthAuthorizeUrl,
} from '../src/lib/redditStart/account.mjs';
import { chromeIntentUrl, detectInAppBrowser, uaFamily } from '../src/lib/redditStart/inAppBrowser.mjs';
import { START_QUIZ } from '../src/lib/redditStart/quiz.mjs';
import {
  BONUS_HEADLINE,
  renderStartLandingDocument,
  renderStartSignupDocument,
} from '../src/lib/redditStart/document.mjs';
import {
  isStartDocumentPath,
  isStartLandingPath,
  isStartSignupPath,
} from '../src/lib/redditStart/paths.mjs';
import {
  DEVICE_GRANT_LIMIT_24H,
  IP_GRANT_LIMIT_24H,
  REDDIT_START_CHIPS,
  REDDIT_START_DIAMONDS,
  REDDIT_START_VIP_DAYS,
  evaluateBonusPrechecks,
  grantRedditStartWelcomeBonus,
  isRedditStartBonusEligible,
  normalizeLandingPath,
} from '../src/lib/redditStart/welcomeBonus.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const ANDROID_REDDIT = 'Mozilla/5.0 (Linux; Android 17; SM-S938U Build/CP2A.260605.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36 Reddit/Version 2026.48.1/Build 2648030/Android 17';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_REDDIT = `${IPHONE_SAFARI} Reddit/Version 2026.48.1`;

function landingDoc(opts) {
  return renderStartLandingDocument({
    inApp: false,
    android: false,
    intentUrl: '',
    pageUrl: 'https://smarter.poker/start?utm_source=reddit',
    signupHref: '/start/signup?utm_source=reddit',
    supabaseUrl: 'https://example.supabase.co',
    supabaseKey: 'sb_publishable_test',
    redditPixelId: '',
    metaPixelId: '',
    ...opts,
  });
}

function signupDoc(opts) {
  return renderStartSignupDocument({
    inApp: false,
    android: false,
    intentUrl: '',
    pageUrl: 'https://smarter.poker/start/signup?utm_source=reddit',
    supabaseUrl: 'https://example.supabase.co',
    supabaseKey: 'sb_publishable_test',
    redditPixelId: '',
    metaPixelId: '',
    ...opts,
  });
}

/** Verify every visible English word in rendered HTML starts with a capital letter. */
function assertTitleCaseText(text, context) {
  const words = text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/Smarter\.Poker/g, 'Smarter Poker')
    .replace(/&amp;|&lt;|&gt;|&quot;/g, ' ')
    .split(/[\s/]+/)
    .filter(Boolean);
  for (const raw of words) {
    const clean = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (!clean || !/^[A-Za-z]/.test(clean)) continue;
    assert.match(clean, /^[A-Z]/, `Expected Title Case word "${raw}" in ${context}: "${text}"`);
  }
}

function extractVisibleText(html) {
  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, 'Expected <main> block');
  return mainMatch[1]
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

test('edge path matchers cover /start and /start/signup only', () => {
  assert.equal(isStartLandingPath('/start'), true);
  assert.equal(isStartLandingPath('/start/'), true);
  assert.equal(isStartLandingPath('/start/signup'), false);
  assert.equal(isStartSignupPath('/start/signup'), true);
  assert.equal(isStartSignupPath('/start/signup/'), true);
  assert.equal(isStartSignupPath('/start'), false);
  assert.equal(isStartDocumentPath('/start'), true);
  assert.equal(isStartDocumentPath('/start/signup'), true);
  assert.equal(isStartDocumentPath('/'), false);
  assert.equal(isStartDocumentPath('/auth/signup'), false);
  assert.equal(isStartDocumentPath('/i/ZG9YGMZ'), false);
});

test('the ad query stores reddit first touch on /start', () => {
  const rec = parseFirstTouch(
    '?utm_source=reddit&utm_medium=paid&utm_campaign=chips_traffic&utm_content=bubble_v4&rdt_cid=AbC123',
    '/start',
  );
  assert.equal(rec.utm_source, 'reddit');
  assert.equal(rec.utm_medium, 'paid');
  assert.equal(rec.utm_campaign, 'chips_traffic');
  assert.equal(rec.utm_content, 'bubble_v4');
  assert.equal(rec.rdt_cid, 'AbC123');
  assert.equal(rec.landing_path, '/start');
  assert.equal(defaultSignupNext({ firstTouch: { acquisition_utm_medium: 'paid' } }), '/hub/training');
});

test('in-app browsers and the Chrome intent keep the query', () => {
  assert.equal(detectInAppBrowser(ANDROID_REDDIT).inApp, true);
  assert.equal(detectInAppBrowser(ANDROID_REDDIT).kind, 'reddit');
  assert.equal(detectInAppBrowser(IPHONE_REDDIT).kind, 'reddit');
  assert.equal(detectInAppBrowser(IPHONE_SAFARI).inApp, false);
  assert.equal(detectInAppBrowser('FBAN').inApp, true);
  assert.equal(detectInAppBrowser('Instagram 1').kind, 'instagram');
  assert.equal(detectInAppBrowser('musical_ly').kind, 'tiktok');
  assert.equal(uaFamily(ANDROID_REDDIT), 'android');
  assert.equal(uaFamily(IPHONE_SAFARI), 'ios');
  const intent = chromeIntentUrl('https://smarter.poker/start/signup?utm_source=reddit&rdt_cid=AbC123');
  assert.match(intent, /^intent:\/\/smarter\.poker\/start\/signup\?utm_source=reddit&rdt_cid=AbC123#Intent;/);
  assert.match(intent, /scheme=https/);
  assert.match(intent, /package=com\.android\.chrome/);
  assert.match(intent, /S\.browser_fallback_url=/);
});

test('signup metadata matches the normal account shape and skips phone verification', () => {
  assert.equal(START_US_COUNTRY, US_COUNTRY);
  assert.equal(birthdateError('2000', '01', '02', new Date('2026-12-06T12:00:00Z')), '');
  assert.match(birthdateError('2010', '01', '02', new Date('2026-12-06T12:00:00Z')), /18 Or Older/);
  assert.match(birthdateError('2000', '02', '31', new Date('2026-12-06T12:00:00Z')), /Valid Birthday/);
  assert.equal(cleanAlias('A B!'), 'AB');
  const touch = {
    acquisition_utm_source: 'reddit',
    acquisition_utm_medium: 'paid',
    acquisition_utm_campaign: 'chips_traffic',
    acquisition_utm_content: 'bubble_v4',
    acquisition_rdt_cid: 'AbC123',
    acquisition_landing_path: '/start',
  };
  const meta = emailSignupMetadata({
    alias: 'BubbleAce',
    email: 'qa@smarter-poker-qa.invalid',
    touch,
    welcome: { growth_reddit_welcome: '1' },
    nowIso: '2026-12-06T18:00:00.000Z',
  });
  assert.equal(meta.poker_alias, 'BubbleAce');
  assert.equal(meta.signup_exact_alias, true);
  const protectedAlias = emailSignupMetadata({ alias: 'MyHandle', touch: { poker_alias: 'OtherHandle', signup_exact_alias: false } });
  assert.equal(protectedAlias.poker_alias, 'MyHandle');
  assert.equal(protectedAlias.signup_exact_alias, true);
  assert.equal(meta.phone, null);
  assert.equal(meta.phone_verified, false);
  assert.equal(meta.phone_prompt_dismissed_at, '2026-12-06T18:00:00.000Z');
  assert.equal(meta.age_confirmed_18_plus, true);
  assert.equal(meta.acquisition_landing_path, '/start');
  assert.equal(meta.acquisition_rdt_cid, 'AbC123');
  assert.equal(meta.sp_test_account, true);
  assert.equal(emailSignupMetadata({ alias: 'Ace', email: 'a@b.co' }).sp_test_account, undefined);
  const profile = followupMetadata({
    firstName: 'Ada',
    lastName: 'Lovelace',
    city: 'Austin',
    outsideUs: false,
    state: 'TX',
    year: '1990',
    month: '4',
    day: '9',
  });
  assert.equal(profile.full_name, 'Ada Lovelace');
  assert.equal(profile.birthday, '1990-04-09');
  assert.equal(profile.birth_year, 1990);
  const oauth = oauthAuthorizeUrl({
    supabaseUrl: 'https://example.supabase.co',
    provider: 'google',
    redirectTo: 'https://smarter.poker/auth/callback?attr=ab',
  });
  assert.match(oauth, /\/auth\/v1\/authorize\?/);
  assert.match(oauth, /provider=google/);
  assert.equal(validatePasswordLocal('Quiz-Bubble-Start-2026!').ok, true);
});

test('the first quiz hand is the ad spot, Title Case, and two more hands are optional', () => {
  assert.equal(START_QUIZ.length, 3);
  assert.equal(START_QUIZ[0].prompt, 'You Are Short On Chips Near The Bubble. What Matters Most In This Spot?');
  assert.equal(START_QUIZ[0].options[0], 'The Survival Value Of Every Chip.');
  assert.equal(START_QUIZ[0].answerIndex, 0);
  for (const hand of START_QUIZ) {
    assertTitleCaseText(hand.kicker, `${hand.id}.kicker`);
    assertTitleCaseText(hand.prompt, `${hand.id}.prompt`);
    assertTitleCaseText(hand.explanation, `${hand.id}.explanation`);
    for (const opt of hand.options) assertTitleCaseText(opt, `${hand.id}.option`);
  }
  const joined = JSON.stringify(START_QUIZ);
  assert.equal(joined.includes('\u2014'), false);
  assert.equal(/\b(jackpot|gambl|casino|win money|bet now|play chips|no real money|no cash value)\b/i.test(joined), false);
});

test('/start landing HTML is noindex, Title Case, quiz first then CTA to /start/signup', () => {
  const html = landingDoc({ inApp: true, android: true });
  assert.match(html, /noindex, nofollow/);
  assert.match(html, /Study Bubble Decisions/);
  assert.match(html, /No Buy-In Necessary/);
  assert.match(html, new RegExp(BONUS_HEADLINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(html, /href="\/start\/signup\?utm_source=reddit"/);
  assert.match(html, /src="\/images\/bridge\/glass-bridge-scene-620\.webp" width="620" height="570"/);
  assert.match(html, /id="prompt-bubble-survival"[^>]*>You Are Short On Chips Near The Bubble/);
  assert.match(html, /electric-blue-cta-skin\.webp/);
  assert.ok(html.indexOf('id="quiz"') < html.indexOf('id="start-cta"'), 'Quiz hand must appear before bottom CTA');
  assert.equal(html.includes('id="account-form"'), false, '/start landing must not embed the signup form');
  assert.equal(html.includes('\u2014'), false);
  assert.equal(/\b(jackpot|gambl|casino|win money|bet now|play chips|no real money|no cash value|1 chip = \$1)\b/i.test(html), false);
  assertTitleCaseText(extractVisibleText(html), '/start landing');
});

test('/start/signup HTML has exactly 3 fields, no 18+ checkbox, Title Case, and Email before Google', () => {
  const browser = signupDoc({ inApp: false, android: false });
  const inAppAndroid = signupDoc({
    inApp: true,
    android: true,
    intentUrl: chromeIntentUrl('https://smarter.poker/start/signup?utm_source=reddit&rdt_cid=AbC'),
  });
  const inAppIos = signupDoc({
    inApp: true,
    android: false,
    pageUrl: 'https://smarter.poker/start/signup?utm_source=reddit&rdt_cid=AbC',
  });

  for (const html of [browser, inAppAndroid, inAppIos]) {
    assert.match(html, /noindex, nofollow/);
    assert.match(html, new RegExp(BONUS_HEADLINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(html, /id="create-account"/);
    assert.match(html, /for="start-email"/);
    assert.match(html, /for="start-password"/);
    assert.match(html, /for="start-alias"/);
    for (const [provider, asset] of [['google', 'google-g'], ['facebook', 'facebook-f']]) {
      const button = html.match(new RegExp(`data-provider="${provider}"[^>]*>([\\s\\S]+?)</button>`));
      assert.ok(button?.[1].includes(`/images/bridge/${asset}.svg`), provider);
    }
    assert.equal(html.includes('type="checkbox"'), false, 'No 18+ checkbox on /start/signup');
    assert.match(
      html,
      /By Creating An Account You Confirm You're 18\+ And Agree To The <a href="\/terms"[^>]*>Terms<\/a> And <a href="\/privacy"[^>]*>Privacy Policy<\/a>/,
    );
    assert.ok(html.indexOf('id="create-account"') < html.indexOf('By Creating An Account'), 'Legal line goes under Create Account button');
    assert.ok(html.indexOf('id="start-email"') < html.indexOf('Sign Up With Google'), 'Email form must come before Google');
    assert.match(html, /href="\/auth\/login"/);
    assert.match(html, /min-height: 44px/);
    assert.equal(html.includes('\u2014'), false);
    assert.equal(/\b(jackpot|gambl|casino|win money|bet now|play chips|no real money|no cash value|1 chip = \$1)\b/i.test(html), false);
    assertTitleCaseText(extractVisibleText(html), '/start/signup');
    const form = html.match(/<form id="account-form"[\s\S]*?<\/form>/);
    assert.ok(form);
    assert.equal((form[0].match(/<input\b/g) || []).length, 3, 'The Email, Password And Poker Alias Form Has Exactly Three Fields');
  }

  assert.match(inAppAndroid, /intent:\/\/smarter\.poker\/start\/signup/);
  assert.match(inAppIos, /id="copy-link-btn"/);
  assert.equal(browser.includes('intent://'), false);
  assert.equal(browser.includes('id="copy-link-btn"'), false);

});

test('Reddit welcome bonus eligibility and abuse prechecks enforce strict rules', () => {
  assert.equal(normalizeLandingPath('/start/'), '/start');
  assert.equal(normalizeLandingPath('/start?utm_source=reddit'), '/start');
  assert.equal(
    isRedditStartBonusEligible({
      firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/start' },
    }),
    true,
  );
  // Normal /auth/signup and /i/ invite paths are ineligible
  assert.equal(
    isRedditStartBonusEligible({
      firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/auth/signup' },
    }),
    false,
  );
  assert.equal(
    isRedditStartBonusEligible({
      firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/i/ZG9YGMZ' },
    }),
    false,
  );
  assert.equal(
    isRedditStartBonusEligible({
      firstTouch: { acquisition_utm_source: 'google', acquisition_landing_path: '/start' },
    }),
    false,
  );

  // Disposable email blocked from bonus only
  assert.equal(
    evaluateBonusPrechecks({ email: 'throwaway@mailinator.com', eligible: true }).status,
    'withheld_disposable',
  );
  // Device & IP rate limits
  assert.equal(
    evaluateBonusPrechecks({ email: 'ok@example.com', eligible: true, recentDeviceGrants: DEVICE_GRANT_LIMIT_24H }).status,
    'withheld_rate_limit_device',
  );
  assert.equal(
    evaluateBonusPrechecks({ email: 'ok@example.com', eligible: true, recentIpGrants: IP_GRANT_LIMIT_24H }).status,
    'withheld_rate_limit_ip',
  );
  assert.equal(
    evaluateBonusPrechecks({ email: 'ok@example.com', eligible: true, recentIpGrants: 0, recentDeviceGrants: 0 }).allow,
    true,
  );
});

test('grantRedditStartWelcomeBonus calls canonical Mint and Promo Disburse, grants no VIP, and blocks duplicate normalized emails', async () => {
  const grants = [];
  const rpcCalls = [];
  const profileUpdates = [];

  const mockAdmin = {
    from(table) {
      if (table === 'reddit_welcome_grants') {
        return {
          select(_cols, opts) {
            const filters = {};
            const q = {
              eq(k, v) { filters[k] = v; return q; },
              in(k, v) { filters[`in:${k}`] = v; return q; },
              gte(k, v) { filters[`gte:${k}`] = v; return q; },
              async maybeSingle() {
                const hit = grants.find((r) => r.user_id === filters.user_id) || null;
                return { data: hit, error: null };
              },
              then(resolve) {
                if (opts?.head) {
                  const matches = grants.filter((r) => {
                    for (const [k, v] of Object.entries(filters)) {
                      if (k.startsWith('in:')) {
                        if (!v.includes(r[k.slice(3)])) return false;
                      } else if (k.startsWith('gte:')) {
                        continue;
                      } else if (r[k] !== v) return false;
                    }
                    return true;
                  });
                  resolve({ count: matches.length, error: null });
                } else {
                  resolve({ data: grants, error: null });
                }
              },
            };
            return q;
          },
          async insert(row) {
            if (grants.some((r) => r.user_id === row.user_id)) {
              return { error: { code: '23505', message: 'duplicate user_id' } };
            }
            if (
              ['pending', 'granted'].includes(row.status)
              && grants.some((r) => ['pending', 'granted'].includes(r.status) && r.normalized_email_hash === row.normalized_email_hash)
            ) {
              return { error: { code: '23505', message: 'duplicate normalized_email_hash' } };
            }
            grants.push({ ...row, created_at: new Date().toISOString() });
            return { error: null };
          },
          update(patch) {
            return {
              async eq(k, v) {
                const row = grants.find((r) => r[k] === v);
                if (row) Object.assign(row, patch);
                return { error: null };
              },
            };
          },
        };
      }
      if (table === 'club_members') {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: null, error: null }; },
        };
      }
      if (table === 'profiles') {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: { is_vip: false, vip_tier: null, vip_expires_at: null }, error: null }; },
          update(patch) {
            profileUpdates.push(patch);
            return {
              eq() {
                return {
                  async select() { return { data: [{ id: 'u1' }], error: null }; },
                };
              },
            };
          },
        };
      }
      if (table === 'diamond_transactions') {
        return { async insert() { return { error: null }; } };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    async rpc(name, params) {
      rpcCalls.push({ name, params });
      if (name === 'fn_promo_disburse') return { data: { success: true, transaction_id: 'tx-1', club_id: params.p_club_id }, error: null };
      if (name === 'fn_ca_mint') return { data: { ok: true, balance_after: 500 }, error: null };
      return { data: null, error: null };
    },
  };

  const userRpcCalls = [];
  const userFactory = () => ({
    async rpc(name, params) {
      userRpcCalls.push({ name, params });
      return { data: { success: true }, error: null };
    },
  });

  const first = await grantRedditStartWelcomeBonus(mockAdmin, {
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'A.Player+first@gmail.com',
    accessToken: 'tok-1',
    firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/start', acquisition_rdt_cid: 'cid1' },
    clientIp: '203.0.113.10',
    deviceFingerprint: 'fp-1',
    userSupabaseFactory: userFactory,
  });

  assert.equal(first.granted, true);
  assert.equal(first.vipDays, REDDIT_START_VIP_DAYS);
  assert.equal(first.diamonds, REDDIT_START_DIAMONDS);
  assert.equal(first.chips, REDDIT_START_CHIPS);
  assert.equal(userRpcCalls[0].name, 'fn_join_club_atomic');
  assert.equal(rpcCalls[0].name, 'fn_promo_disburse');
  assert.equal(rpcCalls[0].params.p_amount, 25);
  assert.equal(rpcCalls[1].name, 'fn_ca_mint');
  assert.equal(rpcCalls[1].params.p_amount, 500);
  assert.equal(rpcCalls[1].params.p_op_id, 'signup:11111111-1111-4111-8111-111111111111');
  // The bonus grants no VIP since 2026-12-17 (Dan: "$1 VIP ONLY COVERS
  // EVERYTHING"): no profile write at all, and the result reports 0 days.
  assert.equal(REDDIT_START_VIP_DAYS, 0);
  assert.equal(first.vipExpiresAt, null);
  assert.deepEqual(profileUpdates, []);

  // Same user again -> idempotent replay, no second RPC
  const replay = await grantRedditStartWelcomeBonus(mockAdmin, {
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'A.Player+first@gmail.com',
    accessToken: 'tok-1',
    firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/start' },
  });
  assert.equal(replay.granted, true);
  assert.equal(replay.alreadyGranted, true);
  assert.equal(rpcCalls.length, 2);

  // Second account with same normalized Gmail (dots + +tag stripped) -> blocked!
  const dupEmail = await grantRedditStartWelcomeBonus(mockAdmin, {
    userId: '22222222-2222-4222-8222-222222222222',
    email: 'aplayer+second@googlemail.com',
    accessToken: 'tok-2',
    firstTouch: { acquisition_utm_source: 'reddit', acquisition_landing_path: '/start' },
    clientIp: '203.0.113.20',
    deviceFingerprint: 'fp-2',
    userSupabaseFactory: userFactory,
  });
  assert.equal(dupEmail.granted, false);
  assert.equal(dupEmail.status, 'withheld_duplicate_email');
  assert.equal(rpcCalls.length, 2);
});

test('browser copies match the source modules and boot reports the funnel', () => {
  const pairs = [
    ['../src/lib/acquisition/firstTouch.mjs', '../public/start/lib/firstTouch.mjs'],
    ['../src/lib/passwordStrength.js', '../public/start/lib/passwordStrength.js'],
    ['../src/lib/signupExperience.mjs', '../public/start/lib/signupExperience.mjs'],
    ['../src/lib/growth/redditWelcome.mjs', '../public/start/lib/redditWelcome.mjs'],
    ['../src/lib/signupOutcome.mjs', '../public/start/lib/signupOutcome.mjs'],
    ['../src/lib/redditStart/inAppBrowser.mjs', '../public/start/lib/inAppBrowser.mjs'],
    ['../src/lib/redditStart/account.mjs', '../public/start/lib/account.mjs'],
    ['../src/lib/firstSignInOpening.mjs', '../public/start/lib/firstSignInOpening.mjs'],
  ];
  for (const [left, right] of pairs) {
    const a = createHash('sha256').update(read(left)).digest('hex');
    const b = createHash('sha256').update(read(right)).digest('hex');
    assert.equal(a, b, right);
  }
  const boot = read('../public/start/boot.mjs');
  for (const needle of [
    'recordFirstTouch',
    'beginOAuthAttribution',
    'withAttributionNonce',
    '/api/profile/signup-alias',
    '/api/reddit/start-signup',
    '/api/reddit/claim-welcome-bonus',
    '/api/reddit/sign-up',
    'conversionId',
    'clickId',
    'ViewContent',
    'PageVisit',
    'CompleteRegistration',
    'reddit_start_events',
    'signup_started',
    'signup_completed',
  ]) {
    assert.match(boot, new RegExp(needle));
  }
  assert.match(read('../src/lib/redditStart/account.mjs'), /sp_test_account/);
  assert.equal(boot.includes('\u2014'), false);
  const callback = readFileSync(`${root}/pages/auth/callback.js`, 'utf8');
  assert.match(callback, /reportSignupConversion/);
  const route = read('../pages/api/reddit/sign-up.js');
  assert.match(route, /clientIp: headerIp\(req\)/);
  assert.match(route, /userAgent: req\.headers\['user-agent'\]/);
  assert.ok(route.indexOf('describeSignUpProbe') < route.indexOf('sendRedditSignUp({'));
  const startSignupRoute = read('../pages/api/reddit/start-signup.js');
  assert.match(startSignupRoute, /email_confirm: true/);
  assert.match(startSignupRoute, /grantRedditStartWelcomeBonus/);
  const middleware = readFileSync(`${root}/middleware.ts`, 'utf8');
  assert.match(middleware, /startResponse\(request\)/);
  assert.match(middleware, /'\/start'/);
  assert.match(middleware, /'\/api\/reddit\/start-signup'/);
  const sitemap = readFileSync(`${root}/src/lib/seo/sitemapBuilders.mjs`, 'utf8');
  assert.equal(sitemap.includes("'/start'"), false);
  assert.equal(sitemap.includes("'/start/signup'"), false);
});
