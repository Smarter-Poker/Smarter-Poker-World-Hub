// THE CREDENTIAL WATCH (2026-12-25).
//
// The World Hub's VERCEL_TOKEN and Printful token both died before anyone acted:
// each was noticed when something that needed it stopped. Once a day, inside the
// provider account watch, this asks each provider one question about the
// credential this deployment holds: do you still accept it, and until when?
//
//   accepted   the provider answered. A refusal of the PERMISSION is an answer:
//              the provider knew who was asking.
//   expiring   accepted, and the provider says it ends within 14 days.
//   rejected   the provider refused the credential itself, twice.
//   unknown    a timeout, a 5xx or anything else. Says nothing, changes nothing.
//
// One alert row per credential, for as long as it needs attention: problem_key
// names the credential, never the day, and the row is closed the first time the
// provider accepts it again. Each key goes only to the provider that issued it,
// in a header. No value, fragment or provider message is ever stored or logged.
//
// The two Supabase keys and the ones only the Mac holds are asked from there:
// Club Arena operations/ops-mac/credential_watch.py.

import { withDestination } from '../operationalAlerts.mjs';

export const CREDENTIAL_ALERT_SOURCE = 'worldhub.credential-watch';
export const CREDENTIAL_ALERT_NAME = 'CredentialNeedsRenewal';
export const EXPIRY_WARNING_DAYS = 14;
export const EXPIRING_SOON_DAYS = EXPIRY_WARNING_DAYS;
const DAY = 86_400_000;

/**
 * Safely parse a JWT `exp` claim (seconds since epoch) into milliseconds.
 * Never throws and never returns or logs any portion of the token.
 */
export function parseJwtExpMs(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    const exp = Number(payload?.exp);
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Parse a provider expiry header (GitHub `github-authentication-token-expiration`
 * or generic `x-token-expires-at`) into epoch milliseconds, or null.
 */
export function parseExpiryHeaderMs(res) {
  const ghRaw = res?.headers?.get?.('github-authentication-token-expiration');
  if (ghRaw) {
    const ms = Date.parse(
      String(ghRaw)
        .trim()
        .replace(/^(\S+) (\S+) UTC$/, '$1T$2Z')
        .replace(/^(\S+) (\S+) ([+-]\d\d)(\d\d)$/, '$1T$2$3:$4'),
    );
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  const genericRaw = res?.headers?.get?.('x-token-expires-at');
  if (genericRaw) {
    const num = Number(genericRaw);
    if (Number.isFinite(num) && num > 0) return num < 1e12 ? num * 1000 : num;
    const ms = Date.parse(String(genericRaw).trim());
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

/**
 * Resolve the earliest trustworthy expiry timestamp (ms) from explicit metadata,
 * provider-specific expiry extractor, response headers, or JWT `exp` claim.
 */
export function extractCredentialExpiryMs({ spec, key, res, body, metadata } = {}) {
  const candidates = [];
  const metaAt = metadata?.expiresAt ?? metadata?.expires_at;
  if (metaAt != null && metaAt !== '') {
    const ms = typeof metaAt === 'number' ? metaAt : Date.parse(String(metaAt));
    if (Number.isFinite(ms) && ms > 0) candidates.push(ms);
  }
  const specAt = spec?.expiry?.(res, body);
  if (Number.isFinite(specAt) && specAt > 0) candidates.push(specAt);
  const headerAt = parseExpiryHeaderMs(res);
  if (Number.isFinite(headerAt) && headerAt > 0) candidates.push(headerAt);
  const jwtAt = parseJwtExpMs(key);
  if (Number.isFinite(jwtAt) && jwtAt > 0) candidates.push(jwtAt);
  return candidates.length ? Math.min(...candidates) : null;
}

/**
 * Proactive expiry lead-time evaluation.
 * Emits `expiring_soon` (`verdict: 'expiring'`) when an accepted credential
 * expires within `leadDays` (default 14). Never downgrades already-rejected
 * (401/403) or unknown credentials.
 */
export function evaluateExpiryLeadTime({ verdict, expiresAt, now = Date.now(), leadDays = EXPIRING_SOON_DAYS } = {}) {
  if (verdict !== 'accepted') {
    return { verdict, expiryStatus: verdict === 'rejected' ? 'rejected' : 'unknown', daysRemaining: null };
  }
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return { verdict: 'accepted', expiryStatus: 'ok', daysRemaining: null };
  }
  const daysRemaining = Math.max(0, Math.ceil((expiresAt - now) / DAY));
  if (expiresAt <= now + leadDays * DAY) {
    return { verdict: 'expiring', expiryStatus: 'expiring_soon', daysRemaining };
  }
  return { verdict: 'accepted', expiryStatus: 'ok', daysRemaining };
}

const bearer = (key) => ({ Authorization: `Bearer ${key}` });
const github = {
  provider: 'github',
  url: 'https://api.github.com/rate_limit',
  headers: (key) => ({ ...bearer(key), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }),
  // "2027-01-31 05:00:00 UTC" or "2027-01-31 05:00:00 -0600"
  expiry: (res) => Date.parse(String(res.headers?.get?.('github-authentication-token-expiration') ?? '')
    .replace(/^(\S+) (\S+) UTC$/, '$1T$2Z').replace(/^(\S+) (\S+) ([+-]\d\d)(\d\d)$/, '$1T$2$3:$4')),
};
const resend = {
  provider: 'resend', url: 'https://api.resend.com/domains', headers: bearer,
  // A key that may only send mail is refused here with 401 and this name, and works.
  acceptedAnyway: (body) => body?.name === 'restricted_api_key',
};

/**
 * Every credential asked about: the variable, whose it is, and the lightest read
 * that proves it. Only ones the application uses: on the first live run two dead
 * keys that no code reads (OPENAI_API_KEY, AUTOFIX_GITHUB_TOKEN) opened alerts
 * nobody could act on.
 *
 * A dead credential is critical when money, orders or messages to players stop
 * without it, or the watch over the platform's accounts goes blind (GitHub, as
 * its 401 coverage gap already was). `severity: 'warning'` marks the ones that
 * stop only a report or an extra.
 */
export const CREDENTIALS = {
  VERCEL_TOKEN: {
    provider: 'vercel', url: 'https://api.vercel.com/v5/user/tokens/current', headers: bearer, severity: 'warning',
    // Vercel answers 403 for a dead token and for a missing permission; the body tells them apart.
    rejected: (status, body) => status === 401 || (status === 403 && (body?.error?.invalidToken === true || body?.error?.missingToken === true)),
    expiry: (_res, body) => Number(body?.token?.expiresAt),
    id: (body) => body?.token?.id,
  },
  GH_PAT: github,
  PRINTFUL_API_TOKEN: {
    provider: 'printful',
    url: 'https://api.printful.com/oauth/scopes',
    headers: bearer,
    // Checkout is fail-closed until PRINTFUL_AUTO_CONFIRM=true; a dead token
    // blocks live orders only when auto-confirm is enabled.
    severity: (env) => (String(env?.PRINTFUL_AUTO_CONFIRM || '').trim().toLowerCase() === 'true' ? 'critical' : 'warning'),
  },
  STRIPE_SECRET_KEY: { provider: 'stripe', url: 'https://api.stripe.com/v1/products?limit=1', headers: bearer },
  RESEND_API_KEY: resend,
  RESEND_BULK_API_KEY: resend,
  TWILIO_AUTH_TOKEN: {
    provider: 'twilio',
    needs: ['TWILIO_ACCOUNT_SID'],
    url: (env) => `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(env.TWILIO_ACCOUNT_SID.trim())}/IncomingPhoneNumbers.json?PageSize=1`,
    headers: (key, env) => ({ Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID.trim()}:${key}`)}` }),
  },
  ANTHROPIC_API_KEY: {
    provider: 'anthropic', severity: 'warning', url: 'https://api.anthropic.com/v1/models?limit=1',
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
  },
  XAI_API_KEY: { provider: 'xai', severity: 'warning', url: 'https://api.x.ai/v1/models', headers: bearer },
};

const value = (env, name) => String(env?.[name] || '').trim();

/** Ask one provider once. Never throws and never returns anything the provider said in words. */
async function askOnce(spec, key, env, fetchImpl, timeoutMs, metadata) {
  try {
    const res = await fetchImpl(typeof spec.url === 'function' ? spec.url(env) : spec.url, {
      headers: spec.headers(key, env), redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.json().catch(() => null);
    const refused = spec.rejected ? spec.rejected(res.status, body) : res.status === 401;
    if (refused && !spec.acceptedAnyway?.(body)) return { verdict: 'rejected', status: res.status };
    // 403 and 404 come from a provider that recognised the credential.
    if (!res.ok && !refused && ![403, 404].includes(res.status)) return { verdict: 'unknown', status: res.status };
    if (spec.rejected && res.status === 403) return { verdict: 'unknown', status: 403 };
    const at = extractCredentialExpiryMs({ spec, key, res, body, metadata });
    return { verdict: 'accepted', status: res.status, expiresAt: Number.isFinite(at) && at > 0 ? at : null, id: spec.id?.(body) ?? null };
  } catch {
    return { verdict: 'unknown', status: null };
  }
}

/** What each configured credential's provider says today. Variables that are not set are left out. */
export async function askProviders({ env = process.env, fetchImpl = globalThis.fetch, now = Date.now(), timeoutMs = 8000, confirmMs = 2000, metadataByName = {} } = {}) {
  const names = Object.keys(CREDENTIALS).filter((name) => value(env, name) && (CREDENTIALS[name].needs ?? []).every((n) => value(env, n)));
  return Promise.all(names.map(async (name) => {
    const spec = CREDENTIALS[name];
    const ask = () => askOnce(spec, value(env, name), env, fetchImpl, timeoutMs, metadataByName?.[name]);
    let answer = await ask();
    if (answer.verdict === 'rejected') { // one bad answer is not a dead key
      await new Promise((r) => setTimeout(r, confirmMs));
      const again = await ask();
      if (again.verdict !== 'rejected') answer = { ...again, verdict: again.verdict === 'accepted' ? 'accepted' : 'unknown' };
    }
    const lead = evaluateExpiryLeadTime({ verdict: answer.verdict, expiresAt: answer.expiresAt, now, leadDays: EXPIRING_SOON_DAYS });
    if (lead.verdict === 'expiring') {
      answer = { ...answer, verdict: 'expiring', expiryStatus: lead.expiryStatus, daysRemaining: lead.daysRemaining };
    } else if (lead.daysRemaining != null) {
      answer = { ...answer, expiryStatus: lead.expiryStatus, daysRemaining: lead.daysRemaining };
    }
    return { name, provider: spec.provider, ...answer };
  }));
}

const problemKey = (name) => `credential:world-hub:${name}`;

/** The alert events for today's answers. `open` holds the problem keys that are firing now. */
export function credentialAlerts(answers, open, env = process.env) {
  const events = [];
  for (const { name, provider, verdict, status, expiresAt } of answers) {
    const problem_key = problemKey(name);
    const event = { source: CREDENTIAL_ALERT_SOURCE, event_key: `${problem_key}:open`, alertname: CREDENTIAL_ALERT_NAME };
    const until = expiresAt ? new Date(expiresAt).toISOString() : null;
    const rawSeverity = CREDENTIALS[name].severity;
    const rejectedSeverity = typeof rawSeverity === 'function' ? rawSeverity(env) : (rawSeverity ?? 'critical');
    if (verdict === 'rejected' || verdict === 'expiring') {
      events.push({ ...event, status: 'firing', severity: verdict === 'rejected' ? rejectedSeverity : 'warning', payload: withDestination({
        problem_key, variable: name, provider, state: verdict, http_status: status,
        ...(verdict === 'expiring' ? { expiry_status: 'expiring_soon' } : {}),
        ...(until ? { expires_at: until } : {}),
        summary: verdict === 'rejected'
          ? `${provider} no longer accepts ${name} in the World Hub's production settings`
          : `${name} in the World Hub's production settings expires on ${until.slice(0, 10)}`,
        next_step: `Make a new ${provider} credential, replace ${name} in Vercel (hub-vanguard, Production), redeploy, then run /api/internal/provider-account-watch?trigger=on-demand. This row closes itself when ${provider} accepts it.`,
      }) });
    } else if (verdict === 'accepted' && open.has(problem_key)) {
      events.push({ ...event, status: 'resolved', severity: 'warning', payload: {
        problem_key, variable: name, provider, state: 'accepted', resolution: `${provider} accepts ${name} again`,
      } });
    }
  }
  return events;
}

/** The problem keys of this watch that are firing, or null when they cannot be read. */
async function openProblems({ url, key, fetchImpl }) {
  const query = new URLSearchParams({ select: 'event_key,payload->>problem_key', source: `eq.${CREDENTIAL_ALERT_SOURCE}`, status: 'eq.firing' });
  try {
    const res = await fetchImpl(`${url.replace(/\/$/, '')}/rest/v1/operational_alert_events?${query}`, {
      headers: { apikey: key, ...bearer(key) }, signal: AbortSignal.timeout(10_000),
    });
    const rows = res.ok ? await res.json() : null;
    return Array.isArray(rows) ? new Set(rows.map((r) => r.problem_key).filter(Boolean)) : null;
  } catch { return null; }
}

/**
 * Ask, then open or close the alerts.
 * @param {(events: object[]) => Promise<unknown>} record  writes the events to the alert store
 */
export async function runCredentialWatch({ env, fetchImpl, now, supabase, record, confirmMs }) {
  const answers = await askProviders({ env, fetchImpl, now, confirmMs });
  const open = await openProblems({ ...supabase, fetchImpl });
  const events = credentialAlerts(answers, open ?? new Set(), env);
  let recorded = 0;
  if (events.length) {
    try {
      const ids = await record(events);
      recorded = Array.isArray(ids) ? ids.length : 0;
    } catch (error) {
      console.warn('[credential-watch] alerts could not be recorded:', String(error?.message || error).slice(0, 160));
    }
  }
  return { answers, alerts: { attempted: events.length, recorded, open_rows_read: open !== null } };
}
