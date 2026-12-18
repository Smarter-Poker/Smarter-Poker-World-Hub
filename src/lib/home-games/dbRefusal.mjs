// EVERY HOME GAMES DATABASE REFUSAL IS A CLIENT ANSWER WITH WORDS (2026-12-18).
//
// The Home Games database refuses with RAISE EXCEPTION '<UPPER_CODE>' (about
// 316 codes). Routes and screens knew only the codes someone had listed, so an
// unlisted refusal became HTTP 500 and "Something went wrong": the join refusal
// ONBOARDING_REQUIRED stayed hidden that way for eight months. This module is
// the fallback after every specific mapping: any whole-message UPPER_CODE with
// a raised SQLSTATE is a refusal with a status read from its shape and a
// sentence. Server faults (no such code) stay 500.
// Mirrors Commander src/lib/home-games/homeGamesDbError.js statusForRefusal;
// both are pinned against the same code list by
// __tests__/home-games-refusal-codes.law.test.mjs here and
// tests/unit/homeGamesDbError.law.test.js there.
import { trustErrorMessage } from './trustMessages.mjs';

const CODE = /^[A-Z][A-Z0-9_]{2,63}$/;
const RAISED = new Set(['P0001', 'P0002', '42501', '22023', '23514']);

export function statusForRefusal(code, sqlstate) {
  if (/^(UNAUTHORIZED|UNAUTHENTICATED|AUTH_REQUIRED|SIGN_IN_REQUIRED|AUTH_MISMATCH)$/.test(code)) return 401;
  if (/^RATE_LIMIT|_QUOTA_EXCEEDED$|^LIMIT_REACHED$|^INVITATION_LIMIT$|^WAIT_A_MINUTE$/.test(code)) return 429;
  if (sqlstate === 'P0002' || /(_NOT_FOUND|_UNAVAILABLE)$|^UNAVAILABLE$/.test(code)) return 404;
  if (sqlstate === '42501' || /^(NOT_|FORBIDDEN$|BANNED$)|_ONLY(_[A-Z]+)?$|_REQUIRED$|_FORBIDDEN$|^MEMBERS_ONLY$|^PRIVATE_GROUP$|_PAUSED$|_PENDING$/.test(code)) return 403;
  if (sqlstate === '22023' || sqlstate === '23514' || /^(INVALID_|EMPTY_|MISSING_)|_TOO_(LONG|LARGE)$|_OUT_OF_BOUNDS$/.test(code)) return 400;
  return 409;
}

const GENERIC = Object.freeze({
  400: 'Check The Details And Try Again.',
  401: 'Sign In To Continue.',
  403: 'That Is Not Available To You In This Home Game Right Now.',
  404: 'That Is No Longer Available.',
  409: 'Something Changed Just Now. Refresh And Try Again.',
  429: 'Too Many Requests Right Now. Try Again Later.',
});

/** The refusal code of a database error, or null for a server fault. */
export function refusalCode(error) {
  if (!error || typeof error !== 'object') return null;
  const code = String(error.message || '').trim();
  return CODE.test(code) && RAISED.has(String(error.code || '')) ? code : null;
}

/** { status, error, message } for a refusal, or null for a server fault. */
export function mapRefusal(error) {
  const code = refusalCode(error);
  if (!code) return null;
  const status = statusForRefusal(code, String(error.code));
  return { status, error: code, message: homeGameErrorMessage(error) || GENERIC[status] };
}

/** Words for any Home Games refusal: the specific sentence, else one by status. */
export function homeGameErrorMessage(error) {
  const specific = trustErrorMessage(error);
  if (specific) return specific;
  const code = refusalCode(error) || (typeof error?.error === 'string' && CODE.test(error.error) ? error.error : null);
  return code ? GENERIC[statusForRefusal(code, String(error?.code || 'P0001'))] : null;
}
