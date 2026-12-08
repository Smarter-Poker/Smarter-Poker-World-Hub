/**
 * Pure helpers for the /start and /start/signup flow. The normal /auth/signup
 * page does not import this module. No imports, so the browser copy can load as-is.
 */

export const START_US_COUNTRY = 'United States';
export const QA_EMAIL_SUFFIX = '@smarter-poker-qa.invalid';
export const ALIAS_RE = /^[A-Za-z0-9_]{3,20}$/;

export function cleanAlias(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
}

export function isQaEmail(email) {
  return String(email || '').trim().toLowerCase().endsWith(QA_EMAIL_SUFFIX);
}

export function pad2(value) {
  const n = Number(value);
  if (!Number.isInteger(n)) return '';
  return String(n).padStart(2, '0');
}

/**
 * Same calendar rule as pages/auth/signup.js. Returns '' when the date is a
 * real day and the person is 18 or older on `today`.
 */
export function birthdateError(year, month, day, today = new Date()) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!y || !m || !d) return 'Enter Your Birthday.';
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return 'Enter A Valid Birthday.';
  }
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) age -= 1;
  if (age < 18) return 'You Must Be 18 Or Older To Create An Account.';
  return '';
}

export function birthdayValue(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Metadata written at /start/signup account creation. Matches normal signup
 * keys and dismisses the phone-verify interstitial so the account is usable
 * immediately with no email or phone verification required.
 */
export function emailSignupMetadata({
  alias,
  touch = {},
  welcome = {},
  email = '',
  nowIso = new Date().toISOString(),
} = {}) {
  const data = {
    ...touch,
    ...welcome,
    poker_alias: alias,
    signup_exact_alias: true,
    phone: null,
    phone_verified: false,
    phone_prompt_dismissed_at: nowIso,
    age_confirmed_18_plus: true,
    terms_accepted_at: nowIso,
  };
  if (isQaEmail(email)) data.sp_test_account = true;
  return data;
}

/**
 * Profile fields collected later if desired. Same keys and shapes as
 * pages/auth/signup.js: birthday is YYYY-MM-DD, birth_year is an integer,
 * state is null outside the United States, country is the full name.
 */
export function followupMetadata({
  firstName,
  lastName,
  city,
  outsideUs,
  state,
  country,
  year,
  month,
  day,
} = {}) {
  const first = String(firstName || '').trim();
  const last = String(lastName || '').trim();
  const outside = Boolean(outsideUs);
  return {
    full_name: `${first} ${last}`.trim(),
    first_name: first,
    last_name: last,
    city: String(city || '').trim(),
    state: outside ? null : (state || null),
    country: outside ? (country || null) : START_US_COUNTRY,
    birth_year: Number(year),
    birthday: birthdayValue(year, month, day),
  };
}

/** Implicit OAuth authorize URL. Matches the site client, which does not use PKCE. */
export function oauthAuthorizeUrl({ supabaseUrl, provider, redirectTo } = {}) {
  const url = new URL('/auth/v1/authorize', supabaseUrl);
  url.searchParams.set('provider', provider);
  url.searchParams.set('redirect_to', redirectTo);
  if (provider === 'google') url.searchParams.set('prompt', 'select_account');
  if (provider === 'facebook') url.searchParams.set('scopes', 'email,public_profile');
  return url.toString();
}

export function profilePatchFromMetadata(meta) {
  return {
    full_name: meta.full_name,
    first_name: meta.first_name,
    last_name: meta.last_name,
    city: meta.city,
    state: meta.state,
    country: meta.country,
    birth_year: meta.birth_year,
    birthday: meta.birthday,
  };
}
