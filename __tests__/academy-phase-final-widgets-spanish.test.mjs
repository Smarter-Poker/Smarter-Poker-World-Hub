import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import ts from 'typescript';
import { getBilingualLingo } from '../src/content/academy/lingoBilingual.js';
import { TALK, EXAMPLES, ETIQUETTE } from '../src/content/academy/es/phaseFinalWidgets.mjs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const file = fileURLToPath(new URL('../src/components/training/academy/AcademyPhaseFinalWidgets.jsx', import.meta.url));
const requireHere = createRequire(file);
const source = ts.transpileModule(readFileSync(file, 'utf8'), {
  fileName: file,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText;
const widgets = {};
vm.runInThisContext(`(function (exports, require) {\n${source}\n})`, { filename: file })(widgets, (id) => {
  if (id === './AcademyLessonCard') return ({ rank, suit, lang }) => React.createElement('i', { 'data-card': rank + suit, lang });
  if (id === './AcademyCopy') return ({ text }) => text;
  if (id === '../Chip') return () => null;
  if (id.endsWith('/academyPrefs')) return { useAcademyPrefs: () => [{}], resolveAcademyDeckStyle: () => 'classic' };
  return requireHere(id);
});

function textOf(node) {
  return typeof node === 'string' ? node : node.type === 'style' ? '' : node.children.map(textOf).join('');
}

async function render(name) {
  const Component = widgets[name];
  let view;
  await act(() => { view = renderer.create(React.createElement(Component, { lang: 'es' })); });
  return {
    text: () => textOf(view.root),
    status: () => textOf(view.root.findByProps({ role: 'status' })),
    cards: () => view.root.findAllByType('i').map((n) => [n.props['data-card'], n.props.lang]),
    async english() { await act(() => view.update(React.createElement(Component, { lang: 'en' }))); },
    async click(label) {
      const found = view.root.findAllByType('button').filter((n) => textOf(n) === label || n.props['aria-label'] === label);
      assert.equal(found.length, 1, label);
      await act(() => found[0].props.onClick());
    },
  };
}

test('the deck and chips preserve suit, rank, denomination and stakes across languages', async () => {
  const w = await render('InlineDeckAndChipsExplorer');
  await w.click('♥ corazones');
  await w.click('Rey de corazones');
  assert.match(w.text(), /Rey de corazones/);
  assert.deepEqual(w.cards(), [['Kh', 'es']]);
  await w.click('Ficha de 25Verde');
  await w.click('Entrada 1/3');
  assert.match(w.text(), /4 verdes \(100\) \+ 40 rojas \(200\) = 300/);
  await w.english();
  assert.match(w.text(), /King Of Hearts/);
  assert.match(w.text(), /Value: 25Emerald/);
  assert.doesNotMatch(w.text(), /25 Chips/);
  assert.match(w.text(), /4 Emerald \(100\) \+ 2 Red Barrels \(200\)/);
});

test('every Spanish sentence opens its actual glossary definition and worked example', async () => {
  const w = await render('InlineTableTalkTranslator');
  for (const sentence of TALK) {
    await w.click(sentence.label);
    for (const token of sentence.parts.filter((item) => item.slug)) {
      await w.click(token.label);
      const definition = getBilingualLingo(token.slug, 'es');
      assert.equal(definition.isTranslated, true, token.slug);
      assert.ok(w.status().includes(definition.shortDef), token.slug);
      assert.ok(w.status().includes(EXAMPLES[token.slug]), token.slug);
      assert.doesNotMatch(w.status(), /Preflop Actions|Table Example|Hand Notation/);
    }
  }
  await w.english();
  assert.match(w.text(), /Showdown Protocol/);
  assert.match(w.status(), /Cards Speak/i);
});

test('all six etiquette situations explain both choices in Spanish', async () => {
  const w = await render('InlineEtiquetteMeter');
  let n = 0;
  for (const scenario of Object.values(ETIQUETTE)) {
    await w.click(`${++n}. ${scenario.title}`);
    await w.click(`Buena conducta${scenario.proMove}`);
    assert.ok(w.status().includes(scenario.proVerdict));
    await w.click(`Falta de etiqueta${scenario.violationMove}`);
    assert.ok(w.status().includes(scenario.violationVerdict));
    assert.ok(w.status().includes(scenario.explanation));
  }
  assert.match(w.text(), /Situaciones vistas: 6\/6/);
  await w.english();
  assert.match(w.status(), /Dealers Control Zero Cards/);
});

test('changing the opener and price preserves the actual Spanish and English decision and equity', async () => {
  const w = await render('InlineFacingRaiseMatrix');
  assert.match(w.status(), /Resubir por valor/);
  await w.click('Primera posición (UTG), rango del 13 %');
  await w.click('Subida a 4 BB (igualar 3 BB)');
  assert.match(w.status(), /Decisión: Retirarse/);
  assert.match(w.status(), /35\.3%/);
  await w.click('AA / KK / QQ');
  assert.match(w.status(), /Resubir por valor/);
  assert.deepEqual(w.cards(), [['As', 'es'], ['Ad', 'es']]);
  await w.english();
  assert.match(w.status(), /3-Bet For Value/);
  assert.match(w.text(), /35\.3%/);
});
