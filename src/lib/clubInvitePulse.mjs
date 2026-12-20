/**
 * Lightweight 60-second cached Kings Club pulse for invite signup hero SSR.
 *
 * Returns real `memberCount` and `nextTournament` (`name`, `startsAt`) when
 * available, omitting zero or empty metrics gracefully so the signup hero never
 * displays fake numbers or "0 active".
 */

const PULSE_CACHE_TTL_MS = 60_000;
const pulseCache = new Map();

export function clearClubInvitePulseCache() {
  pulseCache.clear();
}

export async function fetchClubInvitePulse(
  supabase,
  { clubUuid = '', clubNumber = '', nowMs = Date.now() } = {},
) {
  const key = String(clubUuid || clubNumber || '').trim();
  if (!supabase || !key || typeof supabase.from !== 'function') return null;

  const cached = pulseCache.get(key);
  if (cached && cached.expiresAt > nowMs) return cached.value;

  try {
    let resolvedClubUuid = clubUuid;
    let memberCount = 0;

    const clubQuery = supabase.from('clubs').select('id, member_count');
    const { data: clubRow } = resolvedClubUuid
      ? await clubQuery.eq('id', resolvedClubUuid).maybeSingle()
      : await clubQuery.eq('club_id', Number(clubNumber)).maybeSingle();

    if (clubRow?.id) {
      resolvedClubUuid = clubRow.id;
      memberCount = Number(clubRow.member_count || 0);
    }

    let nextTournament = null;
    if (resolvedClubUuid) {
      try {
        const nowIso = new Date(nowMs).toISOString();
        const { data: tourneys } = await supabase
          .from('tournaments')
          .select('name, start_time')
          .eq('club_id', resolvedClubUuid)
          .in('status', ['registering', 'scheduled', 'announced', 'upcoming'])
          .gte('start_time', nowIso)
          .order('start_time', { ascending: true })
          .limit(1);
        const first = Array.isArray(tourneys) ? tourneys[0] : null;
        if (first?.name && first?.start_time) {
          nextTournament = {
            name: String(first.name).trim().slice(0, 80),
            startsAt: String(first.start_time),
          };
        }
      } catch { /* non-blocking tournament lookup */ }
    }

    const value = (memberCount > 0 || nextTournament)
      ? {
          ...(memberCount > 0 ? { memberCount } : {}),
          ...(nextTournament ? { nextTournament } : {}),
        }
      : null;

    pulseCache.set(key, { value, expiresAt: nowMs + PULSE_CACHE_TTL_MS });
    return value;
  } catch {
    return null;
  }
}
