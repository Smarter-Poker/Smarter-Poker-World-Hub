/**
 * Browser behavior for /start and /start/signup only. Imports under ./lib are
 * copies of the site modules so these pages do not load the shared app shell.
 */

import {
  recordFirstTouch,
  firstTouchMetadata,
  beginOAuthAttribution,
  withAttributionNonce,
} from './lib/firstTouch.mjs';
import { validatePassword, validatePasswordLocal } from './lib/passwordStrength.js';
import { uaFamily } from './lib/inAppBrowser.mjs';
import {
  cleanAlias,
  isQaEmail,
  oauthAuthorizeUrl,
} from './lib/account.mjs';
import { playFirstOpening } from './lib/opening.mjs';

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
  const touch = firstTouchMetadata() || {};
  const row = {
    session_key: sessionKey(),
    event,
    utm_source: cleanTag(params.get('utm_source') || touch.acquisition_utm_source),
    utm_medium: cleanTag(params.get('utm_medium') || touch.acquisition_utm_medium),
    utm_campaign: cleanTag(params.get('utm_campaign') || touch.acquisition_utm_campaign),
    utm_content: cleanTag(params.get('utm_content') || touch.acquisition_utm_content),
    has_rdt_cid: Boolean(
      (params.get('rdt_cid') && /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(params.get('rdt_cid').trim()))
      || touch.acquisition_rdt_cid,
    ),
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

/** Stable lightweight device fingerprint for bonus rate-limiting (hashed server-side). */
function computeDeviceFingerprint() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const parts = [
      navigator.userAgent || '',
      navigator.language || '',
      navigator.platform || '',
      String(navigator.hardwareConcurrency || ''),
      String(screen.width || ''),
      String(screen.height || ''),
      String(screen.colorDepth || ''),
      tz,
    ];
    return parts.join('|').slice(0, 256);
  } catch (_) {
    return String(navigator.userAgent || '').slice(0, 256);
  }
}

function signupFirstTouch() {
  const touch = firstTouchMetadata() || {};
  if (!touch.acquisition_landing_path) {
    try {
      if (document.referrer) {
        const ref = new URL(document.referrer);
        if (ref.origin === location.origin && (ref.pathname === '/start' || ref.pathname === '/start/')) {
          touch.acquisition_landing_path = '/start';
        }
      }
    } catch (_) { /* ignore */ }
  }
  return touch;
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

function saveSession(session) {
  if (!session || !session.access_token || !session.refresh_token) return null;
  const stored = { ...session };
  if (!stored.expires_at && stored.expires_in) {
    stored.expires_at = Math.floor(Date.now() / 1000) + Number(stored.expires_in);
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));
  try {
    sessionStorage.setItem('just_authenticated', 'true');
  } catch (_) { /* ignore */ }
  return stored;
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || 'null');
  } catch (_) {
    return null;
  }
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

function renderBonusConfirmation(bonus) {
  hide('account-panel');
  document.body.dataset.result = bonus?.granted ? 'granted' : 'withheld';
  const title = document.querySelector('h1');
  const heading = document.getElementById('bonus-heading');
  const summary = document.getElementById('bonus-summary');
  const rewards = document.getElementById('bonus-rewards');
  const diamondsItem = document.getElementById('reward-diamonds');
  const chipsItem = document.getElementById('reward-chips');

  if (bonus && bonus.granted) {
    if (title) title.textContent = 'Reddit Bonus Unlocked';
    if (heading) heading.textContent = 'Welcome To Smarter.Poker';
    if (summary) {
      summary.textContent = 'Your Account Is Active. Your Rewards Are Ready.';
    }
    if (diamondsItem) diamondsItem.textContent = String(bonus.diamonds || 500);
    if (chipsItem) chipsItem.textContent = String(bonus.chips || 25);
    if (rewards) rewards.hidden = false;
  } else {
    if (title) title.textContent = 'Your Free Account Is Ready';
    if (heading) heading.textContent = 'Welcome To Smarter.Poker';
    if (summary) {
      summary.textContent = bonus?.unread
        ? 'Your Account Is Active. Your Welcome Bonus Could Not Be Checked. Reload This Page To Try Again.'
        : 'Your Account Is Active. The Welcome Bonus Is Limited To One Eligible Reddit Signup.';
    }
    if (rewards) rewards.hidden = true;
  }

  show('bonus-panel');
  window.scrollTo(0, 0);
  document.getElementById('enter-hub')?.focus();
}

function bootLanding(config) {
  recordFirstTouch();
  logEvent(config, 'landing_view');
  trackReddit(config, 'PageVisit');

  const hands = Array.from(document.querySelectorAll('.quiz-hand'));
  let handIndex = 0;
  let answered = false;
  let viewContentSent = false;

  function showHand(index) {
    hands.forEach((hand, i) => { hand.hidden = i !== index; });
    hide('after-quiz');
    show('initial-cta');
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
    if (feedback) {
      feedback.textContent = picked === answer
        ? 'Correct Decision'
        : 'Review The Decision';
    }
    if (explain && meta) {
      explain.hidden = false;
      explain.textContent = meta.explanation;
    }
    const more = document.getElementById('next-hand');
    if (more) more.hidden = handIndex >= hands.length - 1;
    show('after-quiz');
    hide('initial-cta');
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
}

function passwordHint(check) {
  if (check.breachCount > 0) return 'This Password Appeared In A Data Breach. Choose A Different Password.';
  if (/at least/i.test(check.reason || '')) return 'Use At Least 10 Characters.';
  const maximum = String(check.reason || '').match(/(\d+) characters or fewer/i);
  if (maximum) return `Use ${maximum[1]} Characters Or Fewer.`;
  return 'Try A Longer Password Or Combine Several Unrelated Words.';
}

function bootSignup(config) {
  recordFirstTouch();
  trackReddit(config, 'PageVisit');

  try {
    const startedKey = 'sp_start_signup_started_v1';
    if (!sessionStorage.getItem(startedKey)) {
      sessionStorage.setItem(startedKey, '1');
      logEvent(config, 'signup_started');
    }
  } catch (_) {
    logEvent(config, 'signup_started');
  }

  // OAuth return path: claim bonus if redirected back to /start/signup?claim=1
  const params = new URLSearchParams(location.search);
  if (params.get('claim') === '1') {
    const existingSession = readSession();
    const uncover = () => document.body.classList.remove('opening');
    if (existingSession?.access_token) {
      const claim = () => fetch('/api/reddit/claim-welcome-bonus', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${existingSession.access_token}`,
        },
        body: JSON.stringify({
          firstTouch: signupFirstTouch(),
          query: Object.fromEntries(params),
          deviceFingerprint: computeDeviceFingerprint(),
        }),
      }).then((r) => r.json()).then((json) => (json && json.ok ? json : null)).catch(() => null);
      // The claim is idempotent, so a dropped answer is asked once more. A player
      // who is signed in is never left looking at the Create Account form.
      const paid = claim().then((json) => json || claim());
      playFirstOpening(existingSession.user?.id, { honorSignInFlag: true })
        .then(() => paid)
        .then((json) => renderBonusConfirmation(json ? json.bonus : { unread: true }))
        .finally(uncover);
    } else uncover();
  }

  const password = document.getElementById('start-password');
  const hint = document.getElementById('password-hint');
  password?.addEventListener('input', () => {
    const local = validatePasswordLocal(password.value || '');
    if (!password.value) {
      if (hint) hint.textContent = 'Use A Unique Password With At Least 10 Characters.';
      return;
    }
    if (hint) hint.textContent = local.ok ? 'Your Password Is Strong Enough.' : passwordHint(local);
  });

  const aliasInput = document.getElementById('start-alias');
  const aliasStatus = document.getElementById('alias-status');
  let aliasTimer = 0;
  let aliasOk = null;
  let aliasRevision = 0;
  function showAliasState(state, text) {
    if (!aliasStatus) return;
    aliasStatus.dataset.state = state;
    aliasStatus.textContent = text;
    aliasInput.setAttribute('aria-invalid', String(state === 'taken'));
  }
  aliasInput?.addEventListener('input', () => {
    const alias = cleanAlias(aliasInput.value);
    if (alias !== aliasInput.value) aliasInput.value = alias;
    const revision = ++aliasRevision;
    aliasOk = null;
    window.clearTimeout(aliasTimer);
    if (alias.length < 3) {
      showAliasState('idle', alias ? 'Use At Least 3 Characters.' : '');
      return;
    }
    showAliasState('checking', 'Checking Availability…');
    aliasTimer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/profile/signup-alias', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pokerAlias: alias }),
        });
        const json = await response.json();
        if (revision !== aliasRevision) return;
        if (!response.ok || typeof json.available !== 'boolean') throw new Error('Alias Lookup Failed');
        aliasOk = json.available;
        showAliasState(aliasOk ? 'available' : 'taken', aliasOk ? 'Available' : 'Not Available');
      } catch (_) {
        if (revision !== aliasRevision) return;
        showAliasState('unknown', 'Availability Could Not Be Checked.');
      }
    }, 350);
  });

  function startOAuth(provider) {
    recordFirstTouch();
    const nonce = beginOAuthAttribution();
    const callbackBase = `${location.origin}/auth/callback?next=${encodeURIComponent('/start/signup?claim=1')}`;
    const redirectTo = withAttributionNonce(callbackBase, nonce);
    const url = oauthAuthorizeUrl({ supabaseUrl: config.supabaseUrl, provider, redirectTo });
    location.assign(url);
  }

  document.querySelectorAll('[data-provider]').forEach((button) => {
    button.addEventListener('click', () => startOAuth(button.getAttribute('data-provider')));
  });

  document.getElementById('copy-link-btn')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const input = document.getElementById('copy-link');
    const status = document.getElementById('copy-status');
    const value = input ? input.value : location.href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else throw new Error('clipboard');
      hide('manual-copy');
      button.setAttribute('aria-expanded', 'false');
      if (status) status.textContent = 'Link Copied. Open Safari And Paste It.';
    } catch (_) {
      show('manual-copy');
      button.setAttribute('aria-expanded', 'true');
      if (status) status.textContent = 'Select The Link, Copy It, Open Safari, And Paste.';
      input?.focus();
      input?.select();
    }
  });

  document.getElementById('account-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.getElementById('start-email').value.trim().toLowerCase();
    const pw = document.getElementById('start-password').value;
    const alias = cleanAlias(document.getElementById('start-alias').value);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('form-error', 'Enter A Valid Email.');
      document.getElementById('start-email').focus();
      return;
    }
    const pwCheck = await validatePassword(pw);
    if (!pwCheck.ok) {
      setError('form-error', passwordHint(pwCheck));
      password?.focus();
      return;
    }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(alias)) {
      setError('form-error', 'Use An Alias Of 3 To 20 Letters, Numbers, Or Underscores.');
      aliasInput?.focus();
      return;
    }
    if (aliasOk === false) {
      setError('form-error', 'That Alias Is Taken.');
      aliasInput?.focus();
      return;
    }

    setError('form-error', '');
    const submit = document.getElementById('create-account');
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'Creating Your Free Account...';
    }

    try {
      const response = await fetch('/api/reddit/start-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password: pw,
          alias,
          firstTouch: signupFirstTouch(),
          query: Object.fromEntries(new URLSearchParams(location.search)),
          deviceFingerprint: computeDeviceFingerprint(),
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.ok || !json.session?.access_token) {
        if (json.code === 'alias_taken' && aliasInput?.value === alias) {
          ++aliasRevision;
          aliasOk = false;
          showAliasState('taken', 'Not Available');
          aliasInput.focus();
        }
        setError('form-error', json.error || 'Could Not Create Your Account. Please Try Again.');
        if (submit) {
          submit.disabled = false;
          submit.textContent = 'Create Your Free Account';
        }
        return;
      }

      saveSession(json.session);
      const opening = playFirstOpening(json.user?.id || json.session?.user?.id);
      await reportSignup(config, { userId: json.user?.id || json.session?.user?.id, email });
      logEvent(config, 'signup_completed');
      await opening;
      renderBonusConfirmation(json.bonus);
    } catch (_) {
      setError('form-error', 'The Connection Dropped. Try Create Your Free Account Again.');
      if (submit) {
        submit.disabled = false;
        submit.textContent = 'Create Your Free Account';
      }
    }
  });
}

function boot() {
  const config = cfg();
  if (config.page === 'signup') bootSignup(config);
  else bootLanding(config);
}

if (typeof window !== 'undefined') boot();
