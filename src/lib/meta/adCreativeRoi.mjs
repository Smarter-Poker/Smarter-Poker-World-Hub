/**
 * Per-Ad-ID / Creative Real Player ROI Leaderboard & Unmapped Ad Detector
 * for /admin/signup-health and the Daily Operations Digest.
 *
 * Joins `meta_lead_ads_intake` (grouped by `ad_id` or `ad_name`) against
 * `club_members` (Kings Club), `profiles` (`phone_verified`, `email_verified`,
 * `total_hands_played`, `is_vip`), and `meta_conversion_receipts`
 * (`FirstHandPlayed`, `StartTrial`, `Purchase`) so the operator can rank Meta
 * ad creatives on real retained players & VIPs rather than raw clickers.
 */

import { createHash } from 'node:crypto';
import { inferKingsClubAdOfferFromCampaign } from '../acquisition/kingsClubAdOffers.mjs';

const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const SYNTHETIC_USER_RE = /^(deleted-|postdeploy|probe|smoke|crest[_-]?cert|certpost|certmiss|reels_qa|trivia_canary|codex-|synthetic|e2e)/i;
const NUMERIC_AD_ID_RE = /^\d{6,}$/;

function sha256Meta(normalized) {
  if (!normalized) return '';
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function normalizeEmailForMeta(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || !s.includes('@')) return '';
  return s;
}

function normalizePhoneForMeta(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `1${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return '';
}

function normalizeAlphaForMeta(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Pure Meta Customer List CSV builder (SHA-256 hashed PII + numeric value tier)
 * for high-value Lookalike Audience seeding. Zero plaintext PII ever emitted.
 */
export function buildMetaLookalikeCsv(rows = []) {
  const header = 'email,phone,fn,ln,ct,st,country,value';
  const lines = [header];
  const seenKeys = new Set();

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.is_horse === true) continue;
    const uname = String(row.username || '').trim();
    if (uname && SYNTHETIC_USER_RE.test(uname)) continue;

    const normEmail = normalizeEmailForMeta(row.email);
    const normPhone = normalizePhoneForMeta(row.phone);
    if (!normEmail && !normPhone) continue;

    const dedupeKey = `${normEmail}|${normPhone}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const fullName = String(row.full_name || '').trim();
    const parts = fullName ? fullName.split(/\s+/).filter(Boolean) : [];
    const fn = normalizeAlphaForMeta(row.first_name || parts[0] || '');
    const ln = normalizeAlphaForMeta(row.last_name || (parts.length > 1 ? parts.slice(1).join('') : ''));
    const ct = normalizeAlphaForMeta(row.city || '');
    const st = normalizeAlphaForMeta(row.state || '');
    const countryRaw = normalizeAlphaForMeta(row.country || 'us');
    const country = countryRaw.length === 2 ? countryRaw : 'us';

    const hands = Number(row.total_hands_played || 0);
    const value = row.is_vip === true ? 50 : (hands >= 50 ? 25 : 15);

    lines.push([
      sha256Meta(normEmail),
      sha256Meta(normPhone),
      sha256Meta(fn),
      sha256Meta(ln),
      sha256Meta(ct),
      sha256Meta(st),
      sha256Meta(country),
      String(value),
    ].map(csvCell).join(','));
  }

  return {
    csv: `${lines.join('\r\n')}\r\n`,
    rowCount: lines.length - 1,
  };
}

export async function buildAdIdRoiLeaderboard(supabase, { windowDays = 14, nowMs = Date.now() } = {}) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  const cutoffIso = new Date(nowMs - Math.max(1, windowDays) * 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data: leads, error } = await supabase
      .from('meta_lead_ads_intake')
      .select('ad_id, ad_name, offer_type, matched_user_id, welcome_email_sent_at, followup_24h_email_id')
      .gte('created_at', cutoffIso)
      .limit(1000);

    if (error || !Array.isArray(leads) || leads.length === 0) return [];

    const matchedIds = [...new Set(leads.map((l) => l?.matched_user_id).filter(Boolean))];
    const joinedSet = new Set();
    const verifiedSet = new Set();
    const dualVerifiedSet = new Set();
    const playedSet = new Set();
    const retainedSet = new Set();
    const vipOrPurchasedSet = new Set();

    if (matchedIds.length > 0) {
      for (let start = 0; start < matchedIds.length; start += 50) {
        const batch = matchedIds.slice(start, start + 50);
        const [membersRes, profilesRes, receiptsRes] = await Promise.all([
          Promise.resolve(
            supabase
              .from('club_members')
              .select('user_id, hands_played')
              .eq('club_id', KINGS_CLUB_UUID)
              .in('user_id', batch),
          ).catch(() => ({ data: [] })),
          Promise.resolve(
            supabase
              .from('profiles')
              .select('id, phone_verified, email_verified, total_hands_played, is_vip')
              .in('id', batch),
          ).catch(() => ({ data: [] })),
          Promise.resolve(
            supabase
              .from('meta_conversion_receipts')
              .select('user_id, event_name')
              .in('event_name', ['FirstHandPlayed', 'Purchase', 'StartTrial'])
              .in('user_id', batch),
          ).catch(() => ({ data: [] })),
        ]);

        for (const m of membersRes?.data || []) {
          if (!m?.user_id) continue;
          joinedSet.add(m.user_id);
          const clubHands = Number(m.hands_played || 0);
          if (clubHands > 0) playedSet.add(m.user_id);
          if (clubHands >= 10) retainedSet.add(m.user_id);
        }
        for (const p of profilesRes?.data || []) {
          if (!p?.id) continue;
          if (p.phone_verified === true) verifiedSet.add(p.id);
          if (p.phone_verified === true && p.email_verified === true) dualVerifiedSet.add(p.id);
          const totalHands = Number(p.total_hands_played || 0);
          if (totalHands > 0) playedSet.add(p.id);
          if (totalHands >= 10) retainedSet.add(p.id);
          if (p.is_vip === true) vipOrPurchasedSet.add(p.id);
        }
        for (const h of receiptsRes?.data || []) {
          if (!h?.user_id) continue;
          if (h.event_name === 'Purchase' || h.event_name === 'StartTrial') {
            vipOrPurchasedSet.add(h.user_id);
          } else {
            playedSet.add(h.user_id);
          }
        }
      }
    }

    const byAd = new Map();
    for (const row of leads) {
      const cleanAdId = String(row?.ad_id || '').trim();
      const cleanAdName = String(row?.ad_name || '').trim();
      const cleanOffer = String(row?.offer_type || '').trim();
      const adKey = cleanAdId || cleanAdName || 'Unattributed';
      if (!byAd.has(adKey)) {
        byAd.set(adKey, {
          adId: adKey,
          adName: cleanAdName || adKey,
          offerType: cleanOffer || 'chips25',
          leads: 0,
          matchedSignups: 0,
          kingsClubJoined: 0,
          phoneVerified: 0,
          dualVerified: 0,
          firstHandPlayed: 0,
          retained10Hands: 0,
          vipOrPurchased: 0,
          followupsScheduled: 0,
        });
      }
      const bucket = byAd.get(adKey);
      if (cleanAdName && bucket.adName === bucket.adId) bucket.adName = cleanAdName;
      if (cleanOffer && cleanOffer === 'ticket35') bucket.offerType = 'ticket35';
      bucket.leads += 1;
      if (row?.followup_24h_email_id) bucket.followupsScheduled += 1;
      const uid = row?.matched_user_id;
      if (uid) {
        bucket.matchedSignups += 1;
        if (joinedSet.has(uid)) bucket.kingsClubJoined += 1;
        if (verifiedSet.has(uid)) bucket.phoneVerified += 1;
        if (dualVerifiedSet.has(uid)) bucket.dualVerified += 1;
        if (playedSet.has(uid)) bucket.firstHandPlayed += 1;
        if (retainedSet.has(uid)) bucket.retained10Hands += 1;
        if (vipOrPurchasedSet.has(uid)) bucket.vipOrPurchased += 1;
      }
    }

    return [...byAd.values()]
      .map((b) => ({
        ...b,
        joinRatePct: b.leads > 0 ? Math.round((b.kingsClubJoined / b.leads) * 100) : 0,
        retainedRatePct: b.leads > 0 ? Math.round((b.retained10Hands / b.leads) * 100) : 0,
      }))
      .sort((a, b) => b.kingsClubJoined - a.kingsClubJoined || b.matchedSignups - a.matchedSignups || b.leads - a.leads)
      .slice(0, 20);
  } catch {
    return [];
  }
}

/**
 * Detect any Meta `ad_id` that received leads in the window but has no explicit
 * entry in `club_invite_ad_offer_map`, so newly launched ads are immediately
 * visible to the owner instead of silently relying on the default offer.
 */
export async function detectUnmappedMetaAdIds(supabase, { windowDays = 14, nowMs = Date.now() } = {}) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  const cutoffIso = new Date(nowMs - Math.max(1, windowDays) * 24 * 60 * 60 * 1000).toISOString();
  try {
    const [leadsRes, mapRes] = await Promise.all([
      supabase
        .from('meta_lead_ads_intake')
        .select('ad_id, ad_name, offer_type')
        .gte('created_at', cutoffIso)
        .not('ad_id', 'is', null)
        .limit(500),
      supabase
        .from('club_invite_ad_offer_map')
        .select('ad_or_campaign_id')
        .limit(500),
    ]);
    if (leadsRes?.error || mapRes?.error) return [];
    const mappedSet = new Set(
      (Array.isArray(mapRes?.data) ? mapRes.data : [])
        .map((r) => String(r?.ad_or_campaign_id || '').trim())
        .filter(Boolean),
    );
    const unmapped = new Map();
    for (const row of leadsRes?.data || []) {
      const adId = String(row?.ad_id || '').trim();
      if (!adId || mappedSet.has(adId)) continue;
      if (!unmapped.has(adId)) {
        unmapped.set(adId, {
          adId,
          adName: String(row?.ad_name || '').trim() || null,
          defaultOffer: String(row?.offer_type || 'chips25').trim(),
          leads: 0,
        });
      }
      const entry = unmapped.get(adId);
      entry.leads += 1;
      if (!entry.adName && row?.ad_name) entry.adName = String(row.ad_name).trim();
    }
    return [...unmapped.values()]
      .sort((a, b) => b.leads - a.leads)
      .slice(0, 20);
  } catch {
    return [];
  }
}

function isNumericOnlyLabel(label, adId) {
  const clean = String(label || '').trim();
  if (!clean) return true;
  if (clean === String(adId || '').trim()) return true;
  return NUMERIC_AD_ID_RE.test(clean);
}

/**
 * Hydrate existing `source = 'auto_inferred'` rows in `club_invite_ad_offer_map`
 * whose `label` is still missing or numeric-only (e.g. a raw Meta ad ID) by
 * looking up the human-readable creative name from the Meta Graph API.
 *
 * Strictly guarded:
 *   - NEVER touches rows where `source !== 'auto_inferred'` (e.g. `'operator'`).
 *   - Bounded to `limit` lookups with a short timeout per call.
 *   - Best-effort and never throws.
 */
export async function hydrateNumericAutoInferredMetaAds(
  supabase,
  {
    rows = null,
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    accessToken = process.env.META_ACCESS_TOKEN || process.env.META_MARKETING_API_TOKEN || process.env.META_SYSTEM_USER_TOKEN || '',
    limit = 10,
    timeoutMs = 2500,
  } = {},
) {
  const token = String(accessToken || '').trim();
  if (!supabase || typeof supabase.from !== 'function' || !token || typeof fetchImpl !== 'function') {
    return { hydrated: [], checked: 0 };
  }
  try {
    let candidates = Array.isArray(rows) ? rows : null;
    if (!candidates) {
      const { data, error } = await supabase
        .from('club_invite_ad_offer_map')
        .select('ad_or_campaign_id, offer_type, label, source, created_at')
        .eq('source', 'auto_inferred')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error || !Array.isArray(data)) return { hydrated: [], checked: 0 };
      candidates = data.map((row) => ({
        adId: String(row?.ad_or_campaign_id || '').trim(),
        offerType: String(row?.offer_type || 'chips25').trim(),
        label: String(row?.label || '').trim() || null,
        source: String(row?.source || 'auto_inferred').trim(),
        createdAt: row?.created_at || null,
      }));
    }

    const targets = candidates
      .filter((r) => r && r.source === 'auto_inferred' && NUMERIC_AD_ID_RE.test(String(r.adId || '')) && isNumericOnlyLabel(r.label, r.adId))
      .slice(0, Math.max(1, Math.min(25, Number(limit) || 10)));

    if (targets.length === 0) return { hydrated: [], checked: 0 };

    const hydrated = [];
    for (const row of targets) {
      try {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        let resp;
        try {
          resp = await fetchImpl(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(row.adId)}?fields=name&access_token=${encodeURIComponent(token)}`,
            controller ? { signal: controller.signal } : undefined,
          );
        } finally {
          if (timer) clearTimeout(timer);
        }
        if (!resp || !resp.ok) continue;
        const body = await resp.json().catch(() => null);
        const resolvedName = String(body?.name || '').trim();
        if (!resolvedName || NUMERIC_AD_ID_RE.test(resolvedName)) continue;

        const inferredOffer = inferKingsClubAdOfferFromCampaign({
          utmCampaign: resolvedName,
          adName: resolvedName,
        }) || row.offerType || 'chips25';

        const { error: updErr } = await supabase
          .from('club_invite_ad_offer_map')
          .update({
            label: resolvedName.slice(0, 160),
            offer_type: inferredOffer,
          })
          .eq('ad_or_campaign_id', row.adId)
          .eq('source', 'auto_inferred');

        if (!updErr) {
          hydrated.push({
            adId: row.adId,
            label: resolvedName.slice(0, 160),
            offerType: inferredOffer,
          });
        }
      } catch {
        // Non-blocking: leave row untouched on network/timeout error
      }
    }

    return { hydrated, checked: targets.length };
  } catch {
    return { hydrated: [], checked: 0 };
  }
}

/**
 * Load `club_invite_ad_offer_map` rows created with `source = 'auto_inferred'`
 * in the last `windowDays` (default 7) so operators can quietly confirm or
 * override them to `source = 'operator'` in the Daily Digest review queue.
 * Read-only except optional bounded hydration of numeric-only auto_inferred
 * labels when a Meta Graph API token is configured. Never throws.
 */
export async function loadAutoInferredMetaAdMappings(
  supabase,
  { windowDays = 7, nowMs = Date.now(), hydrate = false, fetchImpl, accessToken } = {},
) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  const cutoffIso = new Date(nowMs - Math.max(1, windowDays) * 24 * 60 * 60 * 1000).toISOString();
  try {
    const { data, error } = await supabase
      .from('club_invite_ad_offer_map')
      .select('ad_or_campaign_id, offer_type, label, source, created_at')
      .eq('source', 'auto_inferred')
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return [];
    const items = data
      .map((row) => ({
        adId: String(row?.ad_or_campaign_id || '').trim(),
        offerType: String(row?.offer_type || 'chips25').trim(),
        label: String(row?.label || '').trim() || null,
        source: String(row?.source || 'auto_inferred').trim(),
        createdAt: row?.created_at || null,
      }))
      .filter((item) => item.adId.length > 0);

    if (hydrate && items.some((item) => isNumericOnlyLabel(item.label, item.adId))) {
      const res = await hydrateNumericAutoInferredMetaAds(supabase, {
        rows: items,
        ...(fetchImpl ? { fetchImpl } : {}),
        ...(accessToken !== undefined ? { accessToken } : {}),
      });
      if (Array.isArray(res?.hydrated) && res.hydrated.length > 0) {
        const byId = new Map(res.hydrated.map((h) => [h.adId, h]));
        for (const item of items) {
          const updated = byId.get(item.adId);
          if (updated) {
            item.label = updated.label;
            item.offerType = updated.offerType;
          }
        }
      }
    }

    return items;
  } catch {
    return [];
  }
}
