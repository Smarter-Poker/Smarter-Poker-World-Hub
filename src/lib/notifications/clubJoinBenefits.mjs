import { selectInBatches } from '../inBatches.mjs';
import { isPlatformAdminProfile } from '../adminSecondFactor.js';
import { KINGS_CLUB_UUID } from '../acquisition/hostInviteTicketAlert.mjs';

// This is the same permission boundary as the signup dashboard GET. A club
// agent, inviter or reviewer does not automatically have staff access.
export async function canReadJoinBenefits(db, viewerId) {
    try {
        const { data, error } = await db.from('profiles').select('is_admin,role').eq('id', viewerId).maybeSingle();
        if (error) throw error;
        return isPlatformAdminProfile(data);
    } catch (error) {
        console.warn('[Notifications] Ticket Access Unavailable', error?.code || 'read_failed');
        return false;
    }
}

function campaignPart(value) {
    const part = typeof value === 'string' ? value.trim() : '';
    return /^[\p{L}\p{N} _.-]{1,80}$/u.test(part) && !/\d{7}/.test(part) ? part : null;
}

function ticketStatus(row) {
    if (row.auto_payout_status === 'expired') return 'Expired';
    if (row.auto_payout_status === 'auto_issued' || row.ticket_status === 'issued') return 'Issued';
    if (row.ticket_status === 'declined') return 'Declined';
    if (row.ticket_status === 'duplicate') return 'Duplicate';
    if (row.ticket_status === 'pending' && !['manual_review', 'daily_cap_reached', 'paused', 'insufficient_promo_balance'].includes(row.auto_payout_status)) return 'Pending';
    return 'Review Needed';
}

function ticketView(row, issued) {
    const sourceName = campaignPart(row.utm_source);
    const campaign = campaignPart(row.utm_campaign);
    const matched = issued?.holder_id === row.user_id && issued?.club_id === row.club_id;
    let status = ticketStatus(row);
    if (matched && status === 'Issued') {
        if (issued.redeemed_at || issued.status === 'redeemed') status = 'Redeemed';
        else if (issued.cancelled_at || issued.status === 'cancelled') status = 'Cancelled';
        else if (issued.status === 'expired') status = 'Expired';
    }
    return {
        id: row.id,
        offerType: row.offer_type === 'ticket35' ? 'ticket35' : 'chips25',
        label: row.offer_type === 'ticket35' ? 'Tournament Ticket' : 'Promo Chips',
        status,
        firstHandPlayed: row.first_hand_played === true,
        paid: /^(?:paid[_ -]?(?:social|search)?|ppc|cpc|cpm|ads?)$/i.test(row.utm_medium || ''),
        // An issued offer is not evidence that the ticket is still usable.
        unused: row.offer_type === 'ticket35' && status === 'Issued' && matched &&
            issued?.status === 'active' && !issued.redeemed_at && !issued.cancelled_at &&
            (!row.auto_payout_expires_at || Date.parse(row.auto_payout_expires_at) > Date.now()),
        sourceName: sourceName || 'Invite Link',
        campaign,
        source: [...new Set([sourceName, campaign].filter(Boolean))].join(' / ') || 'Invite Link',
        url: '/admin/signup-health?ticket=' + encodeURIComponent(row.id) + '#kings-club-tickets',
    };
}

// The queue is unique by (user, code), not user alone. A later, unrelated
// signup must never replace the ticket from the accepted attribution.
export async function readJoinBenefits(db, active) {
    const out = new Map();
    const players = [...new Set(active.map(([, notice]) => notice.playerId))];
    if (!players.length) return out;
    async function load(table, columns) {
        try {
            const { data, error } = await db.from(table).select(columns).eq('club_id', KINGS_CLUB_UUID)
                // in-list: bounded by one feed page (100 player UUIDs)
                .in('user_id', players).limit(players.length);
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.warn('[Notifications] Join Detail Unavailable', table, error?.code || 'read_failed');
            return null;
        }
    }
    // Both tables have a unique (club_id, user_id) constraint. Match only
    // the accepted (user_id, invite_code) pair in the ticket queue, even if
    // the same player has more than one campaign. Keep request URLs bounded.
    const [invites, bonuses] = await Promise.all([
        load('club_invite_attributions', 'user_id,inviter_id,code,status'),
        load('club_invite_chip_offers', 'user_id,status'),
    ]);
    const accepted = new Map((invites || []).filter(a => a.status === 'joined' && a.inviter_id &&
        players.includes(a.user_id) && typeof a.code === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(a.code))
        .map(a => [a.user_id, a]));
    const pairs = [...accepted.values()].map(a => `and(user_id.eq.${a.user_id},invite_code.eq.${a.code})`);
    const tickets = new Map();
    const requests = [];
    for (let start = 0; start < pairs.length; start += 40) {
        const batch = pairs.slice(start, start + 40);
        requests.push(db.from('club_invite_ticket_queue')
            .select('id,user_id,club_id,inviter_id,invite_code,ticket_status,auto_payout_status,auto_payout_ticket_id,auto_payout_expires_at,offer_type,first_hand_played,utm_source,utm_medium,utm_campaign')
            .eq('club_id', KINGS_CLUB_UUID).or(batch.join(',')).limit(batch.length));
    }
    let unavailable = !invites || !bonuses;
    for (const result of await Promise.allSettled(requests)) {
        if (result.status === 'rejected' || result.value.error) {
            unavailable = true;
            console.warn('[Notifications] Ticket Lookup Unavailable');
            continue;
        }
        for (const row of result.value.data || []) tickets.set(row.user_id, row);
    }
    const issued = new Map();
    try {
        const ids = [...tickets.values()].filter(t => t.offer_type === 'ticket35' && t.auto_payout_ticket_id)
            .map(t => t.auto_payout_ticket_id);
        const { data, error } = await selectInBatches(ids, batch => db.from('tournament_tickets')
            .select('id,club_id,holder_id,status,redeemed_at,cancelled_at').eq('club_id', KINGS_CLUB_UUID).in('id', batch));
        if (error) throw error;
        for (const row of data) issued.set(row.id, row);
    } catch (error) {
        unavailable = true;
        console.warn('[Notifications] Ticket Status Unavailable', error?.code || 'read_failed');
    }
    for (const [n, {playerId}] of active) {
        const details = {};
        if (unavailable) details.benefitsUnavailable = true;
        const invite = accepted.get(playerId);
        const ticket = tickets.get(playerId);
        if (invite && (!n.data?.inviter_id || invite.inviter_id === n.data.inviter_id)) details.acceptedInvite = true;
        if (details.acceptedInvite && ticket &&
            ticket.inviter_id === invite.inviter_id && ticket.invite_code === invite.code) {
            details.ticket = ticketView(ticket, issued.get(ticket.auto_payout_ticket_id));
        }
        const bonus = bonuses?.find(b => b.user_id === playerId);
        if (bonus?.status === 'claimed') details.bonusStatus = 'Claimed';
        if (bonus?.status === 'pending') details.bonusStatus = 'Pending';
        out.set(n, details);
    }
    return out;
}
