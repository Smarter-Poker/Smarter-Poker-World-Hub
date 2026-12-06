/**
 * Server HTML for /start. The response is the document, so the page does not
 * load the shared app shell. Other routes do not call this.
 */

import { NON_US_COUNTRIES } from '../countries.js';
import { START_QUIZ } from './quiz.mjs';
import { START_US_COUNTRY } from './account.mjs';

const US_STATES = Object.freeze([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA',
  'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT',
  'VA', 'WA', 'WV', 'WI', 'WY',
]);

const MONTHS = Object.freeze([
  ['01', 'January'], ['02', 'February'], ['03', 'March'], ['04', 'April'],
  ['05', 'May'], ['06', 'June'], ['07', 'July'], ['08', 'August'],
  ['09', 'September'], ['10', 'October'], ['11', 'November'], ['12', 'December'],
]);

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

function option(value, label) {
  return `<option value="${esc(value)}">${esc(label)}</option>`;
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
    <button type="button" class="hit google" data-provider="google">Sign up with Google</button>
    <button type="button" class="hit facebook" data-provider="facebook">Sign up with Facebook</button>
  </div>`;
}

function openBrowser({ inApp, android, intentUrl, pageUrl }) {
  if (!inApp) return '';
  if (android) {
    return `<div class="browser-help">
      <a class="hit secondary" id="open-browser" href="${esc(intentUrl)}">Open in your browser</a>
      <p>Opens this page in Chrome with the same link, so Google and Facebook can use a normal browser.</p>
    </div>`;
  }
  return `<div class="browser-help">
    <p id="copy-steps">This in-app browser cannot finish Google or Facebook sign-up. Copy the link, open Safari, paste it, and go.</p>
    <label class="field" for="copy-link">Page link</label>
    <input id="copy-link" type="text" readonly value="${esc(pageUrl)}" autocomplete="off">
    <button type="button" class="hit secondary" id="copy-link-btn">Copy link</button>
    <p id="copy-status" role="status" aria-live="polite"></p>
  </div>`;
}

function emailFields() {
  return `<div class="email-fields">
    <label class="field" for="start-email">Email</label>
    <input id="start-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    <label class="field" for="start-password">Password</label>
    <input id="start-password" name="password" type="password" autocomplete="new-password" minlength="10" required aria-describedby="password-hint">
    <p id="password-hint" class="hint">At least 10 characters. Not a common password. Strength must reach 40.</p>
    <label class="field" for="start-alias">Poker alias</label>
    <input id="start-alias" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="3" maxlength="20" required aria-describedby="alias-status">
    <p id="alias-status" class="hint" role="status" aria-live="polite"></p>
    <label class="check" for="start-age">
      <input id="start-age" name="age" type="checkbox" required>
      <span>I confirm that I am 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms of Service</a> and <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</span>
    </label>
  </div>`;
}

function accountForm(opts) {
  const email = emailFields();
  const social = socialButtons();
  const browser = openBrowser(opts);
  const create = `<p id="form-error" class="error" role="alert" hidden></p>
    <button type="submit" class="hit primary" id="create-account">Create account</button>`;
  const body = opts.inApp
    ? `${email}${create}${social}${browser}`
    : `${social}<p class="or">Or use email</p>${email}${create}`;
  return `<form id="account-form" novalidate>${body}
    <p class="signin">Already have an account? <a href="/auth/login">Sign in</a></p>
  </form>`;
}

function profileForm(now = new Date()) {
  const yearNow = now.getFullYear();
  const years = [];
  for (let y = yearNow - 18; y >= yearNow - 100; y -= 1) years.push(option(String(y), String(y)));
  const days = [];
  for (let d = 1; d <= 31; d += 1) days.push(option(String(d).padStart(2, '0'), String(d)));
  const months = MONTHS.map(([value, label]) => option(value, label)).join('');
  const states = US_STATES.map((code) => option(code, code)).join('');
  const countries = NON_US_COUNTRIES.map((name) => option(name, name)).join('');
  return `<form id="profile-form" hidden novalidate>
    <h2>Finish your player profile</h2>
    <p class="sub">Same details as a normal account. You can skip and add them later.</p>
    <label class="field" for="start-first">First name</label>
    <input id="start-first" name="given-name" type="text" autocomplete="given-name" required>
    <label class="field" for="start-last">Last name</label>
    <input id="start-last" name="family-name" type="text" autocomplete="family-name" required>
    <fieldset>
      <legend>Birthday</legend>
      <label class="field" for="start-month">Month</label>
      <select id="start-month" name="bday-month" autocomplete="bday-month" required><option value="">Month</option>${months}</select>
      <label class="field" for="start-day">Day</label>
      <select id="start-day" name="bday-day" autocomplete="bday-day" required><option value="">Day</option>${days.join('')}</select>
      <label class="field" for="start-year">Year</label>
      <select id="start-year" name="bday-year" autocomplete="bday-year" required><option value="">Year</option>${years.join('')}</select>
    </fieldset>
    <div class="toggle" role="group" aria-label="Where you play from">
      <button type="button" class="hit toggle-btn is-on" id="loc-us" aria-pressed="true">United States</button>
      <button type="button" class="hit toggle-btn" id="loc-out" aria-pressed="false">Outside the US</button>
    </div>
    <label class="field" for="start-city">City</label>
    <input id="start-city" name="city" type="text" autocomplete="address-level2" required>
    <div id="state-wrap">
      <label class="field" for="start-state">State</label>
      <select id="start-state" name="state" autocomplete="address-level1" required><option value="">State</option>${states}</select>
    </div>
    <div id="country-wrap" hidden>
      <label class="field" for="start-country">Country</label>
      <select id="start-country" name="country" autocomplete="country-name"><option value="">Country</option>${countries}</select>
    </div>
    <p id="profile-error" class="error" role="alert" hidden></p>
    <button type="submit" class="hit primary" id="save-profile">Save and continue</button>
    <button type="button" class="hit secondary" id="skip-profile">Skip for now</button>
  </form>`;
}

const CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #071018; color: #f2f7ff; }
body { font-family: "Segoe UI", system-ui, sans-serif; font-size: 18px; line-height: 1.4; }
main { width: min(440px, 100%); margin: 0 auto; padding: 16px 16px 32px; }
.brand { margin: 0 0 8px; font-size: 14px; letter-spacing: 0.04em; color: #d5e4f2; }
h1 { margin: 0 0 8px; font-size: 34px; line-height: 1.1; font-weight: 760; color: #f2f7ff; }
h2 { margin: 0 0 10px; font-size: 22px; line-height: 1.25; color: #f2f7ff; }
.sub, .kicker, .hint, .signin, .browser-help p, .or, legend { color: #d5e4f2; }
.sub { margin: 0 0 14px; font-size: 18px; }
.kicker { margin: 0 0 6px; font-size: 14px; font-weight: 700; color: #9fd9ff; }
a { color: #9fd9ff; }
.hit, button, input, select, .choice {
  min-height: 44px; font: inherit; color: #f2f7ff;
}
.hit, .choice {
  display: flex; align-items: center; width: 100%; margin: 0 0 8px; padding: 10px 14px;
  border-radius: 10px; border: 1px solid #3d5f82; background: #102033; text-align: left;
  text-decoration: none; cursor: pointer;
}
.hit.primary, #take-quiz {
  justify-content: center; text-align: center; font-weight: 750;
  border-color: #1d6fd4; background: linear-gradient(180deg, #1d6fd4, #0c4ea8);
}
.hit.secondary { justify-content: center; background: transparent; }
.hit.google { justify-content: center; background: #f2f7ff; color: #102033; border-color: #f2f7ff; }
.hit.facebook { justify-content: center; background: #16324f; }
.choice.is-right { border-color: #4dc660; }
.choice.is-wrong { border-color: #ff8a93; }
.hero { display: block; width: 100%; height: auto; margin: 12px 0; border-radius: 12px; border: 1px solid #24506f; background: #102033; }
.panel { margin-top: 8px; padding: 14px; border-radius: 14px; border: 1px solid #24506f; background: #0c1826; }
.field { display: block; margin: 8px 0 4px; font-size: 16px; font-weight: 650; color: #f2f7ff; }
input, select {
  width: 100%; margin: 0 0 4px; padding: 10px 12px; border-radius: 10px;
  border: 1px solid #3d5f82; background: #071018;
}
.check { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; margin: 8px 0 12px; font-size: 16px; }
.check input { width: 22px; height: 22px; min-height: 22px; margin-top: 2px; }
.hint, .error, .explain, .feedback { margin: 4px 0 8px; font-size: 16px; }
.error { color: #ffb4bc; }
.explain { color: #f2f7ff; }
.toggle { display: flex; gap: 8px; }
.toggle-btn { flex: 1; justify-content: center; }
.toggle-btn.is-on { border-color: #1d6fd4; background: #12345c; }
fieldset { margin: 8px 0; padding: 0; border: 0; }
.signin { font-size: 15px; }
:focus-visible { outline: 2px solid #9fd9ff; outline-offset: 2px; }
[hidden] { display: none !important; }
@media (max-width: 389px) { h1 { font-size: 30px; } }
`;

/**
 * @param {object} opts
 * @param {boolean} opts.inApp
 * @param {boolean} opts.android
 * @param {string} opts.intentUrl
 * @param {string} opts.pageUrl
 * @param {string} opts.supabaseUrl
 * @param {string} opts.supabaseKey
 * @param {string} opts.redditPixelId
 * @param {string} opts.metaPixelId
 * @param {Date} [opts.now]
 */
export function renderStartDocument(opts) {
  const config = {
    supabaseUrl: opts.supabaseUrl,
    supabaseKey: opts.supabaseKey,
    redditPixelId: opts.redditPixelId || '',
    metaPixelId: opts.metaPixelId || '',
    usCountry: START_US_COUNTRY,
    hands: START_QUIZ.map((hand) => ({
      id: hand.id,
      answerIndex: hand.answerIndex,
      explanation: hand.explanation,
    })),
  };
  const hands = START_QUIZ.map((hand, index) => quizCard(hand, index)).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#071018">
<title>Study bubble decisions | Smarter.Poker</title>
<meta name="description" content="Study bubble decisions, then take the quiz. Live Poker Arena with chips. No buy-in necessary.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23071018'/%3E%3C/svg%3E">
<link rel="preload" as="image" href="/images/reddit-start/bubble-quiz.webp">
<style>${CSS}</style>
</head>
<body class="${opts.inApp ? 'in-app' : 'browser'}">
<main id="top">
  <p class="brand">Smarter.Poker</p>
  <h1>Study bubble decisions</h1>
  <p class="sub">Take the quiz. Live Poker Arena with chips. Five daily freerolls, every four hours from 8:30 AM CT, each with 3,000 starting chips. No buy-in necessary.</p>
  <a class="hit primary" id="take-quiz" href="#quiz">Take the free quiz</a>
  <img class="hero" src="/images/reddit-start/bubble-quiz.webp" width="640" height="334" alt="Academy Check quiz: you are short on chips near the bubble. What matters most in this spot?" fetchpriority="high" decoding="async">
  <div class="panel" id="quiz">
    ${hands}
    <div id="after-quiz" hidden>
      <button type="button" class="hit secondary" id="next-hand">Try another hand</button>
      <button type="button" class="hit primary" id="save-result">Save your result and keep training. Create your free account.</button>
    </div>
  </div>
  <div class="panel" id="account-panel" hidden>
    <h2>Create your free account</h2>
    ${accountForm(opts)}
  </div>
  <div class="panel" id="profile-panel" hidden>
    ${profileForm(opts.now)}
  </div>
</main>
<script type="application/json" id="start-config">${jsonForScript(config)}</script>
<script type="module" src="/start/boot.mjs"></script>
</body>
</html>`;
}
