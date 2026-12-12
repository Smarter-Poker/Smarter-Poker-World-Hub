/**
 * POKER ACADEMY: SYNTHETIC / NON-PRODUCTION ANALYTICS GUARD
 * ===========================================================================
 * Pure helper that identifies CI, Playwright, loopback, and explicit
 * synthetic-probe requests so automated tests and local dev traffic never
 * write rows into live production analytics tables (`academy_funnel_events`,
 * `academy_page_questions`).
 *
 * Reads only environment flags and non-identifying request host/test headers;
 * never reads cookies, auth tokens, user ids, or IP addresses.
 * ===========================================================================
 */

export const SYNTHETIC_ANALYTICS_HEADER = 'x-academy-synthetic-test';

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    const val = headers.get(name);
    return typeof val === 'string' ? val : '';
  }
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      if (Array.isArray(value)) return String(value[0] ?? '');
      return typeof value === 'string' ? value : String(value ?? '');
    }
  }
  return '';
}

function extractHostname(rawHost) {
  const first = String(rawHost || '').split(',')[0].trim().toLowerCase();
  if (!first) return '';
  if (first.startsWith('[')) {
    const close = first.indexOf(']');
    return close > 0 ? first.slice(0, close + 1) : first;
  }
  if ((first.match(/:/g) || []).length > 1) return first;
  return first.replace(/:\d+$/, '');
}

export function isLoopbackOrLocalHost(rawHost) {
  const hostname = extractHostname(rawHost);
  if (!hostname) return false;
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local')
  ) {
    return true;
  }
  if (/^127(?:\.\d{1,3}){3}$/.test(hostname)) return true;
  return false;
}

export function isSyntheticAnalyticsRequest(req, env = process.env) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  if (
    safeEnv.CI === 'true' ||
    safeEnv.CI === '1' ||
    safeEnv.PLAYWRIGHT_TEST === '1' ||
    safeEnv.NEXT_PUBLIC_E2E_MOCK === '1'
  ) {
    return true;
  }

  const headers = req?.headers;
  if (!headers) return false;

  const syntheticHeader = readHeader(headers, SYNTHETIC_ANALYTICS_HEADER).trim().toLowerCase();
  if (syntheticHeader === '1' || syntheticHeader === 'true') {
    return true;
  }

  const forwardedHost = readHeader(headers, 'x-forwarded-host');
  const host = readHeader(headers, 'host');
  if (isLoopbackOrLocalHost(forwardedHost || host)) {
    return true;
  }

  return false;
}
