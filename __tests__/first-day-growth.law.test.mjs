// Signup sources, chips links, and asking for reviews (2026-12-31).
// Why each broke: docs/changelog/2026-12-31-first-day-growth.md
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import Module, { createRequire } from 'node:module';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { FIRST_LANDING_COOKIE, FIRST_TOUCH_COOKIE, FIRST_TOUCH_KEY, firstTouchMetadata, recordFirstTouch } from '../src/lib/acquisition/firstTouch.mjs';
import { classifySignupChannel } from '../src/lib/acquisition/attributionSummary.mjs';
import { CHIPS_LOBBY_PATH, TAKE_A_SEAT_PATH, chipsLanding } from '../src/lib/firstStops.mjs';
import { gamesStrip } from '../src/lib/hub/myGames.mjs';
import { REVIEW_PRODUCTS } from '../src/lib/reviews/productReviews.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const now = Date.parse('2026-12-31T18:00:00Z');

function browser({ search = '', pathname = '/', referrer = '', storage = 'works' } = {}) {
  const kept = new Map(); const jar = new Map();
  const refuse = () => { throw new Error('SecurityError'); };
  const win = {
    location: { search, pathname, hostname: 'smarter.poker', protocol: 'https:' },
    document: {
      referrer,
      get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
      set cookie(line) { const [pair] = line.split(';'); const at = pair.indexOf('='); jar.set(pair.slice(0, at).trim(), pair.slice(at + 1)); },
    },
    jar,
  };
  const works = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  Object.defineProperty(win, 'localStorage', { get: storage === 'missing' ? refuse : () => (storage === 'full' ? { ...works, setItem: refuse } : works) });
  return win;
}

test('a browser that refuses storage still remembers where the player came from', () => {
  for (const storage of ['works', 'full', 'missing']) {
    const win = browser({ search: '?utm_source=facebook&utm_medium=paid_social', pathname: '/start', storage });
    assert.ok(recordFirstTouch(win, now), storage);
    assert.ok(win.jar.has(FIRST_TOUCH_COOKIE) && win.jar.has(FIRST_LANDING_COOKIE), storage);
    // The sign-up page is a later page, with none of it in its address.
    win.location = { ...win.location, search: '', pathname: '/auth/signup' };
    const meta = firstTouchMetadata(win, now + 60_000);
    assert.equal(meta.acquisition_utm_source, 'facebook', storage);
    assert.equal(meta.acquisition_landing_path, '/start', storage);
  }
});

test('our own menu links and sign-in screens are never where a player came from', () => {
  for (const tag of ['world_hub_nav', 'world_hub_internal', 'hub_poker_series', 'hub_daily_tournaments']) {
    const own = browser({ search: `?utm_source=${tag}&utm_medium=global_footer&utm_campaign=x`, pathname: '/tools' });
    recordFirstTouch(own, now);
    assert.equal(firstTouchMetadata(own, now).acquisition_utm_source, undefined, tag);
    assert.equal(classifySignupChannel({ acquisition_utm_source: tag, acquisition_utm_medium: 'global_footer', acquisition_utm_campaign: 'x' }).channel, 'direct', tag);
    // One already kept by an earlier visit is not used either.
    const older = browser({ pathname: '/auth/signup' });
    older.localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify({ utm_source: tag, captured_at: new Date(now).toISOString() }));
    assert.equal(firstTouchMetadata(older, now).acquisition_utm_source, undefined, tag);
  }
  // Somebody Google sent, who then clicked our footer, still came from Google.
  const searched = browser({ search: '?utm_source=world_hub_nav', pathname: '/tools', referrer: 'https://www.google.com/' });
  recordFirstTouch(searched, now);
  assert.equal(firstTouchMetadata(searched, now).acquisition_utm_source, 'google');
  for (const referrer of ['https://accounts.google.com/', 'https://appleid.apple.com/', 'https://www.facebook.com/dialog/oauth']) {
    const back = browser({ pathname: '/auth/callback', referrer });
    recordFirstTouch(back, now);
    assert.equal(firstTouchMetadata(back, now).acquisition_utm_source, undefined, referrer);
  }
  const post = browser({ pathname: '/tools', referrer: 'https://www.facebook.com/' });
  recordFirstTouch(post, now);
  assert.equal(firstTouchMetadata(post, now).acquisition_utm_source, 'facebook');
  assert.equal(read('src/lib/acquisition/firstTouch.mjs'), read('public/start/lib/firstTouch.mjs'));
});

test('every chips link opens a game the chips can buy, and the lobby never loops back', async () => {
  const require = createRequire(import.meta.url);
  const { matchHas } = require('next/dist/shared/lib/router/utils/prepare-destination');
  const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match');
  // The build plugins are not what is being tested (as in vercel-route-budget).
  const load = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (config) => config };
    if (request === 'botid/next/config') return { withBotId: (config) => config };
    return load.call(this, request, ...rest);
  };
  let config;
  try { config = require('../next.config.js'); } finally { Module._load = load; }
  const rules = (await config.redirects()).filter((rule) => rule.destination === TAKE_A_SEAT_PATH);
  assert.equal(rules.length, 1);
  const [rule] = rules;
  assert.equal(rule.permanent, false);
  const opens = (address) => {
    const url = new URL(address, 'https://smarter.poker');
    return Boolean(getPathMatch(rule.source, { strict: true })(url.pathname)) && Boolean(matchHas({ headers: {}, cookies: {} }, Object.fromEntries(url.searchParams), rule.has, rule.missing));
  };
  for (const link of ['/hub/club-arena/?welcome=chips', '/hub/club-arena?welcome=chips', '/hub/club-arena/?welcome=chips&utm_source=sms']) assert.equal(opens(link), true, link);
  for (const link of [CHIPS_LOBBY_PATH, '/hub/club-arena/', '/hub/club-arena/?join=KINGS1&welcome=chips', '/hub/club-arena/?emailVerified=1&welcome=chips', '/hub/club-arena/tournaments/x?welcome=chips', '/hub/club-arena/?welcome=ticket']) assert.equal(opens(link), false, link);
  // What the database sends is the address without lobby=1.
  assert.equal(chipsLanding('/hub/club-arena/?welcome=chips'), TAKE_A_SEAT_PATH);
});

const club = { id: 'c1', name: 'KINGS CLUB' };
const event = { id: 'f1', startsAt: new Date(2026, 11, 31, 13, 30).toISOString() };
const morning = new Date(2026, 11, 31, 9, 0);

test('the review box shows only when nothing needs the player', () => {
  const invited = { club, nextEvent: event, reviewInvite: 'private-poker-clubs' };
  assert.deepEqual(gamesStrip(invited, morning).side, { href: '/reviews/private-poker-clubs#write', title: 'Write A Review', detail: 'How Are We Doing?' });
  assert.equal(gamesStrip({ ...invited, seat: { id: 't' } }, morning).side, undefined);
  assert.equal(gamesStrip({ ...invited, requests: { toMe: 2, clubId: 'c1' } }, morning).side.title, 'Cash Out Requests');
  assert.equal(gamesStrip({ ...invited, entered: { id: 'm', live: true } }, morning).main.title, 'Your Tournament');
  assert.equal(gamesStrip({ ...invited, firstGame: { id: 'g', kind: 'table', chips: 25 } }, morning).main.title, 'Take A Seat');
  for (const wrong of [null, 'x', '../admin']) assert.equal(gamesStrip({ ...invited, reviewInvite: wrong }, morning).side.title, 'Next Event');
  for (const language of ['de', 'es', 'fr', 'pt']) assert.match(read(`src/lib/hub/translations/${language}.mjs`), /\ngReview\|.+\ngReviewHint\|.{1,19}\n/, 'half the strip on a phone fits 19 letters');
});

test('a game near home tonight is offered when nothing needs the player, and the strip stays readable on a phone', () => {
  const near = { club, nextEvent: event, pokerTonight: { id: 'a b', name: 'League At Bar', clock: '7:00 PM', miles: 3 } };
  assert.deepEqual(gamesStrip(near, morning).side, { href: '/hub/home-games/imported/a%20b', title: 'Poker Tonight', counted: 'poker-near-me', detail: '7:00 PM · 3 Mi Away' });
  const card = '/hub/poker-near-me/tournament/11111111-2222-3333-4444-555555555555';
  assert.equal(gamesStrip({ ...near, pokerTonight: { ...near.pokerTonight, href: card } }, morning).side.href, card, 'a card room tournament opens its own page');
  assert.equal(gamesStrip({ ...near, pokerTonight: { ...near.pokerTonight, href: '//evil.example' } }, morning).side.href, '/hub/home-games/imported/a%20b');
  assert.equal(gamesStrip({ pokerTonight: near.pokerTonight }, morning).side.title, 'Poker Tonight', 'a player with no club sees it too');
  assert.equal(gamesStrip({ ...near, entered: { id: 'm', startsAt: event.startsAt } }, morning).side.title, 'Your Tournament');
  assert.equal(gamesStrip({ ...near, requests: { toMe: 2, clubId: 'c1' } }, morning).side.title, 'Cash Out Requests');
  assert.equal(gamesStrip({ ...near, seat: { id: 't' } }, morning).side, undefined);
  assert.equal(gamesStrip({ ...near, pokerTonight: undefined }, morning).side.title, 'Next Event');
  for (const language of ['de', 'es', 'fr', 'pt']) assert.match(read(`src/lib/hub/translations/${language}.mjs`), /\ngTonight\|.{1,19}\ngMiles\|/);
});

test('a day is spent on the question only when the Hub can show it', async () => {
  const ask = async (games, query, answer = { data: 'private-poker-clubs' }) => {
    const asked = [];
    const chain = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ data: [] }) : () => chain) });
    const db = { from: () => chain, rpc: async (name, args) => {
      asked.push(name);
      if (name === 'hub_my_games') return { data: structuredClone(games) };
      if (name === 'fn_product_review_invite') { assert.deepEqual(Object.keys(args), ['p_user']); if (answer instanceof Error) throw answer; return answer; }
      return { data: null };
    } };
    const res = response(); res.end = () => {};
    const route = await loadModule('pages/api/hub/my-games.js', {
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: randomUUID(), role: 'authenticated' } }) },
      apiSupabase: { getServiceSupabase: () => db }, apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
      intentPagesServer: { requestOrigin: () => 'https://smarter.poker' }, tonightNearTown: { roomTournamentTonight: async () => null },
    }, createRouteContext());
    await route.namespace.default({ method: 'GET', headers: {}, query }, res);
    return { invite: res.body.reviewInvite, asked: asked.includes('fn_product_review_invite'), status: res.statusCode };
  };
  const mine = { club, clubs: [club] };
  assert.deepEqual(await ask(mine, { review: '1' }), { invite: 'private-poker-clubs', asked: true, status: 200 });
  for (const [games, query] of [[mine, {}], [{ ...mine, seat: { id: 't' } }, { review: '1' }], [{ ...mine, entered: { id: 'm' } }, { review: '1' }], [{ ...mine, requests: { toMe: 1, clubId: 'c1' } }, { review: '1' }], [{ club: null }, { review: '1' }]]) {
    assert.equal((await ask(games, query)).asked, false, JSON.stringify([games, query]));
  }
  assert.deepEqual(await ask(mine, { review: '1' }, new Error('down')), { invite: undefined, asked: true, status: 200 });
  assert.match(read('src/world/WorldHub.tsx'), /review: Boolean\(gamesFor\) && shortcuts\.right === 'auto' \}/);
});

test('reviews are asked for from everybody who used a product, never by how they did', () => {
  const sql = read('supabase/migrations/' + JSON.parse(read('supabase/history/installed-after-baseline.json')).files.find((m) => m.installedName === 'product_reviews_are_asked_for_and_waiting_ones_are_announced').path.split('/').pop());
  const code = sql.replace(/^\s*--.*$/gm, '');
  for (const [, id] of code.matchAll(/\('([a-z-]+)', \d, /g)) assert.ok(REVIEW_PRODUCTS.some((p) => p.id === id), id);
  assert.doesNotMatch(code, /profit|net_result|winnings|rating\s*[<>=]|diamond|promo_chips/i);
  // The notice opens the queue that holds the review.
  assert.match(code, /smarter\.poker\/admin\?tab=reviews/);
  assert.match(read('src/components/horses/ReviewsPanel.jsx'), /useState\('product'\)/);
});

test('the scorecard tells a friend from our own link, and leaves refused duplicates out', () => {
  const history = JSON.parse(read('supabase/history/installed-after-baseline.json')).files;
  const sql = read(history.findLast((m) => m.installedName === 'signup_scorecard_says_who_invited_and_leaves_out_bonus_farms').path);
  assert.match(sql, /sp_real_humans f WHERE f\.id = h\.referred_by/);
  assert.match(sql, /FROM everyone WHERE NOT held_back/);
  assert.match(sql, /'heldBack'/);
  const card = read('src/components/admin/WelcomeFlowCard.jsx');
  const list = card.slice(card.indexOf('const CHANNELS'), card.indexOf('const channelName'));
  for (const [, id] of sql.slice(sql.indexOf('CASE WHEN ad IS NOT NULL'), sql.indexOf('AS channel')).matchAll(/(?:THEN|ELSE) '([a-z_]+)'/g)) assert.match(list, new RegExp(`\\b${id}:`), id);
});
