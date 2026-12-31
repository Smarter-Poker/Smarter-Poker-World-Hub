/**
 * CREATING A CUSTOM AVATAR IS OFF (Dan, 2026-12-31): "just hide the custom avatar
 * creation for now. it has too many bugs and is too expensive to run. Hid it
 * everywhere it currently exists so nobody has access to it".
 *
 * Every generation is a paid image-model call, so hiding buttons is not enough: the
 * routes refuse before they read a player or call a provider. Portraits already saved
 * stay. Turning it back on is Dan's decision, and this file changes with it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';
import * as passes from '../src/content/product/passes.mjs';
import { VIP_WALL_PASS_KEYS, VIP_WALL_ROWS, visibleVipWallRows } from '../src/data/vipWall.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const read = (path) => readFileSync(path, 'utf8');
const ROUTES = readdirSync('pages/api/avatar').map((name) => 'pages/api/avatar/' + name);

test('the switch is off and no avatar pass is sold or advertised', () => {
  assert.equal(passes.CUSTOM_AVATAR_CREATION_OPEN, false);
  assert.deepEqual([...passes.PASSES_NOT_SOLD], ['custom_avatar']);
  assert.equal('custom_avatar' in passes.PRINTED_PASSES, false);
  assert.equal(VIP_WALL_PASS_KEYS.includes('custom_avatar'), false);
  assert.equal(VIP_WALL_ROWS.some((row) => row.gate === 'custom_avatar'), false);
  assert.doesNotMatch(JSON.stringify(visibleVipWallRows({ prices: null })), /custom avatar|avatar builder/i);
  assert.doesNotMatch(read('src/lib/store/diamondOffers.mjs'), /custom_avatar/);
  assert.match(read('pages/api/gates/purchase-pass.js'), /if \(PASSES_NOT_SOLD\.includes\(featureKey\)\) \{\s*return res\.status\(400\)/);
});

test('every avatar route refuses before it touches a player, a charge or the image model', async () => {
  assert.equal(ROUTES.length, 4, 'a new avatar route needs the same refusal');
  const untouchable = (name) => () => { throw new Error(name + ' was used while creation is off'); };
  for (const route of ROUTES) {
    const imports = { passes };
    for (const [, names, from] of read(route).matchAll(/^import (.+?) from '([^']+)';$/gm)) {
      const base = from.split('/').at(-1).replace(/\.(mjs|js)$/, '');
      if (base === 'passes') continue;
      const list = names.startsWith('{') ? names.slice(1, -1).split(',').map((n) => n.trim().split(' as ')[0]).filter(Boolean) : ['default'];
      imports[base] = { ...imports[base], ...Object.fromEntries(list.map((n) => [n, untouchable(n)])) };
    }
    const handler = await loadRoute(route, { imports, globals: { fetch: untouchable('fetch'), process: { env: { XAI_API_KEY: 'fixture' } } } });
    const res = fakeRes();
    await handler.default({ method: 'POST', headers: { authorization: 'Bearer vip' }, body: { prompt: 'a fox' } }, res);
    assert.equal(res.statusCode, 503, route);
    assert.equal(res.body.code, 'AVATAR_CREATION_OFF', route);
  }
});

function mount(path, fixtures) {
  const js = ts.transpileModule(read(path), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, allowJs: true, esModuleInterop: true },
  }).outputText;
  const out = {};
  new Function('exports', 'require', js)(out, (name) => fixtures[name.split('/').pop()] || (name.endsWith('passes.mjs') ? passes : require(name)));
  return out.default;
}

test('a VIP who follows the old create link sees saved avatars and no way to make one', async (t) => {
  const Builder = () => null;
  const show = async (rows) => {
    const Gallery = mount('src/components/avatars/AvatarGallery.jsx', {
      AvatarContext: { useAvatar: () => ({ user: { id: 'player' }, avatar: null, isVip: true, vipResolved: true }) },
      'avatar-service': { getCustomAvatarGallery: async () => rows, getAvailableAvatars: async () => [] },
      CustomAvatarBuilder: Builder, AvatarExamples: Builder, toastStore: {}, 'customPortraitStyle.mjs': { customPortraitStyle: () => ({}) },
      SPImage: ({ alt }) => React.createElement('img', { alt }),
    });
    let view;
    await act(async () => { view = create(React.createElement(Gallery, { openCreator: true })); });
    t.after(() => act(() => view.unmount()));
    assert.equal(view.root.findAllByType(Builder).length, 0);
    const words = view.root.findAll((node) => typeof node.type === 'string' && node.type !== 'style')
      .flatMap((node) => node.children.filter((child) => typeof child === 'string')).join(' ');
    assert.doesNotMatch(words, /Create|Slot|Generator/);
    return view.root.findAllByType('img').filter((img) => /^Custom Avatar /.test(img.props.alt)).length;
  };
  assert.equal(await show([]), 0);
  assert.equal(await show([{ id: 'a', image_url: 'a.png' }, { id: 'b', image_url: 'b.png' }]), 2);
});

test('no page opens the creator without asking the switch', () => {
  assert.match(read('src/components/avatars/CustomAvatarBuilder.jsx'), /return !CUSTOM_AVATAR_CREATION_OPEN \|\|/);
  for (const [path, label] of [
    ['pages/hub/profile-edit.js', 'Build A Custom Avatar'], ['pages/hub/settings.js', 'Create Custom Avatar'],
    ['src/components/avatars/AvatarSelectorModal.jsx', 'Custom AI Generator'],
  ]) {
    const source = read(path);
    const at = source.indexOf(label);
    assert.ok(at > 0, path);
    assert.match(source.slice(0, at), /\{CUSTOM_AVATAR_CREATION_OPEN && <button(?![^]*<\/button>)[^]*$/, path);
  }
  assert.match(read('src/components/diamond-store/CheckoutStatusPanel.jsx'), /open = CUSTOM_AVATAR_CREATION_OPEN\) \{\s*if \(!open\) return false/);
});
