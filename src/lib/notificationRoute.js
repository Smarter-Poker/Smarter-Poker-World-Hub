/**
 * Canonical notification route resolver.
 * ═══════════════════════════════════════════════════════════════════════
 * ONE place that answers: "when a user taps this notification, where do
 * they go?"
 *
 * WHY THIS EXISTS (2026-08-25, Dan)
 * ---------------------------------
 * Before this file there were five notification renderers across two
 * repos, each with its own routing switch, each checking a different
 * subset of the three places a destination can be stored (`link`,
 * `action_url`, or a key inside the `data` / `metadata` JSON). The result
 * was measurable: at the time of writing, production held
 *
 *     waitlist_seat_open  1219 rows   0 with a link
 *     friend_accept       3188 rows   0 with a link
 *     friend_request      1193 rows   0 with a link
 *     union_invoice          4 rows   0 with a link
 *     like / comment        18 rows   0 with a link
 *
 * Every one of those was a dead tap. This module is the single source of
 * truth; `/api/notifications/feed` runs it server-side and hands every
 * client a resolved `link`, so no renderer ever has to route again.
 *
 * RULES
 * -----
 * - Return an app-relative path ('/hub/...') or null. Never a bare word.
 * - Never invent a route. Every path below is confirmed to exist; see
 *   `docs/notification-routes.md` for the proof table.
 * - Adding a producer? Add its type here IN THE SAME COMMIT, and add a
 *   case to __tests__/notificationRoute.test.js.
 */

import { homeGameUrl } from './home-games/urls.js';
import { liveInviteHref } from './messenger/liveInvite.mjs';

/** Club Arena is a Vite SPA mounted under this prefix inside the Next app. */
const CA = '/hub/club-arena';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Producers disagree about casing and about which JSON column they use.
 * `friend_request` writes data.sender_id; `bonus` writes metadata.clubId;
 * `page_completion_nudge` writes metadata.page_id. Rather than police that
 * from the read side, flatten both columns and accept either spelling.
 */
function payload(n) {
    const data = n && typeof n.data === 'object' && n.data ? n.data : {};
    const meta = n && typeof n.metadata === 'object' && n.metadata ? n.metadata : {};
    // data wins on collision: it is the column the live triggers write.
    return { ...meta, ...data };
}

/** First non-empty value among several possible key spellings. */
function pick(bag, ...keys) {
    for (const k of keys) {
        const v = bag[k];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return null;
}

/**
 * Percent-encode one path segment.
 *
 * 232 of 906 usernames in production (26%) contain characters that are not
 * legal unencoded in a URL path: spaces ('solver steve'), apostrophes
 * ("chase o'ryan"), '@' ('@todd') and non-ASCII ('jorg' with an umlaut).
 * The old code interpolated the username raw, so a quarter of all profile
 * deep links were malformed. Mirrored by public.fn_url_encode_segment in
 * the database, which the push-outbox trigger relies on.
 */
function seg(v) {
    return encodeURIComponent(String(v));
}

/** Trim, and reject anything that is not a usable relative or absolute URL. */
function clean(url) {
    if (!url) return null;
    const s = String(url).trim();
    if (!s) return null;
    if (s.startsWith('/') || s.startsWith('http://') || s.startsWith('https://')) return s;
    return null;
}

/**
 * Resolve a notification row to a destination path.
 *
 * @param {object} n - notification row. May carry `actor_username` if the
 *                     caller has already run profile enrichment (the feed
 *                     API has; raw DB readers have not).
 * @returns {string|null} app-relative path, or null when genuinely nowhere
 *                        to go (in which case the row renders unclickable
 *                        rather than pretending and failing).
 */
export function resolveNotificationRoute(n) {
    if (!n) return null;

    const t = String(n.type || '').trim();
    const d = payload(n);

    // ── 1. Explicit destination already stored on the row ──────────────
    // Backend triggers set these for home_game/home_group/live/system.
    // They are authoritative: never second-guess a producer that told us,
    // except when an owner operational alert stored the generic `/hub/club-arena`
    // root fallback alongside an attributed `tournament_id` or `table_id`.
    const explicit = clean(n.link) || clean(n.action_url);
    if (explicit) {
        const normalizedExplicit = explicit
            .replace(/^https?:\/\/(?:www\.)?smarter\.poker(?=\/)/i, '')
            .replace(/\/+$/, '');
        if (
            normalizedExplicit === CA &&
            ((d.source === 'owner-real-alert' && d.kind !== 'money') || d.source === 'owner-attention')
        ) {
            const tid = pick(d, 'tournament_id', 'tournamentId');
            if (tid) return `${CA}/tournaments/${seg(tid)}`;
            const tblId = pick(d, 'table_id', 'tableId');
            if (tblId) return `${CA}/table/${seg(tblId)}`;
            const handId = pick(d, 'hand_id', 'handId');
            if (handId) return `${CA}/hand-history?hand=${seg(handId)}`;
            const clubId = pick(d, 'club_id', 'clubId');
            if (clubId) return `${CA}/clubs/${seg(clubId)}`;
        }
        if (/^\/hub\/messenger\?conversation=[0-9a-f-]{36}$/i.test(normalizedExplicit)) {
            const msgId = pick(d, 'message_id', 'messageId');
            if (msgId && UUID_RE.test(msgId)) {
                return `${normalizedExplicit}&message=${seg(msgId)}`;
            }
        }
        // A Club Arena club lives at /clubs/<id>. The weekly rakeback notice and the promo heater
        // alert were stored with /club/<id>, which is a card room's page here and answers a club's
        // id with "Venue Not Found". data.club_id tells the two apart.
        const club = /^(\/hub\/club-arena)?\/club\/([^/?#]+)/.exec(normalizedExplicit);
        if (club && (club[1] || club[2] === pick(d, 'club_id', 'clubId'))) {
            return normalizedExplicit.replace(/^(?:\/hub\/club-arena)?\/club\//, `${CA}/clubs/`);
        }
        return explicit;
    }

    // ── 2. Club Arena poker types ─────────────────────────────────────
    // The seat-open alert is the single largest dead-click population in
    // the table. data.table_id -> the live table surface.
    if (t === 'waitlist_seat_open' || t === 'seat_available' || t === 'waitlist_ready' || t === 'table_ready') {
        const tableId = pick(d, 'table_id', 'tableId');
        if (tableId) return `${CA}/table/${seg(tableId)}`;
        return `${CA}/waitlist`;
    }

    /* An offer that LAPSED goes to the waitlist, never to the table (Dan
       2026-08-30). The seat is gone — that is what this notification says —
       so sending the tap to `/table/<id>` lands the player on a full table
       with nothing to do, which reads as the app being broken rather than as
       "you missed it". The waitlist page is where they can rejoin the queue,
       which is the only action left. The table id is deliberately not used
       even though it is in the payload. */
    if (t === 'waitlist_offer_expired') {
        return `${CA}/waitlist`;
    }

    if (t === 'table_opened') {
        const tableId = pick(d, 'table_id', 'tableId');
        if (tableId) return `${CA}/table/${seg(tableId)}`;
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}`;
        return CA;
    }

    if (t === 'table_invite' || t === 'your_turn' || t === 'your_turn_reminder' || t === 'time_bank_active' || t === 'hand_won') {
        const tableId = pick(d, 'table_id', 'tableId');
        if (tableId) return `${CA}/table/${seg(tableId)}`;
        return null;
    }

    if (
        t === 'tournament_starting' ||
        t === 'tournament_start' ||
        t === 'tournament_registered' ||
        t === 'tournament_created' ||
        t === 'tournament_blinding_off' ||
        t === 'tournament_resumed'
    ) {
        const tid = pick(d, 'tournament_id', 'tournamentId');
        if (tid) return `${CA}/tournaments/${seg(tid)}`;
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/tournaments`;
        return `${CA}/tournaments`;
    }

    // ── 3. Union money ────────────────────────────────────────────────
    // union_invoice is the weekly statement ("SHARK CLUB owes Midway Union
    // 220,615.68"). Statements page lists invoices; settlement page is
    // where the chips actually move, so a FAILED settlement goes there.
    if (t === 'union_invoice') {
        const unionId = pick(d, 'union_id', 'unionId');
        if (unionId) return `${CA}/unions/${seg(unionId)}/statements`;
        return `${CA}/unions`;
    }

    if (t === 'settlement' || t === 'settlement_failed' || t === 'settlement_complete') {
        const unionId = pick(d, 'union_id', 'unionId');
        if (unionId) return `${CA}/unions/${seg(unionId)}/settlement`;
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/settlement`;
        return `${CA}/settlement-dashboard`;
    }

    if (t === 'settlement_dispute_filed' || t === 'dispute_resolved') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/disputes`;
        return `${CA}/disputes`;
    }

    if (t === 'cashout_overdue' || t === 'notice_board_mention' || t === 'notice_board_reply') {
        const clubId = pick(d, 'club_id', 'clubId');
        const noticeId = pick(d, 'notice_id', 'noticeId');
        if (clubId) {
            const suffix = noticeId ? `&noticeId=${seg(noticeId)}${t === 'notice_board_reply' ? '&openThread=1' : ''}` : '';
            return `/hub/messenger?clubId=${seg(clubId)}&folder=notice-board${suffix}`;
        }
        return '/hub/messenger';
    }

    // Unpaid invoice reminders (fn_send_invoice_reminders) always store an
    // action_url; this is only the fallback for a row that lost it.
    if (t === 'invoice_reminder' || t === 'invoice_payment_reported' || t === 'invoice_payment_corrected' || t === 'invoice_payment_not_received') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `/hub/messenger?clubId=${seg(clubId)}&folder=invoices`;
        const conversationId = pick(d, 'conversation_id', 'conversationId');
        if (conversationId) return `/hub/messenger?conversation=${seg(conversationId)}`;
        return '/hub/messenger';
    }

    if (t === 'cashout_prebreach_warning') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `/hub/messenger?clubId=${seg(clubId)}&folder=invoices`;
        return '/hub/messenger';
    }

    if (
        t === 'cashout_request' ||
        t === 'cashout_requested' ||
        t === 'cashout_approved' ||
        t === 'cashout_denied' ||
        t === 'cashout_cancelled' ||
        t === 'cashout_request_escrow' ||
        t === 'cashout_expired_refund'
    ) {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/financials`;
        return `${CA}/wallet`;
    }

    if (t === 'chip_distribution' || t === 'clawback') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/cashier`;
        return `${CA}/wallet`;
    }

    if (t === 'chips_minted') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/financials`;
        return `${CA}/wallet`;
    }

    if (
        t === 'agent_credit' ||
        t === 'credit_request' ||
        t === 'credit_approved' ||
        t === 'credit_denied' ||
        t === 'credit_cancelled'
    ) {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/agent-dashboard`;
        return t === 'credit_request' ? `${CA}/credit-admin` : `${CA}/agent-portal`;
    }

    // ── 4. Club Arena club-scoped ─────────────────────────────────────
    if (t === 'club_announcement' || t === 'club_invite' || t === 'member_approved') {
        const clubId = pick(d, 'club_id', 'clubId', 'club_slug', 'clubSlug');
        if (clubId) return `${CA}/clubs/${seg(clubId)}`;
        return t === 'member_approved' ? CA : null;
    }

    if (t === 'join_request') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/applicants`;
        return CA;
    }

    const groupId = pick(d, 'group_id', 'groupId', 'home_group_id');
    if (t === 'club_invite_joined' || (t === 'member_joined' && !groupId && pick(d, 'club_id', 'clubId'))) {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) {
            const sub = d.membership_status === 'pending' ? 'applicants' : 'members';
            return `${CA}/clubs/${seg(clubId)}/${sub}`;
        }
        return CA;
    }

    if (t === 'member_removed' || t === 'club_member_left' || t === 'member_left') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/members`;
        return CA;
    }

    if (t === 'bonus' || t === 'promotion' || t === 'rakeback' || t === 'promo_received' || t === 'promo_distributed') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/promotions`;
        return `${CA}/bonuses`;
    }

    if (t === 'weekly_rakeback_credit' || t === 'rakeback_claimed') {
        return `${CA}/rakeback`;
    }

    if (t === 'bbj_won') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/jackpot`;
        return CA;
    }

    if (t === 'fraud_alert') {
        const clubId = pick(d, 'club_id', 'clubId');
        if (clubId) return `${CA}/clubs/${seg(clubId)}/anti-cheat`;
        return `${CA}/anti-cheat`;
    }

    if (t === 'achievement' || t === 'achievement_unlocked') {
        return `${CA}/achievements`;
    }

    // ── 4b. Live streams & Home Games ─────────────────────────────────
    if (t === 'live' || t === 'live_started' || t === 'live_now') {
        const sid = pick(d, 'stream_id', 'streamId');
        if (sid) return `/hub/social-media?stream=${seg(sid)}`;
        return '/hub/lives';
    }

    if (t === 'live_invite') {
        return liveInviteHref(d.content || '');
    }

    if (t === 'live_scheduled') {
        return '/hub/lives';
    }

    if (t.startsWith('home_game') || t.startsWith('home_group') || t === 'member_joined') {
        return homeGameUrl({
            slug: pick(d, 'slug', 'host_social_page_slug', 'home_group_slug'),
            club_code: pick(d, 'club_code', 'home_group_club_code'),
            id: groupId,
        });
    }

    // ── 5. Social: posts ──────────────────────────────────────────────
    // Previously `like` and `comment` dropped the post id and dumped the
    // user on the feed root. /hub/social-media?post=<id> is read by
    // pages/hub/social-media/index.js and opens the post directly.
    if (t === 'like' || t === 'comment' || t === 'mention' || t === 'post_like' || t === 'post_comment' || t === 'reply' || t === 'tag') {
        const postId = pick(d, 'post_id', 'postId');
        if (postId) {
            const isReel = d.is_reel === true || d.post_type === 'reel';
            return isReel ? `/hub/reels?id=${seg(postId)}` : `/hub/social-media?post=${seg(postId)}`;
        }
        return '/hub/social-media';
    }

    // ── 6. Social: people ─────────────────────────────────────────────
    // The feed API resolves data.sender_id -> profiles.username before
    // calling us, so actor_username is normally present here.
    if (t === 'friend_request' || t === 'friend_accept' || t === 'friend_accepted'
        || t === 'new_follow' || t === 'follow' || t === 'follow_request') {
        if (n.actor_username) return `/hub/user/${seg(n.actor_username)}`;
        // A pending request is actionable on the friends screen; a settled
        // one is not, but /hub/friends is still the honest destination.
        return '/hub/friends';
    }

    // ── 7. Messaging ──────────────────────────────────────────────────
    // Accounting delivery normally includes action_url, but a realtime insert
    // and older rows can reach a notification surface before that field is
    // present. Keep their exact conversation destination in the same verified
    // Messenger path as ordinary messages. Messenger resolves that link using
    // the current account and club membership, so a deleted conversation or
    // revoked invoice never becomes access through an old notification.
    if (t === 'message' || t === 'messenger_message' || t === 'direct_message'
        || t === 'new_message' || t === 'missed_call' || t === 'accounting_invoice' || t === 'agent_weekly_statement') {
        const convo = pick(d, 'conversation_id', 'conversationId', 'thread_id');
        if (convo) {
            const msgId = pick(d, 'message_id', 'messageId');
            const msgSuffix = msgId && UUID_RE.test(msgId) ? `&message=${seg(msgId)}` : '';
            return `/hub/messenger?conversation=${seg(convo)}${msgSuffix}`;
        }
        if (t === 'accounting_invoice') {
            const clubId = pick(d, 'club_id', 'clubId');
            if (clubId) return `/hub/messenger?clubId=${seg(clubId)}&folder=invoices`;
        }
        return '/hub/messenger';
    }

    if (t === 'weekly_wire_published') {
        const edition = pick(d, 'edition', 'editionNumber');
        return edition && /^\d+$/.test(edition) ? `/hub/wire/${edition}` : '/hub/wire';
    }

    if (t === 'monthly_magazine_published') {
        const issueSlug = pick(d, 'slug', 'issuePeriod', 'issue_period', 'issue', 'issueNumber');
        return issueSlug && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(issueSlug) ? `/hub/magazine/${seg(issueSlug)}` : '/hub/magazine';
    }

    // A monthly magazine draft waiting for its final check opens the studio (admins only receive it).
    if (t === 'monthly_magazine_draft_ready') {
        return '/admin/newsletter';
    }
    // The release early warning (last days of the month) opens the studio too (admins only receive it).
    if (t === 'monthly_magazine_preflight') {
        return '/admin/newsletter';
    }

    if (t === 'lead_sms_reply') {
        return pick(d, 'growth_lead_id', 'growthLeadId')
            ? '/admin/growth-leads?tab=captured'
            : '/admin/leads';
    }

    // ── 8. Generic payload shapes, for types we do not know by name ────
    const pageType = pick(d, 'page_type', 'pageType');
    const pageId = pick(d, 'page_id', 'pageId');
    if (pageType && pageId) {
        if (pageType === 'venue') return `/hub/venues/${seg(pageId)}`;
        if (pageType === 'tour') return `/hub/tours/${seg(pageId)}`;
        if (pageType === 'series') return `/hub/series/${seg(pageId)}`;
        return `/club/${seg(pageId)}`;
    }

    const clubId = pick(d, 'club_id', 'clubId');
    if (clubId) {
        if (d.source === 'club_arena') return `${CA}/clubs/${seg(clubId)}`;
        return `/club/${seg(clubId)}`;
    }
    if (pageId) return `/hub/social-pages/${seg(pageId)}`;

    const postId = pick(d, 'post_id', 'postId');
    if (postId) {
        const isReel = d.is_reel === true || d.post_type === 'reel';
        return isReel ? `/hub/reels?id=${seg(postId)}` : `/hub/social-media?post=${seg(postId)}`;
    }

    const tournamentId = pick(d, 'tournament_id', 'tournamentId');
    if (tournamentId) return `${CA}/tournaments/${seg(tournamentId)}`;

    const tableId = pick(d, 'table_id', 'tableId');
    if (tableId) return `${CA}/table/${seg(tableId)}`;

    if (n.actor_username) return `/hub/user/${seg(n.actor_username)}`;
    if (t.includes('friend') || t.includes('follow')) return '/hub/friends';

    // ── 9. Nowhere to go. Say so, so the row renders unclickable. ──────
    return null;
}

export default resolveNotificationRoute;
