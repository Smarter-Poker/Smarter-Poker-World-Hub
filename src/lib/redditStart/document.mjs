/**
 * Server HTML for /start (Reddit Landing Page) and /start/signup (Reddit Create
 * Account Page). The response is the document, so neither page loads the heavy
 * shared app shell. Other routes do not call this module.
 *
 * Every public-facing heading, badge, button, label, and image alt uses Title Case.
 */

import { START_QUIZ } from './quiz.mjs';
import { REDDIT_START_CSS } from './style.mjs';

export const BONUS_HEADLINE = 'Reddit Welcome Bonus: 30 Days VIP, 500 Diamonds And 25 Chips';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function quizCard(hand, index) {
  const buttons = hand.options.map((text, i) => (
    `<button type="button" class="choice" data-choice="${i}" aria-pressed="false">${esc(text)}</button>`
  )).join('');
  const hidden = index === 0 ? '' : ' hidden';
  return `<section class="quiz-hand" data-hand="${esc(hand.id)}" data-answer="${hand.answerIndex}"${hidden}>
    <p class="kicker">Poker Academy <span></span> Hand ${index + 1} Of ${START_QUIZ.length}</p>
    <h2 id="prompt-${esc(hand.id)}">${esc(hand.prompt)}</h2>
    <div class="choices" role="group" aria-labelledby="prompt-${esc(hand.id)}">${buttons}</div>
    <p class="feedback" role="status" aria-live="polite"></p>
    <p class="explain" hidden></p>
  </section>`;
}

function socialButtons() {
  return `<div class="social">
    <button type="button" class="hit google" data-provider="google"><img src="/images/bridge/google-g.svg" width="20" height="20" alt="">Sign Up With Google</button>
    <button type="button" class="hit facebook" data-provider="facebook"><img src="/images/bridge/facebook-f.svg" width="20" height="20" alt="">Sign Up With Facebook</button>
  </div>`;
}

function openBrowser({ inApp, android, intentUrl, pageUrl }) {
  if (!inApp) return '';
  if (android) {
    return `<div class="browser-help">
      <a class="hit secondary" id="open-browser" href="${esc(intentUrl)}">Open In Your Browser</a>
      <p>Use Chrome To Continue With Google Or Facebook.</p>
    </div>`;
  }
  return `<div class="browser-help">
    <p id="copy-steps">For Google Or Facebook, Copy This Link And Open It In Safari.</p>
    <button type="button" class="hit secondary" id="copy-link-btn" aria-controls="manual-copy" aria-expanded="false">Copy Link</button>
    <div id="manual-copy" hidden>
      <label class="field" for="copy-link">Page Link</label>
      <input id="copy-link" type="text" readonly value="${esc(pageUrl)}" autocomplete="off" aria-describedby="copy-status">
    </div>
    <p id="copy-status" role="status" aria-live="polite"></p>
  </div>`;
}

function signupForm(opts) {
  const social = socialButtons();
  const browser = openBrowser(opts);
  return `<form id="account-form" novalidate>
    <div class="email-fields">
      <label class="field" for="start-email">Email</label>
      <input id="start-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" required>
      <label class="field" for="start-password">Password</label>
      <input id="start-password" name="password" type="password" autocomplete="new-password" minlength="10" required aria-describedby="password-hint">
      <p id="password-hint" class="hint">Use A Unique Password With At Least 10 Characters.</p>
      <label class="field" for="start-alias">Poker Alias</label>
      <input id="start-alias" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="3" maxlength="20" required aria-describedby="alias-status">
      <p id="alias-status" class="hint" role="status" aria-live="polite"></p>
    </div>
    <p id="form-error" class="error" role="alert" hidden></p>
    <button type="submit" class="hit primary" id="create-account">Create Your Free Account</button>
    <p class="legal">By Creating An Account You Confirm You're 18+ And Agree To The <a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a> And <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a></p>
  </form>
    <p class="or"><span>Or Continue With</span></p>
    ${social}
    ${browser}
    <p class="signin">Already Have An Account? <a href="/auth/login">Sign In</a></p>`;
}

function bonusConfirmationPanel() {
  return `<section class="frame" id="bonus-panel" aria-labelledby="bonus-heading" hidden>
    <h2 id="bonus-heading">Welcome To Smarter.Poker</h2>
    <p class="summary" id="bonus-summary">Your Account Is Active.</p>
    <ul class="reward-list" id="bonus-rewards">
      <li class="reward-vip"><span class="prize-icon" aria-hidden="true"></span><strong id="reward-vip">30</strong><span>Days VIP</span></li>
      <li class="reward-diamonds"><span class="prize-icon" aria-hidden="true"></span><strong id="reward-diamonds">500</strong><span>Diamonds</span></li>
      <li class="reward-chips"><span class="prize-icon" aria-hidden="true"></span><strong id="reward-chips">25</strong><span>Kings Club Chips</span></li>
    </ul>
    <a class="hit primary" id="enter-hub" href="/hub/training">Start Training Now</a>
    <a class="hit secondary" id="enter-arena" href="/hub/club-arena/?join=25450">Open Poker Arena</a>
  </section>`;
}

function baseConfig(opts, pageKind) {
  return {
    page: pageKind,
    supabaseUrl: opts.supabaseUrl,
    supabaseKey: opts.supabaseKey,
    redditPixelId: opts.redditPixelId || '',
    metaPixelId: opts.metaPixelId || '',
    signupHref: opts.signupHref || '/start/signup',
    hands: START_QUIZ.map((hand) => ({
      id: hand.id,
      answerIndex: hand.answerIndex,
      explanation: hand.explanation,
    })),
  };
}

function masthead() {
  return `<header class="masthead"><div class="mast-inner"><img src="/images/bridge/smarter-poker-wordmark.webp" width="660" height="94" alt="Smarter.Poker"><a class="sign-in" href="/auth/login">Sign In</a></div></header>`;
}

function stage(heading) {
  return `<div class="portrait">
    <picture>
      <source media="(min-width: 880px) and (min-height: 541px)" srcset="/images/bridge/glass-bridge-scene-620.webp 620w, /images/bridge/glass-bridge-scene-992.webp 992w" sizes="(min-width: 1360px) 650px, 50vw">
      <img class="bridge-art" src="/images/bridge/glass-bridge-scene-620.webp" width="620" height="570" alt="" fetchpriority="high" decoding="async">
    </picture>
    <div class="portrait-title"><h1>${esc(heading)}</h1></div>
  </div>`;
}

function offer() {
  return `<div class="offer" aria-label="${esc(BONUS_HEADLINE)}">
    <p>Reddit Welcome Bonus</p><div class="offer-values"><span><b>30</b> Days VIP</span><span><b>500</b> Diamonds</span><span><b>25</b> Chips</span></div>
  </div>`;
}

function shellHtml({ title, description, bodyClass, mainHtml, config }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#071018">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23071018'/%3E%3C/svg%3E">
<link rel="preload" as="image" href="/images/bridge/glass-bridge-scene-620.webp" media="(max-width: 879px), (max-height: 540px)">
<style>${REDDIT_START_CSS}</style>
</head>
<body class="${esc(bodyClass)}">
${masthead()}
<main id="top" class="layout">${mainHtml}</main>
<script type="application/json" id="start-config">${jsonForScript(config)}</script>
<script type="module" src="/start/boot.mjs"></script>
</body>
</html>`;
}

/**
 * Reddit Landing Page (/start): Ad spot quiz hand first, then the CTA to
 * /start/signup.
 */
export function renderStartLandingDocument(opts) {
  const signupHref = opts.signupHref || '/start/signup';
  const hands = START_QUIZ.map((hand, index) => quizCard(hand, index)).join('');
  const mainHtml = `
  <div class="portrait-column">${stage('Study Bubble Decisions')}${offer()}</div>
  <div class="actions-column">
    <div class="frame quiz" id="quiz">
      ${hands}
      <div id="after-quiz" hidden>
        <a class="hit primary" id="save-result" href="${esc(signupHref)}">Save Result &amp; Create Account</a>
        <button type="button" class="hit secondary" id="next-hand">Try Another Hand</button>
      </div>
    </div>
    <div class="cta-block" id="initial-cta">
      <a class="hit primary" id="start-cta" href="${esc(signupHref)}">Create Your Free Account</a>
    </div>
    <p class="tourney-note"><b>Five Daily Freerolls</b><br>Every Four Hours From 8:30 AM CT. Start With 3,000 Chips. No Buy-In Necessary.</p>
  </div>`;

  return shellHtml({
    title: 'Study Bubble Decisions | Smarter.Poker',
    description: 'Study Bubble Decisions, Then Take The Free Quiz. Live Poker Arena With Chips. No Buy-In Necessary.',
    bodyClass: `${opts.inApp ? 'in-app' : 'browser'} page-landing`,
    mainHtml,
    config: baseConfig({ ...opts, signupHref }, 'landing'),
  });
}

/**
 * Reddit Create Account Page (/start/signup): Email, Password, Poker Alias
 * only, Create Account visible without scrolling on iPhone 390x844, email
 * first with Google and Facebook below, plus bonus confirmation view.
 */
export function renderStartSignupDocument(opts) {
  const mainHtml = `
  <div class="portrait-column">${stage('Create Your Free Account')}${offer()}</div>
  <div class="actions-column">
    <section class="frame" id="account-panel">
      ${signupForm(opts)}
    </section>
    ${bonusConfirmationPanel()}
  </div>`;

  return shellHtml({
    title: 'Create Your Free Account | Smarter.Poker',
    description: 'Create Your Free Smarter.Poker Account And Unlock Your Reddit Welcome Bonus: 30 Days VIP, 500 Diamonds And 25 Chips.',
    bodyClass: `${opts.inApp ? 'in-app' : 'browser'} page-signup`,
    mainHtml,
    config: baseConfig(opts, 'signup'),
  });
}

/** Backwards-compatible alias for tests or callers importing renderStartDocument. */
export function renderStartDocument(opts) {
  return renderStartLandingDocument(opts);
}
