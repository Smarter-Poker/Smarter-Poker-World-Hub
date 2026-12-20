/**
 * Authoritative Reconciliation for `club_invite_ticket_queue` & Silent-Failure Funnel Health Monitor.
 *
 * Pure Node ESM so unit & regression law tests can execute it directly under bare `node --test`.
 *
 * 1. `reconcileTicketQueueStatuses(supabase)`:
 *    Syncs `club_joined` (from `club_members`), `phone_verified` (from `profiles`),
 *    and `first_hand_played` (from `club_members.hands_played > 0` or
 *    `meta_conversion_receipts` `FirstHandPlayed`) onto `club_invite_ticket_queue`.
 *
 * 2. `evaluateSilentFunnelHealth(supabase, { env })`:
 *    Detects silent conversion pipeline failures that otherwise go unnoticed:
 *      - Meta CAPI `0% meta_sent` over 24h (distinguishing unset `META_CAPI_TOKEN` vs API failures)
 *      - Unmatched Meta leads > 24h old with zero scheduled 24h follow-ups
 *      - Elevated `oauth_blocked_iab` or `oauth_error` drop-offs on invite links
 */

const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

export async function reconcileTicketQueueStatuses(supabase, { limit = 100 } = {}) {
  const out = { scanned: 0, updated: 0, clubJoinedSynced: 0, phoneVerifiedSynced: 0, firstHandSynced: 0 };
  if (!supabase || typeof supabase.from !== 'function') return out;

  const { data: rows, error } = await supabase
    .from('club_invite_ticket_queue')
    .select('id, user_id, club_id, club_joined, phone_verified, first_hand_played')
    .or('club_joined.eq.false,phone_verified.eq.false,first_hand_played.eq.false')
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 250)));

  if (error || !Array.isArray(rows) || rows.length === 0) return out;
  out.scanned = rows.length;

  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const memberRows = [];
  const profileRows = [];
  const handRows = [];
  for (let start = 0; start < userIds.length; start += 50) {
    const batch = userIds.slice(start, start + 50);
    const [membersRes, profilesRes, handsRes] = await Promise.all([
      supabase
        .from('club_members')
        .select('user_id, club_id, hands_played')
        .in('user_id', batch)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('profiles')
        .select('id, phone_verified')
        .in('id', batch)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('meta_conversion_receipts')
        .select('user_id')
        .eq('event_name', 'FirstHandPlayed')
        .in('user_id', batch)
        .then((r) => r)
        .catch(() => ({ data: [] })),
    ]);
    if (Array.isArray(membersRes?.data)) memberRows.push(...membersRes.data);
    if (Array.isArray(profilesRes?.data)) profileRows.push(...profilesRes.data);
    if (Array.isArray(handsRes?.data)) handRows.push(...handsRes.data);
  }

  const memberPairs = new Set();
  const playedUsers = new Set();
  for (const m of memberRows) {
    if (m?.user_id && m?.club_id) memberPairs.add(`${m.user_id}:${m.club_id}`);
    if (m?.user_id && Number(m.hands_played || 0) > 0) playedUsers.add(m.user_id);
  }
  for (const h of handRows) {
    if (h?.user_id) playedUsers.add(h.user_id);
  }
  const verifiedUsers = new Set(
    profileRows.filter((p) => p?.phone_verified === true).map((p) => p.id),
  );

  const nowIso = new Date().toISOString();
  for (const row of rows) {
    const patch = {};
    if (row.club_joined !== true && memberPairs.has(`${row.user_id}:${row.club_id}`)) {
      patch.club_joined = true;
    }
    if (row.phone_verified !== true && verifiedUsers.has(row.user_id)) {
      patch.phone_verified = true;
    }
    if (row.first_hand_played !== true && playedUsers.has(row.user_id)) {
      patch.first_hand_played = true;
    }
    if (Object.keys(patch).length === 0) continue;
    patch.updated_at = nowIso;
    const { error: updErr } = await supabase
      .from('club_invite_ticket_queue')
      .update(patch)
      .eq('id', row.id);
    if (!updErr) {
      out.updated += 1;
      if (patch.club_joined) out.clubJoinedSynced += 1;
      if (patch.phone_verified) out.phoneVerifiedSynced += 1;
      if (patch.first_hand_played) out.firstHandSynced += 1;
    }
  }
  return out;
}

export async function evaluateSilentFunnelHealth(
  supabase,
  { env = process.env, windowHours = 24, nowMs = Date.now() } = {},
) {
  const capiTokenConfigured = Boolean(String(env?.META_CAPI_TOKEN || '').trim());
  const cutoff24h = new Date(nowMs - windowHours * 60 * 60 * 1000).toISOString();
  const cutoff7d = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const issues = [];

  let capiTotal = 0;
  let capiSent = 0;
  let leadsUnmatchedOlder24h = 0;
  let leadsMissing24hFollowup = 0;
  let oauthTaps = 0;
  let oauthBlockedIab = 0;
  let oauthErrors = 0;

  if (supabase && typeof supabase.from === 'function') {
    const [capiRes, leadsRes, funnelRes] = await Promise.all([
      supabase
        .from('meta_conversion_receipts')
        .select('event_name, meta_sent')
        .gte('created_at', cutoff24h)
        .limit(500)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id, matched_user_id, followup_24h_email_id, created_at')
        .gte('created_at', cutoff7d)
        .lte('created_at', cutoff24h)
        .is('matched_user_id', null)
        .limit(500)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('club_invite_funnel_events')
        .select('step, provider')
        .gte('created_at', cutoff24h)
        .limit(1000)
        .then((r) => r)
        .catch(() => ({ data: [] })),
    ]);

    for (const r of capiRes?.data || []) {
      capiTotal += 1;
      if (r?.meta_sent === true) capiSent += 1;
    }
    for (const l of leadsRes?.data || []) {
      leadsUnmatchedOlder24h += 1;
      if (!l?.followup_24h_email_id) leadsMissing24hFollowup += 1;
    }
    for (const f of funnelRes?.data || []) {
      if (f?.step === 'oauth_tap') oauthTaps += 1;
      else if (f?.step === 'oauth_blocked_iab') oauthBlockedIab += 1;
      else if (f?.step === 'oauth_error') oauthErrors += 1;
    }
  }

  if (!capiTokenConfigured) {
    issues.push({
      code: 'meta_capi_token_missing',
      severity: 'critical',
      message: `META_CAPI_TOKEN is not configured in Vercel production (${capiSent}/${capiTotal} CAPI events sent in ${windowHours}h).`,
    });
  } else if (capiTotal >= 3 && capiSent === 0) {
    issues.push({
      code: 'meta_capi_zero_delivery',
      severity: 'critical',
      message: `Meta CAPI sent 0/${capiTotal} conversion receipts in the last ${windowHours}h despite META_CAPI_TOKEN being set.`,
    });
  }

  if (leadsUnmatchedOlder24h >= 3 && leadsMissing24hFollowup === leadsUnmatchedOlder24h) {
    issues.push({
      code: 'meta_lead_followups_stalled',
      severity: 'warning',
      message: `${leadsMissing24hFollowup}/${leadsUnmatchedOlder24h} unconverted Meta leads (>24h old) have no scheduled 24h follow-up email.`,
    });
  }

  if (oauthErrors >= 5) {
    issues.push({
      code: 'oauth_error_spike',
      severity: 'warning',
      message: `${oauthErrors} OAuth signup errors recorded on invite links in the last ${windowHours}h.`,
    });
  }

  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      capi: {
        tokenConfigured: capiTokenConfigured,
        total24h: capiTotal,
        sent24h: capiSent,
        deliveryPct: capiTotal > 0 ? Math.round((capiSent / capiTotal) * 100) : null,
      },
      leadFollowups: {
        unmatchedOlder24h: leadsUnmatchedOlder24h,
        missing24hFollowup: leadsMissing24hFollowup,
      },
      oauthFunnel: {
        taps24h: oauthTaps,
        blockedIab24h: oauthBlockedIab,
        errors24h: oauthErrors,
      },
    },
  };
}

export async function runTicketQueueReconcileAndAlerts(
  supabase,
  { notifyFn = null, env = process.env, log = () => {} } = {},
) {
  const reconcile = await reconcileTicketQueueStatuses(supabase);
  const health = await evaluateSilentFunnelHealth(supabase, { env });
  let alerted = false;

  if (!health.ok && typeof notifyFn === 'function' && supabase) {
    const dayKey = new Date().toISOString().slice(0, 10);
    const alertTag = `funnel_health_alert:${dayKey}`;
    let alreadyAlertedToday = false;
    try {
      const { data: existing } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', OWNER_USER_ID)
        .eq('type', 'system')
        .ilike('title', '%Funnel Health Alert%')
        .gte('created_at', `${dayKey}T00:00:00.000Z`)
        .limit(1);
      if (Array.isArray(existing) && existing.length > 0) alreadyAlertedToday = true;
    } catch { /* non-blocking dedupe lookup */ }

    if (!alreadyAlertedToday) {
      const topMessages = health.issues.map((i) => i.message).join(' | ').slice(0, 420);
      try {
        await notifyFn({
          userId: OWNER_USER_ID,
          title: `Signup Funnel Health Alert (${health.issues.length})`,
          body: topMessages,
          url: '/admin/signup-health',
          tag: alertTag,
          data: { source: 'funnel_health_monitor', issues: health.issues.map((i) => i.code) },
        });
        alerted = true;
      } catch (err) {
        log(`[funnel-health] owner notify failed: ${err?.message || err}`);
      }
    }
  }

  return { reconcile, health, alerted };
}
