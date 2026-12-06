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
import { renderStartDocument } from '../src/lib/redditStart/document.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const ANDROID_REDDIT = 'Mozilla/5.0 (Linux; Android 17; SM-S938U Build/CP2A.260605.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Mobile Safari/537.36 Reddit/Version 2026.48.1/Build 2648030/Android 17';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_REDDIT = `${IPHONE_SAFARI} Reddit/Version 2026.48.1`;

function doc(opts) {
  return renderStartDocument({
    inApp: false,
    android: false,
    intentUrl: '',
    pageUrl: 'https://smarter.poker/start?utm_source=reddit',
    supabaseUrl: 'https://example.supabase.co',
    supabaseKey: 'sb_publishable_test',
    redditPixelId: '',
    metaPixelId: '',
    ...opts,
  });
}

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
  const intent = chromeIntentUrl('https://smarter.poker/start?utm_source=reddit&rdt_cid=AbC123');
  assert.match(intent, /^intent:\/\/smarter\.poker\/start\?utm_source=reddit&rdt_cid=AbC123#Intent;/);
  assert.match(intent, /scheme=https/);
  assert.match(intent, /package=com\.android\.chrome/);
  assert.match(intent, /S\.browser_fallback_url=/);
});

test('signup metadata matches the normal account shape', () => {
  assert.equal(START_US_COUNTRY, US_COUNTRY);
  assert.equal(birthdateError('2000', '01', '02', new Date('2026-12-06T12:00:00Z')), '');
  assert.match(birthdateError('2010', '01', '02', new Date('2026-12-06T12:00:00Z')), /18 or older/);
  assert.match(birthdateError('2008', '12', '31', new Date('2026-12-06T12:00:00Z')), /18 or older/);
  assert.match(birthdateError('2000', '02', '31', new Date('2026-12-06T12:00:00Z')), /valid birthday/);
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
  });
  assert.equal(meta.poker_alias, 'BubbleAce');
  assert.equal(meta.phone, null);
  assert.equal(meta.phone_verified, false);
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
  assert.equal(profile.state, 'TX');
  assert.equal(profile.country, 'United States');
  const abroad = followupMetadata({
    firstName: 'Ada',
    lastName: 'Lovelace',
    city: 'Paris',
    outsideUs: true,
    country: 'France',
    year: '1990',
    month: '04',
    day: '09',
  });
  assert.equal(abroad.state, null);
  assert.equal(abroad.country, 'France');
  const oauth = oauthAuthorizeUrl({
    supabaseUrl: 'https://example.supabase.co',
    provider: 'google',
    redirectTo: 'https://smarter.poker/auth/callback?attr=ab',
  });
  assert.match(oauth, /\/auth\/v1\/authorize\?/);
  assert.match(oauth, /provider=google/);
  assert.match(oauth, /prompt=select_account/);
  assert.match(oauth, /redirect_to=/);
  const local = validatePasswordLocal('Quiz-Bubble-Start-2026!');
  assert.equal(local.ok, true);
});

test('the first quiz hand is the ad spot and two more hands are optional', () => {
  assert.equal(START_QUIZ.length, 3);
  assert.equal(START_QUIZ[0].prompt, 'You are short on chips near the bubble. What matters most in this spot?');
  assert.equal(START_QUIZ[0].options[0], 'The survival value of every chip.');
  assert.equal(START_QUIZ[0].answerIndex, 0);
  const joined = JSON.stringify(START_QUIZ);
  assert.equal(joined.includes('\u2014'), false);
  assert.equal(/\b(jackpot|gambl|casino|win money|bet now)\b/i.test(joined), false);
});

test('server HTML is noindex, labeled, and keeps Create account with the short form', () => {
  const browser = doc({ inApp: false, android: false });
  const inApp = doc({
    inApp: true,
    android: true,
    intentUrl: chromeIntentUrl('https://smarter.poker/start?utm_source=reddit&rdt_cid=AbC'),
  });
  for (const html of [browser, inApp]) {
    assert.match(html, /noindex, nofollow/);
    assert.match(html, /Study bubble decisions/);
    assert.match(html, /No buy-in necessary/);
    assert.match(html, /Take the free quiz/);
    assert.match(html, /id="create-account"/);
    assert.match(html, /for="start-email"/);
    assert.match(html, /autocomplete="email"/);
    assert.match(html, /autocomplete="new-password"/);
    assert.match(html, /autocomplete="username"/);
    assert.match(html, /min-height: 44px/);
    assert.match(html, /bubble-quiz\.webp/);
    assert.match(html, /width="640" height="334"/);
    assert.equal(html.includes('\u2014'), false);
    assert.equal(/\b(jackpot|gambl|casino|win money|bet now|play chips|no real money|no cash value)\b/i.test(html), false);
    assert.equal(html.includes('#fbbf24') || html.includes('#a855f7'), false);
  }
  assert.ok(inApp.indexOf('id="start-email"') < inApp.indexOf('Sign up with Google'));
  assert.ok(browser.indexOf('Sign up with Google') < browser.indexOf('id="start-email"'));
  assert.match(inApp, /intent:\/\/smarter\.poker\/start/);
  assert.match(browser, /href="\/auth\/login"/);
  assert.equal(browser.includes('intent://'), false);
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
    'check_username_available',
    '/api/reddit/sign-up',
    'conversionId',
    'clickId',
    'ViewContent',
    'PageVisit',
    'CompleteRegistration',
    'reddit_start_events',
    'signup_started',
    'signup_completed',
    'emailSignupMetadata',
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
  const middleware = readFileSync(`${root}/middleware.ts`, 'utf8');
  assert.match(middleware, /startResponse\(request\)/);
  assert.match(middleware, /'\/start'/);
  const sitemap = readFileSync(`${root}/src/lib/seo/sitemapBuilders.mjs`, 'utf8');
  assert.equal(sitemap.includes("'/start'"), false);
});
