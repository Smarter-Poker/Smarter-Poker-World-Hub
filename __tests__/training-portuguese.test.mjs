import test from 'node:test';
import assert from 'node:assert/strict';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingPortuguese, trainingPortugueseTitle } from '../src/lib/training/trainingPortuguese.mjs';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { trainingExtraExample } from '../src/lib/training/trainingExtraExample.mjs';
import { calculateWhiteboard, whiteboardExample, whiteboardTopicLabels, whiteboardControls } from '../src/lib/training/trainingWhiteboard.mjs';

test('all 428 Portuguese examples preserve the reviewed ordering, quantities and lesson destinations', () => {
  const seen = new Set();
  for (const { id } of games) {
    assert.ok(trainingPortugueseTitle(id));
    for (let i = 0; i < 4; i++) {
      const en = i ? trainingExtraExample(id, 'en', i - 1) : trainingSampleLesson(id);
      const pt = trainingPortuguese(id, i);
      assert.equal(pt.lessonHref, trainingSampleLesson(id).lessonHref);
      assert.ok(pt.lessonTitle);
      assert.notEqual(pt.lessonTitle, trainingSampleLesson(id).lessonTitle);
      assert.notEqual(pt.question, en.question, id);
      assert.notEqual(pt.principle, en.principle, id);
      assert.equal(pt.choices.indexOf(pt.answer), en.choices.indexOf(en.answer), id);
      assert.equal(new Set(pt.choices).size, 2);
      for (const [index, value] of en.choices.entries()) {
        if (/^[0-9.% +/−]+$/.test(value)) assert.equal(pt.choices[index], value.replace('.', ','), id);
      }
      assert.ok([pt.why, pt.question, ...pt.facts, ...pt.choices].every(text => text?.trim()));
      assert.doesNotMatch(JSON.stringify(pt), /undefined|NaN|Infinity/);
      seen.add(JSON.stringify([id, pt.facts]));
    }
  }
  assert.equal(seen.size, 428);
  assert.equal(trainingPortuguese('psy-014').answer, 'Parar');
  assert.equal(trainingPortuguese('mtt-014').answer, 'Um terço');
  assert.equal(trainingPortuguese('cash-003').answer, '25%');
  assert.equal(trainingPortuguese('cash-003', 2).answer, '16,7%');
  for (const id of ['constructor', '__proto__', null, 4]) assert.equal(trainingPortuguese(id), null);
  for (const index of [4, -1, 0.5, '1']) assert.equal(trainingPortuguese('cash-001', index), null);
});

test('Portuguese whiteboard topics have the same ranges, outcomes and arithmetic as the English exercises', () => {
  for (const [topic, label] of Object.entries(whiteboardTopicLabels('pt'))) {
    const example = { ...whiteboardExample('cash-003'), topic };
    assert.notEqual(label, whiteboardTopicLabels('en')[topic]);
    const ranges = lang => whiteboardControls(example, lang).map(([id, , min, max]) => [id, min, max]);
    assert.deepEqual(ranges('pt'), ranges('en'));
    const pt = calculateWhiteboard(example, 'pt');
    const en = calculateWhiteboard(example);
    assert.deepEqual(pt.parts, en.parts);
    assert.notEqual(pt.note, en.note);
    assert.equal(pt.result.replace(',', '.').replace(/ fichas?/, ' Chips'), en.result);
  }
});

test('device narration uses Portuguese, hides the answer and cancels on change or close', async () => {
  const { createRequire } = await import('node:module');
  const { readFileSync } = await import('node:fs');
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const { act, create } = require('react-test-renderer');
  const React = require('react');
  const file = new URL('../src/components/training/lobby/TrainingPortugueseVoice.jsx', import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const lines = [];
  const device = {
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: {
      getVoices: () => [{lang: 'en-US'}, {lang: 'pt-BR'}],
      speak: line => lines.push(line),
      cancel: () => lines.push('cancel'),
    },
  };
  const compiled = {};
  new Function('require', 'exports', 'window', outputText)(id => id.endsWith('.css') ? {} : require(id), compiled, device);
  let view;
  const sample = trainingPortuguese('adv-002');
  const render = answered => React.createElement(compiled.default, { sample, answered, hideHint: true });
  act(() => { view = create(render(false)); });
  const click = () => act(() => view.root.findByType('button').props.onClick());
  click();
  assert.equal(lines[0].lang, 'pt-BR');
  assert.match(lines[0].text, /ás de espadas/);
  assert.ok(!lines[0].text.includes(sample.why) && !lines[0].text.includes(sample.principle));
  act(() => view.update(render(true)));
  assert.equal(lines[1], 'cancel');
  click();
  assert.ok(lines[2].text.includes(sample.why));
  act(() => lines[2].onerror());
  assert.equal(view.root.findByProps({role: 'status'}).children[0], 'Não foi possível usar a voz do dispositivo.');
  click();
  act(() => view.unmount());
  assert.equal(lines.at(-1), 'cancel');
});
