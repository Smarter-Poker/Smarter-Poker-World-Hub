import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');
const read = (relative) => readFileSync(join(ROOT, relative), 'utf8');

const FILES = {
  analyzer: 'pages/hub/training/analyzer.js',
  finals: 'pages/hub/training/famous-finals.js',
  multiway: 'pages/hub/training/multiway-preflop.js',
  quiz: 'pages/hub/training/quiz-gauntlet.js',
  sandboxApi: 'pages/api/assistant/sandbox/analyze.js',
  sandboxPage: 'pages/hub/personal-assistant/sandbox.js',
  assistantHub: 'pages/hub/personal-assistant/index.js',
  assistantLeaks: 'pages/hub/personal-assistant/leaks.js',
  sharedScenario: 'pages/sandbox/[id].js',
  hamburgerMenus: 'src/config/hamburgerMenus.js',
  videoLibrary: 'pages/hub/video-library.js',
  reels: 'pages/hub/reels.js',
};

for (const [name, relative] of Object.entries(FILES)) {
  test(`${name} authority surface parses`, () => {
    assert.doesNotThrow(() => parse(read(relative), {
      sourceType: 'module',
      plugins: ['jsx', 'typescript', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'],
    }));
  });
}

test('the legacy client-only analyzer redirects to the server-audited review path', () => {
  const source = read(FILES.analyzer);
  assert.match(source, /getServerSideProps/);
  assert.match(source, /hand-history-upload\?source=legacy-analyzer/);
  assert.doesNotMatch(source, /classifyMove\s*\(|solverFreqs\s*=|totalEVLoss\s*[+=]/);
});

test('Famous Finals is an ungraded archive with no authored answer bank', () => {
  const source = read(FILES.finals);
  assert.match(source, /data-training-authority="archive-ungraded"/);
  assert.match(source, /Authored Reconstructions/);
  assert.match(source, /No Answer, Frequency, EV, Accuracy, Progress, Reward, Or Streak Is Recorded/);
  assert.doesNotMatch(source, /\bcorrect\s*:|\bfreq\s*:|\bev\s*:|savePracticeSession|SESSION_END|session-complete/);
});

test('Multiway Preflop is explicitly authored read-only reference material', () => {
  const source = read(FILES.multiway);
  assert.match(source, /data-training-authority="authored-reference-ungraded"/);
  assert.match(source, /Authored Teaching References/);
  assert.match(source, /Do Not Produce A Grade, EV Result, Progress, Or\s+Reward/);
  assert.match(source, /CO Open → BTN 3-Bet → SB 4-Bet → BB Decision/);
  assert.match(source, /UTG Limp → SB Complete → BB Iso-Raise/);
  assert.doesNotMatch(source, /SB Open → BB 3-Bet → BTN Over-Call/);
  assert.doesNotMatch(source, /savePracticeSession|gtowScore|totalEVLoss|useTrainingFeedback|SESSION_END|session-complete/);
});

test('the legacy Quiz Gauntlet cannot grade a browser-authored answer bank', () => {
  const source = read(FILES.quiz);
  assert.match(source, /getServerSideProps/);
  assert.match(source, /arena\/quiz-gauntlet\?level=1&source=legacy-quiz-gauntlet/);
  assert.doesNotMatch(source, /Math\.random|correctAnswer|solverAction|savePracticeSession|SESSION_END|q\.options\.map/);
});

test('sandbox analysis fails closed without legacy reads, approximate matches, or generated answers', () => {
  const source = read(FILES.sandboxApi);
  assert.match(source, /status\(410\)/);
  assert.match(source, /private, no-store, max-age=0/);
  assert.match(source, /SANDBOX_ANALYSIS_REQUIRES_VERIFIED_EVIDENCE/);
  assert.doesNotMatch(source, /\.from\s*\(|createClient|getGrokClient|optimalAction|solver_approx|ai_approx|normalizeStack\s*\(/);
});

test('the restored Virtual Sandbox stays strictly ungraded and preserves disclosed limits', () => {
  const source = read(FILES.sandboxPage);
  assert.match(source, /data-training-authority="authored-sandbox-ungraded"/);
  assert.match(source, /\/hub\/personal-assistant\/leaks\?source=personal-assistant-sandbox/);
  assert.match(source, /Multiway Equity And Multiway Action Builder \(2-6 Seats\) Are Supported/i);
  assert.match(source, /Exact Historical Wager Sizes Are Parsed For Supported PokerStars, GGPoker, And Club Arena Formats/i);
  assert.match(source, /Authored Scenarios Remain Strictly Ungraded And Never Produce GTO Grades, Solver EV, Accuracy Scores, Streaks, Or Training Progress/i);
  assert.doesNotMatch(source, /localSolve|gradeAction|correct_action|optimalAction|truthLevel|setSrs|setStreak|Forced override|\/api\/assistant\/sandbox\/analyze/);
});

test('direct Sandbox navigation stays honest and preserves locked global footer', () => {
  const hub = read(FILES.assistantHub);
  const menus = read(FILES.hamburgerMenus);
  const video = read(FILES.videoLibrary);
  const footer = JSON.parse(read('src/config/world-footer-navigation.json'));
  const assistantFooter = footer.worlds.find((world) => world.id === 'personal-assistant');
  const sandboxFooterItem = assistantFooter?.items?.find((item) => item.href === '/hub/personal-assistant/sandbox');

  assert.match(hub, /Review My Play/);
  assert.match(hub, /Virtual Sandbox/);
  assert.match(hub, /My Leaks/);
  assert.doesNotMatch(hub, /\/hub\/training/, 'Personal Assistant landing body must not redirect to Training Games');
  assert.doesNotMatch(hub, /solver-verified strategy|Solver Connected/i);

  assert.match(menus, /GTO Sandbox/);
  assert.deepEqual(sandboxFooterItem, {
    href: '/hub/personal-assistant/sandbox',
    label: 'Sandbox',
    title: 'GTO Sandbox',
    icon: 'target',
  });

  assert.match(video, /\/hub\/training\?source=video-library/);
  assert.match(video, /Open Verified Training/);
  assert.doesNotMatch(video, /buildSandboxUrl|extractCardsFromContext|Solve in Sandbox|Open in Virtual Sandbox/);
});

test('reels never turns extracted video context into an unverified solver launch', () => {
  const source = read(FILES.reels);

  assert.match(source, /hand-history-upload\?source=reels/);
  assert.match(source, /Open Audited Hand Review/);
  assert.doesNotMatch(source, /buildSandboxUrl|extractCardsFromContext|Solve in Sandbox|Open in Virtual Sandbox/);
});

test('Leak Finder never rebuilds an unsealed spot in the retired Sandbox', () => {
  const source = read(FILES.assistantLeaks);

  assert.match(source, /hand-history-upload\?source=personal-assistant-leaks/);
  assert.match(source, /hand-history-upload\?source=personal-assistant-leak-example/);
  assert.match(source, /Historical choices only · no provenance-sealed grade/);
  assert.match(source, /Recorded Choice: \{spot\?\.user_pick \|\| 'Not Available'\} · Reference Not Verified/);
  assert.doesNotMatch(source, /pathname:\s*['"]\/hub\/personal-assistant\/sandbox['"]/);
  assert.doesNotMatch(source, /buildPracticeQuery|Practice Leak In Sandbox|Practice In Sandbox/);
  assert.doesNotMatch(source, /GTO accuracy|EV \{num\(spot\?\.ev_delta\)|GTO: \{spot\?\.gto_action/);
  assert.match(source, /data-pa-insights-authority="verified-destinations-only"/);
  assert.match(source, /\/hub\/training\/gto-reports\?source=personal-assistant-leaks/);
  assert.match(source, /\/hub\/training\/hand-history-upload\?source=personal-assistant-leaks/);
  assert.doesNotMatch(source, /CoachLeaderboard|MacroLeakDetector|LeakHeatmap|SessionAnalytics/);
  assert.doesNotMatch(source, /api\/sandbox\/(?:leaderboard|macro-analysis|session-stats)/);
});

test('legacy shared Scenario links never hydrate or forward an unsealed browser snapshot', () => {
  const source = read(FILES.sharedScenario);

  assert.match(source, /data-training-authority="verified-evidence-required"/);
  assert.match(source, /hand-history-upload\?source=retired-shared-sandbox/);
  assert.match(source, /\/hub\/training\?source=retired-shared-sandbox/);
  assert.match(source, /No Answer, Frequency, EV, Accuracy, Reward, Streak, Or Progress Is Created Here/);
  assert.doesNotMatch(source, /sandbox_shared_scenarios|createClient|SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(source, /state_json|sessionStorage|loadShared|compressToEncodedURIComponent/);
  assert.doesNotMatch(source, /href=.*personal-assistant\/sandbox|window\.location\.replace/);
});

test('media only recommends related playable drills and venue warmups open the available catalog', () => {
  // Exercise the same lazy CommonJS catalog import used by the browser bundle.
  const ts = require('typescript');
  const mapper = 'src/utils/videoToTrainingMapper.js';
  const { outputText } = ts.transpileModule(read(mapper), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(createRequire(join(ROOT, mapper)), exports);
  const { findBestGames } = exports;
  assert.deepEqual(findBestGames(), []);
  assert.deepEqual(findBestGames({ title: 'Event review' }), []);
  assert.deepEqual(findBestGames({ title: 'River call EV' }), ['cash-012', 'adv-006', 'bluff-catcher']);
  assert.deepEqual(findBestGames({ title: 'Tournament ICM', source: 'Reels' }), ['mtt-002', 'mtt-004', 'final-table-sim']);
  assert.deepEqual(findBestGames({ title: 'Preflop open raise and flop cbet' }), ['cash-001', 'cash-002', 'cash-022']);
  assert.deepEqual(findBestGames({ title: 'Chip review', source: 'HCL' }), []);
  assert.deepEqual(findBestGames({ title: 'Pot-Limit Omaha' }), ['cash-005']);
  assert.deepEqual(findBestGames({ title: 'River bluff catch' }), ['cash-012', 'bluff-catcher', 'adv-016']);
  assert.deepEqual(findBestGames({ title: 'Combo counting' }), ['adv-013']);
  assert.deepEqual(findBestGames({ tags: ['tilt'] }), ['psy-001', 'psy-003']);
  for (const source of [read(FILES.videoLibrary), read(FILES.reels)]) {
    assert.match(source, /findBestGames\(ctx\)/);
    assert.match(source, /No Matching Drill Is Available/);
    assert.doesNotMatch(source, /Browse All 107 Training Games/);
  }
  const venue = read('src/components/poker-near-me/VenueWarmupAndSessionCard.jsx');
  assert.match(venue, /href="\/hub\/training"\s+data-testid="venue-gto-warmup-link"/);
  assert.doesNotMatch(venue, /\/hub\/training\/play\//);
});
