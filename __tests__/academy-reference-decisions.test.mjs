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

test('the closest flop decisions preserve a visible edge and singular percentage points', async () => {
  await exercise(widgets.InlinePotOddsSandbox, async ({ set, display }) => {
    await set('sp-pot-odds-outs', 8);
    await set('sp-pot-odds-pot', 230);
    await set('sp-pot-odds-bet', 195);
    assert.match(display(), /31\.4524% Exact Equity Beats The 31\.4516% Break-Even Threshold By 0\.0007 Percentage Points\./);
    await set('sp-pot-odds-outs', 13);
    await set('sp-pot-odds-pot', 20);
    await set('sp-pot-odds-bet', 165);
    assert.match(display(), /By 1\.0 Percentage Point\./);
  });
});

test('the printed and interactive calendars follow all 126 curriculum gates including the last three assessments', async () => {
  const { studyDays, studyDayComplete } = await import('../src/components/training/academy/studyCalendar.mjs');
  const { academyCourseOrder } = await import('../src/lib/academy/courseOrder.mjs');
  const completed = new Set();
  const scores = {};
  assert.equal(studyDays.length, 30);
  for (const plan of studyDays) {
    assert.equal(studyDayComplete(plan, completed, scores), false);
    for (const lesson of plan.lessons) {
      assert.equal(academyCourseOrder(completed, scores).next.id, lesson.id);
      completed.add(lesson.id);
    }
    for (const exam of plan.exams) {
      const order = academyCourseOrder(completed, scores);
      assert.equal(order.next.id, exam.id);
      assert.equal(order.canTakeAssessment('capstone'), exam.id === 'capstone');
      scores[exam.id] = { passed: true, pendingFinalization: true };
      assert.equal(studyDayComplete(plan, completed, scores), false);
      scores[exam.id] = { passed: true };
    }
    assert.equal(studyDayComplete(plan, completed, scores), true);
  }
  assert.equal(completed.size, 100);
  assert.equal(Object.keys(scores).length, 26);
  assert.equal(academyCourseOrder(completed, scores).next.kind, 'complete');
  const home = readFileSync(new URL('../pages/hub/training/academy/index.js', import.meta.url), 'utf8');
  assert.match(home, /capstoneAvailable = courseOrder\.canTakeAssessment\(CAPSTONE_EXAM\.id\)/);
  assert.match(home, /href=\{capstoneAvailable \?.* : null\}/);
  assert.match(home, /studyDayComplete\(plan, completedSet, bestScores\)/);
  assert.doesNotMatch(home, /LESSON_PAGES|WALL_TRACKER_EXAM_LABELS|Unlock Phase 5 To Take Capstone/);
  const course = readFileSync(new URL('../pages/hub/training/academy/[phaseId]/[courseId].js', import.meta.url), 'utf8');
  assert.match(course, /quizAvailable = orderedCourse\.canTakeAssessment\(courseQuizId\)/);
  assert.equal(course.match(/\{quizAvailable\s*\? <Link/g).length, 2);
  assert.match(course, /orderedCourse\.canTakeAssessment\(phase.examId\)/);
  assert.match(course, /orderedCourse\.canReadLesson\(nextCourseMeta.lessons\[0\].id\)/);
});

test('a lab alone credits one daily step even for a graduate with many prior runs', async () => {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  let daily = null;
  const Mission = load('AcademyDailyMissionBar', {
    'next/link': ({children}) => children,
    '../../../lib/academy/academyPrefs': { safeGetItem: () => daily },
  }).default;
  for (const [dailyStudy, dueWarmupCount, expected] of [
    [{ date }, 0, 1],
    [{ date, lesson: true }, 0, 2],
    [{ date, warmup: true, assessment: true }, 2, 3],
    [{ date: '2001-01-01', warmup: true, lesson: true }, 0, 0],
  ]) {
    const enrollment = { lastActivityDate: date };
    await exercise(() => React.createElement(Mission, {
      enrollment, completedLessonsCount: 100, isSignedIn: true, dailyStudy, dueWarmupCount,
      labSummary: { labActiveToday: true, totalLabRuns: 534 },
    }), ({ display }) => {
      assert.ok(display().includes('Daily Loop Progress: ' + expected + '/3 Complete'));
      assert.doesNotMatch(display(), /534 Runs|Vault Clear/);
    });
  }
  daily = JSON.stringify({ [date]: { handId: 'daily-01', picks: ['', '', ''] } });
  await exercise(Mission, ({display}) => assert.match(display(), /0\/3 Complete/));
  daily = JSON.stringify({ [date]: { handId: 'daily-01', picks: ['raise', 'bet33', 'bet66'] } });
  await exercise(Mission, ({display}) => assert.match(display(), /1\/3 Complete.*Daily Hand Completed On This Device/));
});

test('activity text distinguishes pocket pairs, postflop order, same-category hands and singular forms', async () => {
  const { activityCopy } = await import('../src/components/training/academy/teachingPageActivities.mjs');
  const { handDiagramAccessibleName } = await import('../src/components/training/academy/cardAccessibleName.mjs');
  const en = activityCopy('en'), es = activityCopy('es');
  assert.match(en.notationExplain.pair('AA'), /AA without a suited or offsuit suffix/);
  assert.match(es.notationExplain.pair('KK'), /KK sin sufijo/);
  assert.match(en.suitCountExplain('Hearts', 1), /Only one suit/);
  assert.match(es.suitCountExplain('Picas', 1), /único palo/);
  assert.match(es.streak(1, 1, 1), /1 De 1 Correcta$/);
  assert.match(en.lastExplain('CO', 'cutoff'), /first player who can act.*CO \(cutoff\) acts last/);
  assert.match(es.lastExplain('CO', 'cutoff'), /quien pueda actuar.*CO \(cutoff\) actúa al final/);
  assert.match(en.showdownExplain('Two Pair', 'Two Pair', 'hero', true), /ranks that make each hand first, then any kickers/);
  assert.doesNotMatch(en.showdownExplain('Two Pair', 'Two Pair', 'split', true), /kicker/i);
  assert.match(handDiagramAccessibleName({ pot: 1 }), /Pot 1 chip\./);
  assert.match(handDiagramAccessibleName({ pot: 2 }), /Pot 2 chips\./);
});

test('feedback covers the last flashcard, heads-up showdown and multiway out-of-turn betting', () => {
  const modal = source('LingoEncyclopediaModal');
  assert.match(modal, /Math\.min\(3, Math\.max\(0, deckSlugs.length - 1\)\)/);
  assert.match(modal, /gap === 0 \? 'Again Now'/);
  assert.doesNotMatch(modal, /Re-Queue \+3|3 Cards Later/);
  const duel = source('ChallengeFriendDuelCard');
  assert.match(duel, /Seats 3, 5 and 7 are still in the hand.*\n[\s\S]*?Rule 55A/);
  assert.match(duel, /Neither player is all-in/);
  assert.doesNotMatch(duel, /5-Hand Friend Duel|\{total\}-Hand Duel Complete/);
  assert.doesNotMatch(source('CheatSheetEquityTab'), /0 Stack \/ Folded/);
  assert.doesNotMatch(source('AcademyInlineWidgets'), /stackDepthPlaybook\[2\]\.underdogPlan/);
});

test('context-specific advice distinguishes hand frequency, hand construction and room procedures', async () => {
  const { activityCopy } = await import('../src/components/training/academy/teachingPageActivities.mjs');
  assert.match(activityCopy('en').bestHandOmahaPrompt, /exactly two hole cards and three board cards/);
  assert.match(activityCopy('es').bestHandOmahaPrompt, /dos cartas propias y tres comunitarias/);
  assert.match(activityCopy('en').buttonExplain, /Heads-up, the button posts the small blind/);
  assert.match(activityCopy('es').buttonExplain, /dos jugadores, el botón pone la ciega pequeña/);
  assert.doesNotMatch(source('AcademyPhaseFinalWidgets'), /Connector Value When Paired|Covers Almost Two Full/);
  assert.doesNotMatch(source('FirstNightCasinoWalkthrough'), /You Now Know|You buy in for 200 chips|You Will Never Make/);
  assert.match(source('CheatSheetPreflopAndTools'), /VPIP Alone Does Not Tell You How Often A Player Raises/);
  for (const stakesId of ['live-1-2', 'live-2-5', 'club-arena']) {
    for (const userVpip of [45, 32, 22]) {
      const row = tools.calculateLiveRakeReality({ stakesId, userVpip });
      assert.equal(row.hourlySaved === 0, userVpip === 22);
      assert.equal(row.saved100Hr, Math.round(row.hourlySaved * 100));
    }
  }
});

test('all ten menu categories become grammatical hand descriptions in reader sentences', async () => {
  const { activityCopy } = await import('../src/components/training/academy/teachingPageActivities.mjs');
  for (const [language, phrases] of [
    ['en', ['a high-card hand', 'one pair', 'two pair', 'three of a kind', 'a straight', 'a flush',
      'a full house', 'four of a kind', 'a straight flush', 'a royal flush']],
    ['es', ['una mano de carta alta', 'una pareja', 'doble pareja', 'un trío', 'una escalera', 'color',
      'un full', 'póker', 'una escalera de color', 'una escalera real']],
  ]) {
    const copy = activityCopy(language);
    for (const [index, name] of copy.categories.entries()) {
      assert.ok(copy.bestHandExplain('...', name).endsWith(phrases[index] + '.'));
      assert.ok(copy.showdownExplain(name, name, 'split', true).includes(phrases[index] + '.'));
    }
  }
});
