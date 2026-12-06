/**
 * Browser behavior for /start only. Imports under ./lib are copies of the
 * site modules so this page does not load the shared app shell.
 */

import {
  recordFirstTouch,
  firstTouchMetadata,
  beginOAuthAttribution,
  withAttributionNonce,
} from './lib/firstTouch.mjs';
import { validatePassword, validatePasswordLocal } from './lib/passwordStrength.js';
import { defaultSignupNext } from './lib/signupExperience.mjs';
import { redditWelcomeMetadata } from './lib/redditWelcome.mjs';
import { isExistingSignup, isAbortedAuthRequest } from './lib/signupOutcome.mjs';
import { uaFamily } from './lib/inAppBrowser.mjs';
import {
  birthdateError,
  cleanAlias,
  emailSignupMetadata,
  followupMetadata,
  isQaEmail,
  oauthAuthorizeUrl,
  profilePatchFromMetadata,
} from './lib/account.mjs';

const SESSION_KEY = 'sp_start_session_v1';
const AUTH_STORAGE_KEY = 'smarter-poker-auth';
const CONVERSION_PREFIX = 'sp_signup_conversion_';

function cfg() {
  const node = document.getElementById('start-config');
  return node ? JSON.parse(node.textContent || '{}') : {};
}

function privacyBlocked() {
  const nav = navigator || {};
  return String(nav.doNotTrack) === '1'
    || String(window.doNotTrack) === '1'
    || nav.globalPrivacyControl === true;
}

function sessionKey() {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing && /^[a-f0-9]{16,32}$/.test(existing)) return existing;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(SESSION_KEY, key);
    return key;
  } catch (_) {
    return '0000000000000000';
  }
}

function cleanTag(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().slice(0, 64);
  return /^[a-z0-9][a-z0-9._-]*$/.test(v) ? v : null;
}

function logEvent(config, event) {
  if (!config.supabaseUrl || !config.supabaseKey) return;
  const params = new URLSearchParams(location.search);
  const row = {
    session_key: sessionKey(),
    event,
    utm_source: cleanTag(params.get('utm_source')),
    utm_medium: cleanTag(params.get('utm_medium')),
    utm_campaign: cleanTag(params.get('utm_campaign')),
    utm_content: cleanTag(params.get('utm_content')),
    has_rdt_cid: Boolean(params.get('rdt_cid') && /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(params.get('rdt_cid').trim())),
    ua_family: uaFamily(navigator.userAgent),
    in_app: document.body.classList.contains('in-app'),
  };
  fetch(`${config.supabaseUrl.replace(/\/+$/, '')}/rest/v1/reddit_start_events`, {
    method: 'POST',
    headers: {
      apikey: config.supabaseKey,
      Authorization: `Bearer ${config.supabaseKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
    keepalive: true,
  }).catch(() => {});
}

function bootReddit(config) {
  if (!config.redditPixelId || privacyBlocked() || window.rdt) return;
  const rdt = function rdtStub() {
    rdt.sendEvent ? rdt.sendEvent.apply(rdt, arguments) : rdt.callQueue.push(arguments);
  };
  rdt.callQueue = [];
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.redditstatic.com/ads/pixel.js';
  document.head.appendChild(script);
  window.rdt = rdt;
  window.rdt('init', config.redditPixelId, { optOut: false, useDecimalCurrencyValues: true });
}

function trackReddit(config, eventName, metadata) {
  if (!config.redditPixelId || privacyBlocked()) return;
  bootReddit(config);
  if (typeof window.rdt !== 'function') return;
  if (metadata) window.rdt('track', eventName, metadata);
  else window.rdt('track', eventName);
}

function bootMeta(config) {
  if (!config.metaPixelId || privacyBlocked() || window.fbq) return;
  const fbq = function fbqStub() {
    fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
  };
  fbq.queue = [];
  fbq.loaded = true;
  fbq.version = '2.0';
  window.fbq = fbq;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);
  window.fbq('init', config.metaPixelId);
}

function newEventId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `sp-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

async function reportSignup(config, { userId, email }) {
  if (!userId) return null;
  try {
    const key = CONVERSION_PREFIX + userId;
    if (sessionStorage.getItem(key)) return null;
    sessionStorage.setItem(key, '1');
  } catch (_) { /* still report */ }
  const eventId = newEventId();
  const touch = firstTouchMetadata();
  const clickId = touch && touch.acquisition_rdt_cid ? touch.acquisition_rdt_cid : undefined;
  trackReddit(config, 'SignUp', { conversionId: eventId });
  const redditBody = {
    conversionId: eventId,
    email,
    clickId,
    eventSourceUrl: location.href,
  };
  const redditPromise = fetch('/api/reddit/sign-up', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(redditBody),
    keepalive: true,
  }).catch(() => null);
  if (!isQaEmail(email)) {
    bootMeta(config);
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'CompleteRegistration', {}, { eventID: eventId });
    }
    fetch('/api/meta/complete-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, email, eventSourceUrl: location.href }),
      keepalive: true,
    }).catch(() => {});
  }
  return redditPromise;
}

function authHeaders(config, token) {
  return {
    apikey: config.supabaseKey,
    Authorization: `Bearer ${token || config.supabaseKey}`,
    'Content-Type': 'application/json',
  };
}

function saveSession(session) {
  if (!session || !session.access_token || !session.refresh_token) return null;
  const stored = { ...session };
  if (!stored.expires_at && stored.expires_in) {
    stored.expires_at = Math.floor(Date.now() / 1000) + Number(stored.expires_in);
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));
  return stored;
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || 'null');
  } catch (_) {
    return null;
  }
}

async function authFetch(config, path, options, token) {
  const url = `${config.supabaseUrl.replace(/\/+$/, '')}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: { ...authHeaders(config, token), ...(options.headers || {}) },
  });
  const json = await response.json().catch(() => ({}));
  return { response, json };
}

function asAuthError(json) {
  return {
    code: json.error_code || json.error || json.code,
    message: json.msg || json.message || json.error_description || json.error || '',
  };
}

async function signUpOnce(config, email, password, data) {
  const redirect = `${location.origin}/auth/callback`;
  return authFetch(config, `/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`, {
    method: 'POST',
    body: JSON.stringify({ email, password, data }),
  });
}

function signupAlreadyExists(json, ok) {
  const error = ok ? null : asAuthError(json);
  const wrapped = json && json.access_token
    ? { user: json.user, session: json }
    : { user: (json && json.user) || (json && json.id ? json : null), session: null };
  return isExistingSignup(wrapped, error);
}

async function signUpWithRetry(config, email, password, data) {
  try {
    const first = await signUpOnce(config, email, password, data);
    if (first.response.ok || !isAbortedAuthRequest(asAuthError(first.json))) return first;
  } catch (err) {
    if (!isAbortedAuthRequest(err)) throw err;
  }
  return signUpOnce(config, email, password, data);
}

async function signInPassword(config, email, password) {
  return authFetch(config, '/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

function continueNext() {
  const next = defaultSignupNext({ firstTouch: firstTouchMetadata() });
  location.replace(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || '/hub/training')}`);
}

function show(id) {
  const node = document.getElementById(id);
  if (node) node.hidden = false;
}

function hide(id) {
  const node = document.getElementById(id);
  if (node) node.hidden = true;
}

function setError(id, message) {
  const node = document.getElementById(id);
  if (!node) return;
  node.textContent = message || '';
  node.hidden = !message;
}

function boot() {
  const config = cfg();
  recordFirstTouch();
  logEvent(config, 'landing_view');
  trackReddit(config, 'PageVisit');

  const hands = Array.from(document.querySelectorAll('.quiz-hand'));
  let handIndex = 0;
  let answered = false;
  let viewContentSent = false;
  let signupStarted = false;
  let account = null;

  function showHand(index) {
    hands.forEach((hand, i) => { hand.hidden = i !== index; });
    hide('after-quiz');
    handIndex = index;
    answered = false;
  }

  function onChoice(hand, button) {
    if (answered) return;
    answered = true;
    const picked = Number(button.getAttribute('data-choice'));
    const answer = Number(hand.getAttribute('data-answer'));
    const meta = (config.hands || []).find((item) => item.id === hand.getAttribute('data-hand'));
    hand.querySelectorAll('.choice').forEach((choice) => {
      const value = Number(choice.getAttribute('data-choice'));
      choice.setAttribute('aria-pressed', value === picked ? 'true' : 'false');
      choice.classList.toggle('is-right', value === answer);
      choice.classList.toggle('is-wrong', value === picked && value !== answer);
    });
    const feedback = hand.querySelector('.feedback');
    const explain = hand.querySelector('.explain');
    if (feedback) feedback.textContent = picked === answer ? 'That is the one.' : 'Not this one. Here is the idea.';
    if (explain && meta) {
      explain.hidden = false;
      explain.textContent = meta.explanation;
    }
    const more = document.getElementById('next-hand');
    if (more) more.hidden = handIndex >= hands.length - 1;
    show('after-quiz');
    if (!viewContentSent) {
      viewContentSent = true;
      trackReddit(config, 'ViewContent', {
        products: [{ id: hand.getAttribute('data-hand') || 'bubble-survival', category: 'Academy Check' }],
      });
      logEvent(config, 'quiz_answered');
    }
  }

  hands.forEach((hand) => {
    hand.querySelectorAll('.choice').forEach((button) => {
      button.addEventListener('click', () => onChoice(hand, button));
    });
  });

  document.getElementById('next-hand')?.addEventListener('click', () => {
    if (handIndex < hands.length - 1) showHand(handIndex + 1);
  });

  function openAccount() {
    const title = document.querySelector('h1');
    if (title) title.textContent = 'Create your free account';
    document.querySelector('.sub')?.setAttribute('hidden', '');
    document.getElementById('take-quiz')?.setAttribute('hidden', '');
    document.querySelector('.hero')?.setAttribute('hidden', '');
    document.getElementById('quiz')?.setAttribute('hidden', '');
    const panelTitle = document.querySelector('#account-panel h2');
    if (panelTitle) panelTitle.hidden = true;
    show('account-panel');
    window.scrollTo(0, 0);
    document.getElementById('start-email')?.focus();
    if (!signupStarted) {
      signupStarted = true;
      logEvent(config, 'signup_started');
    }
  }

  document.getElementById('save-result')?.addEventListener('click', openAccount);

  const password = document.getElementById('start-password');
  const hint = document.getElementById('password-hint');
  password?.addEventListener('input', () => {
    const local = validatePasswordLocal(password.value || '');
    if (!password.value) {
      if (hint) hint.textContent = 'At least 10 characters. Not a common password. Strength must reach 40.';
      return;
    }
    if (hint) hint.textContent = local.ok ? `Strong enough (${local.entropy}).` : local.reason;
  });

  const aliasInput = document.getElementById('start-alias');
  const aliasStatus = document.getElementById('alias-status');
  let aliasTimer = 0;
  let aliasOk = null;
  aliasInput?.addEventListener('input', () => {
    const alias = cleanAlias(aliasInput.value);
    if (alias !== aliasInput.value) aliasInput.value = alias;
    aliasOk = null;
    window.clearTimeout(aliasTimer);
    if (alias.length < 3) {
      if (aliasStatus) aliasStatus.textContent = alias ? 'Use at least 3 characters.' : '';
      return;
    }
    if (aliasStatus) aliasStatus.textContent = 'Checking alias...';
    aliasTimer = window.setTimeout(async () => {
      try {
        const { response, json } = await authFetch(config, '/rest/v1/rpc/check_username_available', {
          method: 'POST',
          body: JSON.stringify({ p_username: alias }),
        });
        if (!response.ok) throw new Error('alias');
        aliasOk = json === true;
        if (aliasStatus) aliasStatus.textContent = aliasOk ? 'That alias is available.' : 'That alias is taken.';
      } catch (_) {
        aliasOk = null;
        if (aliasStatus) aliasStatus.textContent = '';
      }
    }, 400);
  });

  async function startOAuth(provider) {
    recordFirstTouch();
    const nonce = beginOAuthAttribution();
    const redirectTo = withAttributionNonce(`${location.origin}/auth/callback`, nonce);
    const url = oauthAuthorizeUrl({ supabaseUrl: config.supabaseUrl, provider, redirectTo });
    location.assign(url);
  }

  document.querySelectorAll('[data-provider]').forEach((button) => {
    button.addEventListener('click', () => startOAuth(button.getAttribute('data-provider')));
  });

  document.getElementById('copy-link-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('copy-link');
    const status = document.getElementById('copy-status');
    const value = input ? input.value : location.href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else throw new Error('clipboard');
      if (status) status.textContent = 'Link copied. Open Safari, paste it, and go.';
    } catch (_) {
      input?.focus();
      input?.select();
      if (status) status.textContent = 'Select the link, copy it, open Safari, and paste.';
    }
  });

  document.getElementById('account-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.getElementById('start-email').value.trim().toLowerCase();
    const pw = document.getElementById('start-password').value;
    const alias = cleanAlias(document.getElementById('start-alias').value);
    const age = document.getElementById('start-age').checked;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('form-error', 'Enter a valid email.');
      document.getElementById('start-email').focus();
      return;
    }
    const pwCheck = await validatePassword(pw);
    if (!pwCheck.ok) {
      setError('form-error', pwCheck.reason || 'Choose a stronger password.');
      password?.focus();
      return;
    }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(alias)) {
      setError('form-error', 'Use an alias of 3 to 20 letters, numbers, or underscores.');
      aliasInput?.focus();
      return;
    }
    if (aliasOk === false) {
      setError('form-error', 'That alias is taken.');
      return;
    }
    if (!age) {
      setError('form-error', 'Confirm that you are 18 or older and agree to the Terms and Privacy Policy.');
      return;
    }
    setError('form-error', '');
    const submit = document.getElementById('create-account');
    if (submit) submit.disabled = true;
    const data = emailSignupMetadata({
      alias,
      email,
      touch: firstTouchMetadata(),
      welcome: redditWelcomeMetadata({
        query: Object.fromEntries(new URLSearchParams(location.search)),
        firstTouch: firstTouchMetadata(),
      }),
    });
    try {
      const result = await signUpWithRetry(config, email, pw, data);
      if (signupAlreadyExists(result.json, result.response.ok)) {
        const signedIn = await signInPassword(config, email, pw);
        if (signedIn.response.ok && signedIn.json.access_token) {
          saveSession(signedIn.json);
          continueNext();
          return;
        }
        setError('form-error', 'That email already has an account. Use the sign-in link.');
        if (submit) submit.disabled = false;
        return;
      } else if (!result.response.ok) {
        setError('form-error', 'Could not create the account. Check the details and try again.');
        if (submit) submit.disabled = false;
        return;
      } else if (result.json.access_token) {
        account = { session: saveSession(result.json), email, userId: result.json.user?.id };
      } else if (result.json.user?.id) {
        account = { session: null, email, userId: result.json.user.id };
      } else {
        setError('form-error', 'Could not create the account. Check the details and try again.');
        if (submit) submit.disabled = false;
        return;
      }
      await reportSignup(config, { userId: account.userId, email });
      logEvent(config, 'signup_completed');
      if (!account.session) {
        setError('form-error', 'Check your email to finish creating the account.');
        return;
      }
      hide('account-panel');
      const title = document.querySelector('h1');
      if (title) title.textContent = 'Finish your player profile';
      const profileTitle = document.querySelector('#profile-form h2');
      if (profileTitle) profileTitle.hidden = true;
      show('profile-panel');
      window.scrollTo(0, 0);
      document.getElementById('start-first')?.focus();
    } catch (_) {
      setError('form-error', 'The connection dropped. Try Create account again.');
      if (submit) submit.disabled = false;
    }
  });

  const usBtn = document.getElementById('loc-us');
  const outBtn = document.getElementById('loc-out');
  let outsideUs = false;
  function setOutside(next) {
    outsideUs = next;
    usBtn?.classList.toggle('is-on', !next);
    outBtn?.classList.toggle('is-on', next);
    usBtn?.setAttribute('aria-pressed', next ? 'false' : 'true');
    outBtn?.setAttribute('aria-pressed', next ? 'true' : 'false');
    const stateWrap = document.getElementById('state-wrap');
    const countryWrap = document.getElementById('country-wrap');
    const state = document.getElementById('start-state');
    const country = document.getElementById('start-country');
    if (stateWrap) stateWrap.hidden = next;
    if (countryWrap) countryWrap.hidden = !next;
    if (state) state.required = !next;
    if (country) country.required = next;
  }
  usBtn?.addEventListener('click', () => setOutside(false));
  outBtn?.addEventListener('click', () => setOutside(true));

  async function saveProfile(meta) {
    const session = account?.session || readSession();
    const token = session?.access_token;
    const userId = account?.userId || session?.user?.id;
    if (!token || !userId) return false;
    await authFetch(config, '/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({ data: meta }),
    }, token);
    const patch = profilePatchFromMetadata(meta);
    let saved = await authFetch(config, `/rest/v1/profiles?id=eq.${userId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    }, token);
    if (!saved.response.ok) {
      const { birthday, ...rest } = patch;
      saved = await authFetch(config, `/rest/v1/profiles?id=eq.${userId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(rest),
      }, token);
      if (saved.response.ok && birthday) {
        await authFetch(config, `/rest/v1/profiles?id=eq.${userId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ birthday }),
        }, token);
      }
    }
    return saved.response.ok;
  }

  document.getElementById('profile-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const year = document.getElementById('start-year').value;
    const month = document.getElementById('start-month').value;
    const day = document.getElementById('start-day').value;
    const dateError = birthdateError(year, month, day);
    if (dateError) {
      setError('profile-error', dateError);
      return;
    }
    const meta = followupMetadata({
      firstName: document.getElementById('start-first').value,
      lastName: document.getElementById('start-last').value,
      city: document.getElementById('start-city').value,
      outsideUs,
      state: document.getElementById('start-state').value,
      country: document.getElementById('start-country').value,
      year,
      month,
      day,
    });
    if (!meta.first_name || !meta.last_name || !meta.city || (outsideUs ? !meta.country : !meta.state)) {
      setError('profile-error', 'Add your name, birthday, city, and state or country.');
      return;
    }
    setError('profile-error', '');
    const ok = await saveProfile(meta);
    if (!ok) {
      setError('profile-error', 'Could not save those details. You can skip and add them later.');
      return;
    }
    continueNext();
  });

  document.getElementById('skip-profile')?.addEventListener('click', () => continueNext());
}

if (typeof window !== 'undefined') boot();
