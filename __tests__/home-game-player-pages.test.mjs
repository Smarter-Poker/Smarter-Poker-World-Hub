// What a player sees and sends on the Home Games pages (2026-12-22 audit).
// Each case renders the real page and fails on the code before its fix:
//   HG_SOURCE_REF=origin/main node --test __tests__/home-game-player-pages.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load, mount, sourceOf, world } from './helpers/home-game-screen.mjs';

const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const event = (id, offset, over = {}) => ({ id, group_id: 'r1', title: 'Game ' + id, scheduled_date: day(offset), start_time: '19:00:00',
  status: offset < 0 ? 'completed' : 'scheduled', format: 'cash', max_players: 9, timezone: 'America/Chicago', my_rsvp: null, ...over });
const room = { id: 'r1', name: 'Fixture Room', owner_id: 'host', max_players: 9, city: 'Austin', state: 'TX', default_stakes: '$2/$5', default_game_type: 'plo' };
const reply = (response, over = {}) => ({ response, is_confirmed: false, seat_number: null, bringing_guests: 0, guest_names: [], message: null, ...over });

function roomServer({ events = [], membership = { status: 'approved', role: 'member' }, posts = [], reviews = {}, group = room, write } = {}) {
  return request => {
    const { url = '', method, rpc } = request;
    if (rpc) return { status: 200, body: [] };
    if (method !== 'GET') return write?.(request) || { status: 200, body: { success: true } };
    const review = /events\/([^/]+)\/reviews$/.exec(url);
    if (review) {
      const list = reviews[review[1]] || [];
      return { status: 200, body: { success: true, data: { reviews: list, average_rating: 4, total_reviews: list.length } } };
    }
    if (/\/members$/.test(url)) return membership?.status === 'approved' ? { status: 200, body: { success: true, members: [{ id: 'm1', user_id: 'ana', ...membership }] } } : { status: 403, body: { success: false, error: 'No' } };
    if (/\/posts$/.test(url)) return { status: 200, body: { success: true, posts } };
    if (/events\?/.test(url)) return { status: 200, body: { events } };
    return { status: 200, body: { success: true, group, my_membership: membership } };
  };
}
// The form stands in; the names of its stars are the shared component's own.
const PlayerRating = Object.assign(() => null, { displayName: 'PlayerRating' });
const shared = readFileSync(new URL('../vendor/commander-shared/src/components/commander/home-games/PlayerRating.jsx', import.meta.url), 'utf8');
const REVIEW_CATEGORIES = [...shared.matchAll(/key: '(\w+)', label: '([\w ]+)'/g)].map(([, key, label]) => ({ key, label }));
async function openRoom(options) {
  const env = world({ server: roomServer(options) });
  const page = load('pages/hub/commander/home-games/[id].js', env, { PlayerRating: { __esModule: true, default: PlayerRating, REVIEW_CATEGORIES } });
  Object.assign(env.router.query, { id: 'r1' }, options?.query);
  return { env, view: await mount(page.default, {}, env) };
}

test('the room lists what is next and never a finished game as upcoming, in any order', async () => {
  const { view } = await openRoom({ events: [event('old', -30), event('older', -60), event('later', 9, { max_players: 8 }), event('next', 2, { max_players: 6, rsvp_seats: 2 })] });
  assert.equal(view.text().match(/Guests \/ Note/g).length, 2, 'only the two coming games are listed');
  const links = view.root.findAll(n => n.type === 'a' && /calendar-ics/.test(n.props.href || '')).map(n => n.props.href);
  assert.match(links[0], /id=next$/);
  assert.match(links[1], /id=later$/);
  assert.match(view.find('SEOHead')[0].props.description, /Next Game: 2\/6 Seats/);
  await view.close();
});

test('the room shows its own stakes and game, not a made-up default', async () => {
  const { view } = await openRoom();
  assert.match(view.text(), /\$2\/\$5/);
  assert.match(view.text(), /PLO/);
  assert.doesNotMatch(view.text(), /\$1\/\$2/);
  await view.close();
});

test('the page remembers the reply, guests, names and note the player already sent', async () => {
  const mine = reply('yes', { bringing_guests: 2, guest_names: ['Alex', 'Jamie'], message: 'Running Late' });
  const { env, view } = await openRoom({ events: [event('next', 2, { my_rsvp: mine, allow_guests: true })] });
  assert.match(view.text(), /Going/);
  assert.doesNotMatch(view.text(), /I'm In/);
  await view.do(() => view.button('Guests / Note').props.onClick());
  const form = view.find('RsvpForm')[0].props.currentRsvp;
  assert.equal(form.bringing_guests, 2);
  assert.equal(JSON.stringify(form.guest_names), '["Alex","Jamie"]');
  assert.equal(form.message, 'Running Late');
  // A quick button sends the answer alone; the server keeps the rest.
  await view.do(() => view.button('Cancel').props.onClick());
  const sent = env.requests.find(r => /\/rsvp$/.test(r.url || ''));
  assert.deepEqual(sent.body, { response: 'no' });
  await view.close();
});

test('an older server that sends only the answer still shows it', async () => {
  const { view } = await openRoom({ events: [event('next', 2, { my_rsvp: 'waitlist' })] });
  assert.match(view.text(), /Waitlisted/);
  await view.close();
});

test('an answer changed on another device replaces the one made here', async () => {
  const events = [event('next', 2)];
  const { env, view } = await openRoom({ events, write: () => ({ status: 200, body: { success: true, rsvp: { response: 'yes' } } }) });
  events[0].my_rsvp = reply('yes');
  await view.do(() => view.button("I'm In").props.onClick());
  assert.match(view.text(), /Going/);
  events[0].my_rsvp = reply('maybe');
  await env.refresh();
  assert.doesNotMatch(view.text(), /Going/);
  assert.ok(view.button('Confirm'));
  await view.close();
});

test('the review is for the latest game the player attended', async () => {
  const events = [event('first', -90), event('missed', -3, { my_rsvp: reply('no') }), event('played', -10, { my_rsvp: reply('yes') }), event('longago', -40, { my_rsvp: reply('yes') })];
  const { env, view } = await openRoom({ events });
  assert.equal(view.find('PlayerRating')[0].props.event.id, 'played');
  await view.do(() => view.find('PlayerRating')[0].props.onSubmit({ rating: 5, review_text: 'Great' }));
  assert.match(env.requests.find(r => r.method === 'POST').url, /events\/played\/reviews$/);
  assert.equal(view.find('PlayerRating').length, 0);
  await view.close();
});

test('the reminder opens the form for the game it names; a game not finished or their own is never offered', async () => {
  const events = [event('played', -10, { my_rsvp: reply('yes') }), event('asked', -20, { my_rsvp: reply('yes') }),
    event('open', -2, { my_rsvp: reply('yes'), status: 'scheduled' }), event('mine', -4, { my_rsvp: reply('yes'), host_id: 'ana' })];
  for (const [asked, offered] of [['asked', 'asked'], ['open', 'played'], ['mine', 'played'], ['nobody', 'played']]) {
    const { view } = await openRoom({ events, query: { review: asked } });
    assert.equal(view.find('PlayerRating')[0].props.event.id, offered, asked);
    await view.close();
  }
});

test('category stars a player gave are shown on the review', async () => {
  const { view } = await openRoom({ events: [event('a', -5)], reviews: { a: [{ id: 'v', reviewer_id: 'ben', rating: 4, game_quality: 5, host_rating: null, location_rating: 2, review_text: 'Fun', created_at: day(-4) }] } });
  assert.match(view.text(), /Game Quality\s*5/);
  assert.match(view.text(), /Location\s*2/);
  assert.doesNotMatch(view.text(), /Host\s*null|Host\s*0/);
  await view.close();
});

test('a player who attended nothing is not asked for a review, nor asked twice', async () => {
  let opened = await openRoom({ events: [event('a', -5), event('b', -9, { my_rsvp: reply('no') })] });
  assert.equal(opened.view.find('PlayerRating').length, 0);
  await opened.view.close();
  opened = await openRoom({ events: [event('a', -5, { my_rsvp: reply('yes') })], reviews: { a: [{ id: 'v', reviewer_id: 'ana', rating: 4, review_text: 'Loved The Snacks', created_at: day(-4) }] } });
  assert.equal(opened.view.find('PlayerRating').length, 0);
  assert.match(opened.view.text(), /Loved The Snacks/, 'the written review is shown');
  await opened.view.close();
});

test('a review that was not saved tells the form so, and keeps the reason', async () => {
  const { env, view } = await openRoom({ events: [event('a', -5, { my_rsvp: reply('yes') })],
    write: () => ({ status: 403, body: { success: false, error: { message: 'Must Attend Game To Review' } } }) });
  let failure;
  await view.do(async () => { try { await view.find('PlayerRating')[0].props.onSubmit({ rating: 5 }); } catch (error) { failure = error; } });
  assert.match(String(failure?.message), /Must Attend Game To Review/, 'the form is told, so it keeps the text');
  assert.deepEqual(env.toasts, [['error', 'Must Attend Game To Review']]);
  assert.equal(view.find('PlayerRating').length, 1);
  await view.close();
});

test('no answer on the first read offers a retry; only a refusal is Group Not Found', async () => {
  const env = world({ server: roomServer() });
  const page = load('pages/hub/commander/home-games/[id].js', env);
  env.router.query.id = 'r1';
  env.failing = 'dead';
  let view = await mount(page.default, {}, env);
  assert.doesNotMatch(view.text(), /Group Not Found/);
  assert.match(view.text(), /Could Not Load This Home Game/);
  env.failing = null;
  await view.do(() => view.button('Try Again').props.onClick());
  assert.match(view.text(), /Fixture Room/);
  await view.close();
  env.failing = 404;
  view = await mount(page.default, {}, env);
  assert.match(view.text(), /Group Not Found/);
  await view.close();
});

test('an older read that answers late does not overwrite a newer one', async () => {
  const events = [event('next', 2)];
  const { env, view } = await openRoom({ events });
  const real = env.server;
  let release;
  const held = new Promise(done => { release = done; });
  env.server = async request => {
    if (!/events\?/.test(request.url || '')) return real(request);
    const seen = structuredClone(events);
    if (!env.held) { env.held = true; await held; }
    return { status: 200, body: { events: seen } };
  };
  await env.change(); // This read has the old list and is held back.
  events[0].my_rsvp = reply('yes');
  await env.change();
  assert.match(view.text(), /Going/);
  await view.do(() => release());
  assert.match(view.text(), /Going/, 'the late answer is dropped');
  await view.close();
});

test('a pending player sees the request waiting, not another join form', async () => {
  const { view } = await openRoom({ membership: { status: 'pending', role: 'member' } });
  assert.match(view.text(), /Waiting For Host Approval/);
  assert.equal(view.find('AgeConfirmation').length, 0);
  await view.close();
});

test('a co-host gets the manage link the owner gets; a member does not', async () => {
  const manage = view => view.root.findAll(n => n.type === 'button' && n.props['aria-label'] === 'Manage Home Game').length;
  for (const [membership, links] of [[{ status: 'approved', role: 'admin' }, 1], [{ status: 'approved', role: 'member' }, 0], [{ status: 'pending', role: 'admin' }, 0]]) {
    const { view } = await openRoom({ membership });
    assert.equal(manage(view), links, JSON.stringify(membership));
    await view.close();
  }
});

test('a post names its author', async () => {
  const { view } = await openRoom({ posts: [{ id: 'p', author_id: 'ben', author: { id: 'ben', display_name: 'Ben Stone' }, content: 'Hello', created_at: day(0) }] });
  assert.match(view.text(), /Ben Stone/);
  await view.close();
});

// ── My Home Games ───────────────────────────────────────────────────────────
const groups = [
  { ...room, id: 'r1', name: 'Cheap Room', typical_buyin_max: 100, default_game_type: 'nlhe', default_stakes: '$1/$2', profiles: { display_name: 'Ana Rivers' } },
  { ...room, id: 'r2', name: 'Deep Room', typical_buyin_max: 1000, default_game_type: 'plo', default_stakes: '$5/$10', is_private: true, profiles: { display_name: 'Ben Stone' } },
];
async function openIndex(events = [], rooms = groups) {
  const env = world({ server: ({ url = '' }) => ({ status: 200, body: url.includes('/groups') ? { groups:rooms } : { events } }) });
  const view = await mount(load('pages/hub/commander/home-games/index.js', env).default, {}, env);
  return { env, view, cards: () => view.find('GroupCard').map(card => card.props.group.name) };
}

test('Max Buy-In, Game Type and the host search read the fields a group has', async () => {
  const { view, cards } = await openIndex();
  assert.deepEqual(cards(), ['Cheap Room', 'Deep Room']);
  await view.do(() => view.button('FILTERS').props.onClick());
  const pick = (id, value) => view.do(() => view.root.findAll(n => n.type === 'select' && n.props.id === id)[0].props.onChange({ target: { value } }));
  await pick('home-games-buyin-filter', '200');
  assert.deepEqual(cards(), ['Cheap Room']);
  await pick('home-games-buyin-filter', '');
  await pick('home-games-type-filter', 'plo');
  assert.deepEqual(cards(), ['Deep Room']);
  await pick('home-games-type-filter', 'all');
  await view.do(() => view.root.findAll(n => n.type === 'input' && /Search By City/.test(n.props.placeholder))[0].props.onChange({ target: { value: 'ben stone' } }));
  assert.deepEqual(cards(), ['Deep Room']);
  const card = view.find('GroupCard')[0].props.group;
  assert.equal(card.default_stakes, '$5/$10', 'the card keeps the stakes');
  assert.equal(card.is_private, true);
  await view.close();
});

test('My Home Games listens to its own rooms and reads once for a burst', async () => {
  const { env, view } = await openIndex();
  const bindings = env.channels.flatMap(channel => channel.bindings.map(binding => binding.filter));
  assert.ok(bindings.every(filter => filter.filter), 'no table is watched for the whole platform');
  assert.equal(bindings.find(filter => filter.table === 'commander_home_games').filter, 'group_id=in.(r1,r2)');
  const before = env.requests.length;
  await env.change();
  assert.equal(env.requests.length - before, 2, 'one read of each list for four events');
  await view.close();
});

test('the schedule understands the whole reply as well as the plain answer', async () => {
  const { view } = await openIndex([event('a', 2, { my_rsvp: reply('yes', { is_confirmed: true }) }), event('b', 3, { my_rsvp: 'maybe', my_confirmed: false })]);
  const shown = view.find('PlayerSchedule')[0].props.events;
  assert.equal(JSON.stringify(shown.map(e => [e.my_rsvp, e.my_confirmed])), '[["yes",true],["maybe",false]]');
  await view.close();
});

test('another account never sees the previous one, even when its read fails', async () => {
  const { env, view, cards } = await openIndex();
  env.failing = 'dead';
  await view.do(() => env.signedIn('ben'));
  assert.deepEqual(cards(), []);
  assert.match(view.text(), /Could Not Be Loaded|Unable To Load/);
  await view.close();
});

// ── My Poker Nights ─────────────────────────────────────────────────────────
test('the answer to the last invitation is still told after it leaves the list', async () => {
  const offer = { kind: 'seat_offer', id: 'o1', game: 'g1', name: 'Friday', title: 'Friday Game', table: 1, seat: 4, date: day(1), time: '19:00:00', zone: 'America/Chicago', until: new Date(Date.now() + 600000).toISOString() };
  for (const [answer, words] of [[{ status: 200, body: { ok: true } }, /Accepted\. Your Seat Is Updated/],
    [{ status: 400, body: { error: 'OFFER_EXPIRED' } }, /Changed Or Expired\. Your Answer Was Not Recorded/],
    [{ status: 503, body: {} }, /Could Not Be Confirmed\. Check Your Seat Before Answering Again/]]) {
    let open = true;
    const env = world({ server: ({ rpc }) => {
      if (rpc === 'hg_lineup_action') { open = false; return answer; }
      return { status: 200, body: { rooms: [], events: [], invitations: open ? [offer] : [] } };
    } });
    const view = await mount(load('pages/hub/my-poker-nights.js', env).default, {}, env);
    await view.do(() => view.button('Accept').props.onClick());
    assert.match(view.text(), words);
    assert.equal(view.button('Accept'), undefined);
    await view.close();
  }
});

// ── Typed text ──────────────────────────────────────────────────────────────
const drafts = [
  ['src/components/home-games/HomeCommunity.jsx', { groupId: 'r1', userId: 'ana' }, { hg_night: { ok: true, room, upcoming: [], history: [], people: [], posts: [], polls: [], leaders: [], live: [] } },
    async view => { await view.do(() => view.button('Community').props.onClick()); }],
  ['src/components/home-games/HomePlanner.jsx', { groupId: 'r1', initialGame: 'g1' }, { hg_planner: { success: true, active: true, games: [event('g1', 2)], messages: [], people: [], arrivals: [], carpools: [], templates: [], venues: [], invites: [], notes: [] } }, async () => {}],
];
for (const [file, props, answers, open] of drafts) {
  test(`${file}: text being written survives a locked phone and an offline Save`, async () => {
    const env = world({ server: ({ rpc }) => ({ status: 200, body: answers[rpc] ?? {} }) });
    const view = await mount(load(file, env).default, props, env);
    await open(view);
    const forms = () => view.root.findAll(n => n.type === 'form');
    const [form] = forms();
    assert.ok(form, 'there is a form to write in');
    await env.hide(true);
    assert.equal(forms()[0], form, 'the same form, not a new empty one');
    assert.equal(view.root.findAll(n => n.type === 'fieldset')[0].props.hidden, true, 'nothing private is left showing');
    await env.hide(false);
    assert.equal(forms()[0], form);
    assert.equal(view.root.findAll(n => n.type === 'fieldset')[0].props.hidden, false);
    await env.connect(false);
    let reset = 0;
    const field = { value: 'My Words', files: [], checked: false };
    const elements = new Proxy({}, { get: () => field });
    const before = env.requests.length;
    await view.do(() => form.props.onSubmit({ preventDefault() {}, currentTarget: { elements, reset() { reset += 1; } } }));
    assert.equal(env.requests.length, before, 'nothing is sent offline');
    assert.equal(reset, 0, 'the words stay');
    assert.equal(forms()[0], form);
    assert.match(view.text(), /You Are Offline\. Nothing Was (Sent|Saved)\. Your Text Is Still Here/);
    await view.close();
  });
}

test('Game Night Tools keeps a half filled form through a locked phone, and shows nothing meanwhile', async () => {
  const env = world({ server: ({ rpc }) => ({ status: 200, body: rpc === 'hg_game_desk' ? { ok: true, staff: false, games: [event('g1', 2)], items: [], people: [], help: [], zone: 'America/Chicago' } : {} }) });
  let stops=0;
  const view = await mount(load('src/components/home-games/GameDesk.jsx', env, {
    HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{stops++;}},
  }).default, { groupId: 'r1', userId: 'ana', initialGame: 'g1' }, env);
  const desk = () => view.root.findAll(n => n.type === 'fieldset')[0];
  const form = view.root.findAll(n => n.type === 'form')[0];
  assert.ok(form, 'there is a form to write in');
  await env.hide(true);
  assert.equal(desk().props.hidden, true, 'nothing private is left showing');
  assert.match(view.text(), /Waiting For Verified Game Details/);
  await env.hide(false);
  assert.equal(desk().props.hidden, false);
  assert.equal(view.root.findAll(n => n.type === 'form')[0], form, 'the same form, not a new empty one');
  env.failing = 403;
  await env.refresh();
  assert.equal(desk(), undefined, 'a refusal still clears the desk');
  await view.close();
  assert.equal(stops,1);
});

// ── Joining ─────────────────────────────────────────────────────────────────
test('Go To The Game goes to the game that was joined', async () => {
  for (const [query, status, to] of [[{ code: 'ABC123' }, 'approved', '/hub/commander/home-games/r1'], [{ code: 'ABC123', fromBoard: '1' }, 'approved', '/home-game/ABC123'],
    [{ code: 'ABC123' }, 'pending', '/hub/commander/home-games']]) {
    const env = world({ server: ({ url }) => (url ? { status: 200, body: { success: true, status, group: { id: 'r1', name: 'Fixture Room' } } } : { status: 200, body: {} }) });
    const page = load('pages/hub/commander/home-games/join.js', env);
    Object.assign(env.router.query, query);
    const view = await mount(page.default, {}, env);
    const go = view.button(status === 'pending' ? 'View The Game' : 'Go To The Game');
    assert.ok(go, view.text());
    await view.do(() => go.props.onClick());
    assert.deepEqual(env.pushed, [to], JSON.stringify(query));
    await view.close();
  }
});

// ── The public page and the board ───────────────────────────────────────────
const between = (source, start, end) => { const from = source.indexOf(start); return source.slice(from, source.indexOf(end, from)); };

test('a game date is the same day for a reader in any zone', async () => {
  const body = between(sourceOf('pages/hub/home-games/[slug].js'), 'function formatDate(', '\nfunction formatTime(');
  const zone = process.env.TZ;
  try {
    for (const TZ of ['America/Los_Angeles', 'UTC', 'Europe/London', 'Asia/Tokyo']) {
      process.env.TZ = TZ;
      assert.equal(new Function(body + ';return formatDate("2026-07-09")')(), 'Thu, Jul 9', TZ);
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

test('the public page asks for the age confirmation before a seat request and shows a refusal as itself', () => {
  const page = sourceOf('pages/hub/home-games/[slug].js');
  const request = between(page, 'const submitSeatRequest = async', 'const isOwnerViewing');
  assert.ok(request.indexOf('ensurePlayerAge(supabase, ageConfirmed)') > 0);
  assert.ok(request.indexOf('ensurePlayerAge(') < request.indexOf('/request-seat`'), 'before the request is sent');
  assert.match(between(page, 'htmlFor="hgs-seat-request-note"', 'onClick={submitSeatRequest}'), /<AgeConfirmation checked=\{ageConfirmed\}/);
  const vouch = between(page, 'const handleVouchToggle', 'const handleJoinGroup');
  assert.match(vouch, /isNoAnswer\(err\) \? 'Network Error\. Resyncing State\.\.\.' : err\.message/);
  assert.match(page, /memberRow\?\.status === 'approved' && memberRow\.role === 'admin'/);
  assert.match(page, /\{\(isOwnerViewing \|\| isCoHost\) && \(\s*<Link href=\{`\/hub\/home-games\/\$\{page\.slug\}\/dashboard`\}/);
});

test('the board counts guests in the seats left and writes times the way people do', async () => {
  const env = world();
  const source = sourceOf('pages/home-game/[code].js');
  const card = between(source, 'function UpcomingGameCard(', '\nfunction ') || between(source, 'function UpcomingGameCard(', '\nexport ');
  assert.match(card, /game\.rsvp_seats \?\? game\.rsvp_yes \?\? 0/);
  assert.match(card, /Math\.max\(0, game\.max_players/);
  assert.match(source, /wallClock\(game\.start_time\)/);
  assert.match(source, /wallClock\(group\.typical_time\)/);
  assert.equal(load('src/lib/home-games/tonightCard.mjs', env).wallClock('19:00:00'), '7:00 PM');
});

test('a waitlisted player and one who said no are told different things about picking a seat', () => {
  const { rpcErrorResponse, mapRpcError, ...rest } = load('src/lib/home-games/rpcErrors.mjs', world());
  const answer = Object.values({ rpcErrorResponse, mapRpcError, ...rest }).find(item => typeof item === 'function');
  const words = hint => JSON.stringify(answer({ message: 'WAITLISTED_CANNOT_SELF_SEAT', code: 'P0001', hint }));
  assert.match(words('no'), /You Are Marked Not Coming/);
  assert.doesNotMatch(words('waitlist'), /You Are Marked Not Coming/);
});

test('staff shortcuts lead back into Commander only for approved staff', async()=>{
  const {view}=await openIndex([],groups.map((g,i)=>({...g,my_membership:{role:'admin',status:i?'pending':'approved'}})));
  const links=view.root.findAll(n=>n.type==='a' && n.props.href?.includes('/manage?tab=')).map(n=>n.props.href);
  assert.deepEqual(links.sort(),['events','settings'].map(tab=>'/hub/commander/home-games/r1/manage?tab='+tab));
});

test('membership card matches the signed-in roster row and is never a seat credential',async()=>{
  for (const [status,user_id,shown] of [['approved','ana',true],['approved','ben',false],['pending','ana',false],['banned','ana',false]]) {
    const {view}=await openRoom({membership:{id:'88888888-8888-4888-8888-88881111abcd',status,user_id,role:'member',joined_at:'2023-03-01',games_attended:12}});
    assert.equal(view.text().includes('My Membership Card'),shown);
    assert.equal(view.text().includes('1111ABCD'),shown);
    assert.equal(view.text().includes('Games Attended · 12'),shown);
    assert.doesNotMatch(view.text(),/88888888-8888-4888/);
    await view.close();
  }
});

import * as membershipProof from '../src/lib/home-games/membershipProof.server.mjs';

test('membership proofs use current approval and the selected roster row, never a public URL', async()=>{
  const now=1_800_000_000_000;
  const member={id:'membership-id',group_id:'group-id',user_id:'player-id',status:'approved',joined_at:'2026-01-01'};
  const host={id:'admin-id',group_id:'group-id',user_id:'staff-id',status:'approved',role:'admin'};
  const room={id:'group-id',owner_id:'host-id',is_active:true};
  const restricted=[];
  const client=server=>({from(table){
    let rows=table==='commander_home_groups'?[room]:[member,host];
    let columns;
    return {select(list){
      if(server){assert.equal(table,'commander_home_members');assert.equal(list,'id');restricted.push(list);}
      else assert.doesNotMatch(list,/banned_at|is_roster_only/);
      columns=list.split(',').map(s=>s.trim());return this;
    },is(key,value){assert.ok(server);return this.eq(key,value);},
    eq(key,value){if(!server)assert.doesNotMatch(key,/banned_at|is_roster_only/);
      rows=rows.filter(r=>r[key]===value);return this;},
      async maybeSingle(){return {data:rows[0]?Object.fromEntries(columns.map(c=>[c,rows[0][c]])):null,error:null};}};
  }});
  const db=client(false), authority=client(true);
  for(const row of [member,host])Object.assign(row,{banned_at:null,is_roster_only:false});
  const call=(id,code,at=now,groupId='group-id')=>membershipProof.checkMembership(db,id,groupId,member.id,code,'test-only',authority,()=>at);
  assert.equal(await call('stranger'),null);
  assert.equal(restricted.length,0);
  const issued=await call('player-id');
  assert.equal(restricted.length,1);
  assert.equal(issued.validMs,120000);
  assert.match(issued.code,/^[0-9A-F]{32}$/);
  assert.equal(await call('staff-id'),null);
  assert.equal(await call('host-id'),null);
  assert.equal(await call('player-id',issued.code),null);
  assert.equal(await call('stranger',issued.code),null);
  assert.deepEqual(await call('host-id',issued.code),{membershipId:member.id,validMs:30000});
  assert.equal((await call('staff-id',issued.code,now+119000)).validMs,1000);
  assert.equal(await call('host-id',issued.code,now+120000),null);
  assert.equal(await call('host-id',issued.code,now-1000),null);
  assert.equal(await call('host-id',issued.code,now,'other-group'),null);
  const changed=issued.code.slice(0,31)+(issued.code.endsWith('0')?'1':'0');
  assert.equal(await call('host-id',changed),null);
  host.status='pending';
  assert.equal(await call('staff-id',issued.code),null);
  for (const key of ['status','id','user_id','joined_at']) {
    const before=member[key];
    member[key]=key==='status'?'banned':'replacement';
    assert.equal(await call('host-id',issued.code),null,key);
    member[key]=before;
  }
  room.is_active=false;
  assert.equal(await call('host-id',issued.code),null);
  assert.equal(await call('player-id'),null);
});

test('a private membership check rejects an unauthenticated caller, malformed codes, stale answers and unavailable rosters',async()=>{
  const env=world();
  let auth={ok:false,status:401,body:{success:false}},reads=0;
  const api=load('pages/api/home-games/membership-proof.js',env,{
    rpcBridge:{bridgeRequest:async()=>auth,LIMITS:{write:{}}},
    supabaseServerClient:{createClient:()=>({})},
    serviceRoleKey:{requireServiceRoleKey:()=> 'test-only',sendServiceKeyMissing:()=>false},
    'membershipProof.server':{checkMembership:async()=>{reads++;if(reads===1)return null;throw Error('private details');}},
  }).default;
  const req={method:'POST',body:{action:'verify',groupId:'11111111-1111-4111-8111-111111111111',
    membershipId:'22222222-2222-4222-8222-222222222222',code:'0'.repeat(32)}};
  const res={setHeader(k,v){this[k]=v;},status(n){this.statusCode=n;return this;},json(body){this.body=body;}};
  await api(req,res);
  assert.equal(res.statusCode,401);
  auth={ok:true,user:{id:'staff'},supabase:{}};
  for (const code of [null,undefined,'','https://example.invalid',[],{},'A'.repeat(33)]) {
    await api({...req,body:{...req.body,code}},res);
    assert.equal(res.statusCode,400);
  }
  assert.equal(reads,0);
  await api(req,res);
  assert.equal(res.statusCode,403);
  await api(req,res);
  assert.equal(res.statusCode,503);
  assert.equal(res['Cache-Control'],'private, no-store');
  assert.equal(JSON.stringify(res.body),'{"success":false}');
});

test('membership card and host checker clear the result on disconnect and discard mismatched responses',async()=>{
  const code='A'.repeat(32);
  let matched=false;
  const env=world({server:req=>({status:200,body:req.body.action==='issue'?{success:true,code,validMs:120000}:
    {success:true,membershipId:matched?'m1':'someone-else',validMs:30000}})});
  const Screen=load('src/components/home-games/MembershipCheck.jsx',env,{
    qrcode:{toDataURL:async()=> 'data:image/png;base64,fixture'},
  }).default;
  const player=await mount(Screen,{groupId:'room',membershipId:'m1'},env);
  assert.equal(env.requests.length,0);
  await player.do(()=>player.button('Show Membership Code').props.onClick());
  assert.match(player.text(),/AAAA AAAA/);
  assert.equal(env.requests[0].url,'/api/home-games/membership-proof');
  assert.deepEqual(env.requests[0].body,{groupId:'room',membershipId:'m1',action:'issue'});
  await env.wait(120000);
  assert.doesNotMatch(player.text(),/AAAA/);
  await player.close();
  const member={id:'m1',user_id:'ana',profiles:{display_name:'Ana'},status:'approved'};
  const host=await mount(Screen,{groupId:'room',members:[member,{...member,id:'pending',status:'pending'}]},env);
  const pick=host.root.findByType('select');
  assert.equal(pick.findAllByType('option').length,2);
  await host.do(()=>pick.props.onChange({target:{value:'m1'}}));
  await host.do(()=>host.root.findByType('input').props.onChange({target:{value:code}}));
  await host.do(()=>host.button('Verify Membership').props.onClick());
  assert.match(host.text(),/Membership Not Confirmed/);
  matched=true;
  await host.do(()=>host.button('Verify Membership').props.onClick());
  assert.match(host.text(),/Roster Match · Ana/);
  await env.connect(false);
  assert.doesNotMatch(host.text(),/Roster Match/);
  await host.close();
});

test('expired and ready-only offers never confirm a seat, and a second tap cannot answer twice',async()=>{
  for (const [body,expected] of [[{expired:true},/This Offer Expired/],[{ok:true,ready:true},/Wait For The Host/],[{},/Could Not Be Confirmed/]]) {
    const offer={kind:'seat_offer',id:'offer',game:'game',until:new Date(Date.now()+600000).toISOString()};
    let writes=0;
    const env=world({server:({rpc})=>{
      if (rpc==='hg_lineup_action') {writes++;return {status:200,body};}
      return {status:200,body:{events:[],rooms:[],invitations:writes?[]:[offer,offer]}};
    }});
    const view=await mount(load('pages/hub/my-poker-nights.js',env).default,{},env);
    const accept=view.button('Accept').props.onClick;
    await view.do(()=>Promise.all([accept(),accept()]));
    assert.equal(writes,1);
    assert.match(view.text(),expected);
    assert.doesNotMatch(view.text(),/Accepted\. Your Seat Is Updated/);
    await view.close();
  }
});

test('a changed registration requires local review, survives a stale read and never writes an RSVP',async()=>{
  let game=event('night',2,{my_rsvp:'yes',my_confirmed:true,stakes:'1/2',host_id:'host'});
  const offer={kind:'seat_offer',id:'offer',game:'night',until:new Date(Date.now()+600000).toISOString()};
  const env=world({server:()=>({status:200,body:{rooms:[{id:'r1',name:'Group'}],events:[game],invitations:[offer]}})});
  const view=await mount(load('pages/hub/my-poker-nights.js',env).default,{},env);
  assert.match(view.text(),/0 Assigned Seats/);
  assert.match(view.text(),/1 Confirmed Without A Seat Assignment/);
  assert.doesNotMatch(view.text(),/Game Details Changed/);
  game={...game,start_time:'20:00',stakes:'2/4',host_id:'new',buyin_min:0,buyin_max:125};
  await env.change();
  assert.match(view.text(),/Game Details Changed/);
  assert.match(view.text(),/Start · Host · Stakes/);
  assert.match(view.text(),/Buy-In · Minimum 0 · Maximum 125/);
  assert.equal(view.button('Accept').props.disabled,true);
  await view.do(()=>view.button('Accept').props.onClick());
  await env.connect(false);
  assert.equal(view.button('I Reviewed These Changes').props.disabled,true);
  await env.connect(true);
  await view.do(()=>view.button('I Reviewed These Changes').props.onClick());
  assert.equal(view.button('Accept').props.disabled,false);
  game={...game,friends:2};
  await env.change();
  assert.doesNotMatch(view.text(),/Game Details Changed/);
  game={...game,timezone:'America/New_York'};
  await env.change();
  assert.match(view.text(),/Game Details Changed/);
  assert.equal(env.requests.some(r=>r.rpc==='hg_lineup_action'),false);
  await view.close();
});

test('empty nights distinguish pending membership and give a way back to upcoming games',async()=>{
  const env=world({server:()=>({status:200,body:{rooms:[{id:'r1',name:'Room',pending:true}],events:[],invitations:[]}})});
  const view=await mount(load('pages/hub/my-poker-nights.js',env).default,{},env);
  assert.match(view.text(),/Each Game Has A Separate RSVP And Seat Assignment/);
  assert.match(view.text(),/Browse Home Games/);
  await view.do(()=>view.button('Waiting Lists').props.onClick());
  await view.do(()=>view.button('Show Upcoming Games').props.onClick());
  assert.equal(view.button('Upcoming').props['aria-pressed'],true);
  await view.close();
});

async function openCommanderIndex({ user = null, query = {}, tab = 'my-games', access, groups = [] } = {}) {
  const env = world({ user, server: ({ url }) => {
    if (url === '/api/check-access') return { status: 200, body: { confirmed: true, hasAccess: access } };
    return { status: 200, body: { groups, events: [] } };
  } });
  const page = load('pages/hub/commander/home-games/index.js', env, {
    openClubCommander: { resolveCommanderHref: path => 'https://commander.test' + path },
    usePersistedFilters: { usePersistedFilters: () => ({ filters: { filter: 'all', activeTab: tab }, setFilter() {} }) },
  });
  Object.assign(env.router.query, query);
  env.router.replace = env.router.push;
  env.window.location.replace = href => { env.window.location.href = href; };
  const view = await mount(page.default, {}, env);
  return { env, view, click: label => view.do(() => view.button(label).props.onClick()) };
}

test('guests see sign-in instead of a retry loop and never read age terms or enter a code before login', async () => {
  const { env, view, click } = await openCommanderIndex();
  assert.match(view.text(), /Sign In To View Your Games/);
  assert.equal(view.button('Retry'), undefined);
  await click('JOIN BY CODE');
  assert.equal(view.find('AgeConfirmation').length, 0);
  assert.equal(view.root.findAllByProps({ id: 'home-games-join-code' }).length, 0);
  await click('Sign In');
  assert.deepEqual(env.pushed, ['/auth/login?redirect=%2Fhub%2Fcommander%2Fhome-games%3Fjoin%3D1']);
  assert.equal(env.requests.length, 0);
  await view.close();
});

test('returning by code asks for confirmation and a different account cannot inherit the code or consent', async () => {
  const { env, view, click } = await openCommanderIndex({ user: 'ana', query: { join: '1' } });
  const code = () => view.root.findByProps({ id: 'home-games-join-code' });
  await view.do(() => code().props.onChange({ target: { value: 'ABC123' } }));
  await view.do(() => view.find('AgeConfirmation')[0].props.onChange(true));
  await view.do(() => env.signedIn('other'));
  assert.equal(view.find('AgeConfirmation').length, 0);
  await click('JOIN BY CODE');
  assert.equal(code().props.value, '');
  assert.equal(view.find('AgeConfirmation')[0].props.checked, false);
  assert.ok(env.requests.every(req => req.method !== 'POST'));
  await view.close();
});

test('a guest returns to the selected room after login without sending private fields or accepting a redirect', async () => {
  const groups = [{ ...room, slug: 'safe-room', invite_code: 'secret' }, { ...room, id: 'r2', slug: '//evil.test' }];
  const { env, view } = await openCommanderIndex({ tab: 'discover', groups });
  for (const card of view.find('GroupCard')) await view.do(() => card.props.onClick());
  assert.deepEqual(env.pushed.map(decodeURIComponent), [
    '/auth/login?redirect=/hub/home-games/safe-room',
    '/auth/login?redirect=/hub/commander/home-games/r2',
  ]);
  await view.close();
});

test('hosting reuses Commander registration only for guests or confirmed non-subscribers', async () => {
  for (const user of [null, 'ana']) {
    const { env, view, click } = await openCommanderIndex({ user, access: false });
    assert.match(view.text(), /\$1\/Month For 3 Months, Then \$29\/Month/);
    await click('HOST GAME');
    const target = new URL(env.window.location.href);
    assert.equal(target.pathname, '/commander/register');
    assert.equal(target.searchParams.get('tier'), 'home_game');
    assert.equal(target.searchParams.get('return'), '/hub/commander/home-games/create');
    assert.equal(env.requests.filter(r => r.url === '/api/check-access').length, user ? 1 : 0);
    await view.close();
  }
});

test('resuming Host Game honors existing access and never sends unknown access to checkout', async () => {
  for (const access of [true, undefined]) {
    const { env, view } = await openCommanderIndex({ user: 'ana', query: { host: '1' }, access });
    assert.deepEqual(env.pushed, access ? ['/hub/commander/home-games/create'] : []);
    assert.equal(env.window.location.href, '');
    if (!access) assert.match(view.text(), /Unable To Check Hosting Access/);
    await view.close();
  }
});

test('a delayed hosting decision cannot navigate another account', async () => {
  const { env, view } = await openCommanderIndex({ user: 'ana' });
  let answer;
  const delayed = new Promise(resolve => { answer = resolve; });
  env.server = ({ url }) => url === '/api/check-access' ? delayed : { status: 200, body: { groups: [], events: [] } };
  await view.do(() => { void view.button('HOST GAME').props.onClick(); });
  assert.equal(view.button('HOST GAME').props.disabled, true);
  await view.do(() => env.signedIn('other'));
  await view.do(() => answer({ status: 200, body: { confirmed: true, hasAccess: true } }));
  assert.equal(view.button('HOST GAME').props.disabled, false);
  assert.deepEqual(env.pushed, []);
  assert.equal(env.window.location.href, '');
  await view.close();
});

test('approved players contact the host through personal Messenger, once per tap burst', async () => {
  const conversationId = '199917a9-7f88-4000-a87a-93cb137ad761';
  const {env,view}=await openRoom({write:()=>({status:200,body:{success:true,conversationId}})});
  const button=view.root.findByProps({'aria-label':'Message Host'});
  await view.do(()=>Promise.all([button.props.onClick(),button.props.onClick()]));
  const writes=env.requests.filter(r=>r.method==='POST' && r.url);
  assert.deepEqual(writes.map(r=>r.url),['/api/messenger/start-conversation']);
  assert.deepEqual(writes[0].body,{otherUserId:'host'});
  assert.deepEqual(env.pushed,['/hub/messenger?conversation='+conversationId]);
  await view.close();
});

test('a refusal or malformed conversation cannot redirect or fall back to the staff endpoint',async()=>{
  for(const response of [{status:403,body:{success:false}},{status:200,body:{success:true,conversationId:'bad&draft=wrong'}}]){
    const {env,view}=await openRoom({write:()=>response});
    const button=view.root.findByProps({'aria-label':'Message Host'});
    await view.do(()=>button.props.onClick());
    assert.equal(env.pushed.length,0);
    assert.ok(!env.requests.some(r=>r.url?.endsWith('/dm-player')));
    assert.equal(button.props.disabled,false);
    await view.close();
  }
});
