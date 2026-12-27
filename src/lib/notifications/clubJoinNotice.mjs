/**
 * JOIN NOTICES THE OPERATOR CAN ANSWER FROM THE NOTICE (Dan, 2026-12-11)
 *
 * A "requested to join" notice used to be a dead end: the operator had to
 * find the club, open Players, open Applicants and find the player. Now the
 * notice carries what it is about, and the feed tells the client the CURRENT
 * state of that membership, read at feed time:
 *
 *   joinNotice = {
 *     clubId, playerId, requested,     // what the notice says happened
 *     state: 'pending' | 'active' | 'none' | 'other',   // what is true now
 *     canReview,                       // viewer is owner, co-owner or admin
 *   }
 *
 * `canReview` is a DISPLAY hint only. The decision goes through the existing
 * `fn_review_join_request` under the operator's own session
 * (pages/api/club-arena/join-request-decision.js), which checks
 * is_club_admin itself. Nothing here grants anything.
 *
 * The state is read, never inferred from the notice: a request someone else
 * already answered shows "Approved" or "No Longer Pending" instead of buttons.
 */

import { CURRENT_MEMBER } from '../clubMembership.mjs';
import { canReadJoinBenefits, readJoinBenefits } from './clubJoinBenefits.mjs';
import { KINGS_CLUB_UUID } from '../acquisition/hostInviteTicketAlert.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REVIEWER_ROLES = new Set(['owner', 'co_owner', 'admin']);

const uuidOrNull = (v) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);

/** Which club and player a notice is about, or null when it is not a join notice. */
export function joinNoticeOf(n) {
    if (!n || typeof n !== 'object') return null;
    const data = n.data && typeof n.data === 'object' ? n.data : {};
    if (n.type === 'club_invite_joined' || n.type === 'member_joined') {
        const clubId = uuidOrNull(data.club_id);
        const playerId = uuidOrNull(data.referee_id) || uuidOrNull(n.actor_id);
        if (!clubId || !playerId || (n.actor_id && uuidOrNull(n.actor_id) !== playerId)) return null;
        const requested = data.membership_status === 'pending'
            || /Requested To Join/i.test(String(n.title || ''));
        return { clubId, playerId, requested };
    }
    if (n.type === 'join_request') {
        const clubId = uuidOrNull(data.clubId) || uuidOrNull(data.club_id);
        const playerId = uuidOrNull(data.userId) || uuidOrNull(data.user_id) || uuidOrNull(n.actor_id);
        if (!clubId || !playerId) return null;
        return { clubId, playerId, requested: true };
    }
    return null;
}

/** Map a club_members.status (or no row) to the state the client renders. */
export function membershipState(row) {
    if (!row) return 'none';
    if (row.status === 'pending') return 'pending';
    if (row.is_active === false || row.departed_at || (row.membership_lifecycle_status || 'active') !== 'active') return 'other';
    if (['active', 'approved', 'automatic'].includes(row.status)) return 'active';
    return 'other';
}

// Only the service client can resolve a receipt. A missing/inaccessible
// receipt leaves navigation available but confers no messaging or staff rights.
async function readClubJoinContext(db, viewerId, notices) {
    const ids = [...notices].filter(([row, notice]) => !notice.requested && !row.data?.join_closed &&
        row.user_id === viewerId && uuidOrNull(row.id)).map(([row]) => row.id);
    if (!ids.length) return new Map();
    try {
        const {data, error} = await db.rpc('club_join_follow_up_context', {p_viewer:viewerId, p_notices:ids, p_details:false});
        if (error || !Array.isArray(data)) throw error || new Error('Invalid Receipt Result');
        return new Map(data.map(row => [row.notification_id, row]));
    } catch (error) {
        console.warn('[Notifications] Join Information Unavailable', error?.code || 'read_failed');
        return null;
    }
}

function adminDetails(record, benefits) {
    const history = Array.isArray(record.history) ? record.history : [];
    const ticket = benefits?.ticket;
    // Both signals are club-specific. A missing or stale queue flag is not
    // evidence against a hand already recorded by the club.
    const firstHand = ticket?.firstHandPlayed === true ? true : record.first_game ?? null;
    const onboarding = {
        firstLogin: record.first_login ?? null,
        firstGame: firstHand,
        firstTournament: record.first_tournament ?? null,
    };
    return {
        onboarding,
        firstHand,
        // Tournament entry is optional. A cash player may never enter one.
        needsOnboarding: onboarding.firstLogin === false || onboarding.firstGame === false || record.onboarding_complete === false,
        setupComplete: record.onboarding_complete ?? null,
        phoneVerified: record.phone_verified ?? null,
        welcomedBy: record.welcomed_by || null,
        history,
        returning: history.length > 0 ? true : record.confirmed_at ? false : null,
        campaign: ticket?.campaign || null,
        acquisition: ticket?.paid ? 'Ad' : ticket || benefits?.acceptedInvite ? 'Invite'
            : record.referrer_name ? 'Referral' : 'No Recorded Referral',
        followUp: record.follow_up || null,
        agentName: record.agent_name || null,
        referrerName: record.referrer_name || null,
    };
}

/**
 * Attach `joinNotice` to every join notice in `rows`. Batched reads
 * (the players' memberships and the viewer's own roles). A read failure leaves
 * `state: 'unknown'` and no review controls rather than guessing.
 */
export async function enrichClubJoinNotices(supabase, rows, viewerId) {
    const notices = new Map();
    for (const n of rows) {
        const notice = joinNoticeOf(n);
        if (notice) notices.set(n, notice);
    }
    if (notices.size === 0 || !uuidOrNull(viewerId)) return rows;
    const clubIds = [...new Set([...notices.values()].map((x) => x.clubId))];
    const playerIds = [...new Set([...notices.values()].map((x) => x.playerId))];
    let members;
    let viewer;
    let clubs = [];
    let benefitsAllowed = false;
    let context;
    try {
        const [m, v, c, staff, receipts] = await Promise.all([
            supabase.from('club_members').select('club_id,user_id,status,is_active,departed_at,membership_lifecycle_status')
                // in-list: bounded by one feed page (at most 100 notices)
                .in('club_id', clubIds)
                // in-list: bounded by one feed page (at most 100 notices)
                .in('user_id', playerIds).limit(clubIds.length * playerIds.length),
            supabase.from('club_members').select('club_id,role,status,is_active,departed_at,membership_lifecycle_status')
                // in-list: bounded by one feed page (at most 100 notices)
                .eq('user_id', viewerId).in('club_id', clubIds).limit(clubIds.length),
            // in-list: bounded by one feed page (at most 100 notices)
            supabase.from('clubs').select('id,name').in('id', clubIds).limit(clubIds.length),
            clubIds.includes(KINGS_CLUB_UUID) && canReadJoinBenefits(supabase, viewerId),
            readClubJoinContext(supabase, viewerId, notices),
        ]);
        benefitsAllowed = staff;
        context = receipts;
        if (m.error) throw m.error;
        if (v.error) throw v.error;
        members = m.data || [];
        viewer = v.data || [];
        // A missing club name only changes the welcome draft's wording.
        clubs = c.error ? [] : (c.data || []);
    } catch (error) {
        console.warn('[Notifications] Join Notice State Unavailable', error?.code || 'read_failed');
        return rows.map((n) => (notices.has(n)
            ? { ...n, joinNotice: { ...notices.get(n), clubName: null, state: 'unknown', canReview: false,
                welcomeLink: null } } : n));
    }
    const memberOf = new Map(members.map((r) => [`${String(r.club_id).toLowerCase()}|${String(r.user_id).toLowerCase()}`, r]));
    const clubName = new Map(clubs.map((r) => [String(r.id).toLowerCase(), r.name]));
    const reviewer = new Set(viewer
        .filter((r) => REVIEWER_ROLES.has(r.role) && CURRENT_MEMBER.includes(r.status) && membershipState(r) === 'active')
        .map((r) => String(r.club_id).toLowerCase()));
    const stateOf = (n, notice) => n.data?.join_closed === true
        ? 'none' : membershipState(memberOf.get(`${notice.clubId}|${notice.playerId}`));
    const recordFor = (n, notice) => {
        const record = context?.get(n.id);
        return record && n.user_id === viewerId && record.club_id === notice.clubId &&
            record.player_id === notice.playerId ? record : null;
    };
    const benefits = benefitsAllowed ? await readJoinBenefits(supabase, [...notices].filter(([n, notice]) =>
        notice.clubId === KINGS_CLUB_UUID && !notice.requested && stateOf(n, notice) === 'active' &&
        recordFor(n, notice)?.can_manage === true)) : null;
    return rows.map((n) => {
        const notice = notices.get(n);
        if (!notice) return n;
        const name = clubName.get(notice.clubId) || null;
        const state = stateOf(n, notice);
        // Closed applications and old admissions must not offer a second send
        // when this member is admitted (or returns) under a different notice.
        const active = !notice.requested && state === 'active';
        const record = active && recordFor(n, notice);
        const welcomed = active && Boolean(record?.welcomed || n.data?.welcome_sent_at);
        const noticeId = uuidOrNull(n.id);
        const canWelcome = Boolean(noticeId && record?.welcomed === false && !welcomed);
        const manage = record?.can_manage === true;
        return {
            ...n,
            ...(record ? {
                actor_name: record.player_name || n.actor_name,
                actor_avatar_url: record.avatar_url || null,
            } : {}),
            ...(!notice.requested && !n.link && !n.action_url ? {
                link: `/hub/club-arena/clubs/${notice.clubId}/members/${notice.playerId}`,
            } : {}),
            joinNotice: {
                ...notice,
                clubName: name,
                state,
                ...(active ? { canWelcome, detailsUnavailable: context === null } : {}),
                ...(!notice.requested ? { stale: !active || (!record && context !== null) } : {}),
                ...(record ? {
                    ...(record.welcomed && uuidOrNull(record.welcome_thread) ? {
                        welcomeConversation: '/hub/messenger?conversation=' + record.welcome_thread,
                    } : {}),
                    playerNumber: record.player_number || null, welcomedAt: record.welcomed_at || null,
                    confirmedAt: record.confirmed_at || null, recipientRole: record.recipient_role,
                } : {}),
                ...(manage ? adminDetails(record, benefits?.get(n)) : {}),
                ...benefits?.get(n),
                ...(welcomed ? { welcomed } : {}),
                canReview: reviewer.has(notice.clubId),
                welcomeLink: canWelcome
                    ? welcomeMessageLink({ playerId: notice.playerId, clubName: name, noticeId }) : null,
            },
        };
    });
}

/**
 * The outcome of a decision, from what the RPC answered and what is true now.
 * Answering twice, or after another operator answered, reports the current
 * state instead of an error.
 */
export function decisionOutcome({ decision, rpcSucceeded, state }) {
    if (rpcSucceeded) return decision === 'approve' ? 'approved' : 'declined';
    if (state === 'active') return 'already_approved';
    if (state === 'none') return 'already_declined';
    if (state === 'pending') return 'still_pending';
    return 'no_longer_pending';
}

/** The messenger link for a welcome message the operator sends themselves. */
export function welcomeMessageLink({ playerId, clubName, noticeId }) {
    const club = typeof clubName === 'string' && clubName.trim() ? clubName.trim() : 'the club';
    const text = `Welcome to ${club}! Glad to have you at the tables. Let me know if you need anything.`;
    return `/hub/messenger?recipientId=${encodeURIComponent(playerId)}&suggest=${encodeURIComponent(text)}`
        + (uuidOrNull(noticeId) ? `&welcomeNotice=${noticeId}` : '');
}
