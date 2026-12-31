/**
 * One signup offer on screen at a time (2026-12-23).
 *
 * What broke: a signed-out visitor on /hub/diamond-store got the top signup bar
 * and, after scrolling, a floating card over the store as well. On a phone the
 * top bar, the bottom "Save Progress" bar and the card could all be up.
 * Closing one left the others.
 *
 * Why: GuestConversionBar, SmarterEngagedConversionPrompt,
 * SmarterMobileStickyCta, ReturningGuestSyncPill, the Weekly Wire bar and
 * Google One Tap each decided alone, each with its own dismissed flag.
 *
 * Now src/lib/seo/guestOffers.mjs names the one surface that may show. These
 * tests mount the real components together and count what is on screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const { create, act } = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ROOT = path.resolve(import.meta.dirname, '..');
const SEO = 'src/components/seo';

function memory(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

/** Mounts every offer surface the way pages/_app.js does. */
async function mountPage(asPath, { width = 1280, local = {}, session = {} } = {}) {
  const target = new EventTarget();
  const docTarget = new EventTarget();
  const events = [];
  const sheets = [];
  let now = 1_000_000;
  const win = Object.assign(target, {
    innerWidth: width, innerHeight: 800, scrollY: 0,
    location: { pathname: asPath, search: '' },
    localStorage: memory(local), sessionStorage: memory(session),
    setTimeout: () => 1, clearTimeout: () => {},
  });
  const doc = Object.assign(docTarget, {
    querySelector: () => null,
    documentElement: { scrollHeight: 6000 },
    body: { style: {} },
  });
  const cache = new Map();
  const styles = new Proxy({}, { get: (_, k) => String(k) });
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel);
    const mod = { exports: {} };
    cache.set(rel, mod.exports);
    const { outputText } = ts.transpileModule(fs.readFileSync(path.join(ROOT, rel), 'utf8'), {
      fileName: rel.replace(/\.mjs$/, '.ts'),
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const req = (name) => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      if (name === 'next/router') return { useRouter: () => ({ asPath, pathname: asPath, query: {}, push() {} }) };
      if (name === 'next/link') return { __esModule: true, default: ({ children, prefetch, ...p }) => React.createElement('a', p, children) };
      if (name === 'next/dynamic') {
        return (loader) => (String(loader).includes('OneTap')
          ? () => React.createElement('one-tap')
          : load(`${SEO}/ReturningGuestSyncPill.jsx`).default);
      }
      if (/quickSignup$|QuickSignupSheet$/i.test(name)) {
        return { openQuickSignup: (d) => sheets.push(d), QUICK_SIGNUP_STATE_EVENT: 'sp:quick-signup-state' };
      }
      if (name.endsWith('/seoFunnelTelemetry')) return { trackSeoFunnelEvent: (event) => events.push(event) };
      if (name.endsWith('/seoExperiment')) return { getAiWelcomeContext: () => null };
      if (name.endsWith('/authUtils')) return { getAccessToken: () => null, getAuthUserId: () => null };
      if (name.endsWith('.css')) return { __esModule: true, default: styles };
      return load(path.normalize(path.join(path.dirname(rel), name)) + (path.extname(name) ? '' : '.jsx'));
    };
    new Function('require', 'module', 'exports', 'window', 'document', 'CustomEvent', 'Date', outputText)(
      req, mod, mod.exports, win, doc, CustomEvent, { now: () => now },
    );
    cache.set(rel, mod.exports);
    return mod.exports;
  };
  const parts = [
    `${SEO}/GuestConversionBar.jsx`,
    `${SEO}/SmarterEngagedConversionPrompt.jsx`,
    `${SEO}/SmarterMobileStickyCta.jsx`,
    'src/components/news/NewsletterCaptureBar.js',
  ].map((rel) => load(rel).default);
  let tree;
  await act(async () => {
    tree = create(React.createElement(React.Fragment, null, ...parts.map((P, i) => React.createElement(P, { key: i }))));
  });
  const root = tree.root;
  const offers = () => {
    const seen = [];
    for (const node of root.findAll((n) => typeof n.type === 'string')) {
      const id = node.props['data-testid'];
      if (node.props.className?.includes?.('sd-guest-bar__inner')) {
        // Static on a phone that has scrolled past it: off the screen.
        const bar = root.findByProps({ 'data-testid': 'guest-conversion-bar' });
        if (!bar.props.className.includes('--yielded')) seen.push('guest-bar');
      }
      if (id === 'returning-guest-sync-pill') seen.push('returning-guest');
      if (id === 'smarter-mobile-sticky-cta') seen.push('mobile-sticky');
      if (node.type === 'aside' && id === 'engaged-conversion-prompt') seen.push('floating-card');
      if (node.props['aria-label'] === 'Smarter.Poker Weekly Wire Subscription') seen.push('weekly-wire');
      if (node.type === 'one-tap') seen.push('google-one-tap');
    }
    return seen;
  };
  return {
    root, offers, events, sheets, win,
    text: () => JSON.stringify(tree.toJSON()),
    async scroll(y) {
      now += 60_000;
      win.scrollY = y;
      await act(async () => { win.dispatchEvent(new Event('scroll')); });
    },
    async engage() {
      now += 60_000;
      await act(async () => { win.dispatchEvent(new Event('sp:seo-tool-engaged')); });
    },
    async press(match) {
      const [node] = root.findAll((n) => typeof n.type === 'string' && match(n));
      assert.ok(node, 'control is on screen');
      await act(async () => { node.props.onClick({ button: 0, preventDefault() {} }); });
    },
    close: () => act(async () => tree.unmount()),
  };
}

for (const width of [1280, 390]) {
  for (const route of ['/hub/diamond-store', '/tools/poker-odds-calculator', '/poker-rooms/states/texas', '/learn/poker-math']) {
    test(`${width}px ${route}: never more than one offer, before or after scrolling and tool use`, async () => {
      const page = await mountPage(route, { width });
      assert.deepEqual(page.offers(), ['guest-bar']);
      await page.engage();
      assert.equal(page.offers().length, 1, page.offers().join(' + '));
      await page.scroll(700);
      assert.equal(page.offers().length, 1, page.offers().join(' + '));
      await page.scroll(5200);
      assert.equal(page.offers().length, 1, page.offers().join(' + '));
      await page.close();
    });
  }
}

test('a returning guest with saved spots sees the sync row in place of the bar, not under it', async () => {
  const page = await mountPage('/tools/pot-odds-calculator', {
    local: { sp_visit_count_v1: '3', sp_saved_spots_v1: '[{"id":"a"}]' },
  });
  assert.deepEqual(page.offers(), ['returning-guest']);
  await page.close();
});

test('closing whichever offer is up closes every signup offer for the visit', async () => {
  const page = await mountPage('/tools/pot-odds-calculator', { width: 390 });
  await page.scroll(700);
  assert.deepEqual(page.offers(), ['mobile-sticky']);
  await page.press((n) => n.props['aria-label'] === 'Dismiss Mobile Signup Bar');
  await page.scroll(100);
  // Google One Tap stays available after a dismissal (Phase 68A, #4616): it is
  // Google's own sign-in prompt with its own cooldown, and still only one thing.
  assert.deepEqual(page.offers().filter((o) => !/one-tap/.test(o)), []);
  assert.ok(page.offers().length <= 1);
  const { win } = page;
  await page.close();

  const next = await mountPage('/learn/poker-math', {
    session: { sp_guest_offers_dismissed_v1: win.sessionStorage.getItem('sp_guest_offers_dismissed_v1') },
  });
  await next.scroll(300);
  await next.engage();
  assert.deepEqual(next.offers().filter((o) => !/one-tap/.test(o)), [], 'the next page of the visit stays quiet');
  assert.ok(!next.events.includes('seo_engaged_prompt_shown'));
  await next.close();
});

test('the engaged trigger still records shown, clicked and dismissed, on the offer already showing', async () => {
  const page = await mountPage('/hub/training');
  await page.engage();
  assert.deepEqual(page.events, ['seo_engaged_prompt_shown']);
  await page.press((n) => n.props['data-testid'] === 'engaged-conversion-prompt');
  assert.deepEqual(page.events, ['seo_engaged_prompt_shown', 'seo_engaged_prompt_clicked']);
  assert.equal(page.sheets[0].source, 'engaged-prompt-tool-engaged');
  await page.close();

  const second = await mountPage('/hub/training');
  await second.engage();
  await second.press((n) => n.props.className === 'sd-guest-bar__dismiss');
  assert.deepEqual(second.events, ['seo_engaged_prompt_shown', 'seo_engaged_prompt_dismissed']);
  await second.close();
});

test('no offer on checkout and order pages', async () => {
  for (const route of ['/hub/diamond-store/cart', '/hub/diamond-store/orders', '/hub/vip-membership/monthly', '/hub/vip-membership/gift/annual']) {
    const page = await mountPage(route, { width: 390 });
    await page.scroll(700);
    await page.engage();
    assert.deepEqual(page.offers(), [], route);
    await page.close();
  }
});

test('the offer says what this page can keep for you, and lands where it says', async () => {
  const { guestOfferForPath } = await import('../src/lib/seo/guestOffers.mjs');
  assert.equal(guestOfferForPath('/tools/poker-odds-calculator').cta, 'Save My Hands Free');
  assert.equal(guestOfferForPath('/tools/poker-odds-calculator', { toolSlug: 'x' }).cta, 'Save This Hand Free');
  assert.equal(guestOfferForPath('/features/poker-dealer-toke-tracker').redirectPath, '/hub/toke-tracker/shift');
  assert.equal(guestOfferForPath('/compare/smarter-poker-vs-downcount').id, 'toke');
  assert.equal(guestOfferForPath('/glossary/dealer-button').id, 'learn');
  assert.equal(guestOfferForPath('/features/home-poker-games').id, 'home-game');
  assert.equal(guestOfferForPath('/hub/diamond-store').id, 'store');
  assert.equal(guestOfferForPath('/about').id, 'default');
});

test('Home Games guests see paid hosting terms and return to the Commander access check', async () => {
  for (const width of [390, 1280]) {
    const page = await mountPage('/hub/home-games', { width });
    try {
      assert.doesNotMatch(page.text(), /Host A Home Game Free|500 Free Diamonds/);
      const host = page.root.findByProps({ 'data-testid': 'guest-bar-signup' });
      assert.equal(new URL(host.props.href, 'https://smarter.poker').searchParams.get('redirect'), '/hub/commander/home-games?host=1');
      await page.press((n) => n.props['data-testid'] === 'guest-bar-signup');
      const [sheet] = page.sheets;
      assert.equal(sheet.unlockKey, 'home-game-host');
      assert.equal(sheet.redirectPath, '/hub/commander/home-games?host=1');
      assert.match(sheet.subtitle, /\$1 A Month For The First 3 Months, Then \$29 Monthly/);
      assert.match(sheet.benefits.join(' '), /Contact The Host Directly/);
    } finally {
      await page.close();
    }
  }
});

test('the global guest offer tracks the Home Games plan and return path',async()=>{
  const {guestOfferForPath}=await import('../src/lib/seo/guestOffers.mjs');
  const {HOME_GAME_PRICE,HOME_GAME_BENEFITS,HOME_GAME_HOST}=await import('../src/lib/home-games/signupIntent.mjs');
  const offer=guestOfferForPath('/hub/home-games');
  assert.equal(offer.subtitle,HOME_GAME_PRICE);
  assert.equal(offer.redirectPath,HOME_GAME_HOST);
  assert.deepEqual(offer.benefits,HOME_GAME_BENEFITS);
});
