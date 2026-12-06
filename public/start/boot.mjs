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

async function authFetch(config, path, options, token) {
  const url = `${config.supabaseUrl.replace(/\/+$/, '')}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: { ...authHeaders(config, token), ...(options.headers || {}) },
  });
  const json = await response.json().catch(() => ({}));
  return { response, json };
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
  const title = document.querySelector('h1');
  const badge = document.getElementById('bonus-status-badge');
  const heading = document.getElementById('bonus-heading');
  const summary = document.getElementById('bonus-summary');
  const rewards = document.getElementById('bonus-rewards');
  const vipItem = document.getElementById('reward-vip');
  const diamondsItem = document.getElementById('reward-diamonds');
  const chipsItem = document.getElementById('reward-chips');

  if (bonus && bonus.granted) {
    if (title) title.textContent = 'Reddit Welcome Bonus Unlocked';
    if (badge) {
      badge.textContent = 'Reddit Welcome Bonus Activated';
      badge.hidden = false;
    }
    if (heading) heading.textContent = 'Welcome To Smarter.Poker';
    if (summary) {
      summary.textContent = 'Your Account Is Active And Signed In Right Now. No Email Or Phone Verification Needed.';
    }
    if (vipItem) vipItem.textContent = `${bonus.vipDays || 30} Days Free VIP Active`;
    if (diamondsItem) diamondsItem.textContent = `${bonus.diamonds || 500} Diamonds Added To Your Balance`;
    if (chipsItem) chipsItem.textContent = `${bonus.chips || 25} Chips Added In Kings Club`;
    if (rewards) rewards.hidden = false;
  } else {
    if (title) title.textContent = 'Your Free Account Is Ready';
    if (badge) badge.hidden = true;
    if (heading) heading.textContent = 'Welcome To Smarter.Poker';
    if (summary) {
      summary.textContent = 'Your Account Is Active And Signed In Right Now. Welcome Bonus Is Limited To One Eligible Reddit Signup.';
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
        ? 'That Is The One.'
        : 'Not This One. Here Is The Idea.';
    }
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
    if (existingSession?.access_token) {
      fetch('/api/reddit/claim-welcome-bonus', {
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
      })
        .then((r) => r.json())
        .then((json) => {
          if (json && json.ok) renderBonusConfirmation(json.bonus);
        })
        .catch(() => {});
    }
  }

  const password = document.getElementById('start-password');
  const hint = document.getElementById('password-hint');
  password?.addEventListener('input', () => {
    const local = validatePasswordLocal(password.value || '');
    if (!password.value) {
      if (hint) hint.textContent = 'At Least 10 Characters. Strength Must Reach 40.';
      return;
    }
    if (hint) hint.textContent = local.ok ? `Strong Enough (${local.entropy}).` : local.reason;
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
      if (aliasStatus) aliasStatus.textContent = alias ? 'Use At Least 3 Characters.' : '';
      return;
    }
    if (aliasStatus) aliasStatus.textContent = 'Checking Alias...';
    aliasTimer = window.setTimeout(async () => {
      try {
        const { response, json } = await authFetch(config, '/rest/v1/rpc/check_username_available', {
          method: 'POST',
          body: JSON.stringify({ p_username: alias }),
        });
        if (!response.ok) throw new Error('alias');
        aliasOk = json === true;
        if (aliasStatus) {
          aliasStatus.textContent = aliasOk ? 'That Alias Is Available.' : 'That Alias Is Taken.';
        }
      } catch (_) {
        aliasOk = null;
        if (aliasStatus) aliasStatus.textContent = '';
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

  document.getElementById('copy-link-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('copy-link');
    const status = document.getElementById('copy-status');
    const value = input ? input.value : location.href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else throw new Error('clipboard');
      if (status) status.textContent = 'Link Copied. Open Safari, Paste It, And Go.';
    } catch (_) {
      input?.focus();
      input?.select();
      if (status) status.textContent = 'Select The Link, Copy It, Open Safari, And Paste.';
    }
  });

  let pendingBonus = null;

  function openProfile(bonus) {
    pendingBonus = bonus || null;
    hide('account-panel');
    const form = document.getElementById('profile-form');
    if (form) form.hidden = false;
    const title = document.querySelector('h1');
    if (title) title.textContent = 'Finish Your Player Profile';
    document.getElementById('start-first')?.focus();
  }

  function finishProfile() {
    const form = document.getElementById('profile-form');
    if (form) form.hidden = true;
    renderBonusConfirmation(pendingBonus);
  }

  document.getElementById('skip-profile')?.addEventListener('click', () => finishProfile());

  document.getElementById('profile-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const year = document.getElementById('start-birth-year').value.trim();
    const month = document.getElementById('start-birth-month').value.trim();
    const day = document.getElementById('start-birth-day').value.trim();
    const dateError = birthdateError(year, month, day);
    if (dateError) {
      setError('profile-error', dateError);
      return;
    }
    const outside = document.getElementById('start-country-mode').value === 'outside';
    const meta = followupMetadata({
      firstName: document.getElementById('start-first').value,
      lastName: document.getElementById('start-last').value,
      city: document.getElementById('start-city').value,
      outsideUs: outside,
      state: document.getElementById('start-state').value.trim().toUpperCase(),
      country: document.getElementById('start-country').value,
      year,
      month,
      day,
    });
    if (!meta.first_name || !meta.last_name || !meta.city) {
      setError('profile-error', 'Enter Your Name And City, Or Skip For Now.');
      return;
    }
    if (!outside && !/^[A-Z]{2}$/.test(meta.state || '')) {
      setError('profile-error', 'Enter A Two Letter State, Or Choose Outside The United States.');
      return;
    }
    if (outside && !meta.country) {
      setError('profile-error', 'Enter Your Country, Or Skip For Now.');
      return;
    }
    setError('profile-error', '');
    const session = readSession();
    const token = session?.access_token;
    const userId = session?.user?.id;
    if (!token || !userId) {
      finishProfile();
      return;
    }
    try {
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
      if (!saved.response.ok && patch.birthday) {
        const withoutBirthday = { ...patch };
        delete withoutBirthday.birthday;
        saved = await authFetch(config, `/rest/v1/profiles?id=eq.${userId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(withoutBirthday),
        }, token);
      }
      if (!saved.response.ok) {
        setError('profile-error', 'Could Not Save Your Profile. You Can Skip And Add It Later.');
        return;
      }
      finishProfile();
    } catch (_) {
      setError('profile-error', 'The Connection Dropped. Try Save Profile Again, Or Skip For Now.');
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
      setError('form-error', pwCheck.reason || 'Choose A Stronger Password.');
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

    async function clientSignup() {
      const data = emailSignupMetadata({
        alias,
        email,
        touch: signupFirstTouch(),
        nowIso: new Date().toISOString(),
      });
      const created = await authFetch(config, '/auth/v1/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password: pw, data }),
      });
      let session = created.json && created.json.access_token ? created.json : created.json.session;
      if (!session?.access_token) {
        const signed = await authFetch(config, '/auth/v1/token?grant_type=password', {
          method: 'POST',
          body: JSON.stringify({ email, password: pw }),
        });
        session = signed.json && signed.json.access_token ? signed.json : null;
      }
      if (!session?.access_token) {
        const message = created.json?.msg
          || created.json?.error_description
          || created.json?.message
          || 'Could Not Create Your Account. Please Try Again.';
        return { ok: false, error: message };
      }
      return {
        ok: true,
        session,
        user: { id: session.user?.id, email, alias },
        bonus: null,
      };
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
      let json = await response.json().catch(() => ({}));
      if (json.error === 'Server Configuration Error') json = await clientSignup();
      if (!json.ok || !json.session?.access_token) {
        setError('form-error', json.error || 'Could Not Create Your Account. Please Try Again.');
        if (submit) {
          submit.disabled = false;
          submit.textContent = 'Create Your Free Account';
        }
        return;
      }

      saveSession(json.session);
      await reportSignup(config, { userId: json.user?.id || json.session?.user?.id, email });
      logEvent(config, 'signup_completed');
      openProfile(json.bonus);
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
