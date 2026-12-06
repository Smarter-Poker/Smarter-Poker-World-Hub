/**
 * Server HTML for /start (Reddit Landing Page) and /start/signup (Reddit Create
 * Account Page). The response is the document, so neither page loads the heavy
 * shared app shell. Other routes do not call this module.
 *
 * Every public-facing heading, badge, button, label, and image alt uses Title Case.
 */

import { START_QUIZ } from './quiz.mjs';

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
    <p class="kicker">${esc(hand.kicker)}</p>
    <h2 id="prompt-${esc(hand.id)}">${esc(hand.prompt)}</h2>
    <div class="choices" role="group" aria-labelledby="prompt-${esc(hand.id)}">${buttons}</div>
    <p class="feedback" role="status" aria-live="polite"></p>
    <p class="explain" hidden></p>
  </section>`;
}

function socialButtons() {
  return `<div class="social">
    <button type="button" class="hit google" data-provider="google">Sign Up With Google</button>
    <button type="button" class="hit facebook" data-provider="facebook">Sign Up With Facebook</button>
  </div>`;
}

function openBrowser({ inApp, android, intentUrl, pageUrl }) {
  if (!inApp) return '';
  if (android) {
    return `<div class="browser-help">
      <a class="hit secondary" id="open-browser" href="${esc(intentUrl)}">Open In Your Browser</a>
      <p>Opens This Page In Chrome With The Same Link, So Google And Facebook Can Use A Normal Browser.</p>
    </div>`;
  }
  return `<div class="browser-help">
    <p id="copy-steps">This In-App Browser Cannot Finish Google Or Facebook Sign-Up. Copy The Link, Open Safari, Paste It, And Go.</p>
    <label class="field" for="copy-link">Page Link</label>
    <input id="copy-link" type="text" readonly value="${esc(pageUrl)}" autocomplete="off">
    <button type="button" class="hit secondary" id="copy-link-btn">Copy Link</button>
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
      <p id="password-hint" class="hint">At Least 10 Characters. Strength Must Reach 40.</p>
      <label class="field" for="start-alias">Poker Alias</label>
      <input id="start-alias" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="3" maxlength="20" required aria-describedby="alias-status">
      <p id="alias-status" class="hint" role="status" aria-live="polite"></p>
    </div>
    <p id="form-error" class="error" role="alert" hidden></p>
    <button type="submit" class="hit primary" id="create-account">Create Your Free Account</button>
    <p class="legal">By Creating An Account You Confirm You're 18+ And Agree To The <a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a> And <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a></p>
    <p class="or">Or Continue With</p>
    ${social}
    ${browser}
    <p class="signin">Already Have An Account? <a href="/auth/login">Sign In</a></p>
  </form>`;
}

function profilePanel() {
  return `<form class="panel" id="profile-form" hidden>
    <h2>Finish Your Player Profile</h2>
    <p class="sub">Same Details As A Normal Account. Skip If You Want To Add Them Later.</p>
    <label class="field" for="start-first">First Name</label>
    <input id="start-first" name="given-name" type="text" autocomplete="given-name" required>
    <label class="field" for="start-last">Last Name</label>
    <input id="start-last" name="family-name" type="text" autocomplete="family-name" required>
    <label class="field" for="start-birth-month">Birth Month</label>
    <input id="start-birth-month" name="bmonth" type="text" inputmode="numeric" autocomplete="bday-month" required>
    <label class="field" for="start-birth-day">Birth Day</label>
    <input id="start-birth-day" name="bday" type="text" inputmode="numeric" autocomplete="bday-day" required>
    <label class="field" for="start-birth-year">Birth Year</label>
    <input id="start-birth-year" name="byear" type="text" inputmode="numeric" autocomplete="bday-year" required>
    <label class="field" for="start-city">City</label>
    <input id="start-city" name="address-level2" type="text" autocomplete="address-level2" required>
    <label class="field" for="start-state">State</label>
    <input id="start-state" name="address-level1" type="text" autocomplete="address-level1" maxlength="2">
    <label class="field" for="start-country-mode">Location</label>
    <select id="start-country-mode">
      <option value="us">United States</option>
      <option value="outside">Outside The United States</option>
    </select>
    <label class="field" for="start-country">Country</label>
    <input id="start-country" name="country-name" type="text" autocomplete="country-name">
    <p id="profile-error" class="error" role="alert" hidden></p>
    <button type="submit" class="hit primary" id="save-profile">Save Profile</button>
    <button type="button" class="hit secondary" id="skip-profile">Skip For Now</button>
  </form>`;
}

function bonusConfirmationPanel() {
  return `<div class="panel" id="bonus-panel" hidden>
    <p class="bonus-badge is-unlocked" id="bonus-status-badge">Reddit Welcome Bonus Activated</p>
    <h2 id="bonus-heading">Welcome To Smarter.Poker</h2>
    <p class="sub" id="bonus-summary">Your Account Is Active And Signed In Right Now. No Email Or Phone Verification Needed.</p>
    <ul class="reward-list" id="bonus-rewards">
      <li id="reward-vip">30 Days Free VIP Active</li>
      <li id="reward-diamonds">500 Diamonds Added To Your Balance</li>
      <li id="reward-chips">25 Chips Added In Kings Club</li>
    </ul>
    <a class="hit primary" id="enter-hub" href="/hub/training">Start Training Now</a>
    <a class="hit secondary" id="enter-arena" href="/hub/club-arena/?join=25450">Open Poker Arena</a>
  </div>`;
}

const CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #071018; color: #f2f7ff; }
body { font-family: "Segoe UI", system-ui, sans-serif; font-size: 16px; line-height: 1.38; }
main { width: min(440px, 100%); margin: 0 auto; padding: 12px 16px 28px; }
.brand { margin: 0 0 6px; font-size: 13px; font-weight: 700; letter-spacing: 0.04em; color: #d5e4f2; }
.bonus-badge {
  margin: 0 0 8px; padding: 7px 10px; border-radius: 10px; font-size: 13px; font-weight: 700;
  color: #dff7e6; background: #0f2c1f; border: 1px solid #2e8b57;
}
.bonus-badge.is-unlocked { background: #103824; border-color: #4dc660; color: #e9ffef; }
h1 { margin: 0 0 6px; font-size: 28px; line-height: 1.12; font-weight: 760; color: #f2f7ff; }
body.page-signup h1 { font-size: 24px; margin: 0 0 6px; }
h2 { margin: 0 0 8px; font-size: 20px; line-height: 1.24; color: #f2f7ff; }
.sub, .kicker, .hint, .signin, .legal, .browser-help p, .or { color: #d5e4f2; }
.sub { margin: 0 0 10px; font-size: 15px; }
.kicker { margin: 0 0 4px; font-size: 13px; font-weight: 700; color: #9fd9ff; }
a { color: #9fd9ff; }
.hit, button, input, .choice {
  min-height: 44px; font: inherit; color: #f2f7ff;
}
.hit, .choice {
  display: flex; align-items: center; width: 100%; margin: 0 0 8px; padding: 10px 14px;
  border-radius: 10px; border: 1px solid #3d5f82; background: #102033; text-align: left;
  text-decoration: none; cursor: pointer; font-size: 15px;
}
.hit.primary {
  justify-content: center; text-align: center; font-weight: 750; font-size: 16px;
  border-color: #1d6fd4; background: linear-gradient(180deg, #1d6fd4, #0c4ea8); color: #f2f7ff;
}
.hit.secondary { justify-content: center; text-align: center; background: transparent; color: #f2f7ff; }
.hit.google { justify-content: center; background: #f2f7ff; color: #102033; border-color: #f2f7ff; font-weight: 650; }
.hit.facebook { justify-content: center; background: #16324f; color: #f2f7ff; font-weight: 650; }
.choice.is-right { border-color: #4dc660; background: #0f2c1f; }
.choice.is-wrong { border-color: #ff8a93; background: #2c1318; }
.hero { display: block; width: 100%; height: auto; margin: 8px 0 10px; border-radius: 12px; border: 1px solid #24506f; background: #102033; }
.panel { margin-top: 8px; padding: 12px 14px; border-radius: 14px; border: 1px solid #24506f; background: #0c1826; }
body.page-signup .panel { margin-top: 6px; padding: 10px 12px; }
.field { display: block; margin: 6px 0 3px; font-size: 14px; font-weight: 650; color: #f2f7ff; }
.email-fields .field:first-child { margin-top: 0; }
input {
  width: 100%; margin: 0 0 2px; padding: 9px 12px; border-radius: 10px;
  border: 1px solid #3d5f82; background: #071018;
}
.hint, .error, .explain, .feedback { margin: 3px 0 6px; font-size: 13px; }
.hint:empty { display: none; }
.error { color: #ffb4bc; font-size: 14px; font-weight: 600; }
.explain { color: #f2f7ff; font-size: 14px; }
.feedback { font-size: 14px; font-weight: 700; color: #9fd9ff; }
.legal { margin: 4px 0 10px; font-size: 13px; line-height: 1.35; text-align: center; }
.or { margin: 10px 0 8px; font-size: 13px; text-align: center; }
.signin { margin: 10px 0 0; font-size: 14px; text-align: center; }
.cta-block { margin-top: 10px; }
.reward-list { margin: 8px 0 14px; padding: 0; list-style: none; }
.reward-list li {
  margin: 0 0 6px; padding: 9px 12px; border-radius: 10px; font-size: 15px; font-weight: 650;
  background: #102033; border: 1px solid #2e8b57; color: #e9ffef;
}
.browser-help { margin-top: 10px; padding-top: 10px; border-top: 1px solid #24506f; }
.browser-help p { margin: 4px 0 8px; font-size: 13px; }
:focus-visible { outline: 2px solid #9fd9ff; outline-offset: 2px; }
[hidden] { display: none !important; }
@media (max-width: 389px) { h1 { font-size: 24px; } }
`;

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

function shellHtml({ title, description, bodyClass, mainHtml, config, preloadHero }) {
  const preload = preloadHero
    ? '<link rel="preload" as="image" href="/images/reddit-start/bubble-quiz.webp">'
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#071018">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23071018'/%3E%3C/svg%3E">
${preload}
<style>${CSS}</style>
</head>
<body class="${esc(bodyClass)}">
<main id="top">${mainHtml}</main>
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
  <p class="brand">Smarter.Poker</p>
  <p class="bonus-badge">${esc(BONUS_HEADLINE)}</p>
  <h1>Study Bubble Decisions</h1>
  <p class="sub">Take The Free Quiz. Live Poker Arena With Chips. Five Daily Freerolls, Every Four Hours From 8:30 AM CT, Each With 3,000 Starting Chips. No Buy-In Necessary.</p>
  <img class="hero" src="/images/reddit-start/bubble-quiz.webp" width="640" height="334" alt="Academy Check Quiz: You Are Short On Chips Near The Bubble. What Matters Most In This Spot?" fetchpriority="high" decoding="async">
  <div class="panel" id="quiz">
    ${hands}
    <div id="after-quiz" hidden>
      <button type="button" class="hit secondary" id="next-hand">Try Another Hand</button>
      <a class="hit primary" id="save-result" href="${esc(signupHref)}">Save Your Result &amp; Create Your Free Account</a>
    </div>
  </div>
  <div class="cta-block">
    <a class="hit primary" id="start-cta" href="${esc(signupHref)}">Create Your Free Account</a>
    <p class="signin">Already Have An Account? <a href="/auth/login">Sign In</a></p>
  </div>`;

  return shellHtml({
    title: 'Study Bubble Decisions | Smarter.Poker',
    description: 'Study Bubble Decisions, Then Take The Free Quiz. Live Poker Arena With Chips. No Buy-In Necessary.',
    bodyClass: `${opts.inApp ? 'in-app' : 'browser'} page-landing`,
    mainHtml,
    config: baseConfig({ ...opts, signupHref }, 'landing'),
    preloadHero: true,
  });
}

/**
 * Reddit Create Account Page (/start/signup): Email, Password, Poker Alias
 * only, Create Account visible without scrolling on iPhone 390x844, email
 * first with Google and Facebook below, plus bonus confirmation view.
 */
export function renderStartSignupDocument(opts) {
  const mainHtml = `
  <p class="brand">Smarter.Poker</p>
  <p class="bonus-badge">${esc(BONUS_HEADLINE)}</p>
  <h1>Create Your Free Account</h1>
  <div class="panel" id="account-panel">
    ${signupForm(opts)}
  </div>
  ${profilePanel()}
  ${bonusConfirmationPanel()}`;

  return shellHtml({
    title: 'Create Your Free Account | Smarter.Poker',
    description: 'Create Your Free Smarter.Poker Account And Unlock Your Reddit Welcome Bonus: 30 Days VIP, 500 Diamonds And 25 Chips.',
    bodyClass: `${opts.inApp ? 'in-app' : 'browser'} page-signup`,
    mainHtml,
    config: baseConfig(opts, 'signup'),
    preloadHero: false,
  });
}

/** Backwards-compatible alias for tests or callers importing renderStartDocument. */
export function renderStartDocument(opts) {
  return renderStartLandingDocument(opts);
}
