/**
 * POKER ACADEMY TIER 3 — SEO LESSON INTERACTIVE QUICK-CHECKS & MORNING DIGEST SCORECARD
 * =======================================================================================
 * Permanent regression suite for:
 *   Item #13: Public SEO lesson interactive 1-question card check
 *             (src/lib/academy/seoQuickCheck.mjs, AcademyPublicLessonParts.jsx,
 *              AcademyPublicLesson.module.css, academyLessonPages.mjs,
 *              pages/hub/poker-academy/lessons/[topic].js)
 *   Item #14: Read-only 7-day Poker Academy scorecard line in the existing Morning Digest
 *             (src/lib/dailyDigest/assemble.mjs, src/lib/dailyDigest/render.mjs)
 * =======================================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { PUBLIC_LESSON_TOPICS } from '../src/content/academy/lessonSeo.mjs';
import { AUTHORED_ACTIVITIES } from '../src/content/academy/activities/authored-phase-1.mjs';
import { buildPublicLessonPage, getSeoQuickCheckForTopic } from '../src/lib/seo/academyLessonPages.mjs';
import {
  OPTION_LETTERS,
  deriveSeoQuickCheckFromLesson,
  evaluateSeoQuickCheckAnswer,
  normalizeSeoQuickCheck,
  normalizeSeoQuickCheckCardList,
} from '../src/lib/academy/seoQuickCheck.mjs';
import {
  ACADEMY_SCORECARD_FIRST_LESSON_ID,
  ACADEMY_SCORECARD_FIRST_SEAT_EVENT,
  ACADEMY_SCORECARD_TIMEOUT_MS,
  ACADEMY_SCORECARD_WINDOW_DAYS,
  loadAcademyScorecard,
  loadDigestData,
} from '../src/lib/dailyDigest/assemble.mjs';
import {
  academyScorecardLine,
  academyScorecardRow,
  allowedNumbers,
  buildHtml,
  buildText,
  weeklyUpdateRows,
} from '../src/lib/dailyDigest/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ─── ITEM #13: SEO QUICK-CHECK HELPER & PRIVATE BANK ISOLATION ───────────────

test('seoQuickCheck derives one deterministic public quick check for all 20 SEO lesson topics', async () => {
  assert.equal(PUBLIC_LESSON_TOPICS.length, 20);
  const seenPrompts = new Set();

  for (const topic of PUBLIC_LESSON_TOPICS) {
    const derived = await getSeoQuickCheckForTopic(topic);
    const page = await buildPublicLessonPage(topic);

    assert.ok(derived, `${topic}: getSeoQuickCheckForTopic must return a quick check`);
    assert.deepEqual(page.quickCheck, derived, `${topic}: buildPublicLessonPage must use seoQuickCheck`);
    assert.equal(derived.topic, topic);
    assert.ok(derived.prompt.length >= 15, `${topic}: prompt is meaningful`);
    assert.ok(Array.isArray(derived.options) && derived.options.length >= 3, `${topic}: at least 3 options`);
    assert.ok(
      Number.isInteger(derived.answerIndex) &&
        derived.answerIndex >= 0 &&
        derived.answerIndex < derived.options.length,
      `${topic}: valid answerIndex`
    );
    assert.equal(derived.answer, derived.options[derived.answerIndex]);
    assert.ok(derived.feedback.length >= 15, `${topic}: explanation feedback present`);
    assert.equal(derived.source, 'public_lesson_quick_check');
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(derived)), `${topic}: plain JSON serializable`);
    assert.ok(!seenPrompts.has(derived.prompt), `${topic}: unique teaching prompt`);
    seenPrompts.add(derived.prompt);
  }

  // Non-public / Phase 2 / unknown topics return null
  assert.equal(await getSeoQuickCheckForTopic('read-a-hand-name'), null);
  assert.equal(await getSeoQuickCheckForTopic('nonexistent-topic'), null);
  assert.equal(await getSeoQuickCheckForTopic(''), null);
});

test('deriveSeoQuickCheckFromLesson falls back cleanly to public authored activities and evaluates choices accurately', () => {
  const fallback = deriveSeoQuickCheckFromLesson(
    { headline: 'How A Hand Is Won', sections: [] },
    { topic: 'how-a-hand-is-won', authoredActivities: AUTHORED_ACTIVITIES['how-a-hand-is-won'] }
  );
  assert.ok(fallback, 'falls back to public authored teaching activity');
  assert.equal(fallback.source, 'public_authored_activity');
  assert.equal(fallback.topic, 'how-a-hand-is-won');
  assert.ok(fallback.cards && fallback.cards.rows.length >= 2, 'normalizes scenario cards');
  assert.ok(fallback.choiceExplanations && Object.keys(fallback.choiceExplanations).length >= 1);

  const right = evaluateSeoQuickCheckAnswer(fallback, fallback.answerIndex);
  assert.equal(right.valid, true);
  assert.equal(right.isCorrect, true);
  assert.equal(right.verdictLabel, 'Correct');
  assert.equal(right.explanation, fallback.feedback);

  const wrongIdx = fallback.options.findIndex((_, idx) => idx !== fallback.answerIndex);
  const wrong = evaluateSeoQuickCheckAnswer(fallback, wrongIdx);
  assert.equal(wrong.valid, true);
  assert.equal(wrong.isCorrect, false);
  assert.equal(wrong.verdictLabel, 'Not Quite');
  assert.equal(wrong.correctAnswer, fallback.answer);
  assert.equal(wrong.explanation, fallback.choiceExplanations[String(wrongIdx)]);

  // Out-of-range and malformed inputs never crash
  assert.equal(evaluateSeoQuickCheckAnswer(fallback, -1).valid, false);
  assert.equal(evaluateSeoQuickCheckAnswer(fallback, 99).valid, false);
  assert.equal(evaluateSeoQuickCheckAnswer(null, 0).valid, false);

  // Legacy quickCheck prop with answer text (no answerIndex) still normalizes cleanly
  const legacy = normalizeSeoQuickCheck({
    prompt: 'Which hand wins?',
    options: ['High Card', 'One Pair'],
    answer: 'One Pair',
    feedback: 'Any pair beats high card.',
  });
  assert.equal(legacy.answerIndex, 1);
  assert.equal(legacy.answer, 'One Pair');

  // Invalid card specs normalize safely
  assert.equal(normalizeSeoQuickCheckCardList(null), null);
  assert.deepEqual(normalizeSeoQuickCheckCardList(['As', 'Kh', 'invalid']), {
    rows: [{ label: '', cards: ['As', 'Kh'] }],
    caption: '',
  });
  assert.ok(OPTION_LETTERS.length >= 4);
});

test('SEO quick-check files never import or reference any private server assessment bank or answer key', () => {
  const files = [
    'src/lib/academy/seoQuickCheck.mjs',
    'src/lib/seo/academyLessonPages.mjs',
    'src/components/training/academy/AcademyPublicLessonParts.jsx',
    'pages/hub/poker-academy/lessons/[topic].js',
  ];
  for (const rel of files) {
    const src = read(rel);
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(
      codeOnly,
      /\.server\.(?:js|mjs|ts)|questionBank|course2QuestionBank|academyEngine|assessmentAttempt|correctOptionId/i,
      `${rel} must never import or reference private assessment server modules or keys`
    );
  }
});

// ─── ITEM #13: <SeoQuickCheckCard> SSR RENDER, #SMARTERDESIGN, A11Y & MOBILE ──

function loadPublicLessonPartsComponent() {
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  const cardAccessibleName = require('../src/components/training/academy/cardAccessibleName.mjs');
  const seoQuickCheck = require('../src/lib/academy/seoQuickCheck.mjs');

  const transpile = (rel) =>
    ts.transpileModule(read(rel), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
      fileName: path.join(ROOT, rel),
    }).outputText;

  const cssProxy = new Proxy({}, { get: (_, prop) => String(prop) });
  const MockLink = ({ href, className, children, ...rest }) =>
    React.createElement('a', { href, className, ...rest }, children);

  const partsMod = { exports: {} };
  vm.runInNewContext(transpile('src/components/training/academy/AcademyPublicLessonParts.jsx'), {
    require: (spec) => {
      if (spec === 'react') return React;
      if (spec === 'next/link') return { __esModule: true, default: MockLink };
      if (spec.endsWith('AcademyPublicLesson.module.css')) return { __esModule: true, default: cssProxy };
      if (spec.endsWith('clubArenaCardUrl.js')) return require('../src/lib/clubArenaCardUrl.js');
      if (spec.endsWith('cardAccessibleName.mjs')) return cardAccessibleName;
      if (spec.endsWith('seoQuickCheck.mjs')) return seoQuickCheck;
      return require(spec);
    },
    module: partsMod,
    exports: partsMod.exports,
    React,
  });

  return { React, ReactDOMServer, ...partsMod.exports };
}

test('SeoQuickCheckCard SSR renders cleanly for all 20 public lessons with accessible options, cards, and interactive CTA', async () => {
  const { React, ReactDOMServer, SeoQuickCheckCard } = loadPublicLessonPartsComponent();

  for (const topic of PUBLIC_LESSON_TOPICS) {
    const page = await buildPublicLessonPage(topic);
    const html = ReactDOMServer.renderToString(
      React.createElement(SeoQuickCheckCard, {
        quickCheck: page.quickCheck,
        interactiveHref: page.interactiveHref,
        lessonTitle: page.title,
      })
    );

    assert.match(html, /Quick Check · Test What You Just Read/, `${topic}: eyebrow heading`);
    assert.match(html, /Check Yourself/, `${topic}: section title`);
    assert.match(html, /role="group"/, `${topic}: accessible choice group`);
    assert.match(html, /aria-pressed="false"/, `${topic}: initial unanswered pressed state`);
    assert.match(html, /Continue To The Full Interactive Lesson/, `${topic}: interactive CTA`);
    assert.ok(html.includes(`href="${page.interactiveHref}"`), `${topic}: CTA links into interactive reader`);
    assert.doesNotMatch(html, /Show The Answer|<details/, `${topic}: replaced legacy details block`);
    assert.doesNotMatch(html, /[—–]/, `${topic}: zero em/en dashes`);
    if (topic === 'meet-the-cards') {
      assert.match(html, /aria-label="ace of clubs"/, 'meet-the-cards renders accessible card names');
    }
  }

  // Renders cleanly with null quickCheck
  assert.equal(
    ReactDOMServer.renderToString(React.createElement(SeoQuickCheckCard, { quickCheck: null })),
    ''
  );
});

test('public lesson page wiring, #SmarterDesign palette, WCAG AA contrast, touch targets, and 393px overflow laws hold', () => {
  const pageSrc = read('pages/hub/poker-academy/lessons/[topic].js');
  const partsSrc = read('src/components/training/academy/AcademyPublicLessonParts.jsx');
  const cssSrc = read('src/components/training/academy/AcademyPublicLesson.module.css');

  // Wiring
  assert.match(pageSrc, /SeoQuickCheckCard/);
  assert.match(pageSrc, /<SeoQuickCheckCard\s+key=\{lesson\.topic\}/);
  assert.doesNotMatch(pageSrc, /<details className=\{styles\.check\}>/);

  // Interactive controls & accessibility in component source, with zero shared Academy chunk coupling
  const helperSrc = read('src/lib/academy/seoQuickCheck.mjs');
  assert.doesNotMatch(helperSrc, /\bimport\b|\brequire\s*\(/, 'seoQuickCheck.mjs must remain pure with zero module imports');
  assert.doesNotMatch(partsSrc, /AcademyChoiceMark/, 'AcademyPublicLessonParts.jsx must not pull shared AcademyChoiceMark into client splitChunks');
  assert.match(partsSrc, /Quick Check · Test What You Just Read/);
  assert.match(partsSrc, /Continue To The Full Interactive Lesson/);
  assert.match(partsSrc, /Reset Question/);
  assert.match(partsSrc, /aria-pressed=\{isSelected\}/);
  assert.match(partsSrc, /role="status"[\s\S]{0,60}aria-live="polite"/);
  assert.match(partsSrc, /data-choice-mark=\{isSelected \? 'selected' : 'open'\}/);
  assert.match(cssSrc, /\.quickCheckMark\[data-choice-mark="selected"\]\s*\{[^}]*radial-gradient/);

  // Zero emojis, zero $<digit>, zero ~<digit>, zero em/en dashes in JSX/CSS
  for (const [label, src] of [
    ['AcademyPublicLessonParts.jsx', partsSrc],
    ['AcademyPublicLesson.module.css', cssSrc],
    ['pages/hub/poker-academy/lessons/[topic].js', pageSrc],
  ]) {
    assert.doesNotMatch(src, /\$\d+(?:[.,]\d+)?/, `${label}: zero currency strings`);
    assert.doesNotMatch(src, /~\d+(?:\.\d+)?/, `${label}: zero tilde approximations`);
    assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{265F}\u{2668}-\u{27BF}]/u, `${label}: zero emojis`);
  }

  // Strictly ink-navy, silver/white, ice-blue/cobalt (+ pure crimson error): ZERO green/yellow/gold/amber/purple/pink
  const forbiddenColors =
    /#(?:22c55e|10b981|4dc660|4ade80|86efac|16a34a|15803d|059669|123b32|5bd5a3|ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|d97706|b45309|fb923c|f97316|a855f7|9333ea|8b5cf6|7c3aed|c084fc|d8b4fe|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4|ffa500|ffcc00)\b/i;
  assert.doesNotMatch(cssSrc, forbiddenColors, 'AcademyPublicLesson.module.css must contain zero green/yellow/gold/amber/purple/pink');
  assert.doesNotMatch(partsSrc, forbiddenColors, 'AcademyPublicLessonParts.jsx must contain zero forbidden colors');

  // CSS touch targets, radii, font sizes, 393px overflow, reduced motion
  for (const m of cssSrc.matchAll(/border-radius:\s*(\d+)px/g)) {
    assert.ok(Number(m[1]) <= 8, `border-radius ${m[1]}px exceeds 8px max`);
  }
  for (const m of cssSrc.matchAll(/font-size:\s*(\d+)px/g)) {
    assert.ok(Number(m[1]) >= 12, `font-size ${m[1]}px below 12px min`);
  }
  assert.match(cssSrc, /\.quickCheckOption\s*\{[^}]*min-height:\s*44px/);
  assert.match(cssSrc, /\.quickCheckOptions\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(cssSrc, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(cssSrc, /minmax\(\d{3}px,/);

  // WCAG AA contrast >= 4.5:1 for all Quick Check color pairs
  const toRgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16));
  const lum = (hex) => {
    const [r, g, b] = toRgb(hex).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const pairs = [
    ['eyebrow', '#7dd3fc', '#1b2430'],
    ['prompt', '#f1f5f9', '#1b2430'],
    ['option default', '#f1f5f9', '#1d2836'],
    ['option correct', '#f8fafc', '#123e6d'],
    ['option incorrect', '#f8fafc', '#291616'],
    ['badge correct', '#04121f', '#7dd3fc'],
    ['badge incorrect', '#fee2e2', '#7f1d1d'],
    ['letter pill', '#bae6fd', '#0d131b'],
    ['verdict correct', '#bae6fd', '#0d131b'],
  ];
  for (const [name, fg, bg] of pairs) {
    assert.ok(cssSrc.toLowerCase().includes(fg.toLowerCase()), `${name} fg ${fg} exists in CSS`);
    assert.ok(cssSrc.toLowerCase().includes(bg.toLowerCase()), `${name} bg ${bg} exists in CSS`);
    assert.ok(ratio(fg, bg) >= 4.5, `${name} contrast ${ratio(fg, bg).toFixed(2)}:1 must be >= 4.5:1`);
  }
});

// ─── ITEM #14: MORNING DIGEST 7-DAY POKER ACADEMY SCORECARD ──────────────────

function makeScorecardDb({ enrollments = [], events = [], failTable = null, delayMs = 0, throwOn = null } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, selectCols: null, selectOpts: null, filters: [] };
      calls.push(call);
      const q = {
        select(cols, opts) {
          call.selectCols = cols;
          call.selectOpts = opts || null;
          return q;
        },
        eq(col, val) {
          call.filters.push({ op: 'eq', col, val });
          return q;
        },
        gte(col, val) {
          call.filters.push({ op: 'gte', col, val });
          return q;
        },
        lt(col, val) {
          call.filters.push({ op: 'lt', col, val });
          return q;
        },
        then(resolve, reject) {
          const run = async () => {
            if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
            if (throwOn === table) throw new Error(`driver crashed on ${table}`);
            if (failTable === table) return { count: null, data: null, error: { message: `relation "${table}" does not exist` } };
            const rows = table === 'academy_enrollments' ? enrollments : table === 'academy_funnel_events' ? events : [];
            const matched = rows.filter((row) =>
              call.filters.every((f) => {
                const v = row[f.col];
                if (v === null || v === undefined) return false;
                if (f.op === 'eq') return v === f.val;
                if (f.op === 'gte') return String(v) >= String(f.val);
                if (f.op === 'lt') return String(v) < String(f.val);
                return true;
              })
            );
            return { count: matched.length, data: null, error: null };
          };
          return run().then(resolve, reject);
        },
      };
      return q;
    },
  };
}

test('loadAcademyScorecard runs strictly read-only, head-only, 7-day bounded counts with zero PII', async () => {
  assert.equal(ACADEMY_SCORECARD_WINDOW_DAYS, 7);
  assert.equal(ACADEMY_SCORECARD_FIRST_LESSON_ID, 'lesson-1-1-1');
  assert.equal(ACADEMY_SCORECARD_FIRST_SEAT_EVENT, 'first_seat_pressed');
  assert.ok(ACADEMY_SCORECARD_TIMEOUT_MS >= 1000 && ACADEMY_SCORECARD_TIMEOUT_MS <= 15000);

  const db = makeScorecardDb({
    enrollments: [
      { user_id: 'u1', started_at: '2026-12-05T00:00:00.000Z', graduated_at: '2026-12-10T18:00:00.000Z' },
      { user_id: 'u2', started_at: '2026-12-11T23:59:59.000Z', graduated_at: null },
      { user_id: 'u3', started_at: '2026-12-04T23:59:59.000Z', graduated_at: '2026-12-09T12:00:00.000Z' }, // enrolled outside 7d, graduated inside 7d
      { user_id: 'u4', started_at: '2026-12-12T00:00:00.000Z', graduated_at: '2026-12-12T01:00:00.000Z' }, // after window
    ],
    events: [
      { id: 'e1', event_type: 'lesson_view', lesson_id: 'lesson-1-1-1', created_at: '2026-12-06T10:00:00.000Z' },
      { id: 'e2', event_type: 'lesson_view', lesson_id: 'lesson-1-1-1', created_at: '2026-12-11T10:00:00.000Z' },
      { id: 'e3', event_type: 'lesson_view', lesson_id: 'lesson-1-1-2', created_at: '2026-12-11T10:00:00.000Z' }, // different lesson
      { id: 'e4', event_type: 'lesson_view', lesson_id: 'lesson-1-1-1', created_at: '2026-12-04T23:00:00.000Z' }, // before window
      { id: 'e5', event_type: 'first_seat_pressed', lesson_id: null, created_at: '2026-12-10T19:00:00.000Z' },
      { id: 'e6', event_type: 'first_seat_seen', lesson_id: null, created_at: '2026-12-10T18:59:00.000Z' }, // view, not press
    ],
  });

  const result = await loadAcademyScorecard(db, '2026-12-11');
  assert.deepEqual(result, {
    day: '2026-12-11',
    from: '2026-12-05',
    to: '2026-12-11',
    window_days: 7,
    enrolled: 2,
    started_lesson_1: 2,
    graduated: 2,
    first_table: 1,
  });

  // Verify strictly read-only head-only counts on only the two authorized tables
  assert.equal(db.calls.length, 4);
  for (const call of db.calls) {
    assert.ok(
      ['academy_enrollments', 'academy_funnel_events'].includes(call.table),
      `unexpected table ${call.table}`
    );
    assert.deepEqual(call.selectOpts, { count: 'exact', head: true }, `${call.table} must use head-only exact count`);
    assert.ok(
      call.filters.some((f) => f.op === 'gte' && f.val === '2026-12-05T00:00:00.000Z'),
      `${call.table} bounded lower window`
    );
    assert.ok(
      call.filters.some((f) => f.op === 'lt' && f.val === '2026-12-12T00:00:00.000Z'),
      `${call.table} bounded upper window`
    );
  }

  // Zero PII keys in returned scorecard
  assert.doesNotMatch(JSON.stringify(result), /user_id|email|username|phone|ip_address|u1|u2|u3|e1/i);
});

test('loadAcademyScorecard fails soft on missing tables, exceptions, invalid days, missing clients, and slow queries', async () => {
  const missingTable = await loadAcademyScorecard(makeScorecardDb({ failTable: 'academy_funnel_events' }), '2026-12-11');
  assert.match(missingTable.error, /academy_funnel_events/);

  const crashed = await loadAcademyScorecard(makeScorecardDb({ throwOn: 'academy_enrollments' }), '2026-12-11');
  assert.match(crashed.error, /driver crashed/);

  const noClient = await loadAcademyScorecard({}, '2026-12-11');
  assert.equal(noClient.error, 'Database client unavailable');

  const badDay = await loadAcademyScorecard(makeScorecardDb(), '2026-02-30');
  assert.equal(badDay.error, 'Invalid digest day');

  const slowDb = makeScorecardDb({ delayMs: 250 });
  const timedOut = await loadAcademyScorecard(slowDb, '2026-12-11', { timeoutMs: 50 });
  assert.match(timedOut.error, /Timed out after 50ms/);
});

test('loadDigestData attaches academy_scorecard without ever failing the Morning Digest or adding false alerts', async () => {
  const baseDigest = {
    day: '2026-12-11',
    day_label: 'Friday, Dec 11',
    metrics: {
      day: '2026-12-11',
      window: { start: '2026-12-11T06:00:00+00:00', end: '2026-12-12T06:00:00+00:00' },
      growth: { signups: 4, active_humans: 10 },
      money: { cash_rake: 100, tournament_rake: 50, supply_unexplained: 0 },
      diamonds: { given_out: 100, taken_in: 20 },
      sales: { revenue_usd: 0 },
      play: { hands: 500 },
      agents: {},
      health: {},
      engagement: {},
      security: { admin_ids: ['a'] },
      capacity: {},
    },
    attention: [],
    attention_status: { fixed: 0, in_progress: 0, not_picked_up: 0, tracked: 0 },
    generated_at: '2026-12-12T13:00:00Z',
  };

  // Even if every Academy table query fails, loadDigestData resolves cleanly and adds zero Academy attention alerts
  const failingSb = {
    rpc: async (name) => {
      if (name === 'fn_sp_daily_digest') return { data: structuredClone(baseDigest), error: null };
      if (name === 'fn_sp_digest_daily_results') return { data: { reconciliation: { status: 'balanced' } }, error: null };
      return { data: {}, error: null };
    },
    from(table) {
      if (table === 'academy_enrollments' || table === 'academy_funnel_events') {
        throw new Error('academy store temporarily offline');
      }
      const empty = {
        select: () => empty,
        eq: () => empty,
        in: () => empty,
        or: () => empty,
        is: () => empty,
        neq: () => empty,
        gte: () => empty,
        lte: () => empty,
        lt: () => empty,
        limit: () => Promise.resolve({ data: [], error: null }),
        then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return empty;
    },
  };

  const { digest } = await loadDigestData(failingSb, '2026-12-11', { withCosts: false, dispatch: false });
  assert.ok(digest.academy_scorecard && digest.academy_scorecard.error);
  assert.match(digest.academy_scorecard.error, /temporarily offline/);
  assert.equal(
    digest.attention.some((it) => /academy/i.test(String(it.rule || '') + String(it.title || ''))),
    false,
    'fail-soft scorecard failure must not page Needs Your Attention'
  );
});

test('Morning Digest renders a single clean Poker Academy (7d) line in HTML and text, handles errors honestly, and adds zero new crons', () => {
  const baseDigest = {
    day: '2026-12-11',
    day_label: 'Friday, Dec 11',
    metrics: {
      day: '2026-12-11',
      window: { start: '2026-12-11T06:00:00+00:00', end: '2026-12-12T06:00:00+00:00' },
      growth: { signups: 5, active_humans: 20 },
      money: { cash_rake: 1000, tournament_rake: 200, supply_unexplained: 0 },
      diamonds: { given_out: 500, taken_in: 100 },
      sales: { revenue_usd: 25 },
      play: { hands: 4000 },
      agents: {},
      health: {},
      engagement: {},
      security: { admin_ids: ['a'] },
      capacity: {},
    },
    mtd: { days: 11, revenue_usd: 200, cash_rake: 10000, tournament_rake: 2000, signups: 30 },
    attention: [],
    attention_status: { fixed: 0, in_progress: 0, not_picked_up: 0, tracked: 0 },
    generated_at: '2026-12-12T13:00:00Z',
  };

  // Absent scorecard -> 100% backwards-compatible (row omitted)
  assert.equal(academyScorecardRow(baseDigest), null);
  assert.equal(academyScorecardLine(baseDigest), '');
  assert.equal(weeklyUpdateRows(baseDigest).some((r) => r[0] === 'Poker Academy (7d)'), false);

  // Populated scorecard
  const populated = {
    ...baseDigest,
    academy_scorecard: {
      day: '2026-12-11',
      from: '2026-12-05',
      to: '2026-12-11',
      window_days: 7,
      enrolled: 1245,
      started_lesson_1: 890,
      graduated: 64,
      first_table: 38,
    },
  };
  assert.equal(
    academyScorecardLine(populated),
    'Poker Academy (7d): 1,245 Enrolled · 890 Started Lesson 1 · 64 Graduated · 38 First Table'
  );
  const row = weeklyUpdateRows(populated).find((r) => r[0] === 'Poker Academy (7d)');
  assert.deepEqual(row, [
    'Poker Academy (7d)',
    '1,245 Enrolled · 890 Started Lesson 1 · 64 Graduated · 38 First Table',
    '2026-12-05 To 2026-12-11',
  ]);

  const html = buildHtml(populated, { email: true });
  const text = buildText(populated);
  assert.ok(html.includes('Poker Academy (7d)'));
  assert.ok(html.includes('1,245 Enrolled · 890 Started Lesson 1 · 64 Graduated · 38 First Table'));
  assert.ok(text.includes('Poker Academy (7d): 1,245 Enrolled · 890 Started Lesson 1 · 64 Graduated · 38 First Table'));
  assert.ok(!html.includes('—') && !text.includes('—'), 'zero em dashes');
  assert.ok(Buffer.byteLength(html) < 102000, 'stays under Gmail clipping ceiling');

  const nums = allowedNumbers(populated);
  for (const n of ['1245', '890', '64', '38']) assert.ok(nums.has(n), `${n} registered in allowedNumbers`);

  // Unavailable scorecard (escapes untrusted error text in HTML)
  const failed = {
    ...baseDigest,
    academy_scorecard: {
      day: '2026-12-11',
      from: '2026-12-05',
      to: '2026-12-11',
      window_days: 7,
      error: '<script>alert(1)</script> timeout',
    },
  };
  assert.equal(academyScorecardLine(failed), 'Poker Academy (7d): Unavailable');
  const failedHtml = buildHtml(failed, { email: true });
  const failedText = buildText(failed);
  assert.ok(failedHtml.includes('Poker Academy (7d)'));
  assert.ok(failedHtml.includes('Unavailable'));
  assert.ok(!failedHtml.includes('<script>alert(1)</script>'), 'error detail is HTML-escaped');
  assert.ok(failedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(failedText.includes('Poker Academy (7d): Unavailable'));

  // Zero new cron triggers: reuses existing /api/cron/daily-digest exclusively
  const vercelCfg = JSON.parse(read('vercel.json'));
  const academyDigestCrons = (vercelCfg.crons || []).filter((c) => /academy.*digest|digest.*academy/i.test(c.path || ''));
  assert.deepEqual(academyDigestCrons, [], 'must not add any new cron job for Academy digest');
  const cronSrc = read('pages/api/cron/daily-digest.js');
  assert.match(cronSrc, /loadDigestData\(sb, day\)/);
  assert.match(cronSrc, /assembleDigest\(sb, day/);
});
