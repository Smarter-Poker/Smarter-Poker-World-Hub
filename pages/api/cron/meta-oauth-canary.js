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
import { alertEventKey, openFiringAlertIdsBySource, recordOperationalAlerts } from '../../../src/lib/operationalAlerts.mjs';
import { sendTransactionalEmail } from '../../../src/lib/email/transactionalEmail.mjs';

const PROBE_NAME = 'meta-oauth-canary';
const WATCHER_SILENCE_MS = 6 * 60 * 60 * 1000;
const DEFAULT_ALERT_EMAIL = 'support@smarter.poker';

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

  // Cloud failover watchdog: verify the Mac Studio Lead Watcher has talked to
  // Supabase recently (within 6h). Alerts the configured ops recipient if silent.
  if (supabase && typeof supabase.rpc === 'function') {
    try {
      const { data: leadHealth, error: lhErr } = await supabase.rpc('fn_service_lead_pipeline_health');
      if (lhErr) {
        report.warnings.push(`lead_pipeline_health_rpc_error:${lhErr.code || 'err'}`);
        console.warn('[meta-oauth-canary] fn_service_lead_pipeline_health error:', lhErr.message);
      } else if (leadHealth && typeof leadHealth === 'object') {
        report.checks.leadPipeline = leadHealth;
        const lastUsed = leadHealth.watcher_last_used_at ? new Date(leadHealth.watcher_last_used_at).getTime() : 0;
        const ageMs = lastUsed ? Date.now() - lastUsed : Infinity;
        if (Number(leadHealth.total_leads) > 0 && ageMs > WATCHER_SILENCE_MS) {
          const hrs = Number.isFinite(ageMs) ? Math.round(ageMs / 3600_000) : 'unknown';
          report.warnings.push(`mac_lead_watcher_silent_${hrs}h`);
          const dayBucket = new Date().toISOString().slice(0, 10);
          const alertRecipient = String(
            process.env.LEAD_WATCHER_ALERT_EMAIL ||
            process.env.OPS_ALERT_EMAIL ||
            process.env.OWNER_SIGNUP_ALERT_EMAIL ||
            DEFAULT_ALERT_EMAIL
          ).trim();
          const mailRes = await sendTransactionalEmail({
            to: alertRecipient,
            subject: `Smarter.Poker Lead Watcher Offline Warning (${hrs}h silent)`,
            text: `The Mac Studio Lead Watcher has not synced with Supabase for ${hrs} hours (last seen: ${leadHealth.watcher_last_used_at || 'never'}). Check the Mac Studio or run: bash ~/.smarter-poker/lead-watcher/install.sh`,
            html: `<p>The Mac Studio Lead Watcher has not synced with Supabase for <strong>${hrs} hours</strong> (last seen: ${leadHealth.watcher_last_used_at || 'never'}).</p><p>Check that the Mac Studio is awake and online, or run <code>bash ~/.smarter-poker/lead-watcher/install.sh</code>.</p>`,
            idempotencyKey: `lead-watcher-offline-${dayBucket}`,
          }).catch((e) => ({ ok: false, error: e?.message || 'send_threw' }));
          if (!mailRes?.ok) {
            console.warn('[meta-oauth-canary] offline alert email failed:', mailRes?.error || 'unknown');
          }
        }
      }
    } catch (err) {
      console.warn('[meta-oauth-canary] lead pipeline health check failed:', err?.message || err);
    }
  }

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
            ...(report.ok ? {} : { problem_key: `${PROBE_NAME}:${report.failures[0] || 'failed'}`.slice(0, 400) }),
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
  } else {
    try {
      const openIds = await openFiringAlertIdsBySource({
        source: PROBE_NAME,
        alertname: 'MetaOAuthCanaryFailed',
      });
      if (openIds.length > 0) {
        const dayBucket = new Date().toISOString().slice(0, 10);
        await recordOperationalAlerts([
          {
            source: PROBE_NAME,
            event_key: `${PROBE_NAME}:resolved:${dayBucket}`,
            alertname: 'MetaOAuthCanaryFailed',
            status: 'resolved',
            severity: 'info',
            payload: {
              resolves_event_ids: openIds,
              resolved_at: new Date().toISOString(),
              graphApiVersion: report.graphApiVersion,
              checks: report.checks,
              summary: 'Meta OAuth canary & Lead Watcher health verified clean.',
              runbook: 'docs/ops/meta-facebook-login-and-pixel.md',
            },
          },
        ]);
      }
    } catch (resolveErr) {
      console.warn('[meta-oauth-canary] operational alert resolution failed:', resolveErr?.message || resolveErr);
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
