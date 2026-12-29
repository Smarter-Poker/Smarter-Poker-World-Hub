import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  whiteboardTopics, whiteboardTopicLabels, whiteboardControls, whiteboardExample, changeWhiteboard, calculateWhiteboard,
} from '../src/lib/training/trainingWhiteboard.mjs';

test('the call price includes both bets, unlike the break-even bluff rate', () => {
  const example = whiteboardExample('cash-003');
  const call = calculateWhiteboard(example);
  assert.equal(call.result, '25%');
  assert.match(call.note, /3 to 1/);
  assert.equal(calculateWhiteboard({ ...example, topic: 'bluff' }).result, '33.33%');
  assert.equal(calculateWhiteboard({ ...example, bet: 100 }).result, '33.33%');
  assert.equal(calculateWhiteboard(whiteboardExample('mtt-001')).result, '20%');
  assert.equal(calculateWhiteboard(whiteboardExample('cash-015')).result, '35.71%');
});

test('net chip EV, one-card probability and effective stacks use distinct denominators', () => {
  const ev = whiteboardExample('adv-006');
  assert.equal(calculateWhiteboard(ev).result, '+10 Chips');
  assert.equal(calculateWhiteboard({ ...ev, equity: 25 }).result, '0 Chips');
  assert.equal(calculateWhiteboard({ ...ev, equity: 0 }).result, '-50 Chips');
  assert.equal(calculateWhiteboard({ ...ev, equity: 100 }).result, '+150 Chips');
  assert.equal(calculateWhiteboard(whiteboardExample('adv-011')).result, '3');
  const turn = whiteboardExample('hand-lab');
  assert.equal(calculateWhiteboard(turn).result, '19.57%');
  assert.equal(calculateWhiteboard({ ...turn, outs: 0 }).result, '0%');
  assert.equal(calculateWhiteboard({ ...turn, outs: 46 }).result, '100%');
});

test('the maximum Omaha raise includes the call and respects stacks and the opening bet limit', () => {
  const original = whiteboardExample('cash-005');
  assert.equal(calculateWhiteboard(original).result, '120 Chips');
  for (const [stack, label] of [[20, 'Call Only'], [39, 'Short All-In To'], [40, 'Maximum Raise To'], [120, 'Maximum Raise To']]) {
    const output = calculateWhiteboard({ ...original, stack });
    assert.equal(output.label, label);
    assert.equal(output.result, stack + ' Chips');
  }
  assert.equal(changeWhiteboard(original, 'pot', 10).bet, 10);
  assert.equal(changeWhiteboard(original, 'stack', 5).bet, 5);
  assert.equal(changeWhiteboard({ ...original, topic: 'call', bet: 120 }, 'topic', 'omaha').bet, 60);
  assert.equal(original.bet, 20);
  for (const bet of [0, -1, 1.5, 61, NaN, Infinity, '5', null]) {
    assert.equal(calculateWhiteboard({ ...original, bet }), null);
  }
  assert.equal(calculateWhiteboard({ ...original, topic: '__proto__' }), null);
  assert.equal(calculateWhiteboard({ topic: 'outs', outs: 47 }), null);
});

test('the ungraded mobile whiteboard recomputes on input and resets across lessons', async t => {
  process.env.NODE_ENV = 'test';
  const require = createRequire(resolve('package.json'));
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const source = readFileSync(new URL('../src/components/training/lobby/TrainingWhiteboard.jsx', import.meta.url), 'utf8');
  const compiled = require('esbuild').transformSync(source, { loader: 'jsx', format: 'cjs' }).code;
  const deps = {
    react: React,
    '../../../lib/training/trainingWhiteboard.mjs': await import('../src/lib/training/trainingWhiteboard.mjs'),
    './TrainingWhiteboard.module.css': {},
  };
  const loaded = { exports: {} };
  Function('require', 'module', 'exports', compiled)(name => deps[name] ?? require(name), loaded, loaded.exports);
  const render = (gameId, lang) => React.createElement(loaded.exports.default, { gameId, lang });
  let view;
  act(() => { view = create(render('cash-003')); });
  t.after(() => act(() => view.unmount()));
  const selected = () => view.root.findByType('select').props;
  const result = () => view.root.findByProps({ role: 'status' }).findByType('strong').children.join('');
  const sliders = () => view.root.findAllByType('input').map(node => node.props);
  assert.equal(view.root.findByType('details').props.open, undefined);
  assert.equal(result(), '25%');
  act(() => sliders()[1].onChange({ target: { valueAsNumber: 100 } }));
  assert.equal(result(), '33.33%');
  for (const value of Object.keys(whiteboardTopics)) {
    act(() => selected().onChange({ target: { value } }));
    assert.equal(selected().value, value);
    assert.ok(sliders().length >= 1 && sliders().length <= 3);
    for (const { min, max, value: current } of sliders()) assert.ok(min <= current && current <= max);
    assert.doesNotMatch(result(), /NaN|Infinity/);
  }
  act(() => view.update(render('cash-005')));
  assert.equal(selected().value, 'omaha');
  assert.equal(result(), '120 Chips');
  act(() => sliders()[1].onChange({ target: { valueAsNumber: 10 } }));
  assert.equal(sliders()[2].value, 10);
  assert.equal(result(), '10 Chips');
  act(() => view.update(render('cash-005', 'es')));
  assert.equal(view.root.findByType('details').props.lang, 'es');
  assert.equal(view.root.findByType('summary').children.join(''), '¿Qué pasa si…?');
  assert.equal(selected()['aria-label'], 'Elige un cálculo');
  assert.equal(result(), '10 fichas');
  assert.equal(sliders()[2]['aria-valuetext'], '10 fichas');
  act(() => selected().onChange({ target: { value: 'outs' } }));
  assert.equal(result(), '19,57%');
  act(() => sliders()[0].onChange({ target: { valueAsNumber: 1 } }));
  assert.equal(sliders()[0]['aria-valuetext'], '1 carta favorable');
  assert.equal(result(), '2,17%');
  act(() => view.update(render('cash-005', 'en')));
  assert.equal(result(), '2.17%');
  assert.equal(selected().value, 'outs');
});

test('Spanish controls and results share the same six calculations and slider limits', () => {
  const esTopics = whiteboardTopicLabels('es');
  assert.deepEqual(Object.keys(esTopics), Object.keys(whiteboardTopics));
  const numeric = text => text.replaceAll(',', '.').match(/[+-]?[0-9]+(?:[.][0-9]+)?%?/g);
  for (const topic of Object.keys(whiteboardTopics)) {
    assert.notEqual(esTopics[topic], whiteboardTopics[topic]);
    const example = { ...whiteboardExample('cash-005'), topic };
    const spanish = whiteboardControls(example, 'es');
    for (const [index, [key, label, min, max]] of whiteboardControls(example).entries()) {
      assert.notEqual(spanish[index][1], label);
      assert.deepEqual(spanish[index], [key, spanish[index][1], min, max]);
      for (const value of [min, example[key], max]) {
        const state = changeWhiteboard(example, key, value);
        const en = calculateWhiteboard(state);
        const es = calculateWhiteboard(state, 'es');
        assert.deepEqual(es.parts, en.parts);
        for (const field of ['formula', 'result', 'note']) assert.deepEqual(numeric(es[field]), numeric(en[field]));
        assert.notEqual(es.label, en.label);
        assert.notEqual(es.note, en.note);
      }
    }
  }
  const omaha = whiteboardExample('cash-005');
  for (const [stack, label] of [[20, 'Solo puedes igualar'], [39, 'All-in inferior a la subida mínima'], [40, 'Subida máxima hasta']]) {
    const es = calculateWhiteboard({ ...omaha, stack }, 'es');
    assert.equal(es.label, label);
    assert.equal(es.formula, 'Igualar 20 + Subir ' + (stack - 20) + ' = ' + stack);
    assert.match(es.note, /Solo puedes apostar/);
  }
  assert.equal(calculateWhiteboard({ ...omaha, bet: 61 }, 'es'), null);
});
