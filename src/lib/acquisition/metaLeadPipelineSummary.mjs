/**
 * Zero-PII Meta Lead Ads pipeline, client-side auth error breakdown, and
 * formula-safe campaign funnel CSV export helpers for /admin/signup-health.
 *
 * Privacy guarantee: never emits emails, names, phone numbers, user IDs,
 * leadgen IDs, or raw user-agent strings.
 */

function pct(numerator, denominator) {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  if (!Number.isFinite(numerator) || numerator < 0) return null;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

export function classifyAuthErrorBrowser(rawUa) {
  const ua = typeof rawUa === 'string' ? rawUa : '';
  if (!ua) return 'Unknown';
  if (/Instagram/i.test(ua)) return 'Instagram IAB';
  if (/FB_IAB|FBAN\/Messenger|MessengerForiOS|Orca-Android/i.test(ua)) return 'Messenger IAB';
  if (/FBAN|FBAV/i.test(ua)) return 'Facebook IAB';
  if (/(iPhone|iPad|iPod)/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS/i.test(ua)) return 'iOS Safari';
  if (/Android/i.test(ua) && /Chrome/i.test(ua)) return 'Android Chrome';
  return 'Desktop / Other';
}

const BROWSER_LABEL_TO_SLUG = Object.freeze({
  'Facebook IAB': 'fb_iab',
  'Instagram IAB': 'ig_iab',
  'Messenger IAB': 'msg_iab',
  'iOS Safari': 'ios_safari',
  'Android Chrome': 'android_chrome',
  'Desktop / Other': 'desktop',
  Unknown: 'unknown',
});

const BROWSER_SLUG_TO_LABEL = Object.freeze({
  fb_iab: 'Facebook IAB',
  ig_iab: 'Instagram IAB',
  msg_iab: 'Messenger IAB',
  ios_safari: 'iOS Safari',
  android_chrome: 'Android Chrome',
  desktop: 'Desktop / Other',
  unknown: 'Unknown',
});

export function encodeFunnelBrowserSessionHash(rawUa, rawHash = null) {
  const label = classifyAuthErrorBrowser(rawUa);
  const slug = BROWSER_LABEL_TO_SLUG[label] || 'unknown';
  const cleanHash = typeof rawHash === 'string' ? rawHash.trim().slice(0, 32) : '';
  return cleanHash ? `bw:${slug}:${cleanHash}` : `bw:${slug}`;
}

export function decodeFunnelBrowserBucket(sessionHash) {
  if (typeof sessionHash !== 'string' || !sessionHash.startsWith('bw:')) return null;
  const slug = sessionHash.slice(3).split(':')[0];
  return BROWSER_SLUG_TO_LABEL[slug] || null;
}

export function summarizeFunnelByBrowser(funnelRows = []) {
  const rows = Array.isArray(funnelRows) ? funnelRows : [];
  const buckets = new Map();
  for (const ev of rows) {
    const bucket = decodeFunnelBrowserBucket(ev?.session_hash);
    if (!bucket) continue;
    if (!buckets.has(bucket)) {
      buckets.set(bucket, {
        browser: bucket,
        click: 0,
        view_step1: 0,
        oauth_tap: 0,
        oauth_blocked_iab: 0,
        step2_reached: 0,
        signup_completed: 0,
      });
    }
    const row = buckets.get(bucket);
    const st = ev?.step;
    if (st && st in row) row[st] += 1;
  }
  return [...buckets.values()].sort(
    (a, b) => (b.view_step1 + b.click) - (a.view_step1 + a.click) || b.signup_completed - a.signup_completed,
  );
}

export function summarizeMetaLeadPipeline(rows, { nowMs = Date.now(), windowDays = 7 } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  let total = 0;
  let welcomeSent = 0;
  let followup24hScheduled = 0;
  let followup72hScheduled = 0;
  let matchedSignups = 0;
  let followupsCancelled = 0;
  let withPrefill = 0;
  let unmatchedOver24h = 0;
  const offerCounts = new Map();

  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    total += 1;
    if (row.welcome_email_sent_at) welcomeSent += 1;
    if (row.followup_24h_email_id) followup24hScheduled += 1;
    if (row.followup_72h_email_id) followup72hScheduled += 1;
    if (row.matched_user_id) {
      matchedSignups += 1;
    } else {
      const createdMs = Date.parse(row.created_at || '');
      if (Number.isFinite(createdMs) && createdMs <= cutoff24h) {
        unmatchedOver24h += 1;
      }
    }
    if (row.followups_cancelled_at) followupsCancelled += 1;
    if (row.encrypted_prefill) withPrefill += 1;
    const offerKey = typeof row.offer_type === 'string' && row.offer_type.trim()
      ? row.offer_type.trim().slice(0, 32)
      : 'unspecified';
    offerCounts.set(offerKey, (offerCounts.get(offerKey) || 0) + 1);
  }

  const byOffer = [...offerCounts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .map(([offerType, count]) => ({ offerType, count }));

  return {
    windowDays,
    total,
    welcomeSent,
    welcomeRatePct: pct(welcomeSent, total),
    followup24hScheduled,
    followup72hScheduled,
    followupScheduleRatePct: pct(followup24hScheduled, total),
    matchedSignups,
    matchRatePct: pct(matchedSignups, total),
    followupsCancelled,
    withPrefill,
    unmatchedOver24h,
    byOffer,
  };
}

export function summarizeClientAuthErrors(rows, { nowMs = Date.now(), windowDays = 7 } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  let total7d = 0;
  let total24h = 0;
  const flowCounts = new Map();
  const browserCounts = new Map();

  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    total7d += 1;
    const createdMs = Date.parse(row.created_at || '');
    if (Number.isFinite(createdMs) && createdMs >= cutoff24h) {
      total24h += 1;
    }
    const flow = typeof row.section === 'string' && row.section.trim()
      ? row.section.trim().slice(0, 48)
      : 'unknown';
    flowCounts.set(flow, (flowCounts.get(flow) || 0) + 1);

    const browser = classifyAuthErrorBrowser(row.user_agent);
    browserCounts.set(browser, (browserCounts.get(browser) || 0) + 1);
  }

  const byFlow = [...flowCounts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, 10)
    .map(([flow, count]) => ({ flow, count }));

  const byBrowser = [...browserCounts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .map(([browser, count]) => ({ browser, count }));

  return {
    windowDays,
    total7d,
    total24h,
    byFlow,
    byBrowser,
  };
}

function escapeCsvCell(value) {
  let str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCampaignFunnelCsv(campaigns = [], adIdLeaderboard = []) {
  const lines = [];
  lines.push([
    'section',
    'campaign_or_ad',
    'content_or_offer',
    'clicks',
    'step1_views',
    'oauth_taps',
    'step2_reached',
    'signups',
    'club_joined',
    'first_hand',
    'signup_to_first_hand_pct',
  ].join(','));

  for (const row of Array.isArray(campaigns) ? campaigns : []) {
    const signups = Number(row?.signup_completed || 0);
    const firstHand = Number(row?.first_hand || 0);
    const rate = signups > 0 ? Math.min(100, Math.round((firstHand / signups) * 100)) : 0;
    lines.push([
      'campaign',
      row?.campaign || 'direct',
      row?.content || 'default',
      Number(row?.click || 0),
      Number(row?.view_step1 || 0),
      Number(row?.oauth_tap || 0),
      Number(row?.step2_reached || 0),
      signups,
      Number(row?.club_joined || 0),
      firstHand,
      rate,
    ].map(escapeCsvCell).join(','));
  }

  for (const row of Array.isArray(adIdLeaderboard) ? adIdLeaderboard : []) {
    const signups = Number(row?.signups || row?.matchedSignups || 0);
    const firstHand = Number(row?.firstHandPlayed || 0);
    const rate = signups > 0 ? Math.min(100, Math.round((firstHand / signups) * 100)) : 0;
    lines.push([
      'meta_ad_creative',
      row?.adName || row?.adId || 'unknown',
      row?.offerType || 'unspecified',
      Number(row?.leads || 0),
      0,
      0,
      0,
      signups,
      Number(row?.kingsClubJoined || 0),
      firstHand,
      rate,
    ].map(escapeCsvCell).join(','));
  }

  return `${lines.join('\n')}\n`;
}

export function summarizeSmsOtpDelivery(otpLogs = [], receipts = [], { windowDays = 7 } = {}) {
  const logs = Array.isArray(otpLogs) ? otpLogs : [];
  const recs = Array.isArray(receipts) ? receipts : [];
  let sent = 0;
  let rateLimited = 0;
  let providerErrors = 0;
  const errorCounts = new Map();
  const otpSids = new Set();

  for (const row of logs) {
    if (!row || typeof row !== 'object') continue;
    const outcome = String(row.outcome || '').trim().toLowerCase();
    if (outcome === 'sent') sent += 1;
    else if (outcome === 'rate_limited') rateLimited += 1;
    if (row.provider_error_code) {
      providerErrors += 1;
      const code = String(row.provider_error_code).trim().slice(0, 32);
      if (code) errorCounts.set(code, (errorCounts.get(code) || 0) + 1);
    }
    const twilioSid = typeof row.twilio_sid === 'string' ? row.twilio_sid.trim() : '';
    if (twilioSid) otpSids.add(twilioSid);
  }

  const filterByOtpSid = otpSids.size > 0;
  let delivered = 0;
  let failed = 0;
  let matchedReceiptsTotal = 0;
  for (const r of recs) {
    if (!r || typeof r !== 'object') continue;
    const sid = typeof r.sid === 'string' ? r.sid.trim() : '';
    if (sid.startsWith('inbound-stop-')) continue;
    if (filterByOtpSid && sid && !otpSids.has(sid)) continue;
    matchedReceiptsTotal += 1;
    const st = String(r.status || '').trim().toLowerCase();
    if (st === 'delivered') delivered += 1;
    else if (st === 'failed' || st === 'undelivered') failed += 1;
    if (r.error_code) {
      const code = String(r.error_code).trim().slice(0, 32);
      if (code) errorCounts.set(code, (errorCounts.get(code) || 0) + 1);
    }
  }

  const resolvedReceipts = delivered + failed;
  const topErrorCodes = [...errorCounts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, 5)
    .map(([code, count]) => ({ code, count }));

  return {
    windowDays,
    logsTotal: logs.length,
    sent,
    rateLimited,
    providerErrors,
    receiptsTotal: matchedReceiptsTotal,
    delivered,
    failed,
    deliveryPct: pct(delivered, resolvedReceipts),
    topErrorCodes,
  };
}

/**
 * Probes retired from active production monitoring (e.g. removed third-party
 * error telemetry bridge and legacy video scraper heartbeat). Filtered from
 * active admin heartbeat tables so historical rows never surface as live faults.
 */
export const RETIRED_PROBE_NAMES = Object.freeze([
  'video-library-stale',
]);

const RETIRED_PROBE_SET = new Set(RETIRED_PROBE_NAMES);
const RETIRED_PROBE_SUFFIX_RE = /-signup-bridge$/i;

export function filterActiveProbeHeartbeats(rows = []) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => {
    const name = String(row?.probe_name || '').trim().toLowerCase();
    return Boolean(name) && !RETIRED_PROBE_SET.has(name) && !RETIRED_PROBE_SUFFIX_RE.test(name);
  });
}

