import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import ts from 'typescript';
import { spanishPracticeText } from '../src/content/academy/es/inlinePractice.es.mjs';

const directory = new URL('../src/components/training/academy/', import.meta.url);
function loadComponent(name, dependencies = {}) {
  const filename = fileURLToPath(new URL(name + '.jsx', directory));
  const requireHere = createRequire(filename);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new vm.Script('(function (module, exports, require) {\n' + outputText + '\n})', { filename }).runInThisContext()(
    module, module.exports, id => Object.hasOwn(dependencies, id) ? dependencies[id] : requireHere(id));
  return module.exports;
}
const SpanishPractice = loadComponent('SpanishPractice').default;
const widgets = loadComponent('AcademyInlineWidgets', {
  './PracticeLanguage': ({ lang, children }) => lang === 'es' ? React.createElement(SpanishPractice, null, children) : children,
  './AcademyLessonCard': ({ rank, suit, lang }) => React.createElement('i', { 'data-card': rank + suit, lang }),
  '../Chip': () => null, '../../sandbox/SandboxPokerTable': () => null, './AcademyLesson.module.css': {},
  '../../../lib/academy/academyPrefs': { resolveAcademyDeckStyle: () => '', useAcademyPrefs: () => [{}] },
  '../../../lib/academy/useClubArenaTableTheme': { useClubArenaTableTheme: () => ({}) },
});

function inspect(view) {
  const text = [], controls = [], cards = [];
  function visit(node) {
    if (typeof node === 'string') { text.push(node.trim()); return; }
    if (!node || node.type === 'style') return;
    if (['input', 'button'].includes(node.type)) {
      controls.push([node.type, node.props.type, node.props.value, node.props['aria-pressed'], !!node.props.disabled]);
    }
    if (node.props['data-card']) cards.push(node.props['data-card']);
    for (const key of ['title', 'alt', 'aria-label', 'aria-valuetext']) {
      if (node.props[key]) text.push(node.props[key].trim());
    }
    for (const child of node.children || []) visit(child);
  }
  visit(view.toJSON());
  return { text, controls, cards };
}

const notation = /^(?:[AKQJT2-9x][AKQJT2-9x](?:s|o)?\+?|vs|[ ,/-])+$/;
function sharedLabel(value) {
  return !/[a-zA-Z]{2}/.test(value) || notation.test(value) ||
    /^(?:AA|BB|BB\/100|BTN|CO|HJ|UTG|SB|SPR|Plan:|No|VPIP [\d% /]+PFR [\d%]+)$/.test(value);
}

test('all inline practice modes preserve math, cards and controls in Spanish across each selectable example', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { setInterval: () => 1, clearInterval() {} };
  const modes = Object.entries(widgets).filter(([name]) => name.startsWith('Inline'));
  assert.equal(modes.length, 13);
  try {
    for (const [name, Component] of [...modes, ['PLO', widgets.InlineExploitAndPloWidget]]) {
      const views = [];
      const props = { variant: name === 'PLO' ? 'plo' : 'exploit' };
      function verify() {
        const [english, spanish] = views.map(inspect);
        assert.deepEqual(spanish.controls, english.controls, name + ': identical selected controls and values');
        assert.deepEqual(spanish.cards, english.cards, name + ': identical card ranks and suits');
        assert.equal(spanish.text.length, english.text.length);
        for (const [index, input] of english.text.entries()) {
          const translated = spanish.text[index];
          if (sharedLabel(input)) continue;
          assert.notEqual(translated, input, name + ': untranslated display text: ' + input);
          assert.equal(translated, spanishPracticeText(input));
        }
      }
      try {
        await act(() => {
          for (const lang of ['en', 'es']) views.push(renderer.create(React.createElement(Component, { ...props, lang })));
        });
        verify();
        const buttons = () => views[0].root.findAllByType('button');
        const initialButtonCount = buttons().length;
        for (let index = 0; index < initialButtonCount; index++) {
          const button = buttons()[index];
          if (!button?.props.onClick || button.props.disabled) continue;
          await act(() => { for (const v of views) v.root.findAllByType('button')[index].props.onClick(); });
          verify();
        }
        const rangeCount = views[0].root.findAllByProps({ type: 'range' }).length;
        for (let index = 0; index < rangeCount; index++) {
          for (const bound of ['min', 'max']) {
            await act(() => {
              for (const v of views) {
                const range = v.root.findAllByProps({ type: 'range' })[index];
                range.props.onChange({ target: { value: range.props[bound] } });
              }
            });
            verify();
          }
        }
        const beforeSwitch = inspect(views[1]).controls;
        await act(() => views[1].update(React.createElement(Component, { ...props, lang: 'en' })));
        assert.deepEqual(inspect(views[1]).controls, beforeSwitch, name + ': language switch preserves state');
        assert.deepEqual(inspect(views[1]).text, inspect(views[0]).text);
      } finally { await act(() => { for (const v of views) v.unmount(); }); }
    }
  } finally {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test('dynamic practice text preserves numbers and renders mixed counts and timer announcements in Spanish', () => {
  assert.equal(spanishPracticeText('1,200 Chips'), '1,200 fichas');
  assert.equal(spanishPracticeText('Inhale (4s) - 3s'), 'Inhala (4 s) · 3 s');
  assert.match(spanishPracticeText('FOLD (-EV) - Your 8% Exact Equity Falls Short Of The 20% Break-Even Threshold By 12% (Needs Implied Odds To Continue).'),
    /8% queda 12 puntos por debajo del mínimo de 20%/);
  assert.match(spanishPracticeText('2 Tilt Triggers Checked. Protect Your Bankroll Today - Close The Table, Run The 60-Second Reset, And Review 2 Key Hands Calmly.'), /^2 señales de juego emocional/);
});
