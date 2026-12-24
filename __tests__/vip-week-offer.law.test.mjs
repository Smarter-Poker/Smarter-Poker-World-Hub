/**
 * THE FREE WEEK RUNS OUT AND THE $1 CARD IS PUT IN FRONT OF THE PLAYER, ONCE EACH TIME (2026-12-23).
 * Run with: node --experimental-vm-modules --test <file>
 *
 * The free month before it converted nobody of 996: it ended and nothing said so. The server decides
 * which showing is due, at what price, and records it before the browser is told. This law fails when
 * the route shows something it did not record, names a price checkout would not charge, or takes an id
 * from the request; when the offer hides its terms; when it can open over a game, a payment or another
 * dialog; or when the browser starts keeping what was seen.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadRoute } from './helpers/route-harness.mjs';
import { vipWallHighlights } from '../src/data/vipWall.js';
import { parseVipWeekOffer, vipWeekOfferCopy, vipWeekOfferMayOpen } from '../src/lib/store/vipWeekOffer.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const code = (path) => readFileSync(resolve(root, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const HOST = 'src/components/vip/VipWeekOffer.jsx';
const END = '2026-12-26T01:42:00Z';

async function ask({ method = 'POST', token = 'Bearer good', user = { id: 'me' }, due = 'ended', dueError = null, decision = { eligible: true }, shows = true } = {}) {
  const calls = [];
  const db = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === 'fn_vip_week_offer_due') return dueError ? { data: null, error: dueError } : { data: [{ moment: due, reason: 'x' }], error: null };
      return { data: shows ? { moment: args.p_moment, price: args.p_price, endsAt: END } : null, error: null };
    },
  };
  const route = await loadRoute('pages/api/store/vip-week-offer.js', {
    imports: {
      apiSupabase: { getServiceSupabase: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      serverAuth: { getServerUserWithFallback: async () => (user ? { user } : { user: null, error: new Error('bad token') }) },
      apiErrorHandler: { reportApiError: () => {} },
      privateCommerceResponse: { setPrivateCommerceResponse: () => {} },
      vipIntroEligibility: { resolveVipIntroOffer: async (_db, who) => { calls.push(['price', who.id]); return decision; } },
    },
  });
  const res = { code: 0, body: null, setHeader() {}, status(value) { this.code = value; return this; }, json(body) { this.body = body; return this; } };
  const handler = route.default || route.handler || route;
  await handler({ method, headers: token ? { authorization: token } : {}, query: { userId: 'someone-else' }, body: { userId: 'someone-else', moment: 'day_5' } }, res);
  return { code: res.code, offer: res.body?.offer, calls };
}
const shownWith = ({ calls }) => calls.find(([name]) => name === 'fn_vip_week_offer_show')?.[1];

test('an offer is answered only when this request recorded it, for the verified account', async () => {
  const won = await ask();
  assert.equal(won.offer.moment, 'ended');
  assert.deepEqual({ ...shownWith(won) }, { p_user_id: 'me', p_moment: 'ended', p_price: 'intro' });
  assert.equal((await ask({ shows: false })).offer, null, 'another tab recorded it');
});

test('nothing due asks for no price and records nothing', async () => {
  const none = await ask({ due: null });
  assert.equal(none.offer, null);
  assert.deepEqual(none.calls.map(([name]) => name), ['fn_vip_week_offer_due']);
});

test('the price is the one checkout charges, and an unknown price shows and uses up nothing', async () => {
  for (const [decision, price] of [
    [{ eligible: true, reason: null }, 'intro'],
    [{ eligible: false, reason: 'already_subscribed' }, 'regular'],
    [{ eligible: false, reason: 'offer_off' }, 'regular'],
    [{ eligible: false, reason: 'verify_contact' }, 'verify'],
  ]) assert.equal(shownWith(await ask({ decision })).p_price, price, decision.reason);
  const unknown = await ask({ decision: { eligible: null, reason: 'eligibility_unknown' } });
  assert.equal(unknown.offer, null);
  assert.equal(shownWith(unknown), undefined);
});

test('a visitor and a forged token are refused before the database is asked', async () => {
  for (const options of [{ token: null }, { user: null }]) {
    const { code: status, calls } = await ask(options);
    assert.equal(status, 401);
    assert.deepEqual(calls, []);
  }
  assert.equal((await ask({ method: 'GET' })).code, 405);
});

test('before the migration is installed it is quiet; any other failure is a failure', async () => {
  const missing = await ask({ dueError: { code: 'PGRST202' } });
  assert.deepEqual([missing.code, missing.offer], [200, null]);
  assert.equal((await ask({ dueError: { code: '57014' } })).code, 503);
});

const offer = (moment, price = 'intro') => parseVipWeekOffer(true, { success: true, offer: { moment, price, endsAt: END } });
const words = (moment, price, at) => vipWeekOfferCopy(offer(moment, price), { now: Date.parse(at), timeZone: 'America/Chicago' });

test('the $1 offer says $1 today, then $20 a month, cancel anytime, beside the price', () => {
  for (const moment of ['day_5', 'day_6', 'day_7', 'ended', 'day_14']) {
    const { plate } = words(moment, 'intro', END);
    assert.equal(`${plate.amount} ${plate.unit}, ${plate.note}`, '$1 Today, Then $20 A Month, Cancel Anytime');
  }
  for (const price of ['regular', 'verify']) {
    const copy = words('ended', price, END);
    assert.equal(copy.plate.amount, '$20');
    assert.equal(copy.cta, 'Join VIP');
    assert.doesNotMatch([copy.cta, copy.title, copy.line, copy.plate.note].join(' '), /\$1\b/);
  }
  assert.match(code(HOST), /<VipPricePlate \{\.\.\.copy\.plate\}/);
  assert.match(code(HOST), /\{copy\.terms && <p/);
});

test('it says word for word what Club Arena says', () => {
  const fixture = JSON.parse(readFileSync(resolve(root, '__tests__/fixtures/vip-week-offer-words.json'), 'utf8'));
  assert.equal(fixture.cases.length, 15, 'every moment at every price');
  for (const want of fixture.cases) {
    const made = parseVipWeekOffer(true, { success: true, offer: { moment: want.moment, price: want.price, endsAt: fixture.endsAt } });
    const { plate, ...copy } = vipWeekOfferCopy(made, { now: Date.parse(want.now), timeZone: fixture.timeZone });
    const said = { ...want, title: copy.title, line: copy.line, price_line: `${plate.amount} ${plate.unit}`, then: plate.note,
      verify: plate.verify ?? null, cta: copy.cta, terms: copy.terms, recapTitle: copy.recapTitle };
    assert.deepEqual(said, want, `${want.moment} ${want.price}`);
  }
  const ids = code(HOST).match(/ROWS = \[([^\]]+)\]/)[1].match(/[a-z-]+/g);
  assert.deepEqual(vipWallHighlights(ids).map((row) => [row.label, row.detail]), fixture.rows);
});

test('it says when the week ends, to the minute, and what the clock says', () => {
  assert.equal(words('day_5', 'intro', '2026-12-23T03:00:00Z').title, '3 Days Left Of Your VIP Week');
  assert.equal(words('day_7', 'intro', '2026-12-25T12:00:00Z').title, 'Last Day Of Your VIP Week');
  assert.equal(words('day_7', 'intro', '2026-12-25T12:00:00Z').line, 'Your Free Week Ends Friday, December 25, At 7:42 PM. Nothing Is Charged When It Ends.');
  assert.match(words('ended', 'intro', END).line, /^It Ended Friday, December 25, At 7:42 PM\. Nothing Was Charged\.$/);
  assert.match(words('day_14', 'intro', END).line, /Our Only Reminder/);
});

test('an answer that is not whole is not shown', () => {
  for (const body of [null, { success: true, offer: null }, { success: true, offer: { moment: 'day_9', price: 'intro', endsAt: END } },
    { success: true, offer: { moment: 'ended', price: 'free', endsAt: END } }, { success: true, offer: { moment: 'ended', price: 'intro' } }])
    assert.equal(parseVipWeekOffer(true, body), null);
  assert.equal(parseVipWeekOffer(false, { success: true, offer: { moment: 'ended', price: 'intro', endsAt: END } }), null);
  assert.equal(offer('ended').recap, null, 'a week with nothing used has no figures');
});

test('it opens on pages a member reads, never over a game, a payment, a conversation or a stream', () => {
  for (const path of ['/hub', '/hub/', '/hub?x=1', '/hub/profile', '/hub/daily-rewards', '/hub/poker-near-me/venue']) assert.equal(vipWeekOfferMayOpen(path), true, path);
  for (const path of ['/', '/auth/login', '/hub/club-arena', '/hub/club-arena/table/1', '/hub/vip-membership', '/hub/vip-membership/monthly', '/hub/diamond-store',
    '/hub/merch-store', '/hub/verify-phone', '/hub/messenger', '/hub/live/1', '/hub/lives', '/hub/reels', '/hub/training/play', '/hub/trivia/arcade', '/hub/memory-games', '/hub/admin', '/horses', '/hub/unknown'])
    assert.equal(vipWeekOfferMayOpen(path), false, path);
  // A bare aria-modal query matches the Hub's closed command menu on every page, and the offer would never open.
  assert.match(code(HOST), /if \(hasOpenModalDialog\(\)\) return false;/);
  assert.doesNotMatch(code(HOST), /querySelector/);
  assert.match(code(HOST), /visibilityState !== 'visible'/);
});

test('the browser keeps nothing about it, and the app mounts it once beside the other member prompts', () => {
  for (const path of [HOST, 'src/lib/store/vipWeekOffer.mjs', 'pages/api/store/vip-week-offer.js'])
    assert.doesNotMatch(code(path), /localStorage|sessionStorage|document\.cookie|indexedDB/, path);
  const app = readFileSync(resolve(root, 'pages/_app.js'), 'utf8');
  assert.equal(app.match(/<VipWeekOffer \/>/g)?.length, 1);
  assert.match(app, /forMembers\(\(\) => import\('\.\.\/src\/components\/vip\/VipWeekOffer'\)\)/);
  assert.match(app.split('\n').find((line) => line.includes('<VipWeekOffer />')), /!isClubArenaRoute/);
});

test('it is white, silver and ice blue', () => {
  assert.doesNotMatch(code('src/components/vip/VipWeekOffer.module.css'), /gold|yellow|#f[a-f0-9]?[c-f][0-9a-f]?[0-3]/i);
});
