// A CLUB MEMBER IS NEVER LEFT UNPAID BY VISITING WORLD HUB (2026-12-30).
//
// Reward terms version 4 made a club member's check-in a claim. World Hub kept
// stamping the visit, paid nothing and said nothing: on the first day 69 club
// members came, were given 0 Diamonds, and no page told them why. The Hub now
// offers the claim itself. These run the real route, client and component.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import nodeTest from 'node:test';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');

/** Everything these tests replace is put back after each one: the files share a process. */
const test = (name, run) => nodeTest(name, async (t) => {
  const held = Object.fromEntries(['fetch', '__stubs', 'IS_REACT_ACT_ENVIRONMENT'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const env = { ...process.env };
  t.after(() => {
    for (const [key, was] of Object.entries(held)) was ? Object.defineProperty(globalThis, key, was) : delete globalThis[key];
    for (const key of ['NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_URL']) env[key] === undefined ? delete process.env[key] : (process.env[key] = env[key]);
  });
  await run(t);
});

/** Bundles one real file; only the named modules are replaced. */
async function load(entry, stubs) {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, entry)], bundle: true, write: false, format: 'cjs', platform: 'node',
    jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /.*/ }, (args) => {
        const key = Object.keys(stubs).find((name) => args.path.endsWith(name));
        return key ? { path: key, namespace: 'stub' } : null;
      });
      b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: key }) => ({ contents: `module.exports = globalThis.__stubs[${JSON.stringify(key)}]` }));
      b.onLoad({ filter: /\.css$/ }, () => ({ contents: 'export default new Proxy({}, { get: (_, k) => String(k) })' }));
    } }],
  });
  globalThis.__stubs = { ...globalThis.__stubs, ...stubs };
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, require);
  return module.exports;
}

const terms = { version: 4, streakDay: 3, ladder: [5, 5, 10, 10, 15, 15, 40], offer: 10, checkIn: null };
const hub = { program: 'daily_v1', ok: true, lane: 'hub', date: '2026-12-31', day: 9, slot: 9, claimed: true, newVisit: true, receipt: { diamonds: 0 }, terms };
const arena = { program: 'daily_v1', ok: true, lane: 'arena', date: '2026-12-31', day: 4, eligible: true, claimed: false, choices: ['arena-royal'], receipt: null, terms, protection: null };
const paid = { ...arena, claimed: true, choices: [], receipt: { items: ['arena-royal'], diamonds: 10 }, terms: { ...terms, offer: 0, checkIn: { lane: 'arena', diamonds: 10, fundingReason: 'funded' } } };

const calls = [];
let reply;
const route = async () => {
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://example.supabase.co';
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'member' } } }) }, rpc: async (name, args) => { calls.push([name, args]); return reply(name, args); } };
  return (await load('pages/api/rewards/daily-login.js', {
    'server/serviceRoleKey': { requireServiceRoleKey: () => 'service', sendServiceKeyMissing: () => false },
    'lib/supabaseServerClient': { createClient: () => client },
    'lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    'lib/apiErrorHandler': { reportApiError: () => {} },
    'rewards/awardGuard': { safeAward: async () => assert.fail('the Hub route never pays a check-in itself') },
  })).default;
};
async function post(body, answer) {
  calls.length = 0; reply = answer;
  const out = { status: 0, body: null };
  const res = { setHeader() {}, status(code) { out.status = code; return res; }, json(value) { out.body = value; return res; } };
  await (await route())({ method: 'POST', headers: { authorization: 'Bearer t' }, query: {}, body }, res);
  return out;
}
const rows = (map) => (_name, args) => ({ data: structuredClone(map[args.p_lane]), error: null });

test('a visit that paid nothing tells the club member a reward is waiting', async () => {
  const { status, body } = await post({ action: 'visit', canAsk: true }, rows({ hub, arena }));
  assert.equal(status, 200);
  assert.deepEqual(body.clubCheckIn, { date: '2026-12-31', day: 4, claimed: false, item: 'arena-royal', diamonds: 10 });
});

test('a player without a club, or one already paid today, is offered no second claim', async () => {
  assert.equal((await post({ action: 'visit' }, rows({ hub, arena: { ...arena, eligible: false } }))).body.clubCheckIn, null);
  const done = await post({ action: 'visit' }, rows({ hub: { ...hub, terms: { ...terms, checkIn: { lane: 'hub', diamonds: 10 } } }, arena }));
  assert.equal(done.body.clubCheckIn, undefined);
  assert.equal(calls.length, 1, 'nothing more is read once today is paid');
});

test('a waiting reward that could not be read is said to be unread, never missing', async () => {
  const { body } = await post({ action: 'visit' }, (_n, a) => (a.p_lane === 'hub' ? { data: structuredClone(hub), error: null } : { data: null, error: { code: '57014' } }));
  assert.equal(body.clubCheckInUnread, true);
});

test('the claim is Club Arena\'s own claim, as the member, for the date and item on screen', async () => {
  const { status, body } = await post({ action: 'claim', lane: 'arena', date: '2026-12-31', item: 'arena-royal' }, rows({ arena: paid }));
  assert.equal(status, 200);
  assert.deepEqual(calls, [['sp_daily_rewards_v1', { p_lane: 'arena', p_action: 'claim', p_day: '2026-12-31', p_item: 'arena-royal' }]]);
  assert.equal(body.clubCheckIn.claimed, true);
  assert.equal(body.clubCheckIn.diamonds, 10);
  const refused = await post({ action: 'claim', lane: 'arena', date: '2026-12-30', item: 'arena-royal' }, rows({ arena: { ...arena, ok: false, error: 'reward_date_changed' } }));
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'reward_date_changed');
  for (const bad of [{ action: 'claim', lane: 'arena', item: 'arena-royal' }, { action: 'claim', lane: 'arena', date: '2026-12-31', item: "x';" }, { action: 'visit', lane: 'arena' }])
    assert.equal((await post(bad, rows({ arena, hub }))).status, 400);
});

const server = [];
let next = [];
const component = async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith('catalog.json')) return { ok: true, json: async () => ({ index: [{ id: 'arena-royal', label: 'Royal Dealer Button', art: 'royalbutton' }] }) };
    server.push(options.body ? JSON.parse(options.body) : { action: 'status' });
    const { status = 200, body } = await next.shift();
    return { ok: status === 200, status, json: async () => body };
  };
  return (await load('src/components/rewards/ClubCheckIn.jsx', {
    '../authUtils': { getFreshAccessToken: async () => 't' },
    'engine/EventBus': { eventBus: { emit: (...args) => server.push(args) }, EventType: { DIAMONDS_EARNED: 'earned', DIAMONDS_SPENT: 'spent' } },
  })).default;
};
const text = (node) => (typeof node === 'string' ? node : node?.children ? node.children.map(text).join(' ') : Array.isArray(node) ? node.map(text).join(' ') : '');
async function show(state) {
  const Card = await component();
  server.length = 0;
  let current = state; let view;
  const draw = () => React.createElement(Card, { userId: 'member', state: current, onState: (value) => { current = value; view.update(draw()); } });
  await act(async () => { view = create(draw()); });
  const button = (name) => view.root.findAllByType('button').find((b) => text(b.props.children).includes(name));
  return { view, button, says: () => text(view.toJSON()), state: () => current, press: (name) => act(async () => { button(name).props.onClick(); }) };
}
const club = { date: '2026-12-31', day: 4, claimed: false, item: 'arena-royal', diamonds: 10 };

test('one tap claims, a double tap claims once, and the card says what was received', async () => {
  const card = await show({ ...hub, clubCheckIn: club });
  assert.match(card.says(), /Your Daily Reward Is Ready 10 Diamonds And Royal Dealer Button/);
  next = [{ body: { program: 'daily_v1', success: true, clubCheckIn: { ...club, claimed: true }, terms: paid.terms } }];
  await act(async () => { const { onClick } = card.button("Claim Today's Reward").props; onClick(); onClick(); });
  assert.deepEqual(server.filter((c) => !Array.isArray(c)), [{ action: 'claim', lane: 'arena', date: '2026-12-31', item: 'arena-royal' }]);
  assert.deepEqual(server.filter(Array.isArray), [['earned', { amount: 10, source: 'daily_v1_checkin' }]]);
  assert.match(card.says(), /Claimed For Today/);
  assert.equal(card.button('Claim'), undefined);
  assert.equal(card.state().slot, 9, 'the Hub passport is untouched');
});

test('a lost reply leaves the button, and a refusal shows what is true now', async () => {
  const card = await show({ ...hub, clubCheckIn: club });
  next = [Promise.reject(new Error('offline'))]; next[0].catch(() => {});
  await card.press("Claim Today's Reward");
  assert.ok(card.button("Claim Today's Reward"));
  next = [{ status: 409, body: { program: 'daily_v1', error: 'reward_date_changed' } }, { body: { ...hub, clubCheckIn: { ...club, date: '2027-01-01', diamonds: 15 } } }];
  await card.press("Claim Today's Reward");
  assert.match(card.says(), /A New Reward Day Has Started/);
  assert.match(card.says(), /15 Diamonds/);
});

test('a missed day is offered before the claim, at the server\'s price', async () => {
  const shield = { canBuy: true, covers: '2026-12-30', price: 25 };
  const card = await show({ ...hub, protection: shield, clubCheckIn: { ...club, diamonds: 5 } });
  assert.match(card.says(), /You Missed\s+December 30/);
  next = [{ body: { program: 'daily_v1', success: true, clubCheckIn: { ...club, diamonds: 15 }, terms, protection: { canBuy: false } } }];
  await card.press('Protect My Streak, 25 Diamonds');
  assert.equal(server.find((c) => c.action === 'protect').lane, 'arena');
  assert.match(card.says(), /15 Diamonds/);
  assert.equal(card.button('Protect'), undefined);
});

test('both Hub surfaces use the one card, and no copy calls a club check-in automatic', () => {
  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  for (const file of ['src/components/rewards/PassportVisit.jsx', 'pages/hub/daily-rewards/index.js']) assert.match(read(file), /<ClubCheckIn/);
  assert.match(read('src/components/rewards/PassportVisit.jsx'), /if \(!result\.clubCheckInUnread\)/);
  assert.doesNotMatch(read('src/data/diamondStoreData.js'), /daily_v1_checkin'\)\s*return r\.description \+/);
});

test('the install bar never covers the claim, and a finished notice makes way for it', () => {
  // Found on December 31, 2026 in the iPhone browser engine: the bar took every tap meant for Claim.
  const read = (file) => readFileSync(path.join(root, file), 'utf8');
  assert.match(read('src/components/rewards/RewardPop.module.css'), /body:has\(\.pop\[data-place="dock"\]\) :global\(\.sp-pwa-install-bar\) \{\s*display: none !important;/);
  assert.match(read('src/components/ui/PWAInstallPrompt.jsx'), /className="sp-pwa-install-bar"/);
  assert.match(read('src/components/rewards/PassportVisit.jsx'), /const finished = club \? !readyToClaim\(club\.state\)[\s\S]*?8000/);
});
