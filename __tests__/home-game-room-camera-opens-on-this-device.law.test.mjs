// Stream The Room opens the camera of the device it is opened on (Dan, 2026-12-22).
//
// Dan, verbatim: "stream the room should open the camera if its already on a
// mobile device like a tablet or phone or just detect the camera. not scan a
// qr code."
//
// Before, a host who tapped Stream The Room on a phone landed on a setup page:
// two companion links, a "Use A Camera Phone" code to scan with the phone
// already in their hand, nine settings, and Preview Camera last. Now the page
// asks the browser whether this device has a camera and, for a host whose room
// camera is off, opens it as a private preview. The code is offered only for
// bringing a different phone in, and never on a phone or tablet that has a
// camera of its own.
//
// What must not change: nothing is sent until the host confirms filming
// consent and presses Go Live, a viewer's camera is never touched, and a later
// status change never turns on hardware.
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
const text = (node) => (typeof node === 'string' ? node : (node.children || []).map(text).join(''));

async function page({ host = true, live = false, cameras = 1, touch = true, query = { venue: '7' }, listing = true } = {}) {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const before = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const state = { live, opened: 0, stopped: 0, requests: [], companion: null };
  const timers = new Set();
  const mocks = {
    'next/head': { default: () => null },
    'next/router': { useRouter: () => ({ isReady: true, query, asPath: '/room-live' }) },
    '../src/lib/authUtils': { getFreshAccessToken: async () => 'token', getAuthUserId: () => 'host' },
    '../src/components/home-games/RoomCompanion': {
      RoomCompanion: (props) => { state.companion = props; return null; }, CameraHealth: () => null, ViewerAlerts: () => null,
    },
    '../src/lib/roomCameraMedia.mjs': { ...await import('../src/lib/roomCameraMedia.mjs'), readFloor: async () => null },
    '../src/lib/retryAfter.mjs': await import('../src/lib/retryAfter.mjs'),
    'livekit-client': { RoomEvent: {}, Track: { Source: {} }, Room: class {} },
  };
  const fetcher = async (_url, options) => {
    state.requests.push(JSON.parse(options.body).action);
    return { ok: true, status: 200, json: async () => ({ host, live: state.live, title: 'Friday Room', binding: { session: 's', publisher: false } }) };
  };
  const list = Array.from({ length: cameras }, () => ({ kind: 'videoinput', deviceId: '', label: '' })).concat({ kind: 'audioinput' });
  const navigator = {
    maxTouchPoints: touch ? 5 : 0,
    mediaDevices: {
      ...(listing ? { enumerateDevices: async () => list } : {}),
      async getUserMedia(options) {
        assert.equal(options.audio, false, 'video only');
        state.opened++;
        return { getVideoTracks: () => [{ stop() { state.stopped++; }, getSettings: () => ({}) }] };
      },
    },
  };
  const listeners = { addEventListener() {}, removeEventListener() {} };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'window', 'navigator', 'fetch', 'document', compile(read('pages/room-live.js')))(
    (key) => mocks[key] || require(key), module, module.exports,
    { ...listeners, matchMedia: (q) => ({ matches: q.includes('coarse') ? touch : false }), setInterval: (fn) => { timers.add(fn); return fn; }, clearInterval: (fn) => timers.delete(fn) },
    navigator, fetcher, listeners);
  let tree;
  await act(async () => { tree = create(React.createElement(module.exports.default), { unstable_isConcurrent: true, createNodeMock: () => ({ play: async () => {} }) }); });
  await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
  const button = (label) => tree.root.findAll((n) => n.type === 'button' && text(n) === label)[0];
  return {
    state, button,
    view: () => tree.root.findByType('main').props['data-camera-view'],
    // Hidden by the page's own class, so an element that is in the tree can still be out of sight.
    shown: (label) => { let n = button(label); if (!n) return false; for (; n; n = n.parent) if (/(^| )hidden( |$)/.test(n.props?.className || '')) return false; return true; },
    video: () => tree.root.findAllByType('video')[0].props.className,
    control: (label) => tree.root.findAll((n) => n.type === 'select' && n.props['aria-label'] === label)[0],
    status: () => text(tree.root.findAll((n) => n.type === 'p' && n.props['aria-live'])[0]),
    press: (label) => act(async () => { button(label).props.onClick(); await new Promise((done) => setTimeout(done, 5)); }),
    poll: () => act(async () => { for (const fn of [...timers]) await fn(); }),
    async close() { await act(async () => tree.unmount()); globalThis.IS_REACT_ACT_ENVIRONMENT = before; },
  };
}

test('a host on a phone or tablet sees the camera at once, and nothing is sent', async () => {
  for (const query of [{ venue: '7' }, { group: 'g' }]) {
    const ui = await page({ query });
    assert.equal(ui.state.opened, 1, 'the camera opened without a tap or a code');
    assert.match(ui.status(), /^Private Preview/);
    assert.deepEqual(ui.state.requests.filter((a) => a !== 'inspect'), [], 'no broadcast was asked for');
    assert.equal(ui.button('Go Live').props.disabled, true, 'Go Live waits for the filming consent');
    assert.deepEqual(ui.state.companion.local, { touch: true, camera: true }, 'the companion is told what this device has');
    await ui.close();
  }
});

test('a computer with a camera opens it too', async () => {
  const ui = await page({ touch: false });
  assert.equal(ui.state.opened, 1);
  assert.match(ui.status(), /^Private Preview/);
  await ui.close();
});

test('the broadcast settings can be set during the preview, and Camera Setup returns to the rest', async () => {
  const ui = await page();
  for (const label of ['Stop Camera After', 'Who Can Watch', 'Video Delay']) assert.ok(ui.control(label), label);
  assert.ok(ui.button('Hide Lower Half'));
  await ui.press('Camera Setup');
  assert.match(ui.status(), /^Camera Off/);
  assert.equal(ui.state.stopped, 1, 'the preview camera was released');
  assert.equal(ui.state.opened, 1, 'and was not opened a second time');
  assert.ok(ui.control('Camera Orientation') && ui.button('Preview Camera'));
  await ui.close();
});

// Dan, 2026-12-23: "it needs to open in 'full screen mode' it only open up partially."
test('the camera opens in full screen, uncropped, with Go Live on the picture', async () => {
  const ui = await page();
  assert.equal(ui.view(), 'full');
  assert.match(ui.video(), /h-full w-full object-contain/, 'fitted, never cropped: the host sees all that viewers will');
  assert.ok(ui.shown('Go Live') && ui.shown('Stop Now') && ui.shown('Options'));
  assert.equal(ui.shown('Camera Setup'), false, 'settings wait behind Options');
  await ui.press('Options');
  assert.ok(ui.shown('Camera Setup') && ui.shown('Stop Now'));
  await ui.press('Exit Full Screen');
  assert.equal(ui.view(), 'page');
  assert.ok(ui.shown('Go Live') && ui.shown('Camera Setup'));
  assert.equal(ui.state.opened, 1, 'changing the view never restarts the camera');
  await ui.press('Full Screen');
  assert.equal(ui.view(), 'full');
  await ui.press('Stop Now');
  assert.equal(ui.view(), 'page', 'a stopped camera returns to the page');
  await ui.close();
  const viewer = await page({ host: false });
  assert.equal(viewer.view(), 'page', 'nothing to fill the screen with');
  await viewer.close();
});

test('the camera is never opened for a viewer, a live room, a device without one, or an unanswered question', async () => {
  for (const [why, options] of [
    ['a viewer', { host: false }],
    ['a room that is already live', { live: true }],
    ['a device with no camera', { cameras: 0 }],
    ['a browser that cannot list devices', { listing: false }],
    ['a wall TV', { query: { venue: '7', mode: 'tv' } }],
    ['a paired remote', { query: { venue: '7', mode: 'remote' } }],
  ]) {
    const ui = await page(options);
    assert.equal(ui.state.opened, 0, why);
    await ui.close();
  }
});

test('a later status change never turns the camera on', async () => {
  const ui = await page({ live: true });
  ui.state.live = false;
  await ui.poll();
  assert.match(ui.status(), /^Camera Off/);
  assert.equal(ui.state.opened, 0, 'the other camera stopping does not start this one');
  await ui.close();

  const stopped = await page();
  await stopped.press('Stop Now');
  await stopped.press('Refresh Status');
  assert.match(stopped.status(), /^Camera Off/);
  assert.equal(stopped.state.opened, 1, 'a camera the host stopped stays off');
  await stopped.close();
});

test('a phone or tablet with a camera is never asked to scan a code', async () => {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const module = { exports: {} };
  const stub = new Proxy({}, { get: (_t, key) => (key === '__esModule' ? true : () => null) });
  const quiet = { addEventListener() {}, removeEventListener() {}, location: { origin: 'https://smarter.poker' } };
  new Function('require', 'module', 'exports', 'navigator', 'document', 'window', compile(read('src/components/home-games/RoomCompanion.jsx')))(
    (key) => (key.startsWith('react') ? require(key) : stub), module, module.exports, {}, quiet, quiet);
  const before = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  async function companion(local) {
    let tree;
    await act(async () => { tree = create(React.createElement(module.exports.RoomCompanion, { base: '/room-live?venue=7', local })); });
    const details = tree.root.findAll((n) => n.type === 'details');
    const result = { codes: details.length, open: details[0]?.props.open, label: details[0] && text(details[0].findByType('summary')),
      links: tree.root.findAll((n) => n.type === 'a').map(text) };
    await act(async () => tree.unmount());
    return result;
  }
  const phone = await companion({ touch: true, camera: true });
  assert.equal(phone.codes, 0, 'no code on a phone or tablet that has a camera');
  assert.deepEqual(phone.links.slice(0, 2), ['TV Companion', 'Dedicated Camera']);

  const computer = await companion({ touch: false, camera: true });
  assert.equal(computer.codes, 1);
  assert.equal(computer.open, false, 'offered, closed, for bringing a second phone in');
  assert.equal(computer.label, 'Use A Different Phone As The Camera');

  const none = await companion({ touch: false, camera: false });
  assert.equal(none.open, true, 'with no camera here, the phone is the only way');
  assert.match(none.label, /^No Camera Found On This Device/);

  const unknown = await companion(null);
  assert.equal(unknown.codes, 1, 'until the browser answers, the code stays available');
  assert.equal(unknown.open, false);
  globalThis.IS_REACT_ACT_ENVIRONMENT = before;
});
