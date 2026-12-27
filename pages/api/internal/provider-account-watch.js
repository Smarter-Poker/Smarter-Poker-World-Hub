/**
 * PROVIDER ACCOUNT WATCH (2026-12-11, security swarm item 2).
 *
 * Daily on Open Claw (scripts/openclaw-cron-dispatcher.py) and on demand:
 *
 *   curl -sS -H "Authorization: Bearer $CRON_SECRET" \
 *     'https://smarter.poker/api/internal/provider-account-watch?trigger=on-demand'
 *
 * Reads the GitHub, Vercel and database account surface read-only with the
 * credentials this deployment already holds (src/lib/security/
 * providerAccountWatch.mjs) and hands one snapshot to
 * public.fn_provider_account_observe (Club Arena migration 20261212000543),
 * which keeps the baseline and raises Production Alerts for what is new,
 * changed or removed. The first run of each kind only records the baseline.
 *
 * Lives outside pages/api/cron/ because CLAUDE.md section 11.3 caps that
 * directory; it is authenticated exactly like a cron route (CRON_SECRET
 * bearer, constant time). The response carries counts, the kinds baselined
 * and the coverage (which endpoints answered and which permissions are
 * missing), never a token or a secret.
 */
import { validateCronAuth } from '../../../src/utils/cron-auth.js';
import { runProviderAccountWatch } from '../../../src/lib/security/providerAccountWatch.mjs';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let authorised = false;
  try {
    authorised = validateCronAuth(req);
  } catch {
    return res.status(503).json({ error: 'Cron authentication is not configured' });
  }
  if (!authorised) return res.status(401).json({ error: 'Unauthorized' });

  const trigger = req.query?.trigger === 'on-demand' ? 'on-demand' : 'scheduled';
  try {
    const { result, coverage, observed, events, coverageAlerts, credentials } = await runProviderAccountWatch({ trigger });
    return res.status(200).json({
      ok: true,
      trigger,
      run_id: result?.run_id ?? null,
      findings: result?.findings ?? null,
      baselined: result?.baselined ?? [],
      observed,
      events,
      complete: coverage.complete,
      gaps: coverage.gaps,
      denials: coverage.denials ?? {},
      endpoints: coverage.endpoints,
      coverage_alerts: coverageAlerts || { attempted: 0, recorded: 0 },
      // Each credential's name and its provider's answer; never a value.
      credentials: (credentials?.answers ?? []).map(({ name, provider, verdict, status, expiresAt }) => ({
        name, provider, verdict, status, expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      })),
      credential_alerts: credentials?.alerts ?? null,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err?.message || err).slice(0, 300) });
  }
}
