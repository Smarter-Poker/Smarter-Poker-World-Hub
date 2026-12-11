/**
 * In-app browser detection for /start only. Callers on other pages do not use this.
 */

const RULES = Object.freeze([
  ['reddit', /Reddit\//i],
  ['facebook', /FBAN|FBAV|FB_IAB/i],
  ['instagram', /Instagram/i],
  ['tiktok', /TikTok|musical_ly|BytedanceWebview/i],
  ['snapchat', /Snapchat/i],
  ['linkedin', /LinkedIn/i],
  ['twitter', /Twitter| X\//i],
  ['android-webview', /;\s*wv[);]/i],
]);

export function detectInAppBrowser(ua) {
  const s = String(ua || '');
  if (!s) return { inApp: false, kind: '' };
  for (const [kind, re] of RULES) {
    if (re.test(s)) return { inApp: true, kind };
  }
  return { inApp: false, kind: '' };
}

export function isAndroid(ua) {
  return /Android/i.test(String(ua || ''));
}

/** ios, android, desktop, or other. Android wins over a desktop token in the same UA. */
export function uaFamily(ua) {
  const s = String(ua || '');
  if (/Android/i.test(s)) return 'android';
  if (/iPhone|iPad|iPod/i.test(s)) return 'ios';
  if (/Windows|Macintosh|CrOS|Linux/i.test(s)) return 'desktop';
  return 'other';
}

/**
 * Open the same https URL in Chrome on Android, including the query string.
 * browser_fallback_url sends the https URL back if Chrome is missing.
 */
export function chromeIntentUrl(pageUrl) {
  const u = new URL(pageUrl);
  const fallback = encodeURIComponent(u.toString());
  const path = `${u.host}${u.pathname}${u.search}`;
  return `intent://${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}
