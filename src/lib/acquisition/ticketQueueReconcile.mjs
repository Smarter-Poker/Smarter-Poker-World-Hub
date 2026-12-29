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
 *      - Players refused when they accept the Club Arena terms
 */

import { sendMetaCrmConversion, sendMetaEventByName, splitFullName } from '../meta/conversionsApi.mjs';
import { claimMetaConversionReceipt, markMetaConversionReceiptSent } from '../meta/capiReceipts.mjs';

const PLACEHOLDER_HANDLE_RE = /^Player[0-9a-f]{8,}$/i;

export async function reconcileTicketQueueStatuses(supabase, { limit = 100, backfillDays = 14 } = {}) {
  const out = { scanned: 0, updated: 0, backfilled: 0, clubJoinedSynced: 0, phoneVerifiedSynced: 0, firstHandSynced: 0 };
  if (!supabase || typeof supabase.from !== 'function') return out;

  // Step 0: Backfill any club_invite_attributions rows from the last 14 days
  // that have a real (non-placeholder) profile but are missing from
  // club_invite_ticket_queue (e.g., pre-PR #4376 auto-confirmed email signups).
  try {
    const cutoffIso = new Date(Date.now() - Math.max(1, backfillDays) * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentAttrs } = await supabase
      .from('club_invite_attributions')
      .select('user_id, club_id, code, inviter_id, claimed_at')
      .gte('claimed_at', cutoffIso)
      .not('user_id', 'is', null)
      .order('claimed_at', { ascending: false })
      .limit(Math.max(1, Math.min(limit, 200)));

    if (Array.isArray(recentAttrs) && recentAttrs.length > 0) {
      const attrUserIds = [...new Set(recentAttrs.map((a) => a?.user_id).filter(Boolean))];
      const existingPairs = new Set();
      const attrProfiles = new Map();
      const attrMembers = new Set();
      for (let start = 0; start < attrUserIds.length; start += 50) {
        const batch = attrUserIds.slice(start, start + 50);
        const [qRes, pRes, mRes] = await Promise.all([
          supabase.from('club_invite_ticket_queue').select('user_id, invite_code').in('user_id', batch).then((r) => r).catch(() => ({ data: [] })),
          supabase.from('profiles').select('id, username, full_name, phone_verified, is_horse').in('id', batch).then((r) => r).catch(() => ({ data: [] })),
          supabase.from('club_members').select('user_id, club_id').in('user_id', batch).then((r) => r).catch(() => ({ data: [] })),
        ]);
        for (const q of qRes?.data || []) {
          if (q?.user_id && q?.invite_code) existingPairs.add(`${q.user_id}:${String(q.invite_code).toUpperCase()}`);
        }
        for (const p of pRes?.data || []) {
          if (p?.id) attrProfiles.set(p.id, p);
        }
        for (const m of mRes?.data || []) {
          if (m?.user_id && m?.club_id) attrMembers.add(`${m.user_id}:${m.club_id}`);
        }
      }
      const nowIso = new Date().toISOString();
      for (const a of recentAttrs) {
        const code = String(a?.code || '').trim().toUpperCase();
        if (!a?.user_id || !a?.club_id || !code) continue;
        const pairKey = `${a.user_id}:${code}`;
        if (existingPairs.has(pairKey)) continue;
        const prof = attrProfiles.get(a.user_id);
        if (!prof || prof.is_horse === true) continue;
        const uname = String(prof.username || '').trim();
        if (!uname || PLACEHOLDER_HANDLE_RE.test(uname)) continue;
        const { error: insErr } = await supabase
          .from('club_invite_ticket_queue')
          .upsert({
            user_id: a.user_id,
            club_id: a.club_id,
            invite_code: code,
            inviter_id: a.inviter_id || null,
            username: uname,
            display_name: prof.full_name || null,
            club_joined: attrMembers.has(`${a.user_id}:${a.club_id}`),
            phone_verified: prof.phone_verified === true,
            ticket_status: 'pending',
            updated_at: nowIso,
          }, { onConflict: 'user_id,invite_code' });
        if (!insErr) {
          existingPairs.add(pairKey);
          out.backfilled += 1;
        }
      }
    }
  } catch { /* non-blocking attribution backfill */ }

  const { data: rows, error } = await supabase
    .from('club_invite_ticket_queue')
    .select('id, user_id, club_id, invite_code, auth_method, utm_source, utm_campaign, utm_content, club_joined, phone_verified, first_hand_played')
    .or('club_joined.eq.false,phone_verified.eq.false,first_hand_played.eq.false')
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 250)));

  if (error || !Array.isArray(rows) || rows.length === 0) return out;
  out.scanned = rows.length;

  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const memberRows = [];
  const profileRows = [];
  const handRows = [];
  const statRows = [];
  for (let start = 0; start < userIds.length; start += 50) {
    const batch = userIds.slice(start, start + 50);
    const [membersRes, profilesRes, handsRes, statsRes] = await Promise.all([
      supabase
        .from('club_members')
        .select('user_id, club_id, hands_played')
        .in('user_id', batch)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('profiles')
        .select('id, phone_verified, total_hands_played, email, full_name, phone, city, state, country')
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
      supabase
        .from('ca_hand_player_stat')
        .select('user_id')
        .in('user_id', batch)
        .limit(500)
        .then((r) => r)
        .catch(() => ({ data: [] })),
    ]);
    if (Array.isArray(membersRes?.data)) memberRows.push(...membersRes.data);
    if (Array.isArray(profilesRes?.data)) profileRows.push(...profilesRes.data);
    if (Array.isArray(handsRes?.data)) handRows.push(...handsRes.data);
    if (Array.isArray(statsRes?.data)) statRows.push(...statsRes.data);
  }

  const memberPairs = new Set();
  const playedUsers = new Set();
  const profileById = new Map();
  for (const m of memberRows) {
    if (m?.user_id && m?.club_id) memberPairs.add(`${m.user_id}:${m.club_id}`);
    if (m?.user_id && Number(m.hands_played || 0) > 0) playedUsers.add(m.user_id);
  }
  for (const p of profileRows) {
    if (p?.id) {
      profileById.set(p.id, p);
      if (Number(p.total_hands_played || 0) > 0) playedUsers.add(p.id);
    }
  }
  for (const h of handRows) {
    if (h?.user_id) playedUsers.add(h.user_id);
  }
  for (const s of statRows) {
    if (s?.user_id) playedUsers.add(s.user_id);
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
      if (patch.club_joined) {
        out.clubJoinedSynced += 1;
        try {
          await supabase.from('club_invite_funnel_events').insert({
            invite_code: row.invite_code || 'ZG9YGMZ',
            step: 'club_joined',
            provider: row.auth_method || null,
            utm_source: row.utm_source || null,
            utm_campaign: row.utm_campaign || null,
            utm_content: row.utm_content || null,
            session_hash: `reconcile_club_${row.user_id}`,
          });
        } catch { /* non-blocking funnel telemetry */ }
      }
      if (patch.phone_verified) out.phoneVerifiedSynced += 1;
      if (patch.first_hand_played) {
        out.firstHandSynced += 1;
        try {
          await supabase.from('club_invite_funnel_events').insert({
            invite_code: row.invite_code || 'ZG9YGMZ',
            step: 'first_hand',
            provider: row.auth_method || null,
            utm_source: row.utm_source || null,
            utm_campaign: row.utm_campaign || null,
            utm_content: row.utm_content || null,
            session_hash: `reconcile_hand_${row.user_id}`,
          });
        } catch { /* non-blocking funnel telemetry */ }
        // Close the Meta ad-optimization loop: fire a deduplicated server-side
        // FirstHandPlayed CAPI event once per player so Meta optimizes for active players.
        try {
          const dedupeKey = `kc_first_hand_${row.user_id}`;
          const claim = await claimMetaConversionReceipt(supabase, {
            userId: row.user_id,
            eventName: 'FirstHandPlayed',
            dedupeKey,
            eventId: dedupeKey,
          });
          if (claim?.claimed && String(process.env.META_CAPI_TOKEN || '').trim()) {
            const prof = profileById.get(row.user_id) || {};
            const split = splitFullName(prof.full_name || '');
            const capiRes = await sendMetaEventByName({
              eventName: 'FirstHandPlayed',
              eventId: dedupeKey,
              userId: row.user_id,
              email: prof.email || undefined,
              phone: prof.phone || undefined,
              firstName: split.firstName || undefined,
              lastName: split.lastName || undefined,
              city: prof.city || undefined,
              state: prof.state || undefined,
              country: prof.country || undefined,
              eventSourceUrl: 'https://smarter.poker/hub/club-arena',
            });
            if (capiRes?.sent === true) {
              await markMetaConversionReceiptSent(supabase, {
                userId: row.user_id,
                eventName: 'FirstHandPlayed',
                dedupeKey,
              });
            }
          }
        } catch { /* non-blocking CAPI signal */ }
      }
    }
  }
  return out;
}

/**
 * True only when somebody whose one way in is this provider signed in after
 * `sinceMs`. An account that cannot be read proves nothing, so the caller still
 * reports the drop.
 */
async function providerStillSignsPeopleIn(supabase, users, provider, sinceMs) {
  if (typeof supabase?.auth?.admin?.getUserById !== 'function') return false;
  const ids = users
    .filter((u) => {
      const ways = u?.app_metadata?.providers;
      return u?.id && Array.isArray(ways) && ways.length === 1 && String(ways[0]).toLowerCase() === provider;
    })
    .slice(0, 100)
    .map((u) => u.id);
  for (let start = 0; start < ids.length; start += 10) {
    const seen = await Promise.all(ids.slice(start, start + 10).map(async (id) => {
      try {
        const { data, error } = await supabase.auth.admin.getUserById(id);
        return !error && Date.parse(data?.user?.last_sign_in_at || '') >= sinceMs;
      } catch {
        return false;
      }
    }));
    if (seen.includes(true)) return true;
  }
  return false;
}

// What /api/club-arena/accept-tos answers when it or the database will not take
// the revision the page sent. One player with an old tab open is ordinary. Two in
// two hours means nobody can get in: on 2026-12-23 the database moved to a new
// revision before the page did, three players were stuck, and no alert fired.
export const TERMS_REFUSAL_MESSAGE = 'Terms have changed. Refresh Club Arena before accepting';
const TERMS_REFUSAL_WINDOW_MS = 2 * 60 * 60 * 1000;
const TERMS_REFUSAL_PLAYERS = 2;

const EMAIL_STEP_MIN_ASKED = 3;
const EMAIL_STEP_GRACE_MS = 60 * 60 * 1000;

/**
 * Players asked for an email after an OAuth sign-in that shared none, and how
 * many new accounts still have none. The last hour is left out: they may still be
 * opening the confirmation link. Accounts are read only when enough were asked.
 */
async function readOauthEmailStep(supabase, authRows, nowMs) {
  const ripe = authRows.filter((r) => r?.section === 'oauth_no_email'
    && Date.parse(r.created_at) <= nowMs - EMAIL_STEP_GRACE_MS);
  // One person can reach the page several times; `attr` is their browser's own id.
  const asked = new Set(ripe.map((r, i) => /[?&]attr=([0-9a-f]+)/.exec(r.url || '')?.[1] || `row-${i}`)).size;
  const out = { asked24h: asked, unfinished24h: 0, error: null };
  if (asked < EMAIL_STEP_MIN_ASKED) return out;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .or('email.is.null,email.eq.') // handle_new_user stores '' for no email
      .gte('created_at', new Date(nowMs - 24 * 60 * 60 * 1000).toISOString())
      .lte('created_at', new Date(nowMs - EMAIL_STEP_GRACE_MS).toISOString())
      .limit(50);
    if (error) throw error;
    // The profile can lack an email the account has, so the account decides.
    for (const { id } of data || []) {
      const { data: found, error: userError } = await supabase.auth.admin.getUserById(id);
      if (userError) throw userError;
      const user = found?.user;
      if (user && !user.email && user.app_metadata?.provider !== 'phone') out.unfinished24h += 1;
    }
  } catch (error) {
    out.error = error;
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
  // Codes this run could not check, so their absence from `issues` means nothing.
  const unreadCodes = [];

  let capiTotal = 0;
  let capiSent = 0;
  let capiCrmQualified = 0;
  let capiCrmConverted = 0;
  let leadsUnmatchedOlder24h = 0;
  let leadsMissing24hFollowup = 0;
  let oauthTaps = 0;
  let oauthBlockedIab = 0;
  let oauthErrors = 0;
  let chipOffersPending7d = 0;
  let chipOffersClaimed7d = 0;
  let clientAuthErrors24h = 0;
  let termsRefusedPlayers2h = 0;
  let emailStep = { asked24h: 0, unfinished24h: 0 };

  if (supabase && typeof supabase.from === 'function') {
    const safeQuery = (fn) => {
      try {
        return Promise.resolve(fn()).catch((error) => ({ data: [], error }));
      } catch (error) {
        return Promise.resolve({ data: [], error });
      }
    };
    const cutoff7dMs = nowMs - 7 * 24 * 3600 * 1000;
    const [capiRes, leadsRes, funnelRes, offersRes, offersClaimedRes, crashRes, termsRes] = await Promise.all([
      safeQuery(() => supabase
        .from('meta_conversion_receipts')
        .select('event_name, dedupe_key, meta_sent')
        .gte('created_at', cutoff24h)
        .limit(500)),
      safeQuery(() => supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id, matched_user_id, followup_24h_email_id, created_at')
        .gte('created_at', cutoff7d)
        .lte('created_at', cutoff24h)
        .is('matched_user_id', null)
        .limit(500)),
      safeQuery(() => supabase
        .from('club_invite_funnel_events')
        .select('step, provider')
        .gte('created_at', cutoff24h)
        .limit(1000)),
      safeQuery(() => supabase
        .from('club_invite_chip_offers')
        .select('id, status')
        .gte('created_at', cutoff7d)
        .limit(500)),
      // 72h follow-up reminder emails convert offers 3-6 days after creation, so an
      // offer created >7d ago and claimed within the last 7d proves the claim path works.
      safeQuery(() => supabase
        .from('club_invite_chip_offers')
        .select('id, status, claimed_at')
        .gte('claimed_at', cutoff7d)
        .limit(500)),
      safeQuery(() => supabase
        .from('client_crash_log')
        .select('section, url, created_at')
        .eq('boundary', 'auth')
        .gte('created_at', cutoff24h)
        .limit(200)),
      safeQuery(() => supabase
        .from('client_error_events')
        .select('user_id')
        .eq('message', TERMS_REFUSAL_MESSAGE)
        .gte('received_at', new Date(nowMs - TERMS_REFUSAL_WINDOW_MS).toISOString())
        .limit(500)),
    ]);

    for (const r of capiRes?.data || []) {
      capiTotal += 1;
      if (r?.meta_sent === true) {
        capiSent += 1;
        if (r.dedupe_key === 'crm_qualified') capiCrmQualified += 1;
        if (r.dedupe_key === 'crm_converted') capiCrmConverted += 1;
      }
    }
    let usedLeadRpc = false;
    if (typeof supabase.rpc === 'function') {
      try {
        const { data: leadSum, error: leadRpcErr } = await supabase.rpc('fn_lead_pipeline_7d_summary', { p_window_days: 7 });
        if (!leadRpcErr && leadSum && typeof leadSum === 'object' && Number.isFinite(Number(leadSum.unmatchedOver24h))) {
          leadsUnmatchedOlder24h = Number(leadSum.unmatchedOver24h || 0);
          leadsMissing24hFollowup = Number(leadSum.unmatchedMissing24hFollowup || 0);
          usedLeadRpc = true;
        }
      } catch { /* fall back to direct meta_lead_ads_intake scan */ }
    }
    if (!usedLeadRpc) {
      for (const l of leadsRes?.data || []) {
        leadsUnmatchedOlder24h += 1;
        if (!l?.followup_24h_email_id) leadsMissing24hFollowup += 1;
      }
    }
    for (const f of funnelRes?.data || []) {
      if (f?.step === 'oauth_tap') oauthTaps += 1;
      else if (f?.step === 'oauth_blocked_iab') oauthBlockedIab += 1;
      else if (f?.step === 'oauth_error') oauthErrors += 1;
    }
    const claimedOfferIds7d = new Set();
    let claimedWithoutIdCreated = 0;
    let claimedWithoutIdWindow = 0;
    for (const o of offersRes?.data || []) {
      if (o?.status === 'pending') chipOffersPending7d += 1;
      else if (o?.status === 'claimed') {
        if (o.id) claimedOfferIds7d.add(String(o.id));
        else claimedWithoutIdCreated += 1;
      }
    }
    for (const o of offersClaimedRes?.data || []) {
      if (o?.status !== 'claimed') continue;
      if (o.claimed_at) {
        const claimedMs = Date.parse(o.claimed_at);
        if (!Number.isFinite(claimedMs) || claimedMs < cutoff7dMs) continue;
      }
      if (o.id) claimedOfferIds7d.add(String(o.id));
      else claimedWithoutIdWindow += 1;
    }
    chipOffersClaimed7d = claimedOfferIds7d.size + Math.max(claimedWithoutIdCreated, claimedWithoutIdWindow);
    termsRefusedPlayers2h = new Set((termsRes?.data || []).map((e) => e?.user_id).filter(Boolean)).size;
    const authRows = Array.isArray(crashRes?.data) ? crashRes.data : [];
    // A provider that shares no email is not an error: the callback page asks for
    // one. What can fail is that step, so it is measured by who never finished it.
    clientAuthErrors24h = authRows.filter((r) => r?.section !== 'oauth_no_email').length;
    emailStep = await readOauthEmailStep(supabase, authRows, nowMs);

    // A refused read counts as zero above, which is not proof that a problem ended.
    if (capiRes?.error) unreadCodes.push('meta_capi_zero_delivery', 'meta_capi_partial_failures');
    if (leadsRes?.error && !usedLeadRpc) unreadCodes.push('meta_lead_followups_stalled');
    if (funnelRes?.error) unreadCodes.push('oauth_error_spike');
    if (offersRes?.error || offersClaimedRes?.error) unreadCodes.push('chip_offers_zero_claims');
    if (termsRes?.error) unreadCodes.push('club_arena_terms_refused');
    if (crashRes?.error) unreadCodes.push('client_auth_errors_spike', 'oauth_email_step_failing');
    else if (emailStep.error) unreadCodes.push('oauth_email_step_failing');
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
  } else if (capiTotal >= 5 && (capiTotal - capiSent) >= 3) {
    issues.push({
      code: 'meta_capi_partial_failures',
      severity: 'warning',
      message: `Meta CAPI has ${capiTotal - capiSent}/${capiTotal} unsent receipts in the last ${windowHours}h (check META_CAPI_TOKEN expiry or Graph API errors).`,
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

  if (chipOffersPending7d >= 10 && chipOffersClaimed7d === 0) {
    issues.push({
      code: 'chip_offers_zero_claims',
      severity: 'warning',
      message: `${chipOffersPending7d} pending Kings Club chip offers in the last 7d with 0 claimed.`,
    });
  }

  if (clientAuthErrors24h >= 5) {
    issues.push({
      code: 'client_auth_errors_spike',
      severity: 'warning',
      message: `${clientAuthErrors24h} client-side signup/auth errors logged in the last ${windowHours}h.`,
    });
  }

  if (termsRefusedPlayers2h >= TERMS_REFUSAL_PLAYERS) {
    issues.push({
      code: 'club_arena_terms_refused',
      severity: 'critical',
      message: `${termsRefusedPlayers2h} players pressed Accept on the Club Arena terms in the last 2h and were refused, so they cannot get in. Compare the revision in the live page, /api/club-arena/accept-tos and fn_ca_accept_terms_revision.`,
    });
  }

  if (emailStep.asked24h >= EMAIL_STEP_MIN_ASKED && emailStep.unfinished24h >= emailStep.asked24h) {
    issues.push({
      code: 'oauth_email_step_failing',
      severity: 'critical',
      message: `${emailStep.asked24h} new players were asked to add an email after Facebook or Google sign-in in the last ${windowHours}h and none finished.`,
    });
  }

  // Zero-signup silence & provider-drop anomaly detection (daytime America/Chicago hours).
  let realSignups6h = null;
  let realSignups7d = null;
  let providerDrop = null;
  let signupsRead = false;
  let silenceChecked = false;
  if (supabase && typeof supabase.rpc === 'function') {
    try {
      const { data: rpcAct, error: rpcErr } = await supabase.rpc('fn_real_human_signup_activity', {
        p_window_days: 7,
        p_recent_limit: 50,
        p_exclude_example_domains: true,
      });
      if (!rpcErr && rpcAct && typeof rpcAct === 'object') {
        const users = Array.isArray(rpcAct.users) ? rpcAct.users : [];
        const cut6h = nowMs - 6 * 60 * 60 * 1000;
        const cut12h = nowMs - 12 * 60 * 60 * 1000;
        signupsRead = true;
        realSignups7d = Number(rpcAct.counts?.new_users_7d ?? users.length);
        realSignups6h = users.filter((u) => Date.parse(u?.created_at || '') >= cut6h).length;
        const last12hUsers = users.filter((u) => Date.parse(u?.created_at || '') >= cut12h);

        let chicagoHour = 12;
        try {
          chicagoHour = Number(
            new Intl.DateTimeFormat('en-US', {
              timeZone: 'America/Chicago',
              hour: 'numeric',
              hour12: false,
            }).format(new Date(nowMs)),
          );
        } catch { /* default midday */ }

        // Overnight silence is normal, so it is only judged in the daytime. A
        // signup in the last 6 hours ends the silence at any hour.
        silenceChecked = realSignups6h > 0 || (chicagoHour >= 9 && chicagoHour < 23);
        if (realSignups7d >= 10 && realSignups6h === 0 && chicagoHour >= 9 && chicagoHour < 23) {
          issues.push({
            code: 'signup_silence_6h',
            severity: 'warning',
            message: `Zero real human signups recorded in the last 6 hours during daytime Central hours (7d baseline: ${realSignups7d}).`,
          });
        }

        if (realSignups7d >= 10 && last12hUsers.length >= 5) {
          for (const prov of ['facebook', 'google']) {
            const count7d = users.filter((u) => String(u?.provider || '').toLowerCase() === prov).length;
            const share7d = count7d / Math.max(1, realSignups7d);
            const count12h = last12hUsers.filter((u) => String(u?.provider || '').toLowerCase() === prov).length;
            if (share7d >= 0.2 && count12h === 0) {
              // Twelve quiet hours are not a fault while people still sign in
              // through the provider. Signup can break on its own, so a day
              // without one is reported even then.
              const cut24h = nowMs - 24 * 60 * 60 * 1000;
              const count24h = users.filter((u) => String(u?.provider || '').toLowerCase() === prov
                && Date.parse(u?.created_at || '') >= cut24h).length;
              if (count24h > 0 && await providerStillSignsPeopleIn(supabase, users, prov, cut12h)) continue;
              providerDrop = prov;
              issues.push({
                code: `provider_drop_${prov}`,
                severity: 'warning',
                message: `${prov.charAt(0).toUpperCase() + prov.slice(1)} signups dropped to 0 over the last ${count24h > 0 ? 12 : 24}h despite ${last12hUsers.length} total signups in the last 12h (7d share: ${Math.round(share7d * 100)}%).`,
              });
            }
          }
        }
      }
    } catch { /* non-blocking anomaly probe */ }
  }
  if (!silenceChecked) unreadCodes.push('signup_silence_6h');
  if (!signupsRead) unreadCodes.push('provider_drop_facebook', 'provider_drop_google');

  return {
    ok: issues.length === 0,
    issues,
    unreadCodes,
    metrics: {
      capi: {
        tokenConfigured: capiTokenConfigured,
        total24h: capiTotal,
        sent24h: capiSent,
        crmQualified24h: capiCrmQualified,
        crmConverted24h: capiCrmConverted,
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
      signupVelocity: {
        realSignups6h,
        realSignups7d,
        providerDrop,
      },
      chipOffers: {
        pending7d: chipOffersPending7d,
        claimed7d: chipOffersClaimed7d,
      },
      clientAuthErrors: {
        total24h: clientAuthErrors24h,
      },
      emailStep: { asked24h: emailStep.asked24h, unfinished24h: emailStep.unfinished24h },
    },
  };
}

export async function flushPendingMetaCapiReceipts(
  supabase,
  { limit = 50, env = process.env, sendEventFn = sendMetaEventByName, nowMs = Date.now() } = {},
) {
  const out = { enabled: false, scanned: 0, sent: 0, failed: 0 };
  if (!String(env?.META_CAPI_TOKEN || '').trim() || !supabase || typeof supabase.from !== 'function') {
    return out;
  }
  out.enabled = true;
  // Meta Conversions API accepts events up to 7 days old; use 6.5 days for safety margin.
  const cutoffIso = new Date(nowMs - 6.5 * 24 * 60 * 60 * 1000).toISOString();
  const { data: receipts, error } = await supabase
    .from('meta_conversion_receipts')
    .select('user_id, event_name, dedupe_key, event_id, lead_id, created_at')
    .eq('meta_sent', false)
    .gte('created_at', cutoffIso)
    .order('created_at', { ascending: true })
    .limit(Math.max(1, Math.min(limit, 100)));

  if (error || !Array.isArray(receipts) || receipts.length === 0) return out;
  out.scanned = receipts.length;

  const userIds = [...new Set(receipts.map((r) => r?.user_id).filter(Boolean))];
  const profMap = new Map();
  for (let start = 0; start < userIds.length; start += 50) {
    const batch = userIds.slice(start, start + 50);
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, email, phone, full_name, city, state, country')
      .in('id', batch)
      .then((r) => r)
      .catch(() => ({ data: [] }));
    for (const p of profs || []) {
      if (p?.id) profMap.set(p.id, p);
    }
  }

  for (const row of receipts) {
    if (!row?.user_id || !row?.event_name || !row?.event_id) continue;
    const prof = profMap.get(row.user_id) || {};
    const split = splitFullName(prof.full_name || '');
    const createdSec = row.created_at ? Math.floor(new Date(row.created_at).getTime() / 1000) : undefined;
    try {
      const res = await sendEventFn({
        eventName: row.event_name,
        dedupeKey: row.dedupe_key,
        eventId: row.event_id,
        eventTime: createdSec,
        userId: row.user_id,
        email: prof.email || undefined,
        phone: prof.phone || undefined,
        firstName: split.firstName || undefined,
        lastName: split.lastName || undefined,
        city: prof.city || undefined,
        state: prof.state || undefined,
        country: prof.country || undefined,
        leadId: row.lead_id || undefined,
        eventSourceUrl: 'https://smarter.poker/auth/signup',
      });
      if (res?.sent === true) {
        await supabase
          .from('meta_conversion_receipts')
          .update({ meta_sent: true })
          .eq('user_id', row.user_id)
          .eq('event_name', row.event_name)
          .eq('dedupe_key', row.dedupe_key);
        out.sent += 1;
      } else {
        out.failed += 1;
      }
    } catch {
      out.failed += 1;
    }
  }
  return out;
}

/**
 * Hourly 6.5-day Meta Conversions API for CRM reconciliation (`action_source: 'system_generated'`).
 * Ensures every matched Meta Instant Form lead — including late phone-verified matches —
 * reports `QualifiedLead` (finished signup) and `ConvertedLead` (dual-verified or played >= 1 hand)
 * back to Meta Leads Center / Conversion Leads optimization, idempotently per user.
 */
export async function syncMetaCrmLeadConversions(
  supabase,
  { limit = 50, env = process.env, sendCrmFn = sendMetaCrmConversion, nowMs = Date.now() } = {},
) {
  const out = { enabled: false, scanned: 0, qualifiedSent: 0, convertedSent: 0, failed: 0, lastErrorCode: null };
  if (!String(env?.META_CAPI_TOKEN || '').trim() || !supabase || typeof supabase.from !== 'function') {
    return out;
  }
  out.enabled = true;
  const cutoffIso = new Date(nowMs - 6.5 * 24 * 60 * 60 * 1000).toISOString();
  const capped = Math.max(1, Math.min(Number(limit) || 50, 100));

  const { data: leads, error } = await supabase
    .from('meta_lead_ads_intake')
    .select('leadgen_id, matched_user_id, matched_at, created_at')
    .not('matched_user_id', 'is', null)
    .gte('created_at', cutoffIso)
    .order('created_at', { ascending: false })
    .limit(capped);

  if (error || !Array.isArray(leads) || leads.length === 0) return out;
  const validLeads = leads.filter((l) => l?.matched_user_id && /^[0-9]{6,32}$/.test(String(l?.leadgen_id || '').trim()));
  if (validLeads.length === 0) return out;
  out.scanned = validLeads.length;

  const userIds = [...new Set(validLeads.map((l) => l.matched_user_id))];
  const profMap = new Map();
  const sentQualified = new Set();
  const sentConverted = new Set();
  const firstHandUsers = new Set();

  for (let start = 0; start < userIds.length; start += 50) {
    const batch = userIds.slice(start, start + 50);
    const [profsRes, receiptsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, email, phone, full_name, city, state, country, phone_verified, email_verified, total_hands_played')
        .in('id', batch)
        .then((r) => r)
        .catch(() => ({ data: [] })),
      supabase
        .from('meta_conversion_receipts')
        .select('user_id, event_name, dedupe_key, meta_sent')
        .in('user_id', batch)
        .in('dedupe_key', ['crm_qualified', 'crm_converted', 'once'])
        .then((r) => r)
        .catch(() => ({ data: [] })),
    ]);
    for (const p of profsRes?.data || []) {
      if (p?.id) profMap.set(p.id, p);
    }
    for (const r of receiptsRes?.data || []) {
      if (!r?.user_id) continue;
      if (r.dedupe_key === 'crm_qualified' && r.meta_sent === true) sentQualified.add(r.user_id);
      if (r.dedupe_key === 'crm_converted' && r.meta_sent === true) sentConverted.add(r.user_id);
      if (r.event_name === 'FirstHandPlayed') firstHandUsers.add(r.user_id);
    }
  }

  for (const row of validLeads) {
    const uid = row.matched_user_id;
    const lid = String(row.leadgen_id).trim();
    const prof = profMap.get(uid) || {};
    const split = splitFullName(prof.full_name || '');
    const eventTs = row.matched_at || row.created_at;
    const eventSec = eventTs ? Math.floor(new Date(eventTs).getTime() / 1000) : undefined;

    if (!sentQualified.has(uid)) {
      const qEventId = `crm_qual_${lid}`;
      const qClaim = await claimMetaConversionReceipt(supabase, {
        userId: uid,
        eventName: 'CompleteRegistration',
        dedupeKey: 'crm_qualified',
        eventId: qEventId,
        leadId: lid,
      });
      if (!qClaim.duplicate) {
        try {
          const res = await sendCrmFn({
            stage: 'QualifiedLead',
            leadId: lid,
            eventId: qClaim.existingEventId || qEventId,
            eventTime: eventSec,
            userId: uid,
            email: prof.email || undefined,
            phone: prof.phone || undefined,
            firstName: split.firstName || undefined,
            lastName: split.lastName || undefined,
            city: prof.city || undefined,
            state: prof.state || undefined,
            country: prof.country || undefined,
          });
          if (res?.sent === true) {
            await markMetaConversionReceiptSent(supabase, {
              userId: uid,
              eventName: 'CompleteRegistration',
              dedupeKey: 'crm_qualified',
            });
            sentQualified.add(uid);
            out.qualifiedSent += 1;
          } else {
            out.failed += 1;
            if (res?.errorCode) out.lastErrorCode = res.errorCode;
          }
        } catch {
          out.failed += 1;
        }
      }
    }

    const isConverted = Boolean(
      (prof.phone_verified === true && prof.email_verified === true)
      || Number(prof.total_hands_played || 0) > 0
      || firstHandUsers.has(uid)
    );
    if (isConverted && !sentConverted.has(uid)) {
      const cEventId = `crm_conv_${lid}`;
      const cClaim = await claimMetaConversionReceipt(supabase, {
        userId: uid,
        eventName: 'FirstHandPlayed',
        dedupeKey: 'crm_converted',
        eventId: cEventId,
        leadId: lid,
      });
      if (!cClaim.duplicate) {
        try {
          const res = await sendCrmFn({
            stage: 'ConvertedLead',
            leadId: lid,
            eventId: cClaim.existingEventId || cEventId,
            eventTime: Math.floor(nowMs / 1000),
            userId: uid,
            email: prof.email || undefined,
            phone: prof.phone || undefined,
            firstName: split.firstName || undefined,
            lastName: split.lastName || undefined,
            city: prof.city || undefined,
            state: prof.state || undefined,
            country: prof.country || undefined,
          });
          if (res?.sent === true) {
            await markMetaConversionReceiptSent(supabase, {
              userId: uid,
              eventName: 'FirstHandPlayed',
              dedupeKey: 'crm_converted',
            });
            sentConverted.add(uid);
            out.convertedSent += 1;
          } else {
            out.failed += 1;
            if (res?.errorCode) out.lastErrorCode = res.errorCode;
          }
        } catch {
          out.failed += 1;
        }
      }
    }
  }

  return out;
}

export async function runTicketQueueReconcileAndAlerts(
  supabase,
  { recordHealthFn = null, env = process.env } = {},
) {
  const reconcile = await reconcileTicketQueueStatuses(supabase);
  const capiFlush = await flushPendingMetaCapiReceipts(supabase, { env });
  const crmSync = await syncMetaCrmLeadConversions(supabase, { env });
  const health = await evaluateSilentFunnelHealth(supabase, { env });
  // Runs when healthy too: that is what closes an alert whose problem has ended.
  const alertsRecorded = typeof recordHealthFn === 'function' ? await recordHealthFn(health) : 0;

  return { reconcile, capiFlush, crmSync, health, alertsRecorded };
}
