/**
 * A server-key resolver double for route harnesses (2026-12-11, security wave 2).
 *
 * Server code resolves its database key through src/lib/server/serviceRoleKey.js,
 * which never falls back to the anon key: with no key it throws and the route
 * answers 503 (pinned by no-server-code-falls-back-to-the-anon-key.law.test.mjs,
 * which runs the real module). Route suites that are about something else run
 * as a configured server: this double answers the suite's own server key, or a
 * fixed test key when the suite names none. A suite that wants the missing key
 * sets SERVICE_ROLE_KEY_DOUBLE_EMPTY in its env.
 *
 * Deliberately synchronous with no top-level await: a top-level await here
 * would reorder the evaluation of the test files that import it, and with it
 * the order their tests run in.
 */
export const HARNESS_SERVICE_ROLE_KEY = 'harness-service-role-key-not-real-0123456789';
const MISSING = 'SERVICE_ROLE_KEY_MISSING';

class ServiceRoleKeyMissingError extends Error {
  constructor(label = 'server') {
    super(`[${label}] SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY is not configured. Refusing to fall back to the anon key.`);
    this.name = 'ServiceRoleKeyMissingError';
    this.code = MISSING;
    this.statusCode = 503;
  }
}

/** The double, reading the suite's env through envOf at call time. */
export function serviceRoleKeyDoubleFor(envOf = () => process.env) {
  const keyFrom = () => {
    const e = envOf() || {};
    if (e.SERVICE_ROLE_KEY_DOUBLE_EMPTY) return '';
    const secret = String(e.SUPABASE_SECRET_KEY || '').trim();
    if (/^sb_secret_[A-Za-z0-9_-]{16,}$/.test(secret)) return secret;
    return String(e.SUPABASE_SERVICE_ROLE_KEY || '').trim() || HARNESS_SERVICE_ROLE_KEY;
  };
  const isServiceKeyMissing = (err) => Boolean(err) && err.code === MISSING;
  return {
    SERVICE_ROLE_KEY_MISSING: MISSING,
    ServiceRoleKeyMissingError,
    requireServiceRoleKey(label) {
      const key = keyFrom();
      if (!key) throw new ServiceRoleKeyMissingError(label);
      return key;
    },
    serviceRoleKeyOrNull() { return keyFrom() || null; },
    isServiceKeyMissing,
    sendServiceKeyMissing(res, err) {
      if (!isServiceKeyMissing(err)) return false;
      if (res && !res.headersSent && typeof res.status === 'function') {
        res.status(503).json({ success: false, error: 'Service Temporarily Unavailable', code: MISSING });
      }
      return true;
    },
  };
}

export async function serviceRoleKeyDouble(envOf = () => process.env) {
  return serviceRoleKeyDoubleFor(envOf);
}

/** True for any import specifier that names the resolver. */
export const isServiceRoleKeySpecifier = (specifier) => /(^|\/)serviceRoleKey(\.js)?$/.test(String(specifier));
