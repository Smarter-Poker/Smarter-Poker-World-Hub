import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const component = ts.transpileModule(read('src/components/player-survey/SurveyCelebration.jsx'), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function render(result, reduced = false) {
  const events = [];
  const flights = [];
  const wallet = {
    getBoundingClientRect: () => ({ left: 289, top: 12, width: 34, height: 36 }),
    animate: () => ({ cancel() {} }),
  };
  const module = { exports: {} };
  vm.runInNewContext(component, {
    module, exports: module.exports, Event, console,
    window: {
      matchMedia: () => ({ matches: reduced }),
      dispatchEvent: event => events.push(event.type),
    },
    document: { querySelector: selector => {
      assert.equal(selector, '.approved-global-header .sp-header-icon--wallet');
      return wallet;
    } },
    require: id => {
      if (id.endsWith('.css')) return { default: {} };
      if (id.endsWith('SynthAudioEngine')) return { synthAudio: { play: sound => events.push(sound) } };
      if (id === 'canvas-confetti') return { default: { create: () => Object.assign(() => {}, { reset() {} }) } };
      return require(id);
    },
  });
  const element = React.createElement(module.exports.default, { result, soundEnabled: !reduced, questionCount: 57 });
  let tree;
  act(() => {
    tree = create(element, { createNodeMock: ({ type, props }) => {
      if (type === 'dialog') return { querySelector: () => ({ focus() {} }), firstElementChild: {}, showModal: () => events.push('open'), close: () => events.push('close') };
      if (type === 'div') return { children: React.Children.toArray(props.children).map(() => ({
        animate: frames => { flights.push(frames); return { cancel() {} }; },
      })) };
      if (type === 'strong') return { getBoundingClientRect: () => ({ left: 190, top: 408, width: 84, height: 24 }) };
      return { focus() {} };
    } });
  });
  return { tree, events, flights };
}

const paid = { paid: true, passed: true, diamondsAwarded: 1000, totalSeconds: 407 };

test('a confirmed survey award flies from the result to the real header wallet and requests one balance read', () => {
  assert.match(read('src/components/ui/ApprovedHeaderSurface.jsx'), /sp-header-icon--wallet/);
  assert.match(read('src/hooks/useDiamondBalance.js'), /addEventListener\('diamond-balance-refresh'/);
  const { tree, events, flights } = render(paid);
  assert.deepEqual(events, ['open', 'diamond-balance-refresh', 'win']);
  const dialog = tree.root.findByType('dialog');
  assert.match(JSON.stringify(dialog.findByProps({ role: 'status' }).children), /1,000/);
  assert.match(JSON.stringify(tree.toJSON()), /6 min 47 sec/);
  assert.equal(dialog.findAllByProps({ src: '/images/micro-tasks/diamond-tiered-podium.webp' }).length, 1);
  assert.match(JSON.stringify(tree.toJSON()), /57 Questions/);
  assert.equal(flights.length, 9);
  assert.equal(new Set(flights.map(frames => frames[15].transform)).size, 9);
  for (const frames of flights) {
    assert.match(frames[0].transform, /translate\(232px,420px\)/);
    assert.match(frames.at(-1).transform, /translate\(306px,30px\)/);
  }
  act(() => dialog.findByType('button').props.onClick());
  assert.equal(tree.root.findAllByType('dialog').length, 0);
  assert.deepEqual(events, ['open', 'diamond-balance-refresh', 'win', 'close']);
  act(() => tree.unmount());
});

test('no fresh credit animation on re-entry, unresolved settlement, failure or malformed reward', () => {
  for (const patch of [{ alreadyPaid: true, creditedDiamonds: 500 }, { paid: false }, { rewardPending: true },
    { passed: false }, { diamondsAwarded: 0 }, { diamondsAwarded: -10 }, { diamondsAwarded: Infinity }]) {
    const { tree, events, flights } = render({ ...paid, ...patch });
    assert.deepEqual(events, []);
    assert.deepEqual(flights, []);
    if (patch.alreadyPaid) assert.match(JSON.stringify(tree.toJSON()), /500 Diamonds/);
    act(() => tree.unmount());
  }
});

test('reduced motion and muted sound keep the receipt and authoritative refresh', () => {
  const { tree, events, flights } = render(paid, true);
  assert.deepEqual(events, ['open', 'diamond-balance-refresh']);
  assert.deepEqual(flights, []);
  assert.match(JSON.stringify(tree.toJSON()), /6 min 47 sec/);
  act(() => tree.unmount());
});
