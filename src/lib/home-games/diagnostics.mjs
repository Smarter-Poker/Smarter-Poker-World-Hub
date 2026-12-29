// Device diagnostics for the host "Report An Issue" (2026-12-17).
//
// A report used to carry only its topic, so "Push Alerts" arrived with nothing
// support could act on. This collects a small, bounded, privacy-scoped picture
// of the reporting device and hands it to public.hg_help_diagnostics, which
// cleans it again on the server (smarter_private.hg_clean_diagnostics) and
// stores it under a 4 KB CHECK. Collected: push permission state, whether a
// push subscription exists, browser family and major.minor version, app
// version, online state, time zone and the last five client error messages
// from the page. Never collected: the endpoint or keys of a subscription, the
// full user agent, the page URL, any id, token, email address or number.
// Pure apart from collectDiagnostics, which only reads what it is given.

export const MAX_ERRORS = 5;
export const MAX_ERROR_LENGTH = 160;

// Order matters: earlier rules see the raw text.
const REDACTIONS = [
  [/[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s"'<>]+/g, '[url]'],
  [/[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}/g, '[email]'],
  [/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, '[id]'],
  [/(?:bearer|token|key|secret|password|code)\s*[:=]\s*\S+/gi, '[secret]'],
  [/[A-Za-z0-9_\-.=+/]{24,}/g, '[token]'],
  [/\/[^\s"'<>]*[?#][^\s"'<>]*/g, '[path]'],
  [/\+?\d[\d ().-]{6,}\d/g, '[number]'],
];

export function redactMessage(value) {
  let text = typeof value === 'string' ? value : value && typeof value.message === 'string' ? value.message : String(value ?? '');
  // Do not try to retain fragments of a location, a signed link or a
  // short invitation in a support report. Check before truncating.
  if (text.length>4096) return '[private]';
  if (/%[0-9a-f]{2}/i.test(text)) {
    try { text = decodeURIComponent(text); } catch { return '[private]'; }
  }
  if (/\b(?:address|directions|latitude|longitude|coordinates?|door\s*code|gate\s*code|passcode|invite(?:_code)?|invitation|bearer|authorization|cookie|password|access_token|refresh_token|secret)\b|(?:^|[?&#\s])(?:pass|code|pin|key|token)\s*[:=]|\b\d{1,6}\s+(?:[\w.'-]+\s+){1,6}(?:street|st|ave(?:nue)?|drive|dr|road|rd|lane|ln|blvd|boulevard|way|court|ct|place|pl|trail|parkway|pkwy)\b|\d{1,3}\.\d{3,}\s*[, ]\s*-?\d{1,3}\.\d{3,}|\/(?:home-games?|join|invite)\//i.test(text)) return '[private]';
  for (const [pattern, replacement] of REDACTIONS) text = text.replace(pattern, replacement);
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH - 3)}...` : text;
}

// Keeps the last MAX_ERRORS redacted messages. Redaction happens on entry, so
// the raw text is never held.
export function createErrorBuffer(limit = MAX_ERRORS) {
  limit = Number.isInteger(limit) ? Math.max(0, Math.min(limit, MAX_ERRORS)) : MAX_ERRORS;
  const items = [];
  return {
    push(error) {
      const message = redactMessage(error);
      if (!message) return;
      items.push(message);
      while (items.length > limit) items.shift();
    },
    list() { return items.slice(); },
  };
}

// Family and major.minor version only. Order matters: Edge and Opera carry
// "Chrome", Chrome carries "Safari".
const BROWSERS = [
  ['Edge', /Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)?)/],
  ['Opera', /(?:OPR|Opera)\/(\d+(?:\.\d+)?)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+(?:\.\d+)?)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+(?:\.\d+)?)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+(?:\.\d+)?)/],
  ['Safari', /Version\/(\d+(?:\.\d+)?).*Safari/],
];
export function browserFamily(userAgent) {
  const ua = String(userAgent || '');
  for (const [name, pattern] of BROWSERS) {
    const match = pattern.exec(ua);
    if (match) return { browser: name, browserVersion: match[1] };
  }
  return { browser: 'Other', browserVersion: null };
}

const VALID_PERMISSION = new Set(['default', 'granted', 'denied']);

// Builds the object sent to hg_help_diagnostics from plain readings.
export function buildDiagnostics({ permission, subscribed, userAgent, appVersion, online, timeZone, errors } = {}) {
  const { browser, browserVersion } = browserFamily(userAgent);
  const out = {
    pushPermission: VALID_PERMISSION.has(permission) ? permission : 'unsupported',
    pushSubscribed: subscribed === true,
    browser,
    online: online !== false,
  };
  if (browserVersion) out.browserVersion = browserVersion;
  if (typeof appVersion === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(appVersion)) out.appVersion = appVersion;
  if (typeof timeZone === 'string' && /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(timeZone) && timeZone.length <= 64) out.timeZone = timeZone;
  const list = Array.isArray(errors) ? errors.slice(-MAX_ERRORS).map(redactMessage).filter(Boolean) : [];
  if (list.length) out.errors = list;
  return out;
}

// Reads the device. Every step is guarded: a browser without push, a blocked
// service worker or a private window still produces a report.
export async function collectDiagnostics(env = globalThis, { appVersion, errors } = {}) {
  const nav = env?.navigator || {};
  let permission = 'unsupported';
  try { if (env?.Notification && typeof env.Notification.permission === 'string') permission = env.Notification.permission; } catch { /* unsupported */ }
  let subscribed = false;
  try {
    const registration = nav.serviceWorker ? await Promise.race([
      nav.serviceWorker.getRegistration(),
      new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
    ]) : null;
    subscribed = !!(registration?.pushManager && await registration.pushManager.getSubscription());
  } catch { subscribed = false; }
  let timeZone = null;
  try { timeZone = env?.Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || null; } catch { timeZone = null; }
  const version = appVersion ?? env?.__NEXT_DATA__?.buildId ?? null;
  return buildDiagnostics({ permission, subscribed, userAgent: nav.userAgent, appVersion: version,
    online: nav.onLine, timeZone, errors });
}
