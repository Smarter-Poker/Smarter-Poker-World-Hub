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

test('each displayed matchup gives half of tied pots to each player for the shown suits', () => {
  // Enumerated over C(48,5) boards, with counts in win, loss, split order.
  const counts = {
    AsAhKsKd: [1399204, 305177, 7923],
    AsKs2h2d: [852207, 849322, 10775],
    AsKdAh5c: [1196904, 435376, 80024],
    QsQhJdTd: [1385837, 320278, 6189],
    KsKhAd5d: [1133251, 572273, 6780],
  };
  const source = readFileSync(new URL('AcademyInlineWidgets.jsx', directory), 'utf8');
  const rows = vm.runInNewContext(source.match(/const CLASSIC_MATCHUPS = (\[[\s\S]*?\n\]);/)[1]);
  assert.equal(rows.length, Object.keys(counts).length);
  for (const { cardsA, cardsB, matchup } of rows) {
    const cards = [...cardsA, ...cardsB].map(c => c.rank + c.suit).join('');
    const [a, b, tie] = counts[cards];
    assert.equal(a + b + tie, 1712304);
    for (const [key, n] of Object.entries({ winA: a, winB: b, tie, equityA: a + tie / 2, equityB: b + tie / 2 })) {
      assert.ok(Math.abs(matchup[key] - (100 * n / 1712304)) < 0.000001, cards + ' ' + key);
    }
  }
});

test('all daily decisions preserve the board and include bets facing the learner in the pot', () => {
  const source = readFileSync(new URL('AcademyDailyHandCard.jsx', directory), 'utf8');
  const hands = vm.runInNewContext(source.match(/DAILY_HANDS = Object.freeze\((\[[\s\S]*?\n\])\);/)[1]);
  assert.equal(hands.length, 14);
  for (const { heroCards, streets } of hands) {
    let previous = [];
    assert.equal(streets.length, 3);
    for (const { name, board, choices, optimalId } of streets) {
      assert.equal(board.length, { Preflop: 0, Flop: 3, Turn: 4, River: 5 }[name]);
      assert.equal(new Set([...heroCards, ...board]).size, 2 + board.length);
      assert.equal(board.slice(0, previous.length).join(), previous.join());
      assert.equal(choices.filter(c => c.id === optimalId).length, 1);
      assert.ok(choices.every(c => c.feedback.length > 20));
      previous = board;
    }
  }
  const pot = (hand, street) => parseFloat(hands[hand - 1].streets[street].potLabel);
  assert.equal(pot(3, 2), 6.5 + 3.25);
  assert.equal(pot(4, 1), 6.5 + 2.2);
  assert.equal(pot(4, 2), 6.5 + 2 * (6.6 + 4.15));
  assert.equal(pot(5, 1), 5.5 + 1.8);
  assert.equal(pot(5, 2), 5.5 + 2 * 6.3);
  assert.equal(pot(9, 2), 11 + 5.5 + 94.75);
  assert.equal(pot(9, 2) + 89.25, 200.5);
  assert.equal(pot(14, 2), 2.3 + 2 * (6.5 + 4));
  assert.match(hands[13].streets[0].choices[2].label, /3\.4BB/);
});

test('practice distinguishes illustrative tournament ranges and the oversized-chip rule', () => {
  const widget = readFileSync(new URL('AcademyInlineWidgets.jsx', directory), 'utf8');
  assert.match(widget, /Illustrative Ranges Use Fixed Adjustments/);
  assert.doesNotMatch(widget, /Nash Threshold|Nash Push|Busting Costs Your Entire Min-Cash/);
  assert.match(widget, /chipEvPct \/ stageObj.divisor/);
  const banner = readFileSync(new URL('AcademyPublicEntryBanner.jsx', directory), 'utf8');
  assert.match(banner, /Rule 46, one silent oversized chip facing this bet calls 25/);
  assert.match(banner, /calling buys both remaining cards/);
  assert.doesNotMatch(readFileSync(new URL('cheatSheetData.js', directory), 'utf8'), /cards touching the muck are dead/i);
});

test('server renders lab placeholders and only a browser registers practice imports', () => {
  const source = readFileSync(new URL('labs/LabDispatcher.jsx', directory), 'utf8');
  const table = source.match(/const LAB_COMPONENTS = (\{[\s\S]*?\n\});/)[1];
  const demos = source.match(/const LAB_DEMO_VIDEO_SLUGS = Object.freeze\((\{[\s\S]*?\n\})\);/)[1];
  const exercise = new vm.Script('const LAB_DEMO_VIDEO_SLUGS = ' + demos + '; (' + table + ')');
  const ids = Object.keys(vm.runInNewContext('(' + demos + ')')).sort();
  assert.equal(ids.length, 12);
  const placeholder = () => null;
  const server = exercise.runInNewContext({ LabLoadingFallback: placeholder });
  assert.deepEqual(Object.keys(server).sort(), ids);
  assert.ok(Object.values(server).every(render => render === placeholder));
  const browser = exercise.runInNewContext({ window: {}, dynamicLab: load => load });
  assert.deepEqual(Object.keys(browser).sort(), ids);
  assert.ok(Object.values(browser).every(load => typeof load === 'function' && load !== placeholder));

  const canvas = readFileSync(new URL('LessonCanvas.jsx', directory), 'utf8');
  const imports = /import\('\.\/Academy(?:Inline|PhaseFinal)Widgets'\)/g;
  assert.equal(canvas.match(imports).length, 18);
  assert.equal(canvas.match(/typeof window === 'undefined' \? EmptyPractice : dynamic\(\s*\(\) => import\('\.\/Academy(?:Inline|PhaseFinal)Widgets'\)/g).length, 18);
});
