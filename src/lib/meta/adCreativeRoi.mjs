/**
 * Per-Ad-ID Real Player ROI Leaderboard for /admin/signup-health.
 *
 * Joins `meta_lead_ads_intake` (grouped by `ad_id`) against `club_members`
 * (Kings Club), `profiles` (`phone_verified`), and `meta_conversion_receipts`
 * (`FirstHandPlayed`) so the operator can rank Meta ad creatives on finished
 * Kings Club players rather than raw clickers.
 */

const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

export async function buildAdIdRoiLeaderboard(supabase, { windowDays = 14, nowMs = Date.now() } = {}) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  const cutoffIso = new Date(nowMs - Math.max(1, windowDays) * 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data: leads, error } = await supabase
      .from('meta_lead_ads_intake')
      .select('ad_id, matched_user_id, welcome_email_sent_at, followup_24h_email_id')
      .gte('created_at', cutoffIso)
      .limit(1000);

    if (error || !Array.isArray(leads) || leads.length === 0) return [];

    const matchedIds = [...new Set(leads.map((l) => l?.matched_user_id).filter(Boolean))];
    let joinedSet = new Set();
    let verifiedSet = new Set();
    let playedSet = new Set();

    if (matchedIds.length > 0) {
      for (let start = 0; start < matchedIds.length; start += 50) {
        const batch = matchedIds.slice(start, start + 50);
        const [membersRes, profilesRes, handsRes] = await Promise.all([
          supabase
            .from('club_members')
            .select('user_id, hands_played')
            .eq('club_id', KINGS_CLUB_UUID)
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

        for (const m of membersRes?.data || []) {
          if (m?.user_id) joinedSet.add(m.user_id);
          if (m?.user_id && Number(m.hands_played || 0) > 0) playedSet.add(m.user_id);
        }
        for (const p of profilesRes?.data || []) {
          if (p?.id && p.phone_verified === true) verifiedSet.add(p.id);
        }
        for (const h of handsRes?.data || []) {
          if (h?.user_id) playedSet.add(h.user_id);
        }
      }
    }

    const byAd = new Map();
    for (const row of leads) {
      const adKey = String(row?.ad_id || 'Unattributed').trim() || 'Unattributed';
      if (!byAd.has(adKey)) {
        byAd.set(adKey, {
          adId: adKey,
          leads: 0,
          matchedSignups: 0,
          kingsClubJoined: 0,
          phoneVerified: 0,
          firstHandPlayed: 0,
          followupsScheduled: 0,
        });
      }
      const bucket = byAd.get(adKey);
      bucket.leads += 1;
      if (row?.followup_24h_email_id) bucket.followupsScheduled += 1;
      const uid = row?.matched_user_id;
      if (uid) {
        bucket.matchedSignups += 1;
        if (joinedSet.has(uid)) bucket.kingsClubJoined += 1;
        if (verifiedSet.has(uid)) bucket.phoneVerified += 1;
        if (playedSet.has(uid)) bucket.firstHandPlayed += 1;
      }
    }

    return [...byAd.values()]
      .map((b) => ({
        ...b,
        joinRatePct: b.leads > 0 ? Math.round((b.kingsClubJoined / b.leads) * 100) : 0,
      }))
      .sort((a, b) => b.kingsClubJoined - a.kingsClubJoined || b.matchedSignups - a.matchedSignups || b.leads - a.leads)
      .slice(0, 20);
  } catch {
    return [];
  }
}
