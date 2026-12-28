import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import ts from 'typescript';

const directory = new URL('../src/components/training/academy/', import.meta.url);
const source = name => readFileSync(new URL(name + '.jsx', directory), 'utf8');

function load(name, dependencies = {}) {
  const fileName = fileURLToPath(new URL(name + '.jsx', directory));
  const require = createRequire(fileName);
  const { outputText } = ts.transpileModule(source(name), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  new vm.Script('(function (module, exports, require) {\n' + outputText + '\n})', { filename: fileName })
    .runInThisContext()(module, module.exports, id => Object.hasOwn(dependencies, id) ? dependencies[id] : require(id));
  return module.exports;
}

const tools = load('CheatSheetPreflopAndTools', { 'next/link': ({ children }) => children });
const widgets = load('AcademyInlineWidgets', {
  './PracticeLanguage': ({ children }) => children, './AcademyLessonCard': () => null,
  '../Chip': () => null, '../../sandbox/SandboxPokerTable': () => null, './AcademyLesson.module.css': {},
  '../../../lib/academy/academyPrefs': {}, '../../../lib/academy/useClubArenaTableTheme': {},
});
const text = n => typeof n === 'string' ? n : (Array.isArray(n) ? n : n?.children || []).map(text).join('');

async function exercise(Component, run) {
  let view;
  await act(() => { view = renderer.create(React.createElement(Component)); });
  try {
    await run({
      display: () => text(view.toJSON()),
      click: label => act(() => view.root.findAllByType('button').find(b => text(b) === label).props.onClick()),
      set: (id, value) => act(() => view.root.findByProps({ id }).props.onChange({ target: { value } })),
    });
  } finally { await act(() => view.unmount()); }
}

test('the big blind wins a walk and can check every hand facing only a small blind limp', () => {
  const outcomes = new Set();
  for (const rank1 of 'AKQJT98765432') for (const rank2 of 'AKQJT98765432') {
    for (const suited of [true, false]) {
      const hand = { rank1, rank2, suited, seat: 'BB' };
      assert.equal(tools.evaluatePreflopLookup(hand).verdict, 'WALK');
      outcomes.add(tools.evaluatePreflopLookup({ ...hand, facing: 'sb_limp' }).verdict);
    }
  }
  assert.deepEqual(outcomes, new Set(['RAISE', 'CHECK']));
});

test('the six-max lookup resets impossible scenarios when changing seats', async () => {
  await exercise(tools.default, async ({ click, display }) => {
    await click('Facing 2.5BB Open');
    await click('UTG');
    assert.doesNotMatch(display(), /Facing 2.5BB Open|3-BET/);
    await click('BB');
    assert.match(display(), /WALK/);
    await click('Small Blind Limps');
    assert.match(display(), /RAISE/);
    await click('BTN');
    assert.doesNotMatch(display(), /Small Blind Limps/);
    assert.match(display(), /RAISE \/ OPEN/);
  });
});

test('print and interactive home-game clocks retain the chips needed for the 150 small blind', () => {
  const drawer = source('CheatSheetDrawer');
  const plan = tools.buildHomeGameChipPlan({ gameType: 'tournament', stackPreset: '200bb' });
  const printed = vm.runInNewContext('(' + drawer.match(/DEFAULT_HOME_GAME_PRINT_CONFIG = Object.freeze\((\{[\s\S]*?\n\})\);/)[1] + ')');
  assert.equal(printed.blinds.map(b => b.blinds).join(), plan.blinds.map(b => b.blinds).join());
  const lastLevel = plan.blinds.findLastIndex(b => b.blinds.split('/').some(v => Number(v.replace(',', '')) % 100)) + 1;
  assert.match(printed.colorUpNote, new RegExp('after Level ' + lastLevel));
  assert.match(plan.colorUpNote, new RegExp('after Level ' + lastLevel));
  assert.doesNotMatch(drawer, /color up 25.*after level 4/i);
});

test('equity method matches the selected street and the actual runout count', async () => {
  const { ExactEquityCalculatorPanel } = load('CheatSheetEquityTab', {
    '../../../lib/academy/academyPrefs': { getSuitPalette: () => ({}) },
  });
  await exercise(ExactEquityCalculatorPanel, async ({ click, display }) => {
    await click('Preflop (0)');
    assert.match(display(), /1,000-Runout Estimate/);
    assert.doesNotMatch(display(), /Exact/i);
    for (const [street, count] of [['Flop (3)', 990], ['Turn (4)', 44], ['River (5)', 1]]) {
      await click(street);
      assert.match(display(), new RegExp('Exact \\(' + count + ' Runout'));
      assert.doesNotMatch(display(), /Runout Estimate/);
    }
  });
});

test('a turn call with ten clean outs and 50 to call into 230 final breaks even', async () => {
  await exercise(widgets.InlinePotOddsSandbox, async ({ click, set, display }) => {
    await click('Turn (Rule Of 2)');
    await set('sp-pot-odds-pot', 130);
    await set('sp-pot-odds-outs', 10);
    assert.match(display(), /BREAK EVEN \(0 EV\)/);
    await set('sp-pot-odds-outs', 9);
    assert.match(display(), /FOLD \(Call Is -EV\)/);
    await set('sp-pot-odds-outs', 11);
    assert.match(display(), /CALL \(\+EV\)/);
  });
});

test('bankroll feedback reports actual exhaustion without promising a safety threshold', async () => {
  await exercise(widgets.InlineVarianceSimulator, async ({ click, set, display }) => {
    await set('sp-var-winrate', 2);
    await set('sp-var-bankroll', 40);
    assert.match(display(), /lasted through this simulation/);
    assert.doesNotMatch(display(), /safety zone/i);
    // The eighth seeded run drops 33.67 buy-ins below the initial bankroll.
    for (let n = 2; n <= 8; n++) await click('Run Sample #' + n);
    await set('sp-var-bankroll', 30);
    assert.match(display(), /ran out in this simulation/);
    await set('sp-var-bankroll', 34);
    assert.match(display(), /lasted through this simulation/);
  });
});

test('ancillary rules qualify kickers, draws, board texture, and personal limits', () => {
  const inline = source('AcademyInlineWidgets');
  assert.match(inline, /same two pair with a better kicker/i);
  assert.match(inline, /A6 makes two pair/);
  assert.doesNotMatch(inline, /heart rate calmed|do not fold strong one-pair hands/i);
  const ritual = source('AcademyPreSessionRitual');
  assert.doesNotMatch(ritual, /guarantees acting|equity to complete the flush|hard session limit/i);
  assert.match(ritual, /35%/);
  assert.doesNotMatch(source('AcademyLiveReadinessCard'), /discipline verified|ready for your first casino session/i);
  assert.match(source('AcademyPhaseFinalWidgets'), /illustrative equity/i);
});

test('a returning learner sees the lesson index independently of their reader page', async () => {
  const { ALL_LESSONS } = await import('../src/content/academy/curriculum.js');
  const Desk = load('AcademyCourseDesk', {
    'next/dynamic': () => () => null, 'next/router': { useRouter: () => ({}) },
    'next/link': ({ children }) => children, './AcademyCourseDesk.module.css': {},
    '../../../lib/academy/academyTelemetry': {}, '../../../lib/signupExperience.mjs': {},
  }).default;
  for (const [lang, label, jump, target] of [
    ['en', 'Lesson 2 Of 100', 'Jump To Lesson', 'Lesson 100'],
    ['es', 'Lección 2 de 100', 'Ir a la lección', 'Lección 100'],
  ]) {
    const props = {
      lang, continuation: { lesson: ALL_LESSONS[1], href: '?lesson=lesson-1-1-2&step=7', label: 'Continue' },
      courseOrder: { canReadLesson: () => true },
    };
    await exercise(() => React.createElement(Desk, props), async ({ display, set }) => {
      assert.ok(display().includes(label));
      assert.ok(display().includes(jump));
      await set('academy-page-input', '100');
      assert.ok(display().includes(target));
    });
  }
});

test('practice answers, FAQs and metadata agree with the actual lesson and chapter sequence', async () => {
  const { ACADEMY_PHASES } = await import('../src/content/academy/curriculum.js');
  const seo = await import('../src/lib/seo/pokerAcademySeo.mjs');
  const sample = seo.buildPokerAcademyPracticeQuizEntity().hasPart;
  assert.match(sample[1].acceptedAnswer.text, /Rule 46.*before the chip hits the table/i);
  assert.match(sample[2].text, /two hearts.*flop.*two more/i);
  assert.match(sample[2].acceptedAnswer.text, /36%.*35%/);
  assert.match(sample[4].acceptedAnswer.text, /chance to cash/i);
  for (const phase of ACADEMY_PHASES) {
    const course = phase.courses.at(-1);
    const { sectionData } = seo.buildPokerAcademyCourseSeoBundle(phase, course);
    assert.match(sectionData.faqEntries.at(-1).answer, /pass the chapter (?:5 )?exam before/i);
  }
  const copy = JSON.stringify([seo.buildPokerAcademyJsonLd(), seo.buildPokerAcademyLingoJsonLd(),
    seo.renderPokerAcademyMarkdown(), seo.renderPokerAcademyLingoMarkdown()]);
  assert.doesNotMatch(copy, /13 Spanish|42 Spanish|54 Dual-Captioned|54 Videos Con Subtítulos|13 Also Include|13 Of Them/i);
});
