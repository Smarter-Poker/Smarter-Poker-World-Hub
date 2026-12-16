import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

test('Law 21.1: 100% of authenticated Training and Academy APIs enforce Cache-Control private no-store and Vary Authorization', () => {
  const apiDir = path.join(ROOT, 'pages/api/training');
  const files = walkJs(apiDir);
  assert.ok(files.length >= 90, `Expected at least 90 Training API routes, found ${files.length}`);

  const missingNoStore = [];
  const missingVary = [];

  for (const fullPath of files) {
    const src = fs.readFileSync(fullPath, 'utf8');
    if (!/\bgetServerUserWithFallback\b/.test(src)) continue;
    const rel = path.relative(ROOT, fullPath);
    if (!/Cache-Control[\s\S]{0,120}private[^'"]*no-store/i.test(src)) {
      missingNoStore.push(rel);
    }
    if (!/Vary['"]\s*,\s*['"][^'"]*Authorization/i.test(src)) {
      missingVary.push(rel);
    }
  }

  assert.deepEqual(
    missingNoStore,
    [],
    `Authenticated Training/Academy APIs missing Cache-Control private, no-store: ${missingNoStore.join(', ')}`
  );
  assert.deepEqual(
    missingVary,
    [],
    `Authenticated Training/Academy APIs missing Vary: Authorization: ${missingVary.join(', ')}`
  );
});

test('Law 21.2: 100% of Training and Academy APIs returning 405 set the RFC 9110 Allow header', () => {
  const apiDir = path.join(ROOT, 'pages/api/training');
  const files = walkJs(apiDir);
  const missingAllow = [];

  for (const fullPath of files) {
    const src = fs.readFileSync(fullPath, 'utf8');
    if (/\.status\(\s*405\s*\)/.test(src) && !/setHeader\(\s*['"]Allow['"]/.test(src)) {
      missingAllow.push(path.relative(ROOT, fullPath));
    }
  }

  assert.deepEqual(
    missingAllow,
    [],
    `Training/Academy APIs returning 405 without Allow header: ${missingAllow.join(', ')}`
  );
});

test('Law 21.3: Session Dashboard wires Admin Solver Fleet Liveness (M1/M2), aria-live Hand Notes announcer, and Reset Filters CTA', () => {
  const dashboardPath = path.join(ROOT, 'pages/hub/training/session-dashboard.js');
  const src = fs.readFileSync(dashboardPath, 'utf8');

  assert.match(src, /data-admin-solver-liveness="true"/, 'Admin Health panel must render live Solver Fleet Liveness strip');
  assert.match(src, /adminHealthCheck\.solverLiveness/, 'Admin Health panel must bind adminHealthCheck.solverLiveness');
  assert.match(src, /worker\.isIdleOver24h/, 'Solver Fleet Liveness strip must surface Idle Over 24h warning');
  assert.match(src, /data-training-dashboard-announcer="true"/, 'Hand Notes Vault must include aria-live announcer');
  assert.match(src, /aria-live="polite"/, 'Hand Notes Vault announcer must use aria-live="polite"');
  assert.match(src, /data-training-hand-notes-reset="true"/, 'Hand Notes Vault must expose Reset Filters CTA when filters return 0 matches');
});

test('Law 22.1: Academy [phaseId]/[courseId].js loads AcademySpotReport dynamically with ssr: false to stay under the 314 KB bundle budget', () => {
  const coursePage = fs.readFileSync(
    path.join(ROOT, 'pages/hub/training/academy/[phaseId]/[courseId].js'),
    'utf8'
  );
  assert.doesNotMatch(
    coursePage,
    /^import\s+AcademySpotReport\s+from/m,
    '[phaseId]/[courseId].js must not statically bundle AcademySpotReport'
  );
  assert.match(
    coursePage,
    /const AcademySpotReport = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/academy\/AcademySpotReport'\),\s*\{ ssr: false \}\s*\);/,
    '[phaseId]/[courseId].js must load AcademySpotReport via next/dynamic with ssr: false'
  );
});

test('Law 22.2: Training Lobby exposes inline Content-Source Filter Pills, First-60-Seconds Starter Track, keyboard / + Escape shortcuts, and aria-live announcer', () => {
  const lobbySrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training.js'), 'utf8');

  assert.match(lobbySrc, /data-lobby-source-filter="true"/, 'Lobby must render inline content-source filter bar');
  for (const code of ['SOLVER_VERIFIED', 'SOLVER_COMPARISON', 'MATHEMATICALLY_EXACT', 'EDUCATIONAL_CONCEPT']) {
    assert.ok(lobbySrc.includes(`'${code}'`), `Lobby source filter must include ${code}`);
  }
  assert.match(lobbySrc, /data-lobby-starter-track="true"/, 'Lobby must render dismissible First-60-Seconds Starter Track');
  assert.match(lobbySrc, /sp_training_starter_track_dismissed_v1/, 'Starter Track dismissal must persist in localStorage');
  assert.match(lobbySrc, /data-lobby-a11y-announcer="true"/, 'Lobby must include aria-live result-count announcer');
  assert.match(lobbySrc, /aria-live="polite"/, 'Lobby announcer must use aria-live="polite"');
  assert.match(lobbySrc, /e\.key === '\/'/, 'Lobby must support "/" shortcut to focus search');
  assert.match(lobbySrc, /e\.key === 'Escape'/, 'Lobby must support Escape shortcut to clear active search/source filter');
});

test('Law 23.1: Personal Hand Notes Anki TSV and Markdown exporters are formula-safe and wired in Session Dashboard', async () => {
  const { buildPersonalHandNotesAnkiTsv, buildPersonalHandNotesMarkdown } = await import('../src/lib/training/wave16Core.mjs');
  const sample = [
    { id: 'n1', gameId: 'cash-002', questionId: 'q-1', tag: 'Blocker', note: '=SUM(A1:A2) Check back top pair', savedAt: '2026-12-16T12:00:00Z' },
  ];
  const tsv = buildPersonalHandNotesAnkiTsv(sample);
  assert.ok(tsv.includes('\t'), 'Anki TSV must use tab delimiters');
  assert.ok(tsv.includes("'=SUM(A1:A2)"), 'Anki TSV must neutralize spreadsheet formula prefixes');
  assert.ok(tsv.includes('smarter_poker blocker'), 'Anki TSV must include sanitized Anki tags');

  const md = buildPersonalHandNotesMarkdown(sample);
  assert.match(md, /^# Smarter\.Poker Personal Hand Notes/m, 'Markdown export must include heading');
  assert.ok(md.includes('**[Blocker] cash-002**'), 'Markdown export must format tag and gameId');

  const dashSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/session-dashboard.js'), 'utf8');
  assert.match(dashSrc, /data-training-hand-notes-export-anki="true"/, 'Session Dashboard must wire Export Anki CTA');
  assert.match(dashSrc, /data-training-hand-notes-export-md="true"/, 'Session Dashboard must wire Export MD CTA');
});

test('Law 23.2: Spot Lab wires Retry Matrix CTA and keyboard tab/retry shortcuts', () => {
  const spotLabSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/spot-lab.js'), 'utf8');
  assert.match(spotLabSrc, /data-spot-lab-retry="true"/, 'Spot Lab must render inline Retry Matrix CTA on error');
  assert.match(spotLabSrc, /handleRetryMatrix/, 'Spot Lab must wire handleRetryMatrix callback');
  assert.match(spotLabSrc, /window\.addEventListener\('keydown', onSpotLabKeyDown\)/, 'Spot Lab must wire keyboard shortcuts');
});

test('Law 23.3: Arena wires Focus Mode toggle and Multi-Tab Active-Session Guard', () => {
  const arenaSrc = fs.readFileSync(path.join(ROOT, 'src/components/training/games/UniversalDynamicTable.jsx'), 'utf8');
  assert.match(arenaSrc, /data-arena-focus-mode-toggle="true"/, 'Arena must expose Focus Mode toggle button');
  assert.match(arenaSrc, /sp_arena_focus_mode_v1/, 'Focus Mode preference must persist in localStorage');
  assert.match(arenaSrc, /data-arena-multitab-warning="true"/, 'Arena must render non-destructive Multi-Tab Active-Session Guard');
  assert.match(arenaSrc, /sp_arena_active_tab_v1_/, 'Multi-Tab guard must use per-game localStorage tab coordination');
});
