// The room camera page (pages/room-live.js), rendered for real (2026-12-22).
//
// Four things broke for the people watching, not the host:
//  - a full reconnect ended the stream for good. The LiveKit SDK unwinds one by
//    reporting every track and participant gone BEFORE it says Reconnecting, and
//    the page read "camera left" as "camera stopped". The first test takes that
//    order from the installed SDK itself, so an SDK that changes it is noticed;
//  - one failed status check ended every later check on an idle page or wall TV;
//  - the Sign In link depended on the capitals of an error message;
//  - a co-host's TV never offered the join link, because only an owner may read
//    the listing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const compile = (source) => {
  const ts = require('typescript');
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
};
const helpers = { '../src/lib/retryAfter.mjs': await import('../src/lib/retryAfter.mjs') };
const RETRY = 'Could Not Verify Room Access Or Camera Status. Try Again.';

async function page({ token = 'token', account = 'viewer', answer = {}, query = { group: 'g' } } = {}) {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const before = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const state = { token, status: 200, down: false, live: true, host: false, requests: [], ...answer };
  const timers = new Set();
  const handlers = {};
  let room;
  const events = ['ParticipantConnected', 'ParticipantDisconnected', 'ConnectionQualityChanged', 'Disconnected', 'Reconnecting', 'SignalReconnecting', 'Reconnected', 'TrackSubscribed', 'TrackUnsubscribed'];
  const mocks = {
    'next/head': { default: () => null },
    'next/router': { useRouter: () => ({ isReady: true, query, asPath: '/room-live' }) },
    '../src/lib/authUtils': { getFreshAccessToken: async () => state.token, getAuthUserId: () => account },
    '../src/components/home-games/RoomCompanion': { RoomCompanion: () => null, CameraHealth: () => null, ViewerAlerts: () => null },
    '../src/lib/roomCameraMedia.mjs': { readFloor: async () => null },
    'livekit-client': {
      RoomEvent: Object.fromEntries(events.map((e) => [e, e])), Track: { Source: {} },
      Room: class {
        constructor() { room = this; this.remoteParticipants = new Map([['camera', {}]]); this.localParticipant = {}; }
        on(event, fn) { (handlers[event] ??= []).push(fn); }
        removeAllListeners() { for (const key of Object.keys(handlers)) delete handlers[key]; }
        async connect() {} disconnect() {}
      },
    },
  };
  const fetcher = async (_url, options) => {
    const { action } = JSON.parse(options.body);
    state.requests.push(action);
    if (state.down) throw new TypeError('Load failed');
    if (state.status !== 200) return { ok: false, status: state.status, headers: new Headers(state.status === 429 ? { 'Retry-After': '30' } : {}), json: async () => ({ error: state.status === 401 ? 'Sign In First.' : RETRY }) };
    return { ok: true, status: 200, json: async () => ({ host: state.host, live: state.live, title: 'Friday Game', binding: { session: 's', publisher: false } }) };
  };
  const module = { exports: {} };
  const listeners = { addEventListener() {}, removeEventListener() {} };
  new Function('require', 'module', 'exports', 'window', 'navigator', 'fetch', 'document', compile(read('pages/room-live.js')))(
    (key) => mocks[key] || (key.startsWith('../src/') ? helpers[key] : require(key)), module, module.exports,
    { ...listeners, setInterval: (fn) => { timers.add(fn); return fn; }, clearInterval: (fn) => timers.delete(fn) }, {}, fetcher, listeners);
  let tree;
  // A concurrent root, as Next.js mounts it, so updates batch as they do live.
  await act(async () => { tree = create(React.createElement(module.exports.default), { unstable_isConcurrent: true, createNodeMock: () => ({ play: async () => {} }) }); });
  const text = (node) => (typeof node === 'string' ? node : (node.children || []).map(text).join(''));
  return {
    state, room: () => room,
    status: () => text(tree.root.findAll((n) => n.type === 'p' && n.props['aria-live'])[0]),
    alert: () => tree.root.findAll((n) => n.type === 'p' && n.props.role === 'alert').map(text).join(' '),
    link: (label) => tree.root.findAll((n) => n.type === 'a' && text(n) === label)[0]?.props.href,
    press: (label) => act(async () => { tree.root.findAll((n) => n.type === 'button' && text(n) === label)[0].props.onClick(); }),
    // Every event of one synchronous SDK burst, then a turn for deferred work.
    burst: (...list) => act(async () => {
      for (const [event, ...args] of list) for (const fn of [...(handlers[event] || [])]) fn(...args);
      await new Promise((done) => setTimeout(done, 5));
    }),
    wait: (ms) => act(async () => { await new Promise((done) => setTimeout(done, ms)); }),
    pollers: () => timers.size,
    poll: () => act(async () => { for (const fn of [...timers]) await fn(); }),
    async close() { await act(async () => tree.unmount()); globalThis.IS_REACT_ACT_ENVIRONMENT = before; },
  };
}
const track = { kind: 'video', attach() {}, detach() {} };
const publication = { trackName: 'room:0' };
const camera = { identity: 'camera' };
const unwind = [['TrackUnsubscribed', track, publication, camera], ['ParticipantDisconnected', camera], ['Reconnecting']];
async function watching() {
  const ui = await page();
  await ui.press('Watch Live');
  await ui.burst(['TrackSubscribed', track, publication, camera]);
  assert.match(ui.status(), /^Watching/);
  return ui;
}

test('the installed SDK reports the camera gone before it says Reconnecting', async () => {
  const sdk = read('node_modules/livekit-client/dist/livekit-client.esm.mjs');
  const start = sdk.indexOf('this.handleRestarting = () => {');
  const body = sdk.slice(start, sdk.indexOf('this.handleRestarted = ', start));
  assert.ok(start > 0 && body.indexOf('handleParticipantDisconnected') > 0
    && body.indexOf('handleParticipantDisconnected') < body.indexOf('RoomEvent.Reconnecting'), 'the order the next tests replay');
});

test('a full reconnect recovers the stream, with or without a resume attempt first', async () => {
  for (const first of [[], [['SignalReconnecting']]]) {
    const ui = await watching();
    ui.room().remoteParticipants.clear();
    await ui.burst(...first, ...unwind);
    assert.match(ui.status(), /^Reconnecting/, 'a reconnect is not a camera that stopped');
    ui.room().remoteParticipants.set('camera', {});
    await ui.burst(['Reconnected']);
    await ui.burst(['TrackSubscribed', track, publication, camera]);
    assert.match(ui.status(), /^Watching/, 'nobody had to press Watch Live again');
    await ui.close();
  }
});

test('a camera that really stops, before or during a reconnect, still ends the stream', async () => {
  const left = await watching();
  left.room().remoteParticipants.clear();
  await left.burst(...unwind.slice(0, 2));
  assert.match(left.status(), /^Stopped/);
  assert.equal(left.alert(), 'Camera Stopped.');
  await left.close();
  const unpublished = await watching();
  await unpublished.burst(unwind[0]);
  assert.match(unpublished.status(), /^Stopped/, 'video withdrawn while the camera stays in the room');
  await unpublished.close();
  const away = await watching();
  away.room().remoteParticipants.clear();
  await away.burst(...unwind);
  await away.burst(['Reconnected']);
  assert.match(away.status(), /^Stopped/, 'back in the room and the camera is not');
  await away.close();
});

test('one failed status check clears the details but never ends the checks', async () => {
  for (const failure of [{ status: 503 }, { down: true }]) {
    const ui = await page();
    assert.match(ui.status(), /^Camera Live/);
    Object.assign(ui.state, failure);
    await ui.poll();
    assert.match(ui.status(), /^Stopped/);
    assert.equal(ui.link('Sign In To Watch'), undefined);
    assert.equal(ui.pollers(), 1, 'still checking');
    await ui.poll();
    assert.equal(ui.pollers(), 1, 'a second failure does not end it either');
    Object.assign(ui.state, { status: 200, down: false, live: false });
    await ui.poll();
    assert.match(ui.status(), /^Camera Off/, 'the page came back by itself');
    assert.equal(ui.alert(), '');
    await ui.close();
  }
  // A decision is not retried, and a page that was refused shows no details.
  const refused = await page();
  refused.state.status = 403;
  await refused.poll();
  assert.match(refused.status(), /^Stopped/);
  assert.equal(refused.pollers(), 0);
  await refused.close();
});

test('a refused check (429) waits as long as the server said, then comes back by itself', async (t) => {
  let clock = Date.now();
  t.mock.method(Date, 'now', () => clock);
  const ui = await page();
  ui.state.status = 429;
  await ui.poll();
  assert.match(ui.status(), /^Stopped/);
  assert.equal(ui.pollers(), 1, 'still checking');
  const sent = ui.state.requests.length;
  ui.state.status = 200;
  clock += 29_000;
  await ui.poll();
  assert.equal(ui.state.requests.length, sent, 'nothing is sent before the wait is over');
  clock += 1_000;
  await ui.poll();
  assert.equal(ui.state.requests.length, sent + 1);
  assert.match(ui.status(), /^Camera Live/);
  await ui.close();
});

test('a signed-out visitor is offered the sign-in, and it returns to this room', async () => {
  const out = await page({ token: null, account: null });
  assert.equal(out.link('Sign In To Watch'), '/auth/login?redirect=' + encodeURIComponent('/room-live?group=g'));
  assert.equal(out.pollers(), 0);
  await out.close();
  const expired = await page({ answer: { status: 401 } });
  assert.ok(expired.link('Sign In To Watch'), 'the server says so too');
  await expired.close();
  // A stored account whose token could not be refreshed: offer it, keep trying.
  const stale = await page({ token: null });
  assert.ok(stale.link('Sign In To Watch'));
  stale.state.token = 'fresh';
  await stale.poll();
  assert.match(stale.status(), /^Camera Live/);
  await stale.close();
});

test('a stream survives an answer that is late, for a while; a refusal ends it at once', async (t) => {
  let clock = Date.now();
  t.mock.method(Date, 'now', () => clock);
  for (const failure of [{ status: 503 }, { down: true }]) {
    const ui = await watching();
    // Four hours of checks with one lost in every four.
    for (let check = 0; check < 960; check += 1) {
      Object.assign(ui.state, { status: 200, down: false }, check % 4 === 2 ? failure : {});
      clock += 15_000;
      await ui.poll();
    }
    assert.match(ui.status(), /^Watching/, 'four hours on a weak line');
    Object.assign(ui.state, failure);
    for (const seconds of [15, 30, 45, 60, 75, 90]) {
      clock += 15_000;
      await ui.poll();
      assert.match(ui.status(), /^Watching/, `${seconds} seconds without an answer`);
    }
    clock += 15_000;
    await ui.poll();
    assert.match(ui.status(), /^Stopped/, 'nobody is watched on access that cannot be confirmed');
    await ui.close();
  }
  for (const status of [401, 403, 409]) {
    const ui = await watching();
    ui.state.status = status;
    clock += 15_000;
    await ui.poll();
    assert.match(ui.status(), /^Stopped/, `${status} is a decision`);
    await ui.close();
  }
});

test('access that cannot be read right after a reconnect is asked for again', async () => {
  const ui = await watching();
  ui.room().remoteParticipants.clear();
  await ui.burst(...unwind);
  ui.room().remoteParticipants.set('camera', {});
  ui.state.down = true;
  await ui.burst(['Reconnected']);
  assert.match(ui.status(), /^Reconnecting/);
  ui.state.down = false;
  await ui.burst(['TrackSubscribed', track, publication, camera]);
  await ui.wait(2200);
  assert.match(ui.status(), /^Watching/);
  await ui.close();
});

test('the camera phone asks to stay awake again each time the page comes back', async () => {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const source = read('src/components/home-games/RoomCompanion.jsx');
  const listeners = {};
  const document = { hidden: false, addEventListener: (e, fn) => { listeners[e] = fn; }, removeEventListener: (e) => { delete listeners[e]; } };
  const locks = [];
  const navigator = { wakeLock: { request: async () => { const lock = { released: false, addEventListener() {}, removeEventListener() {}, release: async () => { lock.released = true; } }; locks.push(lock); return lock; } } };
  const module = { exports: {} };
  const stub = new Proxy({}, { get: (_t, key) => (key === '__esModule' ? true : () => null) });
  new Function('require', 'module', 'exports', 'navigator', 'document', 'window', compile(source))(
    (key) => (key.startsWith('react') ? require(key) : stub), module, module.exports, navigator, document, { addEventListener() {}, removeEventListener() {} });
  let tree;
  await act(async () => { tree = create(React.createElement(module.exports.CameraHealth, { ends: Date.now() + 3600e3, session: { started: Date.now() }, paused: false })); });
  assert.equal(locks.length, 1);
  locks[0].released = true; // The browser's own doing when the page is hidden.
  document.hidden = true;
  await act(async () => { await listeners.visibilitychange(); });
  assert.equal(locks.length, 1, 'never asked for while hidden');
  document.hidden = false;
  await act(async () => { await listeners.visibilitychange(); await listeners.visibilitychange(); });
  assert.equal(locks.length, 2, 'asked for again, once');
  await act(async () => tree.unmount());
  assert.equal(locks[1].released, true);
  assert.equal(listeners.visibilitychange, undefined);
});

async function floor(answers) {
  const module = { exports: {} };
  const calls = [];
  const supabase = { rpc: async (name, args) => { calls.push([name, args]); return answers[name] || { data: null, error: { message: 'OWNER_REQUIRED' } }; } };
  new Function('require', 'module', 'exports', compile(read('src/lib/roomCameraMedia.mjs')))(
    (key) => { assert.equal(key, './supabase'); return { supabase }; }, module, module.exports);
  return { result: await module.exports.readFloor({ group: 'g' }, 'cohost', true), calls };
}

test("a co-host's TV has the join link of a publicly listed game, and only of one", async () => {
  const board = { data: { events: [], canReserve: true } };
  const nights = { data: [{ group_id: 'other', group_slug: 'wrong' }, { group_id: 'g', group_slug: 'friday-game' }] };
  const listed = { data: { g: { member: true, live: false } } };
  const cohost = await floor({ hg_board: board, hg_night_directory: listed, get_user_home_games_calendar: nights });
  assert.equal(cohost.result.join, '/hub/home-games/friday-game');
  assert.deepEqual(cohost.calls.find(([n]) => n === 'hg_night_directory')[1], { p_groups: ['g'] });
  assert.deepEqual(cohost.calls.find(([n]) => n === 'get_user_home_games_calendar')[1], { p_caller_user_id: 'cohost' });
  // Private, unlisted or unreadable: no link.
  assert.equal((await floor({ hg_board: board, hg_night_directory: { data: {} }, get_user_home_games_calendar: nights })).result.join, null);
  assert.equal((await floor({ hg_board: board, get_user_home_games_calendar: nights })).result.join, null);
  assert.equal((await floor({ hg_board: board, hg_night_directory: listed })).result.join, null);
  // The owner's own answer is unchanged, and asks for nothing more.
  const owner = await floor({ hg_board: board, hg_listing: { data: { listed: true, private: false, slug: 'friday-game' } } });
  assert.equal(owner.result.join, '/hub/home-games/friday-game');
  assert.equal(owner.calls.length, 2);
  assert.equal((await floor({ hg_board: board, hg_listing: { data: { listed: false, private: false, slug: 'friday-game' } } })).result.join, null);
});

test('paired phone controls TV levels without sharing the floor or accepting another peer',async()=>{
  const React=require('react'), {create,act}=require('react-test-renderer');
  const preparation=await import('../src/lib/home-games/hostPreparation.mjs');
  const peers={},messages=[];
  class Room {
    events={};
    remoteParticipants=new Map();
    on(name,handler){this.events[name]=handler;}
    disconnect(){}
    removeAllListeners(){this.events={};}
    async connect(_url,who){
      peers[who]=this;
      this.who=who;
      this.other=who==='tv'?'remote':'tv';
      if(peers[this.other]){
        this.remoteParticipants.set(this.other,{});
        peers[this.other].remoteParticipants.set(who,{});
        peers[this.other].events.ParticipantConnected();
      }
    }
    localParticipant={publishData:async payload=>{
      messages.push(new TextDecoder().decode(payload));
      peers[this.other].events.DataReceived(payload,{identity:this.who});
    }};
  }
  const module={exports:{}};
  const stub=new Proxy({},{get:(_,key)=>key==='__esModule'?true:()=>null});
  const events=new Proxy({},{get:(_,key)=>key});
  const saved=new Map();
  const window=Object.assign(new EventTarget(),{location:{hash:'#ticket'},sessionStorage:{
    setItem:(key,value)=>saved.set(key,value),getItem:key=>saved.get(key),removeItem:key=>saved.delete(key)
  }});
  new Function('require','module','exports','navigator','document','window',compile(read('src/components/home-games/RoomCompanion.jsx')))(
    key=>key.startsWith('react')?require(key):key.includes('hostPreparation')?preparation:
      key==='livekit-client'?{Room,RoomEvent:events}:stub,module,module.exports,{},new EventTarget(),window);
  const device=mode=>React.createElement(module.exports.RoomCompanion,{mode,clockOwner:'test-host',base:'room',title:'Private Room',
    authorize:async()=>({target:'tv',token:mode,ticket:'ticket'}),activity:'Ready'});
  let tv,phone;
  const click=(tree,label)=>act(async()=>tree.root.find(n=>n.type==='button'&&n.props.children===label).props.onClick());
  const output=tree=>JSON.stringify(tree.toJSON());
  try {
    await act(async()=>{tv=create(device('tv'));phone=create(device('remote'));});
    await click(tv,'Pair Phone');
    await click(phone,'Connect Remote');
    await act(async()=>phone.root.find(n=>n.props.placeholder==='180-10-0').props.onChange({target:{value:'180-10-0'}}));
    await click(phone,'Replace Timer With Paused Levels');
    for(const tree of [tv,phone]) assert.match(output(tree),/Level 1 ·/);
    await click(phone,'Start');
    assert.match(output(tv),/Running/);
    await act(async()=>peers.tv.events.DataReceived(new TextEncoder().encode('{"action":"Timer","value":5}'),{identity:'other'}));
    assert.match(output(tv),/Level 1 ·/);
    await click(phone,'Pause');
    assert.match(output(tv),/Paused/);
    assert.doesNotMatch(messages.join(''),/Private Room|ticket/);
    assert.equal(saved.size,1);
    assert.doesNotMatch([...saved.values()].join(''),/test-host|Private Room|ticket/);
    await act(async()=>peers.remote.events.Reconnected());
    assert.match(messages.at(-2),/Status/);
    await act(async()=>tv.unmount());
    await act(async()=>{tv=create(device('tv'));});
    assert.match(output(tv),/Level 1 ·/);
    assert.match(output(tv),/Paused/);
    assert.doesNotMatch(output(tv),/Paired/);
    await act(async()=>tv.root.find(n=>n.type==='button' && n.props.children?.[0]===5).props.onClick());
    assert.equal(saved.size,0);
  } finally { await act(async()=>{tv?.unmount();phone?.unmount();}); }
});
