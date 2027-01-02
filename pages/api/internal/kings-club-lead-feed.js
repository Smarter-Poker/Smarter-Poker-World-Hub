/**
 * POST /api/internal/kings-club-lead-feed
 *
 * Read-only internal feed for the owner's Mac Lead Watcher & Watchdog so direct
 * Website Conversion signups (where Meta sends players straight to /i/ZG9YGMZ
 * without an Instant Lead Form) still trigger real-time SMS alerts, daily
 * per-ad true-player scorecards, and silent-funnel / CAPI failure watchdogs.
 *
 * Auth: `x-lead-key` header (32-128 chars), verified against
 * `smarter_private.lead_capture_keys` via `service_role`-only RPC
 * `public.fn_service_lead_key_ok`. Fails closed (401) on missing/invalid key.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { hashEmailForCrm } from '../../../src/lib/meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../../../src/lib/meta/leadPhoneMatch.mjs';
import { buildStalledBreakdown, isDualVerifiedOfferStalled } from '../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

const SYNTHETIC_USERNAME_RE = /^(postdeploy|crest_cert|certchan|smoke_|canary_|test_cert|synthetic_)/i;
const SYNTHETIC_NAME_RE = /(post-deploy certification|customization certification|synthetic probe|canary test)/i;
const SYNTHETIC_EMAIL_RE = /(@example\.com|@smarter-probe\.|postdeploy|crest_cert|canary)/i;

export function isSyntheticProfileRow(row) {
  if (!row || typeof row !== 'object') return true;
  if (row.is_horse === true || row.is_anonymous === true) return true;
  const username = String(row.username || '').trim();
  const fullName = String(row.full_name || '').trim();
  const email = String(row.email || '').trim();
  if (username && SYNTHETIC_USERNAME_RE.test(username)) return true;
  if (fullName && SYNTHETIC_NAME_RE.test(fullName)) return true;
  if (email && SYNTHETIC_EMAIL_RE.test(email)) return true;
  return false;
}

function clampInt(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parseSinceIso(raw, defaultHours) {
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw.trim());
    if (Number.isFinite(ms)) {
      const oldestMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
      return new Date(Math.max(ms, oldestMs)).toISOString();
    }
  }
  return new Date(Date.now() - defaultHours * 60 * 60 * 1000).toISOString();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const leadKey = typeof req.headers['x-lead-key'] === 'string' ? req.headers['x-lead-key'].trim() : '';
  if (leadKey.length < 32 || leadKey.length > 128) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supabase = getMetaServiceSupabase();
  if (!supabase) {
    return res.status(503).json({ ok: false, error: 'Service unavailable' });
  }

  const { data: keyOk, error: keyErr } = await supabase.rpc('fn_service_lead_key_ok', { p_key: leadKey });
  if (keyErr || keyOk !== true) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'signups';

  if (action === 'signups') {
    const sinceIso = parseSinceIso(body.since, 24);
    const limit = clampInt(body.limit, 60, 1, 150);

    try {
      const { data: members, error: memErr } = await supabase
        .from('club_members')
        .select('user_id, created_at, joined_at, status, is_active')
        .eq('club_id', KINGS_CLUB_UUID)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(limit * 3);

      if (memErr) {
        return res.status(503).json({ ok: false, error: 'Failed to read Kings Club memberships' });
      }

      const memberRows = Array.isArray(members) ? members : [];
      const memberIds = Array.from(new Set(memberRows.map((m) => m.user_id).filter(Boolean)));

      const [{ data: manualReviewRows, error: mrErr }, { data: adMapRows, error: adMapErr }] = await Promise.all([
        supabase
          .from('club_invite_promo_offers')
          .select('id, user_id, offer_type, status, hold_reason, ad_id, created_at')
          .eq('status', 'manual_review')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('club_invite_ad_offer_map')
          .select('ad_or_campaign_id, offer_type, label')
          .limit(200),
      ]);
      if (mrErr || adMapErr) {
        return res.status(503).json({ ok: false, error: 'Failed to read Kings Club offer metadata' });
      }

      const adLabelById = new Map();
      for (const row of adMapRows || []) {
        if (row?.ad_or_campaign_id) {
          adLabelById.set(String(row.ad_or_campaign_id), row.label || null);
        }
      }

      const manualReviewIds = (manualReviewRows || []).map((r) => r.user_id).filter(Boolean);
      const allIds = Array.from(new Set([...memberIds, ...manualReviewIds]));

      if (allIds.length === 0) {
        return res.status(200).json({ ok: true, signups: [], manualReviews: [] });
      }

      const [
        { data: profiles, error: profErr },
        { data: offers, error: offErr },
        { data: wbAwards, error: wbErr },
        { data: capiRows, error: capiErr },
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, username, full_name, email, phone, phone_verified, email_verified, is_horse, created_at')
          .in('id', allIds.slice(0, 200)),
        supabase
          .from('club_invite_promo_offers')
          .select('id, user_id, offer_type, status, hold_reason, ad_id, amount, created_at')
          .in('user_id', allIds.slice(0, 200)),
        supabase
          .from('sp_signup_welcome_back_awards')
          .select('user_id, status, amount, awarded_at')
          .in('user_id', allIds.slice(0, 200)),
        supabase
          .from('meta_conversion_receipts')
          .select('user_id, event_name, meta_sent')
          .in('user_id', allIds.slice(0, 200))
          .in('event_name', ['FirstHandPlayed', 'Purchase']),
      ]);
      if (profErr || offErr || wbErr || capiErr) {
        return res.status(503).json({ ok: false, error: 'Failed to read Kings Club signup details' });
      }

      const profById = new Map((profiles || []).map((p) => [p.id, p]));
      const offerByUserId = new Map((offers || []).map((o) => [o.user_id, o]));
      const wbByUserId = new Map((wbAwards || []).map((w) => [w.user_id, w]));
      const firstHandSet = new Set();
      const purchaseSet = new Set();
      for (const c of capiRows || []) {
        if (c.event_name === 'FirstHandPlayed') firstHandSet.add(c.user_id);
        if (c.event_name === 'Purchase') purchaseSet.add(c.user_id);
      }

      const signups = [];
      for (const m of memberRows) {
        if (signups.length >= limit) break;
        const prof = profById.get(m.user_id);
        if (!prof || isSyntheticProfileRow(prof)) continue;
        // Only alert for newly created accounts (created within 48h of joining Kings Club)
        const profMs = Date.parse(prof.created_at || '');
        const joinMs = Date.parse(m.created_at || m.joined_at || '');
        if (Number.isFinite(profMs) && Number.isFinite(joinMs) && (joinMs - profMs) > 48 * 60 * 60 * 1000) {
          continue;
        }
        const offer = offerByUserId.get(m.user_id) || null;
        const wb = wbByUserId.get(m.user_id) || null;
        const adId = offer?.ad_id ? String(offer.ad_id) : null;
        signups.push({
          userId: prof.id,
          username: prof.username || '',
          fullName: prof.full_name || '',
          email: prof.email || '',
          phone: prof.phone || '',
          phoneVerified: prof.phone_verified === true,
          emailVerified: prof.email_verified === true,
          createdAt: prof.created_at || m.created_at,
          joinedAt: m.joined_at || m.created_at,
          offerType: offer?.offer_type || null,
          offerStatus: offer?.status || null,
          holdReason: offer?.hold_reason || null,
          adId,
          adLabel: adId ? (adLabelById.get(adId) || null) : null,
          welcomeBackStatus: wb?.status || null,
          welcomeBackAmount: wb?.amount != null ? Number(wb.amount) : null,
          firstHandPlayed: firstHandSet.has(prof.id),
          hasPurchase: purchaseSet.has(prof.id),
        });
      }

      const manualReviews = [];
      for (const r of manualReviewRows || []) {
        const prof = profById.get(r.user_id);
        if (!prof || isSyntheticProfileRow(prof)) continue;
        const adId = r.ad_id ? String(r.ad_id) : null;
        manualReviews.push({
          offerId: r.id,
          userId: prof.id,
          username: prof.username || '',
          fullName: prof.full_name || '',
          phone: prof.phone || '',
          offerType: r.offer_type || 'chips25',
          holdReason: r.hold_reason || 'manual_review',
          adId,
          adLabel: adId ? (adLabelById.get(adId) || null) : null,
          createdAt: r.created_at,
        });
      }

      return res.status(200).json({ ok: true, signups, manualReviews });
    } catch {
      return res.status(503).json({ ok: false, error: 'Temporarily unavailable' });
    }
  }

  if (action === 'funnel_health') {
    const hours = clampInt(body.hours, 6, 1, 168);
    const sinceIso = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    try {
      const attributionSinceIso = new Date(
        Math.min(Date.parse(sinceIso), Date.now() - 14 * 24 * 60 * 60 * 1000)
      ).toISOString();
      const [
        { data: members, error: fhMemErr },
        { data: capiRows, error: fhCapiErr },
        { data: adMapRows, error: fhAdMapErr },
        { data: leadIntakeRows, error: fhLeadErr },
        { data: unionWalletRow, error: fhWalletErr },
        { data: floorSettingRow, error: fhFloorErr },
      ] = await Promise.all([
        supabase
          .from('club_members')
          .select('user_id, created_at')
          .eq('club_id', KINGS_CLUB_UUID)
          .gte('created_at', sinceIso)
          .limit(500),
        supabase
          .from('meta_conversion_receipts')
          .select('user_id, event_name, meta_sent, created_at')
          .gte('created_at', sinceIso)
          .limit(1000),
        supabase
          .from('club_invite_ad_offer_map')
          .select('ad_or_campaign_id, offer_type, label')
          .limit(200),
        supabase
          .from('meta_lead_ads_intake')
          .select('ad_id, ad_name, matched_user_id, email_sha256, phone_sha256, created_at')
          .gte('created_at', attributionSinceIso)
          .order('created_at', { ascending: false })
          .limit(1500),
        supabase
          .from('union_wallets')
          .select('promo_wallet')
          .eq('union_id', 'fade0000-0000-0000-0000-000000000001')
          .maybeSingle(),
        supabase
          .from('sp_digest_settings')
          .select('value')
          .eq('key', 'kings_club_ad_offer_min_promo_wallet')
          .maybeSingle(),
      ]);
      if (fhMemErr || fhCapiErr || fhAdMapErr) {
        return res.status(503).json({ ok: false, error: 'Failed to read funnel health data' });
      }
      const leadIntakeByUser = new Map();
      const leadIntakeByEmailHash = new Map();
      const leadIntakeByPhoneHash = new Map();
      const leadCountByAd = new Map();
      const leadNameByAd = new Map();
      const sinceMs = Date.parse(sinceIso);
      if (!fhLeadErr && Array.isArray(leadIntakeRows)) {
        for (const lr of leadIntakeRows) {
          const aid = lr?.ad_id ? String(lr.ad_id) : '';
          const createdMs = lr?.created_at ? Date.parse(lr.created_at) : NaN;
          const inWindow = Number.isFinite(createdMs) && createdMs >= sinceMs;
          if (aid) {
            if (inWindow) {
              leadCountByAd.set(aid, (leadCountByAd.get(aid) || 0) + 1);
            }
            if (lr?.ad_name && !leadNameByAd.has(aid)) leadNameByAd.set(aid, String(lr.ad_name));
          }
          if (aid) {
            const entry = { adId: aid, adName: lr.ad_name || null };
            if (lr?.matched_user_id && !leadIntakeByUser.has(lr.matched_user_id)) {
              leadIntakeByUser.set(lr.matched_user_id, entry);
            }
            if (lr?.email_sha256 && !leadIntakeByEmailHash.has(lr.email_sha256)) {
              leadIntakeByEmailHash.set(lr.email_sha256, entry);
            }
            if (lr?.phone_sha256 && !leadIntakeByPhoneHash.has(lr.phone_sha256)) {
              leadIntakeByPhoneHash.set(lr.phone_sha256, entry);
            }
          }
        }
      }
      const promoWalletChips = !fhWalletErr && unionWalletRow?.promo_wallet != null
        ? Math.floor(Number(unionWalletRow.promo_wallet))
        : null;
      const parsedFloor = !fhFloorErr && floorSettingRow?.value != null ? Number(floorSettingRow.value) : NaN;
      const promoWalletFloor = Number.isFinite(parsedFloor) && parsedFloor > 0 ? parsedFloor : 5000;

      const adMetaById = new Map();
      for (const r of adMapRows || []) {
        if (r?.ad_or_campaign_id) {
          adMetaById.set(String(r.ad_or_campaign_id), {
            offerType: r.offer_type || null,
            label: r.label || null,
          });
        }
      }

      const memberIds = Array.from(new Set(
        (members || []).map((m) => m.user_id).filter(Boolean)
      ));
      let profiles = [];
      let offers = [];
      let awardedUsers = new Set();
      let deniedUsers = new Set();
      let platformFrozen = false;
      let preflight = null;
      try {
        const { data: pfRpc, error: pfErr } = await supabase.rpc('fn_kings_club_payout_preflight');
        if (!pfErr && pfRpc && pfRpc.ok === true) {
          preflight = pfRpc;
          platformFrozen = pfRpc.platform_frozen === true;
        } else {
          const [{ data: pfData }, { data: efData }] = await Promise.all([
            supabase.rpc('fn_platform_frozen'),
            supabase.rpc('fn_entry_purchases_frozen'),
          ]);
          platformFrozen = pfData === true || efData === true;
        }
      } catch {
        // Non-blocking: grace window still prevents transient false positives
      }
      if (memberIds.length > 0) {
        const batchIds = memberIds.slice(0, 200);
        const [
          { data: pRows, error: fhProfErr },
          { data: oRows, error: fhOffErr },
          { data: awardRows },
          { data: reviewRows },
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, username, full_name, email, phone, phone_verified, email_verified, is_horse, created_at')
            .in('id', batchIds),
          supabase
            .from('club_invite_promo_offers')
            .select('user_id, offer_type, status, hold_reason, ad_id, created_at, updated_at')
            .in('user_id', batchIds),
          supabase
            .from('sp_signup_welcome_back_awards')
            .select('user_id')
            .eq('status', 'awarded')
            .in('user_id', batchIds),
          supabase
            .from('ca_signup_bonus_reviews')
            .select('user_id')
            .eq('decision', 'denied')
            .in('user_id', batchIds),
        ]);
        if (fhProfErr || fhOffErr) {
          return res.status(503).json({ ok: false, error: 'Failed to read funnel profiles' });
        }
        profiles = pRows || [];
        offers = oRows || [];
        awardedUsers = new Set((awardRows || []).map((r) => r.user_id).filter(Boolean));
        deniedUsers = new Set((reviewRows || []).map((r) => r.user_id).filter(Boolean));
      }

      const offerByUser = new Map(offers.map((o) => [o.user_id, o]));
      const firstHandUsers = new Set();
      const purchaseUsers = new Set();
      let capiSent = 0;
      let capiFailed = 0;
      for (const c of capiRows || []) {
        if (c.meta_sent === true) capiSent += 1;
        else capiFailed += 1;
        if (c.event_name === 'FirstHandPlayed' && c.user_id) firstHandUsers.add(c.user_id);
        if (c.event_name === 'Purchase' && c.user_id) purchaseUsers.add(c.user_id);
      }

      const realProfiles = profiles.filter((p) => !isSyntheticProfileRow(p));
      let phoneVerified = 0;
      let emailVerified = 0;
      let bothVerified = 0;
      let firstHandCount = 0;
      let purchaseCount = 0;
      let manualReviewCount = 0;
      let pendingDualVerifiedCount = 0;
      const stalledOffers = [];
      const byAd = {};

      for (const p of realProfiles) {
        const pv = p.phone_verified === true;
        const ev = p.email_verified === true;
        const fh = firstHandUsers.has(p.id);
        const pu = purchaseUsers.has(p.id);
        if (pv) phoneVerified += 1;
        if (ev) emailVerified += 1;
        if (pv && ev) bothVerified += 1;
        if (fh) firstHandCount += 1;
        if (pu) purchaseCount += 1;
        const o = offerByUser.get(p.id) || null;
        const emailHash = p.email ? hashEmailForCrm(p.email) : null;
        const phoneHash = p.phone ? hashPhoneForLeadMatch(p.phone) : null;
        const li = leadIntakeByUser.get(p.id)
          || (emailHash ? leadIntakeByEmailHash.get(emailHash) : null)
          || (phoneHash ? leadIntakeByPhoneHash.get(phoneHash) : null)
          || null;
        if (o?.status === 'manual_review') manualReviewCount += 1;
        if (isDualVerifiedOfferStalled({
          phoneVerified: pv,
          emailVerified: ev,
          offer: o,
          alreadyAwarded: awardedUsers.has(p.id),
          alreadyDenied: deniedUsers.has(p.id),
          platformFrozen,
        })) {
          pendingDualVerifiedCount += 1;
          stalledOffers.push(o);
        }
        const adKey = o?.ad_id ? String(o.ad_id) : (li?.adId || 'unattributed');
        if (!byAd[adKey]) {
          const meta = adMetaById.get(adKey) || {};
          byAd[adKey] = {
            adId: adKey,
            label: meta.label || leadNameByAd.get(adKey) || (adKey === 'unattributed' ? 'Direct / Unattributed' : adKey),
            offerType: o?.offer_type || meta.offerType || null,
            leads: leadCountByAd.get(adKey) || 0,
            signups: 0,
            phoneVerified: 0,
            bothVerified: 0,
            firstHand: 0,
            purchases: 0,
          };
        }
        byAd[adKey].signups += 1;
        if (pv) byAd[adKey].phoneVerified += 1;
        if (pv && ev) byAd[adKey].bothVerified += 1;
        if (fh) byAd[adKey].firstHand += 1;
        if (pu) byAd[adKey].purchases += 1;
      }

      // Include Lead Form ads that received leads even if 0 have signed up yet
      for (const [aid, cnt] of leadCountByAd.entries()) {
        if (!byAd[aid]) {
          const meta = adMetaById.get(aid) || {};
          byAd[aid] = {
            adId: aid,
            label: meta.label || leadNameByAd.get(aid) || aid,
            offerType: meta.offerType || null,
            leads: cnt,
            signups: 0,
            phoneVerified: 0,
            bothVerified: 0,
            firstHand: 0,
            purchases: 0,
          };
        }
      }

      const { stalledBreakdown, oldestStalledMinutes } = buildStalledBreakdown(stalledOffers);

      if (pendingDualVerifiedCount >= 2 && typeof supabase.rpc === 'function') {
        try {
          const dayKey = new Date().toISOString().slice(0, 10);
          await supabase.rpc('fn_record_operational_alert', {
            p_source: 'kings-club-ad-offers',
            p_event_key: `kc_feed_payout_stall:${dayKey}`,
            p_alertname: 'KingsClubAdOfferAutoPayoutStalled',
            p_status: 'firing',
            p_severity: 'critical',
            p_payload: {
              problem_key: 'kc_ad_offer_stall',
              pending_dual_verified: pendingDualVerifiedCount,
              stalled_breakdown: stalledBreakdown,
              oldest_stalled_minutes: oldestStalledMinutes,
              hours,
              url: '/admin/signup-health#kings-club-tickets',
            },
          });
        } catch {
          // Non-blocking operational alert sync
        }
      }

      return res.status(200).json({
        ok: true,
        hours,
        sinceIso,
        totals: {
          realKingsClubSignups: realProfiles.length,
          phoneVerified,
          emailVerified,
          bothVerified,
          firstHand: firstHandCount,
          purchases: purchaseCount,
          manualReview: manualReviewCount,
          pendingDualVerified: pendingDualVerifiedCount,
          stalledBreakdown,
          oldestStalledMinutes,
          platformFrozen,
          breakHeldUnsettled: preflight?.break_held_unsettled ?? null,
          failedAwards24h: preflight?.failed_awards_24h ?? null,
          dailyCap: preflight?.daily_cap ?? null,
          todayAutoIssued: preflight?.today_auto_issued ?? null,
          dailyCapUtilizationPct: preflight?.daily_cap_utilization_pct ?? null,
          pausedAll: preflight?.paused_all === true,
          pausedChips25: preflight?.paused_chips25 === true,
          pausedTicket35: preflight?.paused_ticket35 === true,
          reconcileCronStatus: preflight?.reconcile_cron_status ?? null,
          reconcileCronLastRunAt: preflight?.reconcile_cron_last_run_at ?? null,
          promoWalletChips: promoWalletChips ?? (preflight?.promo_wallet_chips ?? null),
          promoWalletFloor: preflight?.promo_wallet_floor != null ? Number(preflight.promo_wallet_floor) : promoWalletFloor,
          capiSent,
          capiFailed,
        },
        byAd: Object.values(byAd).sort((a, b) => b.signups - a.signups),
      });
    } catch {
      return res.status(503).json({ ok: false, error: 'Temporarily unavailable' });
    }
  }

  return res.status(400).json({ ok: false, error: 'Unsupported action' });
}
