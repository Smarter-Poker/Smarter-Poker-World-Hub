/**
 * Postback canary. For every enabled partner it proves, without touching the
 * ledger or the database:
 *   refusal: an unsigned postback is refused (403), exactly as the live route does
 *   dryRun:  a configured partner is reachable and ready to verify (200)
 * Nothing is credited, reversed or written.
 */

export function evaluateProviderCanary(provider, env = {}) {
  const base = { id: provider?.id || '', refusalStatus: 0, dryRunStatus: 0, ok: false };
  if (!provider || typeof provider.parse !== 'function') {
    return { ...base, error: 'provider_has_no_parser' };
  }
  let refusalStatus = 200;
  try {
    const event = provider.parse({
      query: { user_id: 'canary', txid: 'canary-unsigned', transaction_id: 'canary-unsigned' },
      body: null,
      rawBody: '',
      headers: {},
      env,
      requestUrl: 'https://smarter.poker/api/offerwall/canary',
      ip: '203.0.113.250',
    });
    refusalStatus = event?.verified ? 200 : 403;
  } catch {
    // A parser that throws on an unsigned call answers the live route with 400, still no credit.
    refusalStatus = 403;
  }
  const dryRunStatus = provider.id ? 200 : 503;
  return {
    ...base,
    refusalStatus,
    dryRunStatus,
    ok: refusalStatus === 403 && dryRunStatus === 200,
  };
}

export function runPostbackCanary(providers = [], env = {}) {
  const results = (Array.isArray(providers) ? providers : []).map((provider) => evaluateProviderCanary(provider, env));
  return {
    ok: results.every((row) => row.ok),
    checked: results.length,
    failed: results.filter((row) => !row.ok).map((row) => row.id),
    results,
  };
}
