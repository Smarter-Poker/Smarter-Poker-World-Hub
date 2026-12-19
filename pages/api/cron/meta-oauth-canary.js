/**
 * GET /api/cron/meta-oauth-canary
 *
 * Daily observation-only synthetic health probe verifying that Meta App
 * 838993589254717 remains Live, anonymous Facebook IAB OAuth returns no
 * "App not active" / "Feature Unavailable" errors, Graph API version has not
 * drifted, homepage Meta tags are intact, and /data-deletion returns HTTP 200.
 *
 * Scheduled via OpenClaw (`scripts/openclaw-cron-dispatcher.py` — never
 * vercel.json, which is capped at 16/16 crons). Records heartbeats in
 * `probe_heartbeats` and routes failures into `operational_alert_events`.
 */
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { runMetaOAuthCanary } from '../../../src/lib/meta/oauthCanary.mjs';
import { alertEventKey, recordOperationalAlerts } from '../../../src/lib/operationalAlerts.mjs';

const PROBE_NAME = 'meta-oauth-canary';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  let authorized = false;
  try {
    authorized = validateCronAuth(req);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'CRON_SECRET not configured' });
  }
  if (!authorized) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const probeInviteCode = (process.env.META_CANARY_INVITE_CODE || 'ZG9YGMZ').trim();
  const report = await runMetaOAuthCanary({ probeInviteCode });
  const supabase = getMetaServiceSupabase();

  if (supabase) {
    try {
      const { error: hbErr } = await supabase.from('probe_heartbeats').insert({
        probe_name: PROBE_NAME,
        status: report.ok ? 'ok' : 'failed',
        duration_ms: report.durationMs,
        details: {
          checks: report.checks,
          failures: report.failures,
          warnings: report.warnings,
          graphApiVersion: report.graphApiVersion,
        },
      });
      if (hbErr) {
        console.warn('[meta-oauth-canary] probe_heartbeats insert failed:', hbErr.message);
      }
    } catch (err) {
      console.warn('[meta-oauth-canary] probe_heartbeats threw:', err?.message || err);
    }
  }

  if (!report.ok || report.warnings.length > 0) {
    try {
      const alertStatus = report.ok ? 'info' : 'firing';
      const severity = report.ok ? 'warning' : 'critical';
      const dayBucket = new Date().toISOString().slice(0, 10);
      await recordOperationalAlerts([
        {
          source: PROBE_NAME,
          event_key: alertEventKey(`${PROBE_NAME}:${alertStatus}:${dayBucket}:${(report.failures[0] || report.warnings[0] || 'warn')}`),
          alertname: report.ok ? 'MetaOAuthCanaryWarning' : 'MetaOAuthCanaryFailed',
          status: alertStatus,
          severity,
          payload: {
            failures: report.failures,
            warnings: report.warnings,
            graphApiVersion: report.graphApiVersion,
            checks: report.checks,
            runbook: 'docs/ops/meta-facebook-login-and-pixel.md',
          },
        },
      ]);
    } catch (alertErr) {
      console.warn('[meta-oauth-canary] operational alert dispatch failed:', alertErr?.message || alertErr);
    }
  }

  return res.status(report.ok ? 200 : 500).json({
    ok: report.ok,
    probe: PROBE_NAME,
    durationMs: report.durationMs,
    graphApiVersion: report.graphApiVersion,
    checks: report.checks,
    failures: report.failures,
    warnings: report.warnings,
  });
}

export default withCronHealth('meta-oauth-canary', handler);
