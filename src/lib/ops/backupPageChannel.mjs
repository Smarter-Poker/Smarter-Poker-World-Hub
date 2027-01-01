/**
 * Twilio-independent secondary outage page channels for `/api/cron/critical-pager`.
 *
 * Since Twilio SMS has been closed since December 6, Resend email was the single
 * active owner paging path during an outage. This module adds two independent,
 * best-effort redundant channels whenever a critical owner page is dispatched:
 *
 *   Channel A - Admin Web Push (`push_subscriptions`):
 *     When VAPID keys are configured, looks up active `push_subscriptions` for
 *     admin/owner accounts (`profiles.role IN ('admin', 'owner', 'super_admin')`,
 *     `profiles.is_admin = true`, or explicit `CRITICAL_PAGER_ADMIN_USER_IDS`)
 *     and sends the critical alert push directly to the owner's browser/PWA.
 *
 *   Channel B - Webhook Backup (`CRITICAL_ALERT_WEBHOOK_URL`):
 *     When `CRITICAL_ALERT_WEBHOOK_URL` is configured, POSTs
 *     `{ text, title, severity, subject, occurredAt }` with a strict 5,000 ms
 *     `AbortSignal.timeout`.
 *
 * ISOLATION CONTRACT:
 *   - Never throws.
 *   - Never logs, echoes, or returns secrets, VAPID keys, endpoints, or webhook URLs.
 *   - Callers treat results as best-effort redundant fan-out alongside Email so
 *     a missing env var or failed push/webhook NEVER consumes one of the 5
 *     `sp_critical_pages` delivery attempts or prevents Email delivery.
 */
import webpush from 'web-push';
import { buildWebPushPayload } from '../push/web-push.js';
import { validatePushEndpoint } from '../push/push-endpoint.js';

export const ADMIN_PAGE_ROLES = Object.freeze(['admin', 'owner', 'super_admin']);
export const WEBHOOK_TIMEOUT_MS = 5_000;
export const WEBPUSH_TIMEOUT_MS = 5_000;
export const WEBPUSH_TTL_SECONDS = 3_600;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const trim = (v) => (typeof v === 'string' ? v.trim() : '');

export function parseConfiguredAdminUserIds(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const seen = new Set();
  for (const token of raw.split(/[\s,]+/)) {
    const candidate = token.trim();
    if (UUID_RE.test(candidate)) seen.add(candidate.toLowerCase());
  }
  return [...seen];
}

function readVapidDetails(env = process.env) {
  const subject = trim(env?.VAPID_SUBJECT) || 'mailto:support@smarter.poker';
  const publicKey = trim(env?.VAPID_PUBLIC_KEY) || trim(env?.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = trim(env?.VAPID_PRIVATE_KEY);
  if (!publicKey || !privateKey) return { ok: false, reason: 'vapid_not_configured' };
  const clientKey = trim(env?.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  if (clientKey && clientKey !== publicKey) return { ok: false, reason: 'vapid_key_mismatch' };
  return { ok: true, subject, publicKey, privateKey };
}

function classifyTransportFailure(err, prefix) {
  const name = String(err?.name || '');
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (name === 'TimeoutError' || name === 'AbortError' || code === 'ETIMEDOUT' || /timed?\s?out|abort/i.test(msg)) {
    return `${prefix}_timeout`;
  }
  if (code === 'ECONNRESET') return `${prefix}_reset`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `${prefix}_dns_error`;
  if (code === 'ECONNREFUSED') return `${prefix}_refused`;
  return `${prefix}_network_error`;
}

function normalizeOccurredAt(detectedAt, nowMs = Date.now()) {
  const parsed = detectedAt ? Date.parse(String(detectedAt)) : Number.NaN;
  return new Date(Number.isFinite(parsed) ? parsed : nowMs).toISOString();
}

export function buildCriticalAlertWebhookBody(page, { nowMs = Date.now() } = {}) {
  const rawTitle = trim(page?.title) || 'Critical condition detected';
  const rule = trim(page?.rule) || 'critical_page';
  const occurredAt = normalizeOccurredAt(page?.detected_at, nowMs);
  const subject = `[Critical] Smarter.Poker: ${rawTitle}`.slice(0, 200);
  const text = `[CRITICAL] Smarter.Poker: ${rawTitle} (rule: ${rule}, detected: ${occurredAt})`;
  return {
    text,
    title: rawTitle,
    severity: 'critical',
    subject,
    occurredAt,
  };
}

async function resolveAdminUserIds(sb, env = process.env) {
  const ids = new Set(parseConfiguredAdminUserIds(env?.CRITICAL_PAGER_ADMIN_USER_IDS));
  if (!sb || typeof sb.from !== 'function') return [...ids];

  // Primary lookup: profiles.role IN ('admin', 'owner', 'super_admin')
  try {
    const { data: roleRows } = await sb
      .from('profiles')
      .select('id, role')
      .in('role', [...ADMIN_PAGE_ROLES])
      .limit(50);
    for (const row of roleRows || []) {
      if (row?.id && UUID_RE.test(String(row.id))) ids.add(String(row.id).toLowerCase());
    }
  } catch { /* non-fatal */ }

  // Secondary lookup: profiles.is_admin = true (matches adminRecipients in dailyDigest)
  try {
    const { data: flagRows } = await sb
      .from('profiles')
      .select('id, is_admin')
      .eq('is_admin', true)
      .limit(50);
    for (const row of flagRows || []) {
      if (row?.id && UUID_RE.test(String(row.id))) ids.add(String(row.id).toLowerCase());
    }
  } catch { /* non-fatal */ }

  return [...ids];
}

/**
 * Channel A: Direct VAPID Web Push to active admin/owner `push_subscriptions`.
 */
export async function sendAdminWebPushAlert(sb, page, {
  env = process.env,
  nowMs = Date.now(),
  sendNotificationImpl = (sub, body, options) => webpush.sendNotification(sub, body, options),
} = {}) {
  const vapid = readVapidDetails(env);
  if (!vapid.ok) {
    return { configured: false, ok: false, attempted: 0, sent: 0, failed: 0, reason: vapid.reason };
  }
  if (!sb || typeof sb.from !== 'function') {
    return { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'supabase_unavailable' };
  }

  try {
    const adminIds = await resolveAdminUserIds(sb, env);
    if (adminIds.length === 0) {
      return { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'no_admin_users' };
    }

    const { data: subs, error: subsErr } = await sb
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth, transport')
      // in-list: bounded to <= 100 admin/owner user ids
      .in('user_id', adminIds.slice(0, 100))
      .eq('is_active', true)
      .limit(100);

    if (subsErr) {
      return { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'subscriptions_read_failed' };
    }

    const validSubs = (subs || []).filter((sub) => {
      if (!sub || (sub.transport && sub.transport !== 'webpush')) return false;
      const p256dh = sub.p256dh || sub.keys?.p256dh;
      const auth = sub.auth || sub.keys?.auth;
      if (!sub.endpoint || !p256dh || !auth) return false;
      return validatePushEndpoint(sub.endpoint).ok;
    });

    if (validSubs.length === 0) {
      return { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'no_active_subscriptions' };
    }

    const occurredAt = normalizeOccurredAt(page?.detected_at, nowMs);
    const chicagoWhen = new Date(occurredAt).toLocaleString('en-US', {
      timeZone: 'America/Chicago',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    const rawTitle = trim(page?.title) || 'Critical condition detected';
    const rule = trim(page?.rule) || 'critical_page';

    const payload = buildWebPushPayload({
      title: `[Critical] ${rawTitle}`.slice(0, 120),
      body: `Rule: ${rule} - Detected ${chicagoWhen} Central.`,
      // The same page reaches the owner in Messenger (ownerMessenger.mjs).
      url: '/hub/messenger',
      tag: `sp-critical-page-${page?.id ?? rule}`,
      requireInteraction: true,
      data: {
        event: 'critical_page',
        pageId: page?.id ?? null,
        rule,
        occurredAt,
      },
    });
    const serialized = JSON.stringify(payload);

    let sent = 0;
    let failed = 0;
    let deactivated = 0;

    await Promise.all(validSubs.map(async (sub) => {
      const p256dh = sub.p256dh || sub.keys?.p256dh;
      const auth = sub.auth || sub.keys?.auth;
      try {
        await sendNotificationImpl(
          { endpoint: sub.endpoint, keys: { p256dh, auth } },
          serialized,
          {
            TTL: WEBPUSH_TTL_SECONDS,
            urgency: 'high',
            timeout: WEBPUSH_TIMEOUT_MS,
            vapidDetails: {
              subject: vapid.subject,
              publicKey: vapid.publicKey,
              privateKey: vapid.privateKey,
            },
          },
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode = Number(err?.statusCode) || 0;
        if ((statusCode === 404 || statusCode === 410) && sub.id) {
          deactivated += 1;
          try {
            await sb
              .from('push_subscriptions')
              .update({
                is_active: false,
                last_failure_reason: `expired_${statusCode}`,
                updated_at: new Date(nowMs).toISOString(),
              })
              .eq('id', sub.id);
          } catch { /* best-effort retirement */ }
        }
      }
    }));

    return {
      configured: true,
      ok: sent > 0,
      attempted: validSubs.length,
      sent,
      failed,
      ...(deactivated > 0 ? { deactivated } : {}),
    };
  } catch {
    return { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'webpush_unexpected_error' };
  }
}

function isAllowedWebhookUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Channel B: Redundant JSON webhook POST (`CRITICAL_ALERT_WEBHOOK_URL`) with
 * strict 5,000 ms `AbortSignal.timeout`. Never logs or returns the URL.
 */
export async function sendCriticalWebhookAlert(page, {
  env = process.env,
  nowMs = Date.now(),
  fetchImpl = fetch,
  timeoutMs = WEBHOOK_TIMEOUT_MS,
} = {}) {
  const webhookUrl = trim(env?.CRITICAL_ALERT_WEBHOOK_URL);
  if (!webhookUrl) {
    return { configured: false, ok: false, reason: 'webhook_not_configured' };
  }
  if (!isAllowedWebhookUrl(webhookUrl)) {
    return { configured: true, ok: false, reason: 'invalid_webhook_url' };
  }

  const body = buildCriticalAlertWebhookBody(page, { nowMs });
  try {
    const response = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response?.ok) {
      return { configured: true, ok: true, status: Number(response.status) || 200 };
    }
    const status = Number(response?.status) || 0;
    return {
      configured: true,
      ok: false,
      status,
      reason: status ? `webhook_http_${status}` : 'webhook_http_error',
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      reason: classifyTransportFailure(err, 'webhook'),
    };
  }
}

/**
 * Dispatches both backup channels in parallel for an owner critical page.
 * Never throws; never exposes credentials or URLs.
 */
export async function dispatchBackupPage(sb, page, opts = {}) {
  const [webPushSettled, webhookSettled] = await Promise.allSettled([
    sendAdminWebPushAlert(sb, page, opts),
    sendCriticalWebhookAlert(page, opts),
  ]);
  const webPush = webPushSettled.status === 'fulfilled'
    ? webPushSettled.value
    : { configured: true, ok: false, attempted: 0, sent: 0, failed: 0, reason: 'webpush_unexpected_error' };
  const webhook = webhookSettled.status === 'fulfilled'
    ? webhookSettled.value
    : { configured: true, ok: false, reason: 'webhook_unexpected_error' };
  return {
    delivered: Boolean(webPush.ok || webhook.ok),
    webPush,
    webhook,
  };
}
