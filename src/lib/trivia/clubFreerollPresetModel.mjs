/**
 * Pure Model Helpers for Club-Hosted 5-Minute Trivia Freerolls
 * (`Club Arena -> World Hub Club Nights`).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const QUICK_FREEROLL_LEAD_MS = 5 * 60 * 1000;
export const QUICK_FREEROLL_QUESTION_COUNT = 10;
export const QUICK_FREEROLL_ENTRY_FEE = 0;
export const QUICK_FREEROLL_MAX_PLAYERS = 64;

export function resolveRequestedClubUuid(rawValue) {
    const picked = Array.isArray(rawValue) ? rawValue[0] : rawValue;
    const trimmed = typeof picked === 'string' ? picked.trim() : '';
    return UUID_RE.test(trimmed) ? trimmed.toLowerCase() : '';
}

export function pickInitialHostClubId(clubs, requestedClubUuid = '', currentClubId = '') {
    const list = Array.isArray(clubs) ? clubs : [];
    const hostable = list.filter((club) => club && club.canHost === true && typeof club.id === 'string');
    if (hostable.length === 0) return '';

    const normalizedRequested = resolveRequestedClubUuid(requestedClubUuid);
    if (normalizedRequested) {
        const matched = hostable.find((club) => club.id.toLowerCase() === normalizedRequested);
        if (matched) return matched.id;
    }

    if (currentClubId) {
        const kept = hostable.find((club) => club.id === currentClubId);
        if (kept) return kept.id;
    }

    return hostable[0].id;
}

export function filterClubNightItems(items, { filterClubId = '', invitedClubCode = '' } = {}) {
    const list = Array.isArray(items) ? items : [];
    const cleanClubId = resolveRequestedClubUuid(filterClubId);
    if (!cleanClubId) return list;

    const cleanInvite = typeof invitedClubCode === 'string' ? invitedClubCode.trim().toUpperCase() : '';
    return list.filter((item) => {
        if (!item) return false;
        const itemClubId = typeof item.clubId === 'string' ? item.clubId.trim().toLowerCase() : '';
        if (itemClubId === cleanClubId) return true;
        if (cleanInvite) {
            const itemInvite = String(item.inviteCode || '').trim().toUpperCase();
            const itemClubCode = String(item.clubCode || '').trim().toUpperCase();
            if (itemInvite === cleanInvite || itemClubCode === cleanInvite) return true;
        }
        return false;
    });
}

export function buildQuickFiveMinFreerollDraft({ club = null, nowMs = Date.now() } = {}) {
    const baseMs = Number.isFinite(nowMs) ? nowMs : Date.now();
    const startMs = baseMs + QUICK_FREEROLL_LEAD_MS;
    const startDate = new Date(startMs);
    const clubName = typeof club?.name === 'string' && club.name.trim()
        ? club.name.trim()
        : 'Club';
    const rawTitle = `${clubName} 5-Min Trivia Freeroll`.replace(/\s+/g, ' ').trim();
    const title = rawTitle.length > 80 ? rawTitle.slice(0, 80).trim() : rawTitle;

    return {
        clubId: typeof club?.id === 'string' ? club.id : '',
        title,
        scheduledStartIso: startDate.toISOString(),
        scheduledStartDate: startDate,
        entryFee: QUICK_FREEROLL_ENTRY_FEE,
        questionCount: QUICK_FREEROLL_QUESTION_COUNT,
        maxPlayers: QUICK_FREEROLL_MAX_PLAYERS,
        recurrence: 'one_time',
    };
}

export function buildClubNightInviteUrl({ origin = 'https://smarter.poker', clubId = '', inviteCode = '' } = {}) {
    const safeOrigin = typeof origin === 'string' && origin.trim()
        ? origin.trim().replace(/\/$/, '')
        : 'https://smarter.poker';
    const params = new URLSearchParams();
    params.set('tab', 'club-nights');
    const cleanClubId = resolveRequestedClubUuid(clubId);
    if (cleanClubId) params.set('clubId', cleanClubId);
    const cleanCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
    if (cleanCode) params.set('clubCode', cleanCode);
    return `${safeOrigin}/hub/trivia/tournaments?${params.toString()}`;
}
