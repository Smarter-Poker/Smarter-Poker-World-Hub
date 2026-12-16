/**
 * PUSH NOTIFICATION ACTIONS FOR A REQUEST TO JOIN (Dan, 2026-12-11)
 *
 * A single "Your Invite Requested To Join" push carries two buttons, Approve
 * and Deny. A button never decides anything inside the service worker: it
 * OPENS the club's Applicants page with the request named
 * (`?review=<player>&decision=approve|deny`), and that page asks the operator
 * to confirm and then calls the existing `fn_review_join_request` under their
 * own session. No push button acts on its own, and nothing here adds a
 * privilege: a viewer who cannot review sees the page's own access message.
 *
 * Only the single, undigested notice gets buttons. A digest is about several
 * players and has no one request to answer.
 */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CLUB_URL = new RegExp(`^/hub/club-arena/clubs/(${UUID})(?:[/?#]|$)`, 'i');
const PLAYER_TAG = new RegExp(`^club_invite_joined:(${UUID})$`, 'i');

export function applicantsReviewUrl(clubId, playerId, decision) {
    return `/hub/club-arena/clubs/${clubId}/applicants?review=${playerId}&decision=${decision}`;
}

/** `{ actions, actionUrls }` for a single request-to-join push, otherwise null. */
export function joinRequestPushActions(row) {
    if (!row || row.event !== 'club_invite_joined') return null;
    if (!/Requested To Join/i.test(String(row.title || ''))) return null;
    const club = String(row.url || '').match(CLUB_URL);
    const player = String(row.tag || '').match(PLAYER_TAG);
    if (!club || !player) return null;
    const clubId = club[1].toLowerCase();
    const playerId = player[1].toLowerCase();
    return {
        actions: [
            { action: 'approve', title: 'Approve' },
            { action: 'deny', title: 'Deny' },
        ],
        actionUrls: {
            approve: applicantsReviewUrl(clubId, playerId, 'approve'),
            deny: applicantsReviewUrl(clubId, playerId, 'deny'),
        },
    };
}

// Browsers typically show two actions. Opening either deep link leaves the
// final RSVP to an authenticated player on the selected event.
const HOME_LINEUP = new RegExp(`^(/hub/home-games/[a-z0-9_-]+\\?lineupEvent=${UUID})(?:&rsvpAction=seat)?#lineup$`, 'i');
export function homeGamePushActions(row) {
    if (!['home_game_new','home_game_new_followed','home_game_reminder','home_game_seat',
        'home_game_waitlist_promoted','home_group_announcement'].includes(row?.event)
        || String(row.tag || '').startsWith('digest:')) return null;
    const base = String(row.url || '').match(HOME_LINEUP)?.[1];
    if (!base || base.length > 260) return null;
    const seatOnly = row.event === 'home_game_seat' || row.event === 'home_game_waitlist_promoted';
    const actions = seatOnly ? [{ action: 'seat', title: 'Review Seat' }] : [
        { action: 'yes', title: 'I Am Coming' }, { action: 'seat', title: 'Pick A Seat' },
    ];
    return { actions, actionUrls: Object.fromEntries(actions.map(({action}) =>
        [action, base + '&rsvpAction=' + action + '#lineup'])) };
}
