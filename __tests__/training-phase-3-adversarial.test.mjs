import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

test('Solutions board texture controls persist through the wired filter setter', () => {
  const source = read('pages/hub/training/solutions.js');

  assert.match(source, /setFilter\('rxTexture', tex\)/);
  assert.doesNotMatch(source, /saveFilter\('rxTexture'/);
  // Dan, 2026-10-12: "THEY SHOULD OPEN TO EVERYONE" - the library read never bounces to sign-in;
  // only a personal bookmark action sends a signed-out visitor to sign in and back.
  assert.doesNotMatch(source, /router\.replace\('\/auth\/login/);
  assert.match(source, /const BOOKMARK_SIGN_IN = Object\.freeze\(\{ pathname: '\/auth\/login', query: \{ redirect: '\/hub\/training\/solutions' \} \}\)/);
  assert.match(source, /res\.status === 401[\s\S]*?router\.push\(\{ \.\.\.BOOKMARK_SIGN_IN \}\)/);
});

test('Table Dynamics pop-out is wired and authored data is labeled honestly', () => {
  const source = read('src/components/training/TableDynamicsPanel.jsx');

  assert.match(source, /import \{ motion \} from 'framer-motion'/);
  assert.match(source, /Authored Training Scenario/);
  assert.match(source, /No Live Player Telemetry/);
  assert.match(source, /aria-pressed=\{isPoppedOut\}/);
  assert.doesNotMatch(source, /Real-time/i);
  assert.doesNotMatch(source, /RegShark|FishyJoe|Whale99|Maniac42|NittyNick/);
});

test('Table Dynamics uses the straight metallic Training design system', () => {
  const css = read('src/styles/worlds/training.css');

  assert.match(css, /Phase 3: Authored Table Dynamics Instrument Panel/);
  assert.match(css, /body\.world-training \.sp-dynamics-panel/);
  assert.match(css, /\.sp-dynamics-panel[\s\S]*?border-radius:\s*0/);
  assert.match(css, /\.sp-dynamics-source,[\s\S]*?\.sp-dynamics-dock[\s\S]*?box-shadow:/);
  // PIN MOVED, NOT LOOSENED (mobile phase 5, 2026-09-13). What this guards is
  // that the dynamics metrics get a phone layout inside a media block. That
  // still happens; the breakpoint that does it moved from 760 to the
  // sanctioned 768 (docs/mobile-standard: 900 / 768 / 600 and no fourth).
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*?\.sp-dynamics-metrics/);
});

test('Training Hub categories and progress indicators expose valid accessible semantics', () => {
  const source = `${read('pages/hub/training.js')}\n${read('src/components/training/lobby/TrainingLobbyControls.jsx')}`;

  assert.match(source, /className=\{styles\.categoryGrid\} role="group" aria-label="Training Game Categories"/);
  assert.match(source, /aria-pressed=\{filters.category === id && !filters.favoritesOnly\}/);
  assert.doesNotMatch(source, /role="tab" aria-pressed/);
  assert.match(source, /aria-label="Thirty Day GTO Accuracy"/);
  assert.match(source, /aria-label=\{`\$\{game\.name\} Training Calibration`\}/);
});

test('Training Hub browse recovery and mobile library title remain fully visible', () => {
  const source = read('pages/hub/training.js');

  assert.match(source, /const resetBrowseFilters = useCallback\(\(\) => \{[\s\S]*?setFilters\(DEFAULT_LOBBY_FILTERS\);/);
  assert.match(source, /className="sp-arena-empty" role="status"[\s\S]*?Reset All Filters/);
  assert.match(source, /#training-library \.sp-section-title \{[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;[\s\S]*?white-space:\s*normal;/);
});

test('Coach and Tournament controls retain explicit accessible names', () => {
  const coach = read('pages/hub/training/coach-mode.js');
  const tournament = read('pages/hub/training/tournament-prep.js');

  // The Training back control now sits above the image header (TrainingPageHead).
  assert.match(coach, /<TrainingPageHead\s+slug="training-coach-mode"/);
  for (const id of [
    'tournament-buy-in',
    'tournament-starting-stack',
    'tournament-blind-level-length',
    'tournament-current-level',
  ]) {
    assert.match(tournament, new RegExp(`htmlFor="${id}"`));
    assert.match(tournament, new RegExp(`id="${id}"`));
  }
});

test('secondary Training filters use buttons instead of contradictory tab semantics', () => {
  for (const path of [
    'pages/hub/training/achievements.js',
    'pages/hub/training/glossary.js',
    'pages/hub/training/mental-journal.js',
    'pages/hub/training/training-feed.js',
  ]) {
    const source = read(path);
    assert.match(source, /role="group"/);
    assert.doesNotMatch(source, /role="tab"[^>]*aria-pressed|aria-pressed[^>]*role="tab"/);
  }
});

test('secondary Training calculators and builders expose names for every audited control', () => {
  const expectations = {
    'pages/hub/training/custom-rake.js': [
      'Custom Rake Percentage',
      'Custom Rake Cap',
      'Stack Depth In Big Blinds',
    ],
    'pages/hub/training/icm-calculator.js': [
      'Player ${i + 1} Stack',
      'Place ${i + 1} Prize Percentage',
      'Total Prize Pool',
    ],
    'pages/hub/training/quiz-builder.js': [
      'Question ${index + 1} Your Position',
      'Question ${index + 1} Villain Position',
      'Question ${index + 1} Street',
      'Question ${index + 1} Scenario',
      'Question ${index + 1} Correct Action',
      'Question ${index + 1} Explanation',
    ],
    'pages/hub/training/risk-analyzer.js': [
      'True Win Rate In BB Per 100 Hands',
      'Standard Deviation',
      'Dedicated Bankroll In Big Blinds',
    ],
  };

  for (const [path, labels] of Object.entries(expectations)) {
    const source = read(path);
    for (const label of labels) assert.ok(source.includes(label), `${path} is missing ${label}`);
  }
});

test('signed-out gameplay fallback has a titled and keyboard-operable sign-in page', () => {
  const source = read('pages/auth/login.js');

  assert.match(source, /<title>Sign In \| Smarter\.Poker<\/title>/);
  assert.match(source, /aria-label="Email Address"/);
  assert.match(source, /aria-label="Password"/);
  assert.match(source, /aria-label=\{showPassword \? 'Hide Password' : 'Show Password'\}/);
  assert.match(source, /type="button"/);
  assert.match(source, /<svg/);
  assert.doesNotMatch(source, /👁/u);
});

test('active replay and arena effects observe the current hand and game identity', () => {
  const replay = read('src/components/training/SolverComparisonReplay.jsx');
  const arena = read('src/components/training/games/UniversalDynamicTable.jsx');
  const gameplay = read('src/components/poker/TrainingGameTable.jsx');

  assert.match(replay, /const handData = useMemo\(\(\) => hand\?\.handData \|\| hand \|\| \{\}, \[hand\]\)/);
  assert.match(arena, /\}, \[question\?\.gameId, questionNumber\]\);/);
  assert.doesNotMatch(arena, /\[showFeedback, onAnswer, options, questionNumber, correctAnswer\]/);
  assert.match(arena, /skin_carbon_ion-CEYiGucA-v6\.png/);
  assert.match(gameplay, /skin_carbon_ion-CEYiGucA-v6\.png/);
  assert.doesNotMatch(`${arena}\n${gameplay}`, /skin_carbon_ion-CuncF2Ud-v6\.png/);
});

test('Training deployment verification is read-only and checks exact release identity', () => {
  const source = read('scripts/verify_training_flow.js');

  assert.match(source, /expectedBuildSha/);
  assert.match(source, /Protected Gameplay Contract/);
  assert.match(source, /readOnly:\s*true/);
  assert.doesNotMatch(source, /createClient|\.insert\(|\.delete\(|xpInsertError|xpLog/);
});

test('Training callbacks cannot retain stale difficulty or adaptive-analysis state', () => {
  const source = read('src/hooks/useGTOTrainer.js');

  const save = source.slice(source.indexOf('const saveProgress = useCallback'), source.indexOf('completeResumedAttemptRef.current = saveProgress'));
  assert.equal(source.match(/prefetchNextLevel\(\)/g)?.length, 1);
  assert.match(save, /await postAttempt\('\/api\/training\/save-session'[\s\S]+if \(mastery.nextLevelUnlocked && completionLevel === selectedLevel\) \{\s*void Promise.resolve\(prefetchNextLevel\(\)\)/);
  assert.match(save, /isTrainingLeaseActive, prefetchNextLevel, resumeKey, selectedLevel, userId\]\)/);
  assert.match(source, /updateWeakSpotMap,\s*getWeakSpots,\s*gameId,/);
  assert.match(source, /resolveDifficultyMode,\s*getWeakSpots,\s*trainingSessionId,\s*userId,\s*activateFreshTrainingSession,\s*activateNewTrainingQuestion,\s*captureTrainingLease,\s*isTrainingLeaseActive,\s*recoverTerminalAttempt,\s*\]\);/);
  assert.match(source, /effectiveQuestionsPerLevel,\s*selectedLevel,\s*currentQuestion,\s*persistPendingAnswer,\s*trainerConfig,\s*activateNewTrainingQuestion,\s*activateFreshTrainingSession,\s*captureTrainingLease,\s*isTrainingLeaseActive,\s*\]\);/);
});

test('browser route audit enforces serious WCAG failures and runtime performance bounds', () => {
  const source = read('scripts/training-browser-route-audit.mjs');

  assert.match(source, /axe\.run/);
  assert.match(source, /wcag21aa/);
  assert.match(source, /serious accessibility violations/);
  assert.match(source, /excessive DOM size/);
  assert.match(source, /closest\('\.approved-global-header'\)/);
  assert.match(source, /'\/training-table-demo'/);
});

test('runtime matrix keeps authenticated state outside disposable worktrees', () => {
  const source = read('scripts/training-runtime-surface-audit.mjs');

  assert.match(source, /process\.env\.TRAINING_AUDIT_AUTH_STATE/);
  assert.match(source, /runtime audit requires an authenticated test-user storage state/);
  assert.doesNotMatch(source, /writeFileSync\([^)]*user\.json/);
});

test('Quiz Builder controls are named for the field they edit, never a neighbour', () => {
  const source = read('pages/hub/training/quiz-builder.js');
  const pairs = [
    ['Your Position', 'question.position'],
    ['Villain Position', 'question.vilPosition'],
    ['Street', 'question.street'],
    ['Scenario', 'question.scenario'],
    ['Correct Action', 'question.correctAction'],
    ['Explanation', 'question.explanation'],
  ];
  for (const [name, field] of pairs) {
    const pattern = new RegExp(
      'aria-label=\\{`Question \\$\\{index \\+ 1\\} ' + name + '`\\}\\s*value=\\{' + field.replace('.', '\\.') + '\\}',
    );
    assert.match(source, pattern, `${name} must label the control bound to ${field}`);
  }
  assert.doesNotMatch(source, /Question \$\{index \+ 1\} (Game Type|Difficulty)`/);
});
