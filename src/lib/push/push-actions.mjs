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
// A game link has two shapes. A group with a social page links to
// /hub/home-games/<slug>; a group without one falls back in the database to
// its own page, /hub/commander/home-games/<group uuid>. Both carry the same
// buttons, and each button stays on the page the notification itself opens.
const HOME_PAGE = `(?:/hub/home-games/[a-z0-9_-]+|/hub/commander/home-games/${UUID})`;
const HOME_LINEUP = new RegExp(`^(${HOME_PAGE}\\?lineupEvent=${UUID})(?:&rsvpAction=(?:seat|ack))?#lineup$`, 'i');
const STREAM = new RegExp(`^/room-live\\?group=${UUID}$`, 'i');
const NIGHT = new RegExp(`^/hub/commander/home-games/${UUID}/manage\\?tab=night$`, 'i');
const allowedHomeEvents = new Set(['home_game_new','home_game_new_followed','home_game_reminder',
    'home_game_seat','home_game_waitlist_promoted','home_group_announcement',
    'home_game_cancelled','home_game_table','home_game_live']);
function direct(action, title, url) {
    return {actions:[{action,title}],actionUrls:{[action]:url}};
}

export function homeGamePushActions(row) {
    if (!allowedHomeEvents.has(row?.event) || String(row.tag || '').startsWith('digest:')) return null;
    const url = String(row.url || '');
    if (row.event === 'home_game_live') return STREAM.test(url) ? direct('watch','Watch Now',url) : null;
    if (row.homeIntent === 'deadline') return NIGHT.test(url) ? direct('manage','Review Game',url) : null;
    const base = url.match(HOME_LINEUP)?.[1];
    if (!base || base.length > 260) return null;
    let choices;
    switch (row.homeIntent || row.event) {
        case 'new': case 'home_game_new': case 'home_game_new_followed':
            choices = [['yes',"I'm In"],['no',"Can't Make It"]]; break;
        case 'available': case 'preferred':
            choices = [['seat','Claim Seat'],['pass','Pass']]; break;
        case '2h': case 'reconfirm':
            choices = [['confirm','Confirm'],['late','Running Late']]; break;
        case 'promoted': case 'home_game_waitlist_promoted':
            choices = [['accept','Accept'],['decline','Decline']]; break;
        case 'confirmed':
            choices = [['view','View Game'],['calendar','Add To Calendar']]; break;
        case 'changed': case 'location':
            return direct('details','View Details',base+'#lineup');
        case 'started':
            choices = [['here','I’m Here'],['view','View Lineup']]; break;
        case 'friend':
            return direct('view','View Lineup',base+'#lineup');
        case 'table': case 'home_game_table':
            choices = [['seat','Join Table']]; break;
        case 'cancelled': case 'home_game_cancelled':
            choices = [['ack','Acknowledge']]; break;
        case 'reserved': case 'home_game_seat':
            choices = [['seat','Review Seat']]; break;
        case '24h': choices = [['confirm','Confirm'],['seat','Review Seat']]; break;
        case 'announcement': case 'home_group_announcement':
            choices = [['yes','I Am Coming'],['seat','Pick A Seat']]; break;
        default: return null;
    }
    return {
        actions:choices.map(([action,title])=>({action,title})),
        actionUrls:Object.fromEntries(choices.map(([action])=>
            [action,base+(action==='view'?'':'&rsvpAction='+action)+'#lineup'])),
    };
}
