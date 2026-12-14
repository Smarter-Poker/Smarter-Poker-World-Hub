/**
 * POKER ACADEMY WAVE 4 FORENSIC AUDIT & PERMANENT HARDENING LAW SUITE
 * ===========================================================================
 * Hard-coded regression laws guarding every bug found during the forensic
 * audit of the past 24h Academy work and every Wave 4 TODO enhancement:
 *
 *   Bug #1: Synthetic analytics quarantine across ALL E2E specs & CI probes.
 *   Bug #2: Academy Home flushes offline completion queue (Course 1 & Course 2).
 *   Bug #3: Public SEO /hub/poker-academy/lessons shows guest receipt badges
 *           without importing heavy curriculum.js client-side.
 *   Bug #4: Guest carryover claim waits until initial progress load settles.
 *   Bug #5: Strict CSP compliance (zero inline <style> tags; CSS module hints).
 *   Bug #6: #SmarterDesign palette lock (zero unapproved green chrome in Wave
 *           2-4 Academy surfaces).
 *   Bug #7 + TODO #1: Persistent Audio Lingo Flashcard Drill mastery synced to
 *           sp_academy_lingo_mastered_v1, "Unmastered Only" filter, and
 *           desktop drill keyboard shortcuts (Space / L / 1 / 2).
 *   TODO #2: Cross-browser AAC 120ms padding tolerance in readAlong.mjs.
 *   TODO #3: Desktop reader R Replay-From-Start keyboard shortcut.
 * ===========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isSyntheticAnalyticsRequest } from '../src/lib/academy/isSyntheticAnalyticsRequest.mjs';
import {
  LINGO_MASTERED_KEY,
  buildLingoDrillDeck,
  readMasteredLingoSlugs,
  recordMasteredLingoSlug,
  resolveLingoDrillShortcut,
} from '../src/lib/academy/lingoDrill.mjs';
import { sentenceTimeline } from '../src/lib/academy/readAlong.mjs';
import {
  READER_SHORTCUT_EVENTS,
  hasOpenModalDialog,
  resolveReaderShortcut,
} from '../src/lib/academy/readerShortcuts.mjs';
import { VOICE } from '../src/lib/academy/narrationScript.mjs';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import { ACADEMY_LINGO_MASTERED_KEY } from '../src/lib/academy/studyNotesSync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, val) {
    this.map.set(key, String(val));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

// ─── Bug #1: Synthetic Analytics Quarantine ──────────────────────────────────

test('Bug #1 Law: every E2E spec and CI probe touching Academy sends x-academy-synthetic-test', () => {
  assert.equal(
    isSyntheticAnalyticsRequest({ headers: { 'x-academy-synthetic-test': '1' } }, {}),
    true
  );

  // Every Playwright E2E spec visiting Academy routes or calling Academy telemetry/tutor
  const e2eDir = path.join(ROOT, 'e2e');
  const academyTouchRe =
    /\/hub\/(?:poker-academy|training\/academy)|\/api\/training\/academy\/(?:telemetry|tutor)/;
  const e2eFiles = fs.readdirSync(e2eDir).filter((f) => f.endsWith('.spec.ts'));
  assert.ok(e2eFiles.length >= 6, `expected >= 6 e2e spec files, got ${e2eFiles.length}`);
  const checkedSpecs = [];
  for (const file of e2eFiles) {
    const src = read(path.join('e2e', file));
    if (!academyTouchRe.test(src)) continue;
    checkedSpecs.push(file);
    assert.match(
      src,
      /x-academy-synthetic-test/i,
      `e2e/${file} visits Academy routes or APIs without setting x-academy-synthetic-test`
    );
  }
  assert.ok(checkedSpecs.length >= 6, `expected >= 6 Academy E2E specs checked, got ${checkedSpecs.length}`);

  // Every CI script that creates its own browser context or calls Academy telemetry/tutor directly
  const ciDir = path.join(ROOT, 'scripts/ci');
  const ciFiles = fs.readdirSync(ciDir).filter((f) => f.endsWith('.mjs'));
  assert.ok(ciFiles.length >= 2, `expected >= 2 scripts/ci/*.mjs files, got ${ciFiles.length}`);
  const checkedCiScripts = [];
  for (const file of ciFiles) {
    const src = read(path.join('scripts/ci', file));
    if (!academyTouchRe.test(src)) continue;
    const ownsBrowserContext = /\bnewContext\s*\(/.test(src);
    const fetchesTelemetryOrTutor =
      /fetch\s*\([\s\S]{0,160}\/api\/training\/academy\/(?:telemetry|tutor)/.test(src);
    if (ownsBrowserContext || fetchesTelemetryOrTutor) {
      checkedCiScripts.push(file);
      assert.match(
        src,
        /x-academy-synthetic-test/i,
        `scripts/ci/${file} launches a browser context or calls Academy telemetry/tutor without x-academy-synthetic-test`
      );
    }
  }
  assert.ok(checkedCiScripts.length >= 2, `expected >= 2 Academy CI probe scripts checked, got ${checkedCiScripts.length}`);

  // Explicitly pin the previously leaking live probes
  assert.match(read('scripts/ci/academy-browser-live.mjs'), /'x-academy-synthetic-test':\s*'1'/);
  assert.match(read('scripts/ci/academy-live-smoke.mjs'), /'x-academy-synthetic-test':\s*'1'/);
  assert.match(read('e2e/global-footer-visual.spec.ts'), /'x-academy-synthetic-test':\s*'1'/);
  assert.match(read('e2e/033-academy-felt-lab-mobile-first-step.spec.ts'), /'x-academy-synthetic-test':\s*'1'/);
});

// ─── Bug #2: Academy Home Offline Queue Flush ────────────────────────────────

test('Bug #2 Law: Academy Home flushes Course 1 and Course 2 offline completions lazily on mount and online reconnect', () => {
  const home = read('pages/hub/training/academy/index.js');
  // Must stay dynamically imported so First-Load JS does not grow, and must
  // short-circuit synchronously when localStorage has no queued completions so
  // initial /api/training/academy/progress never waits on an unneeded chunk fetch.
  assert.doesNotMatch(home, /^import [^;]*offlineCompletionQueue/m);
  assert.match(home, /sp_academy_offline_completions_v1:/);
  assert.match(home, /import\('\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/academy\/offlineCompletionQueue\.mjs'\)/);
  assert.match(home, /courseType:\s*'course-1'/);
  assert.match(home, /courseType:\s*'course-2'/);
  assert.match(home, /\/api\/training\/academy\/lesson-complete/);
  assert.match(home, /\/api\/training\/academy\/course2/);
  assert.match(home, /addEventListener\('online'/);
  assert.match(home, /currentUserId:\s*\(\)\s*=>\s*getAuthUser\(\)\?\.id/);
});

// ─── Bug #3: Public SEO Lessons Index Guest Completion Badges ────────────────

test('Bug #3 Law: /hub/poker-academy/lessons reads lightweight guest receipts without importing curriculum.js', () => {
  const lessonsIndex = read('pages/hub/poker-academy/lessons/index.js');
  assert.match(lessonsIndex, /readGuestReceipt/);
  assert.match(lessonsIndex, /guestReaderReceipts\.mjs/);
  assert.doesNotMatch(
    lessonsIndex,
    /from\s+['"][^'"]*guestCarryover/,
    'lessons/index.js must not import guestCarryover.mjs (pulls heavy curriculum.js into client bundle)'
  );
  assert.doesNotMatch(
    lessonsIndex,
    /from\s+['"][^'"]*content\/academy\/curriculum/,
    'lessons/index.js must keep curriculum.js out of client imports'
  );
});

// ─── Bug #4: Guest Carryover Claim Race Guard ────────────────────────────────

test('Bug #4 Law: AcademyCourseDeskExtras waits until initial server progress finishes loading before claiming guest receipts', () => {
  const desk = read('src/components/training/academy/AcademyCourseDesk.jsx');
  assert.match(desk, /<AcademyCourseDeskExtras[\s\S]*loading=\{loading\}/);

  const extras = read('src/components/training/academy/AcademyCourseDeskExtras.jsx');
  assert.match(extras, /loading\s*=\s*false/);
  assert.match(extras, /if\s*\(\s*!signedIn\s*\|\|\s*loading\s*\|\|\s*courseTransferPending\s*\)\s*return\s+undefined;/);
  assert.match(extras, /doneSet\.has\(r\.lessonId\)/);
});

// ─── Bug #5: Strict CSP — Zero Inline <style> Tags ───────────────────────────

test('Bug #5 Law: Wave 2-4 Academy surfaces contain zero inline <style> tags and keep responsive hints in CSS modules', () => {
  const cspCleanFiles = [
    'src/components/training/academy/LessonCanvas.jsx',
    'src/components/training/academy/LessonVoiceBar.jsx',
    'src/components/training/academy/AcademyCourseDesk.jsx',
    'src/components/training/academy/AcademyCourseDeskExtras.jsx',
    'src/components/training/academy/AcademyStudyDataDrawer.jsx',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'pages/hub/poker-academy/lingo.js',
    'pages/hub/poker-academy/lessons/index.js',
    'pages/admin/academy-analytics.js',
  ];
  for (const rel of cspCleanFiles) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /<style[\s>]/i,
      `${rel} must not inject inline <style> tags (breaks strict style-src CSP)`
    );
  }

  const readerCss = read('src/components/training/academy/LessonReader.module.css');
  assert.match(readerCss, /\.kbdHint\s*\{/);
  assert.match(readerCss, /@media \(max-width: 600px\)[\s\S]*\.kbdHint/);

  const lingoCss = read('src/components/training/academy/LingoHub.module.css');
  assert.match(lingoCss, /\.drillKbdHint\s*\{/);
  assert.match(lingoCss, /@media \(max-width: 600px\)[\s\S]*\.drillKbdHint/);
});

// ─── Bug #6: #SmarterDesign Zero Unapproved Green UI Chrome ──────────────────

test('Bug #6 Law: Wave 2-4 Academy drawers, warm-up, analytics, and lingo drill toolbar use zero unapproved green chrome', () => {
  const forbiddenGreenRe =
    /#(?:4ade80|10b981|86efac|22c55e|16a34a|15803d|059669)\b|rgba\(\s*(?:74,\s*222,\s*128|16,\s*185,\s*129|34,\s*197,\s*94)/i;

  for (const rel of [
    'src/components/training/academy/AcademyStudyDataDrawer.jsx',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'pages/admin/academy-analytics.js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, forbiddenGreenRe, `${rel} must contain zero unapproved green UI chrome`);
  }

  // On lingo.js, check the lexicon toolbar + Flashcard Drill region (from lexicon heading onward)
  // while leaving pre-existing Spanish summary/table untouched per Spanish hold.
  const lingoSrc = read('pages/hub/poker-academy/lingo.js');
  const lexiconStart = lingoSrc.indexOf('id="lingo-lexicon-heading"');
  assert.ok(lexiconStart > 0, 'lingo lexicon heading must exist');
  assert.doesNotMatch(
    lingoSrc.slice(lexiconStart),
    forbiddenGreenRe,
    'lingo.js lexicon filters and Flashcard Drill must contain zero unapproved green chrome'
  );
});

// ─── Bug #7 + TODO #1: Persistent Lingo Mastery, Unmastered Filter & Shortcuts

test('Bug #7 + TODO #1 Law: Lingo Flashcard Drill persists mastery to shared key, filters unmastered terms, and resolves keyboard shortcuts', () => {
  assert.equal(LINGO_MASTERED_KEY, 'sp_academy_lingo_mastered_v1');
  assert.equal(LINGO_MASTERED_KEY, ACADEMY_LINGO_MASTERED_KEY);

  const storage = new MemoryStorage();
  assert.deepEqual(readMasteredLingoSlugs(storage), []);

  // Persists valid slugs, deduplicates, and rejects invalid slugs
  assert.deepEqual(recordMasteredLingoSlug('dealer-button', storage), ['dealer-button']);
  assert.deepEqual(recordMasteredLingoSlug('dealer-button', storage), ['dealer-button']);
  assert.deepEqual(recordMasteredLingoSlug('pot-odds', storage), ['dealer-button', 'pot-odds']);
  assert.deepEqual(recordMasteredLingoSlug('../bad slug!', storage), ['dealer-button', 'pot-odds']);
  assert.deepEqual(readMasteredLingoSlugs(storage), ['dealer-button', 'pot-odds']);

  // Survives legacy object format and malformed JSON cleanly
  storage.setItem(LINGO_MASTERED_KEY, JSON.stringify({ 'c-bet': true, ignored: false }));
  assert.deepEqual(readMasteredLingoSlugs(storage), ['c-bet']);
  storage.setItem(LINGO_MASTERED_KEY, '{broken json');
  assert.deepEqual(readMasteredLingoSlugs(storage), []);

  // Never throws on broken storage
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.deepEqual(readMasteredLingoSlugs(brokenStorage), []);
  assert.deepEqual(recordMasteredLingoSlug('pot-odds', brokenStorage), ['pot-odds']);

  // Unmastered Only deck filtering excludes mastered slugs cleanly
  const sampleTerms = ACADEMY_LINGO.slice(0, 5);
  const full = buildLingoDrillDeck(sampleTerms, 'All');
  assert.equal(full.length, 5);
  const filtered = buildLingoDrillDeck(sampleTerms, 'All', {
    unmasteredOnly: true,
    masteredSlugs: [sampleTerms[0].slug, sampleTerms[2].slug],
  });
  assert.equal(filtered.length, 3);
  assert.equal(filtered.some((c) => c.slug === sampleTerms[0].slug), false);
  assert.equal(filtered.some((c) => c.slug === sampleTerms[2].slug), false);
  const allMastered = buildLingoDrillDeck(sampleTerms, 'All', {
    unmasteredOnly: true,
    masteredSlugs: sampleTerms.map((t) => t.slug),
  });
  assert.equal(allMastered.length, 0);

  // Desktop drill keyboard shortcuts + full safety guards
  const body = { tagName: 'DIV', isContentEditable: false };
  assert.equal(resolveLingoDrillShortcut({ key: ' ', target: body }, { revealed: false }), 'reveal');
  assert.equal(resolveLingoDrillShortcut({ key: ' ', target: body }, { revealed: true }), null);
  assert.equal(resolveLingoDrillShortcut({ key: ' ', target: { tagName: 'BUTTON' } }, { revealed: false }), null);
  assert.equal(resolveLingoDrillShortcut({ key: 'l', target: body }, { revealed: false }), 'listen-term');
  assert.equal(resolveLingoDrillShortcut({ key: 'L', shiftKey: true, target: body }, { revealed: true }), 'listen-def');
  assert.equal(resolveLingoDrillShortcut({ key: '1', target: body }, { revealed: false }), null);
  assert.equal(resolveLingoDrillShortcut({ key: '2', target: body }, { revealed: false }), null);
  assert.equal(resolveLingoDrillShortcut({ key: '1', target: body }, { revealed: true }), 'known');
  assert.equal(resolveLingoDrillShortcut({ key: '2', target: body }, { revealed: true }), 'again');

  for (const key of [' ', 'l', '1', '2']) {
    assert.equal(resolveLingoDrillShortcut({ key, target: body }, { revealed: true, done: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, target: body }, { revealed: true, modalOpen: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, ctrlKey: true, target: body }, { revealed: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, metaKey: true, target: body }, { revealed: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, altKey: true, target: body }, { revealed: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, repeat: true, target: body }, { revealed: true }), null);
    assert.equal(resolveLingoDrillShortcut({ key, target: { tagName: 'INPUT' } }, { revealed: true }), null);
  }

  // Wiring check in pages/hub/poker-academy/lingo.js
  const lingoSrc = read('pages/hub/poker-academy/lingo.js');
  assert.match(lingoSrc, /readMasteredLingoSlugs/);
  assert.match(lingoSrc, /recordMasteredLingoSlug/);
  assert.match(lingoSrc, /resolveLingoDrillShortcut/);
  assert.match(lingoSrc, /syncAcademyExtendedState/);
  assert.match(lingoSrc, /data-lingo-unmastered-toggle="true"/);
  assert.match(lingoSrc, /data-lingo-mastered="true"/);
  assert.match(lingoSrc, /lingoStyles\.drillKbdHint/);
  assert.match(lingoSrc, /Shortcuts: Space Reveal · L Listen · 1 Got It · 2 Review Again/);
});

// ─── TODO #2: Cross-Browser AAC 120ms Padding Tolerance ──────────────────────

test('TODO #2 Law: readAlong exact timings tolerate <=120ms AAC decoder rounding and fall back cleanly beyond 120ms', () => {
  const sentences = ['Meet the cards.', 'Check the suit.'];
  const exact = [
    [250, 1400],
    [1880, 3120],
  ];

  // Duration reported 50ms shorter (e.g. WebKit CoreAudio AAC trim): accepted & clamped to 3.07s
  const within50 = sentenceTimeline(sentences, 3.07, VOICE.pauses, exact);
  assert.deepEqual(within50, [
    { start: 0.25, end: 1.4 },
    { start: 1.88, end: 3.07 },
  ]);

  // Exact 120ms boundary: accepted & clamped to 3.00s
  const at120 = sentenceTimeline(sentences, 3.0, VOICE.pauses, exact);
  assert.deepEqual(at120, [
    { start: 0.25, end: 1.4 },
    { start: 1.88, end: 3.0 },
  ]);

  // 121ms over duration: falls back cleanly to weighted-pause estimation
  const over120 = sentenceTimeline(sentences, 2.999, VOICE.pauses, exact);
  const estimated = sentenceTimeline(sentences, 2.999, VOICE.pauses, null);
  assert.deepEqual(over120, estimated);
});

// ─── TODO #3: Desktop Reader R Replay-From-Start Shortcut ────────────────────

test('TODO #3 Law: desktop reader R shortcut replays narration from 0s and respects every safety guard', () => {
  assert.equal(READER_SHORTCUT_EVENTS.REPLAY, 'sp-academy-shortcut-replay');
  const body = { tagName: 'DIV', isContentEditable: false };

  assert.equal(resolveReaderShortcut({ key: 'r', target: body }, {}), 'replay-voice');
  assert.equal(resolveReaderShortcut({ key: 'R', shiftKey: true, target: body }, {}), 'replay-voice');
  assert.equal(resolveReaderShortcut({ key: 'r', target: body }, { modalOpen: true }), null);
  assert.equal(resolveReaderShortcut({ key: 'r', ctrlKey: true, target: body }, {}), null);
  assert.equal(resolveReaderShortcut({ key: 'r', metaKey: true, target: body }, {}), null);
  assert.equal(resolveReaderShortcut({ key: 'r', repeat: true, target: body }, {}), null);
  assert.equal(resolveReaderShortcut({ key: 'r', target: { tagName: 'INPUT' } }, {}), null);

  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /action === 'replay-voice'/);
  assert.match(canvas, /READER_SHORTCUT_EVENTS\.REPLAY/);

  const voiceBar = read('src/components/training/academy/LessonVoiceBar.jsx');
  assert.match(voiceBar, /sp-academy-shortcut-replay/);
  assert.match(voiceBar, /audio\.currentTime = 0/);
});

// ─── Bug #8: Visible Modal Dialog Detection (UniversalHeader Command Menu) ──

test('Bug #8 Law: hasOpenModalDialog ignores hidden/off-screen dialogs and all Academy keyboard handlers use it', () => {
  const makeNode = ({
    hidden = false,
    inert = false,
    ariaHidden = null,
    display = 'flex',
    visibility = 'visible',
    opacity = '1',
    pointerEvents = 'auto',
    rect = { left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 },
  } = {}) => ({
    hidden,
    inert,
    getAttribute(attr) {
      if (attr === 'aria-hidden') return ariaHidden;
      if (attr === 'inert') return inert ? '' : null;
      return null;
    },
    getBoundingClientRect() {
      return rect;
    },
    _cs: { display, visibility, opacity, pointerEvents },
  });

  const makeWin = (innerWidth = 1280, innerHeight = 800) => ({
    innerWidth,
    innerHeight,
    getComputedStyle(el) {
      return el._cs;
    },
  });

  const makeDoc = (nodes) => ({
    querySelectorAll() {
      return nodes;
    },
  });

  // Closed UniversalHeader command menu (#sp-world-command-menu-global)
  const closedGlobalMenu = makeNode({
    visibility: 'hidden',
    rect: { left: -400, top: 0, right: 0, bottom: 800, width: 400, height: 800 },
  });
  assert.equal(hasOpenModalDialog(makeDoc([closedGlobalMenu]), makeWin()), false);

  // Off-screen drawer even without visibility: hidden
  const offscreenDrawer = makeNode({
    visibility: 'visible',
    rect: { left: -400, top: 0, right: 0, bottom: 800, width: 400, height: 800 },
  });
  assert.equal(hasOpenModalDialog(makeDoc([offscreenDrawer]), makeWin()), false);

  // Hidden by display: none, aria-hidden, hidden attr, inert, or zero size
  assert.equal(hasOpenModalDialog(makeDoc([makeNode({ display: 'none' })]), makeWin()), false);
  assert.equal(hasOpenModalDialog(makeDoc([makeNode({ ariaHidden: 'true' })]), makeWin()), false);
  assert.equal(hasOpenModalDialog(makeDoc([makeNode({ hidden: true })]), makeWin()), false);
  assert.equal(hasOpenModalDialog(makeDoc([makeNode({ inert: true })]), makeWin()), false);
  assert.equal(
    hasOpenModalDialog(
      makeDoc([makeNode({ rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } })]),
      makeWin()
    ),
    false
  );

  // Truly open visible modal dialog returns true (even alongside closedGlobalMenu)
  const openModal = makeNode({ visibility: 'visible', display: 'flex' });
  assert.equal(hasOpenModalDialog(makeDoc([closedGlobalMenu, openModal]), makeWin()), true);
  assert.equal(hasOpenModalDialog(null, makeWin()), false);

  // Every Academy component/page file must NEVER use raw document.querySelector('[role="dialog"]...')
  const walkAcademyFiles = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    assert.ok(entries.length > 0, `expected non-empty directory ${dir}`);
    const out = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkAcademyFiles(full));
      else if (/\.(?:js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  const scannedFiles = [
    ...walkAcademyFiles(path.join(ROOT, 'src/components/training/academy')),
    ...walkAcademyFiles(path.join(ROOT, 'pages/hub/poker-academy')),
    ...walkAcademyFiles(path.join(ROOT, 'pages/hub/training/academy')),
  ];
  assert.ok(scannedFiles.length >= 40, `expected >= 40 Academy files scanned, got ${scannedFiles.length}`);

  const rawDialogQueryRe = /document\.querySelector\([^)]*role=["']dialog["']/;
  for (const full of scannedFiles) {
    const src = fs.readFileSync(full, 'utf8');
    const rel = path.relative(ROOT, full);
    assert.doesNotMatch(
      src,
      rawDialogQueryRe,
      `${rel} must use hasOpenModalDialog() instead of raw document.querySelector('[role="dialog"]...')`
    );
  }

  // Confirm all 6 fixed surfaces explicitly call hasOpenModalDialog()
  for (const rel of [
    'src/components/training/academy/LessonCanvas.jsx',
    'src/components/training/academy/MistakeVaultWarmup.jsx',
    'pages/hub/poker-academy/lingo.js',
    'src/components/training/academy/labs/FeltLabPracticeTable.jsx',
    'src/components/training/academy/labs/PositionRadarLab.jsx',
    'src/components/training/academy/labs/TableFlowSimulatorLab.jsx',
  ]) {
    assert.match(read(rel), /hasOpenModalDialog\(/, `${rel} must call hasOpenModalDialog()`);
  }
});
