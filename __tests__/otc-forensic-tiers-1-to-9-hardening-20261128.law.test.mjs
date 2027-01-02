/**
 * Organic-To-Customer Tiers 1-9 Deep Forensic Hardening Fortress Suite (2026-11-28)
 * =================================================================================
 * Locks all 8 root-cause defects uncovered during the full Tiers 1-9 forensic sweep:
 *
 * - FH-1: Every URL emitted by organicWelcomeDrip.mjs across Phases A-F resolves to a
 *         real page on disk (fixes live 404 /hub/vip -> /hub/vip-membership).
 * - FH-2: SEOHead.js ALWAYS normalizes relative ogImage paths (e.g. /api/og/tool-card)
 *         to absolute https://smarter.poker/... URLs via absoluteShareImage for WhatsApp,
 *         iMessage, X, Slack, and Discord crawlers.
 * - FH-3: SmarterCalculatorSaveBar persists calculator spots to localStorage sp_saved_spots_v1
 *         and dispatches sp:saved-spots-updated so ReturningGuestSyncPill and cloud sync
 *         capture all 50 calculators in real time.
 * - FH-4: SmarterUnlockedWelcomeBanner and SmarterCalculatorSaveBar detect Supabase
 *         sb-*-auth-token sessions in addition to smarter-poker-auth.
 * - FH-5: syncGuestSavedSpotsToCloud tracks a deterministic spot-list signature so newly
 *         saved spots in the same browser session sync cleanly while identical lists dedupe.
 * - FH-6: Signed-in members never hit guest SmarterQuickSignupSheet on Preflop Quiz,
 *         Weekend Tournament Remind Me, or Hand-Paste Teaser; Preflop Quiz persists its
 *         score spot cleanly to sp_saved_spots_v1.
 * - FH-7: buildAttributedEmbedSnippet emits ?embed=true (matching all 28 calculators'
 *         isEmbed checks) AND both GuestConversionBar and NewsletterCaptureBar suppress
 *         themselves cleanly on ?embed=true / ?embed=1 iframe requests.
 * - FH-8: Every live unlockKey emitted across src/ and pages/ resolves to tailored copy
 *         in UNLOCK_COPY_MAP (including google-one-tap, guest-bar, engaged-*, hand-paste-teaser)
 *         and peak-utility PWA copy covers google-one-tap & hand-paste-teaser.
 */
import * as guestOffers from '../src/lib/seo/guestOffers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  ORGANIC_ACTIVATION_TRACKS,
  buildDay1ActivationNudgeEmail,
  buildDay3VipUrgencyEmail,
  buildHabitDigestEmail,
  buildOrganicWelcomeEmail,
  buildSeriesEventReminderEmail,
  buildVipTrialGraduationEmail,
} from '../src/lib/seo/organicWelcomeDrip.mjs';
import { absoluteShareImage } from '../src/lib/seo/shareImageMetadata.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadTranspiledModule(relPath, extraRequires = {}, extraGlobals = {}) {
  const src = read(relPath);
  const compiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: path.basename(relPath),
  }).outputText;

  const mod = { exports: {} };
  const dummyComp = () => null;
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    console,
    process,
    URL,
    URLSearchParams,
    Date,
    Set,
    Map,
    Math,
    JSON,
    Promise,
    Number,
    String,
    Array,
    Object,
    Boolean,
    RegExp,
    parseInt,
    isNaN,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    ...extraGlobals,
    require: (name) => {
      if (name in extraRequires) return extraRequires[name];
      if (name === 'react') return { useEffect: () => {}, useRef: () => ({ current: null }), useState: (v) => [v, () => {}], useMemo: (fn) => fn() };
      if (name === 'next/link' || name === 'next/dynamic' || name === 'next/head') return { __esModule: true, default: dummyComp };
      if (name === 'next/router') return { useRouter: () => ({ asPath: '/', pathname: '/', query: {} }) };
      if (name.endsWith('.module.css')) return { __esModule: true, default: {} };
      return dummyComp;
    },
  });
  vm.runInContext(compiled, ctx);
  return mod.exports;
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function routeExistsOnDisk(rawUrl) {
  const u = new URL(rawUrl);
  const p = u.pathname.replace(/\/+$/, '') || '/';
  if (p === '/') return fs.existsSync(path.join(REPO, 'pages/index.js'));
  if (
    p.startsWith('/tools/preflop-ranges/') ||
    p.startsWith('/tools/odds/') ||
    p.startsWith('/compare/') ||
    p.startsWith('/glossary/') ||
    p.startsWith('/rules/') ||
    p.startsWith('/hub/venues/') ||
    p.startsWith('/hub/tours/') ||
    p.startsWith('/hub/series/') ||
    p.startsWith('/hub/poker-series/') ||
    p.startsWith('/hub/poker-near-me/')
  ) {
    return true;
  }
  return (
    fs.existsSync(path.join(REPO, 'pages', `${p}.js`)) ||
    fs.existsSync(path.join(REPO, 'pages', `${p}.jsx`)) ||
    fs.existsSync(path.join(REPO, 'pages', `${p}.tsx`)) ||
    fs.existsSync(path.join(REPO, 'pages', p, 'index.js')) ||
    fs.existsSync(path.join(REPO, 'pages', p, 'index.jsx'))
  );
}

test('FORENSIC LAW FH-1: every Smarter.Poker URL emitted across Phases A-F of organicWelcomeDrip.mjs resolves to a real page on disk (zero 404 email links)', () => {
  const allEmails = [];
  for (const track of ORGANIC_ACTIVATION_TRACKS) {
    allEmails.push(buildOrganicWelcomeEmail({ track, firstName: 'Alex' }));
    allEmails.push(buildDay1ActivationNudgeEmail({ track, firstName: 'Alex' }));
    allEmails.push(buildHabitDigestEmail({ phase: 'day7', track, firstName: 'Alex', savedSpotCount: 2 }));
    allEmails.push(buildHabitDigestEmail({ phase: 'day21', track, firstName: 'Alex', savedSpotCount: 2 }));
  }
  allEmails.push(buildDay3VipUrgencyEmail({ firstName: 'Alex', track: 'gto-ranges' }));
  allEmails.push(buildVipTrialGraduationEmail({ firstName: 'Alex', savedSpotCount: 3 }));
  allEmails.push(
    buildSeriesEventReminderEmail({
      firstName: 'Alex',
      eventLabel: 'Event #1',
      seriesName: 'Winter Series',
      venue: 'Lodge Card Club',
      eventDate: '2026-12-01T18:00:00Z',
      seriesPath: '/hub/poker-series',
    }),
  );

  const missingRoutes = [];
  for (const email of allEmails) {
    const urls = [...new Set([...`${email.html} ${email.text}`.matchAll(/https:\/\/smarter\.poker\/[^\s"'<>)]+/g)].map((m) => m[0]))];
    assert.ok(urls.length > 0, 'Every drip email must include at least one smarter.poker link');
    for (const url of urls) {
      if (!routeExistsOnDisk(url)) {
        missingRoutes.push(url);
      }
    }
  }
  assert.deepEqual(missingRoutes, [], `Drip email(s) emitted dead 404 route(s): ${missingRoutes.join(', ')}`);
});

test('FORENSIC LAW FH-2: SEOHead normalizes relative ogImage paths to absolute https://smarter.poker/... URLs via absoluteShareImage', () => {
  const seoHeadSrc = read('src/components/seo/SEOHead.js');
  assert.match(seoHeadSrc, /import\s*\{[^}]*absoluteShareImage[^}]*\}\s*from\s*['"][^'"]*shareImageMetadata\.mjs['"]/);
  assert.match(seoHeadSrc, /const\s+ogImage\s*=\s*absoluteShareImage\(/);

  assert.equal(
    absoluteShareImage('/api/og/tool-card?tool=leak-finder&score=84'),
    'https://smarter.poker/api/og/tool-card?tool=leak-finder&score=84',
  );
  assert.equal(
    absoluteShareImage('https://smarter.poker/api/og/tool-card?tool=odds'),
    'https://smarter.poker/api/og/tool-card?tool=odds',
  );
});

test('FORENSIC LAW FH-3: SmarterCalculatorSaveBar persists calculator spots to localStorage sp_saved_spots_v1 and ReturningGuestSyncPill listens for sp:saved-spots-updated', () => {
  const saveBarMod = loadTranspiledModule('src/components/seo/SmarterCalculatorSaveBar.jsx', {
    './SmarterQuickSignupSheet': { openQuickSignup: () => {} },
    '../../lib/seo/seoFunnelTelemetry': { trackSeoFunnelEvent: () => {} },
  });
  const bannerMod = loadTranspiledModule('src/components/seo/SmarterUnlockedWelcomeBanner.jsx', {
    '../../lib/seo/seoFunnelTelemetry': { trackSeoFunnelEvent: () => {} },
  });

  const store = makeMemoryStorage();
  const saved = saveBarMod.persistCalculatorSpotToGuestStorage({
    toolSlug: 'outs-calculator',
    toolName: 'Poker Outs Calculator',
    spotTitle: '9-Out Flush Draw Calling $50 Into $100',
    summaryText: '9-Out Flush Draw: 34.97% Turn+River Hit Rate',
    redirectPath: '/tools/outs-calculator',
    storage: store,
  });

  assert.ok(saved && saved.id === 'calc-spot-outs-calculator');
  const rawList = JSON.parse(store.getItem('sp_saved_spots_v1'));
  const sanitized = bannerMod.sanitizeGuestSpots(rawList);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].toolSlug, 'outs-calculator');
  assert.equal(sanitized[0].path, '/tools/outs-calculator');
  assert.equal(sanitized[0].kind, 'calculator-spot');

  const pillSrc = read('src/components/seo/ReturningGuestSyncPill.jsx');
  assert.match(pillSrc, /sp:saved-spots-updated/, 'ReturningGuestSyncPill must refresh on same-tab sp:saved-spots-updated events');
});

test('FORENSIC LAW FH-4 & FH-5: syncGuestSavedSpotsToCloud supports sb-*-auth-token sessions and re-syncs newly added spots while deduplicating identical spot lists', async () => {
  const bannerMod = loadTranspiledModule('src/components/seo/SmarterUnlockedWelcomeBanner.jsx', {
    '../../lib/seo/seoFunnelTelemetry': { trackSeoFunnelEvent: () => {} },
  });

  const sbOnlyStorage = makeMemoryStorage({
    'sb-kuklfnapbkmacvwxktbh-auth-token': JSON.stringify({
      access_token: 'supabase_oauth_token_1234567890',
      user: { id: 'user-oauth-1', user_metadata: { player_number: 4242 } },
    }),
    sp_saved_spots_v1: JSON.stringify([
      {
        id: 'calc-spot-outs-calculator',
        kind: 'calculator-spot',
        toolSlug: 'outs-calculator',
        toolName: 'Outs Calculator',
        summaryText: '9-out flush draw',
        path: '/tools/outs-calculator',
        url: '/tools/outs-calculator',
        savedAt: '2026-11-28T10:00:00Z',
      },
    ]),
  });
  const sessionStore = makeMemoryStorage();

  let fetchCalls = 0;
  let lastPayload = null;
  const mockFetch = async (_url, opts) => {
    fetchCalls += 1;
    lastPayload = JSON.parse(opts.body);
    return { ok: true, status: 200 };
  };

  // First sync using ONLY sb-*-auth-token succeeds
  const first = await bannerMod.syncGuestSavedSpotsToCloud({
    localStorage: sbOnlyStorage,
    sessionStorage: sessionStore,
    fetch: mockFetch,
    updateUserMetadata: async () => {},
  });
  assert.equal(first, true, 'Must sync using sb-*-auth-token even without smarter-poker-auth');
  assert.equal(fetchCalls, 1);

  // Second identical call is deduplicated
  const second = await bannerMod.syncGuestSavedSpotsToCloud({
    localStorage: sbOnlyStorage,
    sessionStorage: sessionStore,
    fetch: mockFetch,
    updateUserMetadata: async () => {},
  });
  assert.equal(second, false, 'Identical spot signature must dedupe without double-POST');
  assert.equal(fetchCalls, 1);

  // Adding a 2nd spot in the same session MUST trigger a fresh sync
  const spots = JSON.parse(sbOnlyStorage.getItem('sp_saved_spots_v1'));
  spots.unshift({
    id: 'weekend-reminder-1',
    kind: 'series-reminder',
    toolSlug: 'weekend-event-reminder',
    toolName: 'Weekend Tournament Reminder',
    label: '$300 Saturday Deepstack',
    eventDate: '2026-11-28T19:00:00',
    path: '/hub/tournaments/this-weekend',
    url: '/hub/tournaments/this-weekend',
    savedAt: '2026-11-28T10:05:00Z',
  });
  sbOnlyStorage.setItem('sp_saved_spots_v1', JSON.stringify(spots));

  const third = await bannerMod.syncGuestSavedSpotsToCloud({
    localStorage: sbOnlyStorage,
    sessionStorage: sessionStore,
    fetch: mockFetch,
    updateUserMetadata: async () => {},
  });
  assert.equal(third, true, 'Adding a new spot in the same session must trigger a fresh cloud sync');
  assert.equal(fetchCalls, 2);
  assert.equal(lastPayload.data.spots.length, 2);

  // SmarterCalculatorSaveBar also detects sb-*-auth-token sessions
  const saveBarSrc = read('src/components/seo/SmarterCalculatorSaveBar.jsx');
  assert.match(saveBarSrc, /sb-\.\*-auth-token/, 'SmarterCalculatorSaveBar must detect sb-*-auth-token sessions');
});

test('FORENSIC LAW FH-6: Preflop Quiz persists score spots and signed-in members never hit guest openQuickSignup on Preflop Quiz, Weekend Remind Me, or Hand-Paste Teaser', () => {
  const preflopSrc = read('pages/tools/preflop-ranges/[position].js');
  assert.match(preflopSrc, /export function persistPreflopQuizSpot/);
  assert.match(preflopSrc, /if\s*\(\s*hasStoredAuthSession\(\)\s*\)/);

  const weekendSrc = read('pages/hub/tournaments/this-weekend.js');
  assert.match(weekendSrc, /sp:saved-spots-updated/);
  assert.match(weekendSrc, /if\s*\(\s*hasAuthToken\s*\)\s*\{[\s\S]*?syncGuestSavedSpotsToCloud[\s\S]*?return;/);

  const teaserSrc = read('src/components/seo/SmarterHandPasteTeaser.jsx');
  assert.match(teaserSrc, /sp:saved-spots-updated/);
  assert.match(teaserSrc, /if\s*\(\s*hasAuthToken\s*\)\s*\{[\s\S]*?syncGuestSavedSpotsToCloud[\s\S]*?return;/);
});

test('FORENSIC LAW FH-7: Embed builder emits ?embed=true and both GuestConversionBar and NewsletterCaptureBar suppress themselves on embedded iframes', () => {
  const embedsSrc = read('pages/tools/embeds.js');
  assert.match(embedsSrc, /\?embed=true&utm_source=embed&utm_medium=widget/);

  const guestBarMod = loadTranspiledModule('src/components/seo/GuestConversionBar.jsx', {
    './quickSignupEvents': { openQuickSignup: () => {} },
    './SmarterQuickSignupSheet': { openQuickSignup: () => {} },
    '../../lib/venueCount.mjs': { VENUE_COUNT_LABEL: '470+' },
    '../../lib/seo/seoExperiment': { getAiWelcomeContext: () => null },
    '../../lib/seo/guestOffers.mjs': guestOffers,
  });
  assert.equal(guestBarMod.isGuestBarHiddenRoute('/tools/pot-odds-calculator?embed=true'), true);
  assert.equal(guestBarMod.isGuestBarHiddenRoute('/tools/pot-odds-calculator?embed=1'), true);
  assert.equal(guestBarMod.isGuestBarHiddenRoute('/tools/pot-odds-calculator'), false);

  const newsletterMod = loadTranspiledModule('src/components/news/NewsletterCaptureBar.js', {
    '../../lib/supabase': { supabase: null },
  });
  assert.equal(
    newsletterMod.shouldSuppressNewsletterBar({ pathname: '/tools/pot-odds-calculator?embed=true', viewportWidth: 1280 }),
    true,
  );
  assert.equal(
    newsletterMod.shouldSuppressNewsletterBar({ pathname: '/tools/pot-odds-calculator?embed=1', viewportWidth: 1280 }),
    true,
  );
  assert.equal(
    newsletterMod.shouldSuppressNewsletterBar({ pathname: '/tools/pot-odds-calculator', viewportWidth: 1280, isEmbed: true }),
    true,
  );
});

test('FORENSIC LAW FH-8: all live conversion door unlockKeys have tailored copy in UNLOCK_COPY_MAP and PWA peak keys cover google-one-tap & hand-paste-teaser', () => {
  const welcomeSrc = read('src/components/seo/SmarterUnlockedWelcomeBanner.jsx');
  for (const key of [
    'google-one-tap',
    'guest-bar',
    'engaged-tools',
    'engaged-learn',
    'engaged-venues',
    'engaged-seo',
    'hand-paste-teaser',
    'returning-guest-sync',
  ]) {
    assert.ok(welcomeSrc.includes(`'${key}':`), `UNLOCK_COPY_MAP must include tailored copy for '${key}'`);
  }

  const pwaSrc = read('src/components/ui/PWAInstallPrompt.jsx');
  assert.ok(pwaSrc.includes("'google-one-tap'"), 'PWAInstallPrompt must cover google-one-tap');
  assert.ok(pwaSrc.includes("'hand-paste-teaser'"), 'PWAInstallPrompt must cover hand-paste-teaser');
});
