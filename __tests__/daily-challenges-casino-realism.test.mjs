import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const trainingPage = read('pages/hub/training/daily-challenge.js');
const trainingApi = read('pages/api/training/hand-of-the-day.js');
const trainingCss = read('src/styles/training/daily-challenge-casino.module.css');
const goalsPage = read('pages/hub/training/daily-goals.js');
const goalsCss = read('src/styles/training/daily-goals-casino.module.css');
const challengesPage = read('pages/hub/training/challenges.js');
const challengesCss = read('src/styles/training/challenges-casino.module.css');
const challengesWidget = read('src/components/training/ChallengesWidget.jsx');
const trainingSignInPrompt = read('src/components/training/TrainingSignInPrompt.jsx');
const triviaPage = read('pages/hub/trivia/[mode].js');
const memoryPage = read('pages/hub/memory-games.js');
const memoryCss = read('src/styles/worlds/preflop-smarterdesign.css');
const personalQuiz = read('src/components/training/DailyPersonalQuiz.jsx');
const personalQuizCss = read('src/styles/training/daily-personal-quiz-casino.module.css');
const costPopup = read('src/components/gates/GameCostPopup.jsx');
const prizeWheel = read('src/components/trivia/PrizeWheel.jsx');
const triviaDialog = read('src/components/trivia/console/TriviaConsoleDialog.jsx');
const triviaConsoleCss = read('src/components/trivia/console/TriviaConsole.module.css');
const universalHeader = read('src/components/ui/UniversalHeader.js');
const headerSurface = read('src/components/ui/ApprovedHeaderSurface.jsx');

test('every Daily Challenges surface adopts the casino realism visual system', () => {
  assert.match(trainingPage, /daily-challenge-casino\.module\.css/);
  // #SMARTERDESIGN (2026-11-27): every Daily family page opens on the shared
  // image header with the family tabs under it.
  assert.match(trainingPage, /<TrainingPageHead slug="training-daily-challenge" nav=\{<TrainingDailyNav current="\/hub\/training\/daily-challenge" \/>\}>/);
  assert.match(trainingPage, /styles\.feltTable/);
  assert.match(trainingPage, /styles\.resultDrawer/);
  assert.match(goalsPage, /daily-goals-casino\.module\.css/);
  assert.match(challengesPage, /challenges-casino\.module\.css/);
  assert.match(challengesPage, /casinoStyles\.marquee/);
  assert.match(challengesPage, /<TrainingDailyNav current="\/hub\/training\/challenges" \/>/);
  assert.match(goalsPage, /<TrainingDailyNav current="\/hub\/training\/daily-goals" \/>/);
  assert.match(challengesWidget, /#25c8ff/i);
  assert.match(challengesWidget, /#86daff/i);
  assert.doesNotMatch(challengesWidget, /#f2b84b|#f4c44e|#ffd700/i, 'ChallengesWidget carries no gold token under #SMARTERDESIGN');
  assert.match(challengesWidget, /borderRadius:\s*'2px'/);
  // TrainingSignInPrompt upgraded to #SMARTERDESIGN brushed-chrome frame & primary CTA in PR #3178
  assert.match(trainingSignInPrompt, /className="sd-button sd-primary"/);
  assert.match(trainingSignInPrompt, /borderRadius:\s*12/);
  assert.match(triviaPage, /trivia-daily-casino/);
  assert.match(memoryPage, /function DailyLocalPracticeCard/);
  assert.match(memoryPage, /className="preflop-daily-card/);
  assert.match(memoryPage, /DAILY LOCAL PRACTICE/i);
  assert.match(memoryCss, /body\.world-preflop-charts \.preflop-daily-card/);
  assert.match(personalQuiz, /daily-personal-quiz-casino\.module\.css/);

  // The Goals page moved to #SMARTERDESIGN on 2026-11-27, which forbids gold
  // and amber anywhere; its module keeps only the shell and hooks.
  assert.doesNotMatch(challengesCss, /#f2b84b|#f4c44e|#ffc65b|gold|amber/i);
  // Hand Of The Day, the Daily Goals Vault and the Daily Strategy Quiz moved
  // to #SMARTERDESIGN on 2026-11-27: one chrome steel rim per surface, square
  // corners, cobalt selection, and no gold / amber ink or tokens anywhere.
  for (const css of [trainingCss, goalsCss, personalQuizCss]) {
    assert.doesNotMatch(css, /#f2b84b|#f4c44e|#ffc65b|#f2d38b|gold|amber/i, 'No vault gold on #SMARTERDESIGN surfaces');
    assert.match(css, /chrome-stat\.webp/, 'Steel rim surfaces are required');
    assert.match(css, /chrome-active\.webp/, 'Cobalt selected controls are required');
    assert.doesNotMatch(css, /border-radius:\s*(?:[1-9]\d*px)/i, 'Square corners are required');
  }
  // Preflop Charts moved from the casino gold token to #SMARTERDESIGN
  // (Dan, 2026-11-27: "THE SAME #SMARTERDESIGN UPGRADE TO EVERY SINGLE PAGE"),
  // where gold, amber and yellow type are banned (docs/SMARTERDESIGN.md,
  // Color). Its cyan token stays; the gold token must be gone.
  assert.match(memoryCss, /#25c8ff/i);
  assert.doesNotMatch(memoryCss, /#f2b84b|#f4c44e|#ffd700/i, 'Preflop Charts carries no gold token under #SMARTERDESIGN');

  // Daily Trivia moved from these tokens to the painted Club Arena console
  // (#ClubArenaConsole). Its inks are the console master inks, pinned in
  // trivia-console-contract.test.mjs, and its controls are painted plates and
  // lit words, so the casino tokens and CSS-drawn 2px controls must be absent.
  assert.match(triviaPage, /from '\.\.\/\.\.\/\.\.\/src\/components\/trivia\/console\/TriviaConsole'/);
  assert.match(triviaPage, /<TriviaConsole\b/);
  assert.doesNotMatch(triviaPage, /#25c8ff|#f2b84b|#f4c44e/i, 'Daily Trivia prints console inks, not the casino tokens');
  assert.doesNotMatch(triviaPage, /border-radius:\s*2px/i, 'Daily Trivia draws no CSS controls over the painted console');
});

test('Daily Challenges preserve their real data and action wiring', () => {
  assert.match(trainingPage, /authedFetch\('\/api\/training\/hand-of-the-day'/);
  assert.match(trainingPage, /onClick=\{\(\) => handleAnswer\(action\.id\)\}/);
  assert.match(trainingPage, /authedFetch\('\/api\/training\/record-question'/);
  assert.match(trainingPage, /answerId:\s*actionId/);
  assert.match(trainingPage, /gradingReceipt:\s*context\.receipt/);
  assert.match(trainingPage, /authedFetch\('\/api\/training\/save-progress'/);
  assert.match(goalsPage, /authedFetch\(`\/api\/training\/get-sessions\?limit=50`\)/);
  assert.match(goalsPage, /authedFetch\('\/api\/training\/daily-bonus'/);
  assert.match(triviaPage, /serverGrader=\{serverGraded \? \(args\) => serverRun\.answer\(args\) : null\}/);
  assert.match(triviaPage, /consolePrimary\s*=\s*\{\s*label:\s*startLabel,\s*onClick:\s*startGame,/);
  assert.match(triviaPage, /primaryAction=\{consolePrimary\}/);
  assert.match(memoryPage, /dailyChallengeService\.getTodaysChallenge\(\)/);
  assert.match(memoryPage, /onPlay=\{startDailyPractice\}/);
  assert.match(memoryPage, /onClick=\{startDailyPractice\}/);
  assert.doesNotMatch(memoryPage, /dailyChallengeService\.completeChallenge/);
});

test('Daily Challenge persistence uses a sealed answer and an idempotent completion retry', () => {
  assert.match(trainingPage, /const context = challenge\._gradingContext/);
  assert.match(trainingPage, /receipt[\s\S]*attemptId[\s\S]*snapshotKey[\s\S]*submissionId/);
  assert.match(trainingPage, /recorded\?\.evidence\?\.isCorrect/);
  assert.match(trainingPage, /JSON\.stringify\(\{ attemptId \}\)/);
  assert.match(trainingPage, /completionPending && !completing/);
  assert.match(trainingPage, /completeDailyAttempt\([\s\S]*activeAttemptId/);
  assert.match(trainingPage, /Retry Completion/);
  assert.match(trainingPage, /Continue To Training Hub/);
  assert.doesNotMatch(trainingPage, /localStorage|serverSaved|setPendingSave|saveAnswer\(/);
});

test('Daily Challenge grading, solver evidence, EV, and rewards remain server authoritative', () => {
  assert.doesNotMatch(trainingPage, /score:\s*isCorrect/);
  assert.doesNotMatch(trainingPage, /evLoss:\s*isCorrect/);
  assert.doesNotMatch(trainingPage, /challenge\.(?:correct_answer|gto_action)/);
  assert.doesNotMatch(trainingPage, /isCorrect\s*=\s*action/);
  assert.match(trainingPage, /solverAction=\{feedback\?\.solverVerified === true \? correctAnswerText : undefined\}/);
  assert.match(trainingPage, /evLoss=\{feedback\?\.evLossMeasured === true/);
  assert.match(trainingPage, /frequencies && feedback\?\.solverVerified === true/);
  assert.match(trainingPage, /awardedDiamonds = Number\(completion\?\.diamondsEarned \?\? completion\?\.diamondsAwarded\)/);
  assert.doesNotMatch(trainingPage, /DAILY_CHALLENGE_DIAMOND_REWARD|Perfect Read\s*·\s*\+|Earn Up To\s+\{/i);
  assert.doesNotMatch(trainingPage, /\/api\/training\/share|Share Result/);

  assert.match(trainingApi, /if \(req\.method !== 'GET'\)/);
  assert.match(trainingApi, /prepareTrainingAttemptDelivery/);
  assert.match(trainingApi, /toPublicTrainingQuestion/);
  assert.match(trainingApi, /private, no-store/);
  assert.doesNotMatch(trainingApi, /req\.body|safeAward|req\.method === 'POST'/);
});

test('Daily layouts are mobile first, accessible, and motion safe', () => {
  for (const css of [trainingCss, goalsCss, challengesCss, personalQuizCss]) {
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(css, /@media \(forced-colors: active\)/);
  }
  assert.match(trainingCss, /min-height:\s*44px/);
  assert.match(goalsCss, /min-height:\s*50px/);
  assert.match(challengesCss, /min-height:\s*44px/);
  assert.match(personalQuizCss, /min-height:\s*46px/);
  // Daily Trivia and the entry-cost popup open on the shared console dialog,
  // which owns the dialog role, aria-modal, the focus trap and the focus rings.
  assert.match(triviaPage, /<TriviaConsoleDialog\b/);
  assert.match(costPopup, /<TriviaConsoleDialog\b/);
  assert.match(triviaDialog, /role="dialog"\s+aria-modal="true"/);
  assert.match(triviaDialog, /event\.key === 'Escape'/);
  assert.match(triviaDialog, /event\.key !== 'Tab'/);
  assert.match(triviaConsoleCss, /\.plate:focus-visible \{/);
  assert.match(triviaConsoleCss, /\.word:focus-visible \{/);
});

test('Daily Trivia popups and rewards share the upgraded physical controls', () => {
  // The out-of-diamonds card and the prize wheel are console dialogs now; the
  // wheel keeps its overlay hook and the server-resolved prize hand-off.
  assert.match(triviaPage, /title="Out Of Diamonds"/);
  assert.match(triviaPage, /<PrizeWheel[\s\S]*?prizeId=\{wheelPrize\?\.prizeId \|\| null\}/);
  assert.match(prizeWheel, /prize-wheel-overlay/);
  assert.match(prizeWheel, />\s*Daily Spin\s*</);
  assert.match(prizeWheel, /'Spin The Wheel'/);
  assert.match(prizeWheel, /'Claim Reward'/);
  assert.doesNotMatch(triviaPage, /#7B2FFF/);
});

test('new Daily Challenges presentation copy contains no em dash characters', () => {
  for (const source of [trainingPage, trainingCss, goalsCss, challengesPage, challengesCss, challengesWidget, personalQuiz, personalQuizCss]) {
    assert.equal(source.includes('\u2014'), false);
  }
});

test('shared header VIP state is hydration safe on Daily Training pages', () => {
  assert.match(universalHeader, /const safeIsVip = isMounted \? isVip : false/);
  assert.match(universalHeader, /isVip=\{safeIsVip\}/);
  assert.match(headerSurface, /isVip = false/);
  assert.match(headerSurface, /\{isVip && \([\s\S]*?data-vip-active="true"/);
  assert.match(headerSurface, /data-membership=\{isVip \? 'vip' : 'standard'\}/);
});
