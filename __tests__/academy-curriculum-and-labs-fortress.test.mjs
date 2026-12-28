/**
 * ZERO-TO-HERO ACADEMY — CURRICULUM, POKER MATH & MINI-LABS FORTRESS SUITE
 * =========================================================================
 * Permanent regression verification for:
 *   1. Lingo counterfeited Two-Pair runout accuracy (evaluated via showdownEvaluator)
 *   2. Strict preflop monotonicity (UTG ⊂ HJ ⊂ CO ⊂ BTN, SB ⊂ BTN), 3-way parity
 *      across phase3.js, HandMatrixTierLab, and CheatSheetPreflopAndTools, and
 *      100% Snap-Drill option reachability
 *   3. Home-Game Chip Set & Blind-Clock Builder math (100 BB = 5,000 & 200 BB = 10,000
 *      at 25/50 with 25-value chips and blind divisibility before/after color-up)
 *   4. ChipStackSpeedLab per-stack label math & reset/sound sync contracts
 *   5. 100/100 lesson Myth-Buster coverage, actionLinks bridges, and GOAL_TRACK_PHASE5_NOTES
 *   6. Card.tsx & CardGroup color-blind safe CVD deck SSR rendering & aria-labels
 *   7. #SMARTERDESIGN zero-$, zero-~, border-radius <= 8px, zero forbidden purple hexes,
 *      SandboxPokerTable live theme repaint, VillainStoryLab street progression, and
 *      AcademyWorkedExample playback/media coordination across all owned files
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parse } from '@babel/parser';
import babelTraverse from '@babel/traverse';

import {
  ALL_COURSES,
  ALL_LESSONS,
  GOAL_TRACK_PHASE5_NOTES,
  getGoalTrackPhase5Note,
} from '../src/content/academy/curriculum.js';
import { ALL_LESSON_CONTENT, getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { getLingoBySlug } from '../src/content/academy/lingo.js';
import { PHASE_3_LESSONS } from '../src/content/academy/phases/phase3.js';
import { evaluateBestHand } from '../src/lib/academy/showdownEvaluator.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const React = require('react');
const ReactDOMServer = require('react-dom/server');

function walkDir(relDir) {
  const absDir = path.join(ROOT, relDir);
  const out = [];
  for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.join(relDir, ent.name);
    if (ent.isDirectory()) out.push(...walkDir(rel));
    else if (/\.(?:js|jsx|ts|tsx|json)$/.test(ent.name)) out.push(rel);
  }
  return out;
}

function loadTranspiledModule(relPath, customStubs = {}) {
  const absPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier in customStubs) return customStubs[specifier];
    if (specifier === './openingRanges.mjs' || specifier.endsWith('/learnerPractice.mjs')) return createRequire(absPath)(specifier);
    if (specifier.endsWith('/authUtils')) return { getAuthUser: () => null };
    if (specifier === 'react') return React;
    if (specifier === 'next/link') {
      return {
        __esModule: true,
        default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
      };
    }
    if (specifier === 'lucide-react') {
      return new Proxy(
        {},
        {
          get: (_, prop) => (props) => React.createElement('span', { 'data-icon': String(prop), ...props }),
        }
      );
    }
    if (specifier === 'framer-motion') {
      const motionProxy = new Proxy(
        {},
        {
          get: (_, tag) =>
            React.forwardRef(({ children, initial, animate, exit, transition, whileHover, whileTap, ...rest }, ref) =>
              React.createElement(String(tag), { ref, ...rest }, children)
            ),
        }
      );
      return { motion: motionProxy, AnimatePresence: ({ children }) => React.createElement(React.Fragment, null, children) };
    }
    return require(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
    { filename: absPath }
  );
  wrapper.runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const RANKS = 'AKQJT98765432';
function expandRangeTokens(text) {
  const tokenRe = /\b(?:[AKQJT2-9]{2}[so]?(?:-[AKQJT2-9]{2}[so]?|\+)?)(?![A-Za-z0-9])/g;
  const set = new Set();
  const idx = (c) => RANKS.indexOf(c);
  const add = (a, b, type) => {
    if (a === b) {
      set.add(RANKS[a] + RANKS[a]);
      return;
    }
    const hi = Math.min(a, b);
    const lo = Math.max(a, b);
    if (type !== 'o') set.add(`${RANKS[hi]}${RANKS[lo]}s`);
    if (type !== 's') set.add(`${RANKS[hi]}${RANKS[lo]}o`);
  };
  for (const tok of text.match(tokenRe) || []) {
    let m;
    if ((m = tok.match(/^([AKQJT2-9])\1(\+)?$/))) {
      for (let k = m[2] ? 0 : idx(m[1]); k <= idx(m[1]); k += 1) add(k, k);
    } else if ((m = tok.match(/^([AKQJT2-9])\1-([AKQJT2-9])\2$/))) {
      const a = idx(m[1]);
      const b = idx(m[2]);
      for (let k = Math.min(a, b); k <= Math.max(a, b); k += 1) add(k, k);
    } else if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)(\+)?$/))) {
      const a = idx(m[1]);
      const b = idx(m[2]);
      for (let k = m[4] ? a + 1 : b; k <= b; k += 1) add(a, k, m[3]);
    } else if ((m = tok.match(/^([AKQJT2-9])([AKQJT2-9])([so]?)-\1([AKQJT2-9])\3$/))) {
      const a = idx(m[1]);
      const b = idx(m[2]);
      const c = idx(m[4]);
      for (let k = Math.min(b, c); k <= Math.max(a, b, c); k += 1) {
        if (k >= Math.min(b, c) && k <= Math.max(b, c)) add(a, k, m[3]);
      }
    }
  }
  return set;
}

function comboCount(handSet) {
  let total = 0;
  for (const code of handSet) {
    total += code.length === 2 ? 6 : code.endsWith('s') ? 4 : 12;
  }
  return total;
}

test('1. lingo.js counterfeited example starts with real Two Pair and gets counterfeited by higher board pair', () => {
  const entry = getLingoBySlug('counterfeited');
  assert.ok(entry, 'counterfeited lingo term exists');
  assert.match(entry.example, /A♦ 2♦/);
  assert.match(entry.example, /7♠ 7♣ 2♥/);
  assert.match(entry.example, /Two Pair \(Sevens and Twos\)/);
  assert.match(entry.example, /K-K-7-7-A/);

  const flopBest = evaluateBestHand(['Ad', '2d', '7s', '7c', '2h']);
  assert.equal(flopBest.categoryName, 'Two Pair');
  assert.deepEqual(flopBest.tiebreakers, [7, 2, 14]);

  const riverBest = evaluateBestHand(['Ad', '2d', '7s', '7c', '2h', 'Ks', 'Kh']);
  assert.equal(riverBest.categoryName, 'Two Pair');
  assert.deepEqual(riverBest.tiebreakers, [13, 7, 14], 'Hero Twos are counterfeited into K-K-7-7-A');
});

test('2. strict preflop monotonicity (UTG ⊂ HJ ⊂ CO ⊂ BTN, SB ⊂ BTN), 3-way lesson/lab/tools parity & 100% Snap-Drill option reachability', () => {
  const cardMod = loadTranspiledModule('src/components/training/Card.tsx');
  const labMod = loadTranspiledModule('src/components/training/academy/labs/HandMatrixTierLab.jsx', {
    '../../Card': cardMod,
    '../../../../utils/trainingSounds': { trainingSounds: { play: () => {} } },
    '../../../../hooks/useHaptics': { useHaptics: () => () => {} },
    './reportAcademyLabRun': { reportAcademyLabRun: () => Promise.resolve({ ok: true }) },
    '../../../../lib/format/countLabel.mjs': { countLabel: (n, s) => `${n} ${s}${n === 1 ? '' : 's'}` },
    '../../../../lib/academy/useClubArenaTableTheme': { useClubArenaTableTheme: () => ({}) },
    '../../../../lib/academy/academyPrefs': {
      resolveAcademyDeckStyle: () => '4color',
      useAcademyPrefs: () => [{ fourColorDeck: true, colorBlindDeck: false }, () => {}],
    },
  });
  const toolsMod = loadTranspiledModule('src/components/training/academy/CheatSheetPreflopAndTools.jsx');

  const { SEAT_CONFIGS, SB_SEAT_CONFIG, ALL_169_HANDS, getSnapDrillOptions, gradeSnapSpot } = labMod;
  const [utgCfg, hjCfg, coCfg, btnCfg] = SEAT_CONFIGS;

  assert.equal(ALL_169_HANDS.length, 169);
  assert.equal(comboCount(utgCfg.hands), 200); // 15.08%
  assert.equal(comboCount(hjCfg.hands), 288);  // 21.72%
  assert.equal(comboCount(coCfg.hands), 374);  // 28.21%
  assert.equal(comboCount(btnCfg.hands), 590); // 44.50%

  const sbPct = (comboCount(SB_SEAT_CONFIG.hands) / 1326) * 100;
  assert.ok(sbPct >= 39 && sbPct <= 41, `SB range should be 39-41%, got ${sbPct.toFixed(2)}%`);

  // Proper subset chain UTG ⊂ HJ ⊂ CO ⊂ BTN and SB ⊂ BTN
  const assertProperSubset = (smaller, larger, label) => {
    for (const h of smaller) assert.ok(larger.has(h), `${label}: ${h} must stay in wider range`);
    assert.ok(larger.size > smaller.size, `${label}: wider range must add new hands`);
  };
  assertProperSubset(utgCfg.hands, hjCfg.hands, 'UTG ⊂ HJ');
  assertProperSubset(hjCfg.hands, coCfg.hands, 'HJ ⊂ CO');
  assertProperSubset(coCfg.hands, btnCfg.hands, 'CO ⊂ BTN');
  assertProperSubset(SB_SEAT_CONFIG.hands, btnCfg.hands, 'SB ⊂ BTN');

  // 1:1 parity with phase3.js lessons 3-2-2, 3-2-3, 3-2-4
  const utgBullet = PHASE_3_LESSONS['lesson-3-2-2'].sections[0].bullets[0];
  const lessonUtg = expandRangeTokens(utgBullet.slice(utgBullet.indexOf('):') + 2));
  assert.deepEqual([...lessonUtg].sort(), [...utgCfg.hands].sort(), 'lesson-3-2-2 UTG matches HandMatrixTierLab UTG 1:1');

  const lessonHjAdded = new Set();
  for (const b of PHASE_3_LESSONS['lesson-3-2-3'].sections[0].bullets) {
    const unlocked = b.replace(/\([^)]*\)/g, '').split(/still keeping/i)[0];
    for (const h of expandRangeTokens(unlocked)) {
      assert.ok(!lessonUtg.has(h), `${h} in lesson-3-2-3 must not already be in UTG`);
      lessonHjAdded.add(h);
    }
  }
  const lessonHj = new Set([...lessonUtg, ...lessonHjAdded]);
  assert.deepEqual([...lessonHj].sort(), [...hjCfg.hands].sort(), 'lesson-3-2-3 HJ matches HandMatrixTierLab HJ 1:1');

  const coBullet = PHASE_3_LESSONS['lesson-3-2-4'].sections[0].bullets[0];
  const btnBullet = PHASE_3_LESSONS['lesson-3-2-4'].sections[0].bullets[1];
  const lessonCo = expandRangeTokens(coBullet.slice(coBullet.indexOf('):') + 2));
  const lessonBtn = expandRangeTokens(btnBullet.slice(btnBullet.indexOf('):') + 2));
  assert.deepEqual([...lessonCo].sort(), [...coCfg.hands].sort(), 'lesson-3-2-4 CO matches HandMatrixTierLab CO 1:1');
  assert.deepEqual([...lessonBtn].sort(), [...btnCfg.hands].sort(), 'lesson-3-2-4 BTN matches HandMatrixTierLab BTN 1:1');

  // 3-way parity with CheatSheetPreflopAndTools evaluatePreflopLookup
  for (const [seatId, expectedSet] of [
    ['UTG', utgCfg.hands],
    ['HJ', hjCfg.hands],
    ['CO', coCfg.hands],
    ['BTN', btnCfg.hands],
    ['SB', SB_SEAT_CONFIG.hands],
  ]) {
    for (const code of ALL_169_HANDS) {
      const suited = code.endsWith('s');
      const res = toolsMod.evaluatePreflopLookup({
        rank1: code[0],
        rank2: code[1],
        suited,
        seat: seatId,
        facing: 'unopened',
      });
      const isOpen = res.verdict === 'RAISE / OPEN';
      assert.equal(isOpen, expectedSet.has(code), `CheatSheet lookup parity for ${code} in ${seatId}`);
    }
  }

  // Every non-trap Snap-Drill option is genuinely reachable for every seat (including SB late_only!)
  for (const seatId of ['UTG', 'HJ', 'CO', 'BTN', 'SB']) {
    const options = getSnapDrillOptions(seatId);
    const seenGrades = new Set(ALL_169_HANDS.map((code) => gradeSnapSpot(code, seatId)));
    for (const opt of options) {
      if (opt.id === 'limp_trap') continue; // intentional distractor option
      assert.ok(seenGrades.has(opt.id), `Snap-Drill option "${opt.id}" must be reachable for seat ${seatId}`);
    }
  }
  const sbBtnOnlyHands = [...btnCfg.hands].filter((h) => !SB_SEAT_CONFIG.hands.has(h));
  assert.ok(sbBtnOnlyHands.length >= 6, 'BTN \\ SB has genuine Button-only steal hands');
  for (const h of sbBtnOnlyHands) {
    assert.equal(gradeSnapSpot(h, 'SB'), 'late_only');
  }
  const sbLateOpt = getSnapDrillOptions('SB').find((o) => o.id === 'late_only');
  assert.equal(sbLateOpt?.label, 'Button-Only Open - Too Loose From SB Without Ante');
});

test('3. buildHomeGameChipPlan tournament 100bb vs 200bb stacks include 25-value chips and postable blind levels', () => {
  const { buildHomeGameChipPlan } = loadTranspiledModule(
    'src/components/training/academy/CheatSheetPreflopAndTools.jsx'
  );

  const t100 = buildHomeGameChipPlan({ players: 8, gameType: 'tournament', stackPreset: '100bb', levelMinutes: 15 });
  const t200 = buildHomeGameChipPlan({ players: 8, gameType: 'tournament', stackPreset: '200bb', levelMinutes: 20 });
  const c100 = buildHomeGameChipPlan({ players: 6, gameType: 'cash', stackPreset: '100bb' });
  const c200 = buildHomeGameChipPlan({ players: 6, gameType: 'cash', stackPreset: '200bb' });

  assert.equal(t100.stackTotal, 5000, 'Tournament 100bb at 25/50 = 5,000 stack');
  assert.equal(t200.stackTotal, 10000, 'Tournament 200bb at 25/50 = 10,000 stack');
  assert.equal(c100.stackTotal, 200);
  assert.equal(c200.stackTotal, 400);

  for (const [label, plan] of [
    ['t100', t100],
    ['t200', t200],
    ['c100', c100],
    ['c200', c200],
  ]) {
    const sum = plan.perPlayerChips.reduce((acc, item) => acc + item.value * item.count, 0);
    assert.equal(sum, plan.stackTotal, `${label} chip breakdown sums to stackTotal`);
  }

  for (const plan of [t100, t200]) {
    const green25 = plan.perPlayerChips.find((c) => c.value === 25);
    assert.ok(green25 && green25.count >= 8, 'Tournament stacks include 25-value chips for 25/50 and 75/150');
    assert.equal(plan.blinds[0].blinds, '25 / 50');
    // Levels 1-5 (before color-up) divisible by 25; Levels 6-8 (after 25-chip color-up) divisible by 100
    plan.blinds.forEach((lvl, idx) => {
      const [sb, bb] = lvl.blinds.split('/').map((s) => Number(s.replaceAll(',', '').trim()));
      const minChip = idx < 5 ? 25 : 100;
      assert.equal(sb % minChip, 0, `${lvl.level} SB (${sb}) divisible by active min chip ${minChip}`);
      assert.equal(bb % minChip, 0, `${lvl.level} BB (${bb}) divisible by active min chip ${minChip}`);
    });
  }
});

test('4. ChipStackSpeedLab individual chip stack labels match denomination * count and reset/sound contracts hold', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/ChipStackSpeedLab.jsx'),
    'utf8'
  );
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  let drills = null;
  babelTraverse.default(ast, {
    VariableDeclarator(p) {
      if (p.node.id.name === 'DRILLS') {
        const evaluated = p.get('init').evaluate();
        assert.ok(evaluated.confident && Array.isArray(evaluated.value));
        drills = evaluated.value;
      }
    },
  });
  assert.ok(drills && drills.length === 18);

  for (const drill of drills) {
    for (const stack of drill.stacks) {
      const actualTotal = stack.denomination * stack.count;
      const eqMatch = stack.label.match(/=\s*([\d,]+)\s*Chips/i);
      if (eqMatch) {
        const statedTotal = Number(eqMatch[1].replaceAll(',', ''));
        assert.equal(
          statedTotal,
          actualTotal,
          `${drill.id} stack "${stack.label}" must equal ${stack.denomination} * ${stack.count} = ${actualTotal}`
        );
      }
    }
  }

  assert.match(src, /setBestStreak\(0\)/, 'handleReset resets bestStreak');
  assert.match(src, /setCompletedSent\(false\)/, 'handleReset resets completedSent');
  assert.match(src, /useEffect\(\(\)\s*=>\s*\{\s*setMuted\(/, 'soundMuted syncs when parent soundEnabled changes');
});

test('5. 100/100 lessons include Myth-Busters, actionLinks wire lobby & logging tools, and GOAL_TRACK_PHASE5_NOTES exports all tracks', () => {
  assert.equal(ALL_LESSONS.length, 100);
  for (const meta of ALL_LESSONS) {
    const lesson = getLessonContent(meta.id);
    assert.ok(lesson?.mythBuster, `${meta.id} must have a mythBuster object`);
    assert.ok(
      typeof lesson.mythBuster.myth === 'string' && lesson.mythBuster.myth.trim().length >= 15,
      `${meta.id} mythBuster.myth must be meaningful`
    );
    assert.ok(
      typeof lesson.mythBuster.truth === 'string' && lesson.mythBuster.truth.trim().length >= 20,
      `${meta.id} mythBuster.truth must be meaningful`
    );
  }

  for (const liveLessonId of ['lesson-2-4-1', 'lesson-2-4-2']) {
    const links = getLessonContent(liveLessonId).actionLinks || [];
    assert.ok(
      links.some((l) => l.href === '/hub/poker-near-me/lobby'),
      `${liveLessonId} must link to /hub/poker-near-me/lobby`
    );
  }

  const logLinks = getLessonContent('lesson-5-4-2').actionLinks || [];
  assert.ok(logLinks.some((l) => l.href === '/hub/training/hand-history-upload'));
  assert.ok(logLinks.some((l) => l.href === '/hub/training/session-notes'));

  const phase5Courses = ALL_COURSES.filter((c) => c.phaseId === 'phase-5').map((c) => c.id);
  assert.deepEqual(phase5Courses, ['course-5-1', 'course-5-2', 'course-5-3', 'course-5-4']);
  for (const trackId of ['live_cash', 'online_cash', 'mtt']) {
    assert.ok(GOAL_TRACK_PHASE5_NOTES[trackId], `GOAL_TRACK_PHASE5_NOTES.${trackId} exists`);
    for (const courseId of phase5Courses) {
      const note = getGoalTrackPhase5Note(trackId, courseId);
      assert.ok(note && note.headline && note.callout.length >= 25, `${trackId} -> ${courseId} coaching note exists`);
    }
  }
});

test('6. Card.tsx & CardGroup render color-blind safe CVD palette (#0F172A [S], #B91C1C [H], #1D4ED8 [D], #0F766E [C]) with accessible aria-labels', () => {
  const { default: Card, CardGroup, COLORBLIND_SUIT_META } = loadTranspiledModule(
    'src/components/training/Card.tsx'
  );

  assert.equal(COLORBLIND_SUIT_META.spades.fg, '#0F172A');
  assert.equal(COLORBLIND_SUIT_META.spades.badge, 'S');
  assert.equal(COLORBLIND_SUIT_META.hearts.fg, '#B91C1C');
  assert.equal(COLORBLIND_SUIT_META.hearts.badge, 'H');
  assert.equal(COLORBLIND_SUIT_META.diamonds.fg, '#1D4ED8');
  assert.equal(COLORBLIND_SUIT_META.diamonds.badge, 'D');
  assert.equal(COLORBLIND_SUIT_META.clubs.fg, '#0F766E');
  assert.equal(COLORBLIND_SUIT_META.clubs.badge, 'C');

  for (const [suit, hex, letter, suitWord] of [
    ['s', '#0F172A', 'S', 'Spades'],
    ['h', '#B91C1C', 'H', 'Hearts'],
    ['d', '#1D4ED8', 'D', 'Diamonds'],
    ['c', '#0F766E', 'C', 'Clubs'],
  ]) {
    const html = ReactDOMServer.renderToStaticMarkup(
      React.createElement(Card, { rank: 'A', suit, colorBlind: true, animate: 'none' })
    );
    assert.ok(!html.includes('<img'), `CVD Card (${suit}) must render high-contrast vector badge without <img>`);
    assert.ok(html.includes('data-deck-style="colorblind"'));
    assert.ok(html.includes(`data-suit-badge="${letter}"`));
    assert.ok(html.toUpperCase().includes(hex), `CVD Card (${suit}) includes ${hex}`);
    assert.ok(html.includes(`>${letter}<`), `CVD Card (${suit}) renders geometric ${letter} badge`);
    assert.ok(html.includes(`aria-label="A of ${suitWord} [${letter}]"`), `CVD Card (${suit}) includes accessible aria-label`);
  }

  const groupHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(CardGroup, {
      cards: [
        { rank: 'K', suit: 'd' },
        { rank: 'Q', suit: 'c' },
      ],
      deckStyle: 'colorblind',
      animate: 'none',
    })
  );
  assert.ok(groupHtml.includes('data-suit-badge="D"'));
  assert.ok(groupHtml.includes('data-suit-badge="C"'));
});

test('7. #SMARTERDESIGN & runtime interaction guards hold across all Builder 3 owned files', () => {
  const ownedFiles = [
    ...walkDir('src/content/academy'),
    'src/components/training/Card.tsx',
    'src/components/sandbox/SandboxPokerTable.jsx',
    ...walkDir('src/components/training/academy/labs'),
    'pages/hub/training/academy/felt-lab.js',
    'src/components/training/academy/AcademyInlineWidgets.jsx',
    'src/components/training/academy/AcademyPhaseFinalWidgets.jsx',
    'src/components/training/academy/AcademyWorkedExample.jsx',
    'src/components/training/academy/CheatSheetDrawer.jsx',
    'src/components/training/academy/CheatSheetEquityTab.jsx',
    'src/components/training/academy/CheatSheetPreflopAndTools.jsx',
  ];

  const forbiddenHexRe = /#(?:1c1c2e|2f2f44|131321|44446a|2a2a40)\b/i;

  for (const rel of ownedFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');

    // A. Zero forbidden purple-indigo hexes
    assert.doesNotMatch(src, forbiddenHexRe, `${rel} must contain zero forbidden purple-indigo hexes`);

    // B. Zero $ currency symbols on play-credit chips/pots ($ followed by digit, $EV, ($ / BB))
    assert.doesNotMatch(src, /\$\d|\$EV\b|\(\$\s*\/\s*BB\)/, `${rel} must contain zero $ currency strings`);

    // C. Zero ~ approximation tildes before digits or template interpolations
    assert.doesNotMatch(src, /~(?=\s*\d|\s*\$\{)/, `${rel} must contain zero ~ numeric approximations`);

    // D. Zero non-50%/100% border-radius > 8px in JS or CSS
    for (const m of src.matchAll(/border(?:TopLeft|TopRight|BottomLeft|BottomRight)?Radius\s*:\s*([^,;}\n]+)/g)) {
      const val = m[1];
      if (/50%|100%/.test(val)) continue;
      for (const nm of val.matchAll(/(\d+(?:\.\d+)?)/g)) {
        assert.ok(Number(nm[1]) <= 8, `${rel} has JS borderRadius > 8: ${m[0]}`);
      }
    }
    for (const m of src.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}\n]+)/gi)) {
      const val = m[1];
      if (/50%|100%/.test(val)) continue;
      for (const nm of val.matchAll(/(\d+(?:\.\d+)?)(px|rem|em)?/g)) {
        const num = Number(nm[1]);
        const px = nm[2] === 'rem' || nm[2] === 'em' ? num * 16 : num;
        assert.ok(px <= 8, `${rel} has CSS border-radius > 8px: ${m[0]}`);
      }
    }
  }

  // Targeted runtime & UX contract checks
  const sandboxSrc = fs.readFileSync(path.join(ROOT, 'src/components/sandbox/SandboxPokerTable.jsx'), 'utf8');
  assert.match(sandboxSrc, /ca-theme-updated/, 'SandboxPokerTable listens to ca-theme-updated');
  assert.match(sandboxSrc, /#06101F/, 'SandboxPokerTable uses high-contrast #06101F text on #0EA5E9 Start Here badge');

  const feltSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/FeltLabPracticeTable.jsx'),
    'utf8'
  );
  assert.match(feltSrc, /tableSkinId=\{arenaTheme\?\.tableId/);
  assert.match(feltSrc, /roomBgId=\{arenaTheme\?\.backgroundId/);
  assert.match(feltSrc, /cardBackId=\{arenaTheme\?\.cardsId/);
  assert.match(feltSrc, /dealerButtonId=\{arenaTheme\?\.buttonId/);
  assert.match(feltSrc, /Ask Coach Why/);
  assert.match(feltSrc, /More Study Tools/);
  assert.doesNotMatch(feltSrc, /className="sp-fl-extra"\s+style=\{\{\s*display:\s*'flex'/);

  const feltPageSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/academy/felt-lab.js'), 'utf8');
  assert.match(feltPageSrc, /live-rules/);
  assert.match(feltPageSrc, /env\(safe-area-inset-bottom\)/);

  const reportRunSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/reportAcademyLabRun.js'),
    'utf8'
  );
  assert.match(reportRunSrc, /clientRunId/);
  assert.match(reportRunSrc, /randomUUID/);

  const villainSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/VillainStoryLab.jsx'),
    'utf8'
  );
  assert.match(villainSrc, /const \[activeStreetIdx,\s*setActiveStreetIdx\]\s*=\s*useState\(3\)/);
  assert.match(villainSrc, /Advance To \{spot\.streets/);

  const matrixSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/HandMatrixTierLab.jsx'),
    'utf8'
  );
  // A panning grid needs room for thirteen 44px targets, its gutters, padding and border.
  assert.match(matrixSrc, /min-width:\s*610px/);
  assert.match(matrixSrc, /data-zoom="pan"\] \.sp-hm-cell\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/);
  assert.match(matrixSrc, /Top Left \(Pairs & Broadways\)/);

  const workedSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/AcademyWorkedExample.jsx'),
    'utf8'
  );
  // The worked example plays through the shared lesson player, which owns
  // playback speed; the media coordinator owns the audio mutex event.
  assert.match(workedSrc, /<AcademyLessonVideoPlayer\b/);
  const playerSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/AcademyLessonVideoPlayer.jsx'),
    'utf8'
  );
  assert.match(playerSrc, /defaultPlaybackRate/);
  assert.match(
    fs.readFileSync(path.join(ROOT, 'src/lib/academy/academyMediaCoordinator.mjs'), 'utf8'),
    /sp-academy-media-play/
  );

  const drawerSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/CheatSheetDrawer.jsx'),
    'utf8'
  );
  assert.match(drawerSrc, /document\.body\.style\.overflow\s*=\s*'hidden'/);
  assert.match(drawerSrc, /overflowX:\s*'auto'/);
  assert.match(drawerSrc, /colorBlindDeck:\s*false/);
});
