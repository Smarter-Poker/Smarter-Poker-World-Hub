/**
 * Print copies for poker rooms: the Club Commander room invite (Dan, 2026-12-22).
 *
 * Rooms can ask for free monthly print copies at /hub/magazine/poker-rooms, but
 * none had. This module drafts the invite Dan sends to Club Commander rooms and
 * works out who would get it. It sends nothing. The only send path is
 * /api/news/magazine-room-invites, one room per request, and only with a
 * confirmation that a signed-in admin made for that exact room, address and
 * draft (`verifyRoomInviteConfirmation`). Room invites wait for Dan's approval
 * before going out: that was the condition of the build.
 *
 * Who is invited: every Club Commander room (poker_venues.commander_enabled)
 * that is open, listed, a real room, not one of the house's own rooms, not
 * already asking for copies, and that has a usable address. Where the address
 * came from is always shown, because Dan decides on it.
 *
 * Pure module: no database, no network.
 */

export const ROOM_INVITE_FORM_URL = 'https://smarter.poker/hub/magazine/poker-rooms';
export const ROOM_INVITE_POSTAL_ADDRESS = 'PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453';

/** Where an address may come from, best first. */
export const ROOM_CONTACT_SOURCES = Object.freeze([
    { key: 'room_listing', label: 'The Room Listing Email' },
    { key: 'commander_owner', label: 'Club Commander Owner On Staff' },
    { key: 'commander_billing', label: 'Club Commander Billing Email' },
    { key: 'room_claim', label: 'Account That Claimed The Room' },
    { key: 'primary_contact', label: 'Room Primary Contact Account' },
    { key: 'commander_account', label: 'Club Commander Subscriber Account' },
]);
const SOURCE_LABEL = new Map(ROOM_CONTACT_SOURCES.map((s) => [s.key, s.label]));

export const ROOM_LEFT_OUT_REASONS = Object.freeze({
    not_open: 'Room Is Not Open',
    not_listed: 'Room Is Not Listed',
    not_a_room: 'Not A Card Room',
    sandbox: 'Test Or Sandbox Room',
    house_room: 'Run By A Platform Admin Account',
    already_subscribed: 'Already Asked For Print Copies',
    no_usable_address: 'No Usable Email Address',
});

const NOT_A_ROOM_TYPES = new Set(['series', 'tour', 'home_game', 'home_group']);
const SANDBOX_NAME_RE = /\b(?:sandbox|never a real room|test room|qa room|demo room)\b/i;
const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);
const LIVE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing', 'past_due']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DASHES_RE = /[\u2012\u2013\u2014\u2015\u2212]|\s-\s|--/;

function clean(value, max = 200) {
    return String(value ?? '')
        .replace(/[\u2012\u2013\u2014\u2015\u2212]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
}

function lowerEmail(value) {
    return String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/^[<("']+|[>)"',;]+$/g, '');
}

function isAdminProfile(profile) {
    if (!profile) return false;
    return profile.is_admin === true || ADMIN_ROLES.has(String(profile.role || '').toLowerCase());
}

function firstName(value) {
    const name = clean(value, 60);
    if (!name || /@/.test(name)) return '';
    const first = name.split(' ')[0];
    if (!/^[A-Za-z][A-Za-z'.]{1,30}$/.test(first)) return '';
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/** FNV-1a 32-bit, as 8 hex digits: a stable fingerprint of one exact draft. */
export function draftFingerprint(...parts) {
    let h = 0x811c9dc5;
    const text = parts.map((p) => String(p ?? '')).join('\u0000');
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/**
 * The invite in Dan's voice: first person, short, plain text, no dashes.
 * Only the subject's room name keeps its own casing; the body is sentences.
 */
export function buildRoomInviteDraft({ roomName = '', contactName = '' } = {}) {
    const room = clean(roomName, 120) || 'your room';
    const hello = firstName(contactName);
    const subject = `Free print copies of Smarter.Poker Magazine for ${room}`;
    const text = [
        `Hi ${hello || 'there'},`,
        '',
        `I'm Dan, and I run Smarter.Poker. Since ${room} runs on Club Commander, I'd like to send you free print copies of Smarter.Poker Magazine every month for your tables and your waiting list area.`,
        '',
        "Each issue has tournament results, strategy spots and a QR code that takes players straight to the digital edition. There's no cost and no contract. You choose how many copies you want, and you can change that or stop any time.",
        '',
        'If you want them, fill in the short form here and tell me where to ship them:',
        ROOM_INVITE_FORM_URL,
        '',
        "If you'd rather not hear about this again, just reply and tell me, and I won't write about it again.",
        '',
        'Thanks,',
        'Dan',
        'Smarter.Poker',
        ROOM_INVITE_POSTAL_ADDRESS,
    ].join('\n');
    return { subject, text, hash: draftFingerprint(subject, text) };
}

/** True when the draft would break Dan's copy rules (dashes, missing form link). */
export function roomInviteDraftProblems(draft) {
    const problems = [];
    const subject = String(draft?.subject || '');
    const text = String(draft?.text || '');
    if (!subject) problems.push('missing_subject');
    if (!text.includes(ROOM_INVITE_FORM_URL)) problems.push('missing_form_link');
    if (DASHES_RE.test(subject) || DASHES_RE.test(text)) problems.push('has_dash');
    if (!/\bI(?:'m|'d)?\b/.test(text)) problems.push('not_first_person');
    return problems;
}

function usable(email, isBlockedEmail) {
    const e = lowerEmail(email);
    if (!e || e.length < 3 || e.length > 254 || !EMAIL_RE.test(e)) return '';
    if (typeof isBlockedEmail === 'function' && isBlockedEmail(e)) return '';
    return e;
}

function normName(value) {
    return clean(value, 200).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Works out who would get the invite.
 *
 * @param {object} input
 * @param {Array} input.venues          poker_venues rows with commander_enabled true
 * @param {Array} input.staff           commander_staff rows (role, is_active, email, display_name, user_id, linked_user_id)
 * @param {Array} input.subscriptions   commander_subscriptions rows (owner_id, billing_email, billing_name, status)
 * @param {Map|object} input.profiles   profile id -> { email, full_name, display_name, role, is_admin }
 * @param {Array} input.roomRequests    magazine_room_subscriptions rows (poker_venue_id, contact_email, room_name, city, state)
 * @param {Function} input.isBlockedEmail   the magazine-rooms blocklist (test and synthetic addresses)
 * @param {Function} [input.isExcludedVenueId]
 * @returns {{ recipients: Array, leftOut: Array }}
 */
export function buildRoomInviteRecipients({
    venues = [],
    staff = [],
    subscriptions = [],
    profiles = new Map(),
    roomRequests = [],
    isBlockedEmail,
    isExcludedVenueId = () => false,
} = {}) {
    if (typeof isBlockedEmail !== 'function') {
        throw new TypeError('buildRoomInviteRecipients needs the magazine-rooms email blocklist');
    }
    const profileOf = (id) => {
        if (!id) return null;
        const key = String(id);
        return profiles instanceof Map ? profiles.get(key) || null : profiles?.[key] || null;
    };
    const byVenue = (rows) => {
        const map = new Map();
        for (const row of Array.isArray(rows) ? rows : []) {
            const key = Number(row?.venue_id);
            if (!Number.isFinite(key)) continue;
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(row);
        }
        return map;
    };
    const staffByVenue = byVenue(staff);
    const subsByVenue = byVenue(subscriptions);

    const requestedVenueIds = new Set();
    const requestedEmails = new Set();
    const requestedPlaces = new Set();
    for (const r of Array.isArray(roomRequests) ? roomRequests : []) {
        if (r?.poker_venue_id != null && Number.isFinite(Number(r.poker_venue_id))) {
            requestedVenueIds.add(Number(r.poker_venue_id));
        }
        const e = lowerEmail(r?.contact_email);
        if (e) requestedEmails.add(e);
        const place = `${normName(r?.room_name)}|${normName(r?.city)}|${String(r?.state || '').trim().toUpperCase()}`;
        if (normName(r?.room_name)) requestedPlaces.add(place);
    }

    const recipients = [];
    const leftOut = [];
    const seen = new Set();
    for (const v of Array.isArray(venues) ? venues : []) {
        const venueId = Number(v?.id);
        if (!Number.isFinite(venueId) || seen.has(venueId) || v?.commander_enabled === false) continue;
        seen.add(venueId);
        const roomName = clean(v?.name, 200) || `Room ${venueId}`;
        const leave = (reason) => leftOut.push({ venueId, roomName, reason, reasonLabel: ROOM_LEFT_OUT_REASONS[reason] });

        if (SANDBOX_NAME_RE.test(roomName)) { leave('sandbox'); continue; }
        if (v?.is_active === false) { leave('not_open'); continue; }
        if (v?.is_suppressed === true) { leave('not_listed'); continue; }
        if (
            NOT_A_ROOM_TYPES.has(String(v?.venue_type || '').trim().toLowerCase()) ||
            v?.canonical_venue_id != null ||
            isExcludedVenueId(venueId)
        ) {
            leave('not_a_room');
            continue;
        }

        const venueStaff = (staffByVenue.get(venueId) || []).filter(
            (s) => String(s?.role || '').toLowerCase() === 'owner' && s?.is_active !== false
        );
        const venueSubs = (subsByVenue.get(venueId) || []).filter((s) =>
            LIVE_SUBSCRIPTION_STATUSES.has(String(s?.status || '').toLowerCase())
        );

        const accountIds = [
            v?.claimed_by,
            v?.primary_contact_id,
            ...venueSubs.map((s) => s?.owner_id),
            ...venueStaff.map((s) => s?.linked_user_id || s?.user_id),
        ].filter(Boolean);
        if (accountIds.some((id) => isAdminProfile(profileOf(id)))) { leave('house_room'); continue; }

        const candidates = [];
        candidates.push({ source: 'room_listing', email: v?.email, name: '' });
        for (const s of venueStaff) candidates.push({ source: 'commander_owner', email: s?.email, name: s?.display_name });
        for (const s of venueSubs) candidates.push({ source: 'commander_billing', email: s?.billing_email, name: s?.billing_name });
        const claim = profileOf(v?.claimed_by);
        candidates.push({ source: 'room_claim', email: claim?.email, name: claim?.full_name || claim?.display_name });
        const primary = profileOf(v?.primary_contact_id);
        candidates.push({ source: 'primary_contact', email: primary?.email, name: primary?.full_name || primary?.display_name });
        for (const s of venueSubs) {
            const p = profileOf(s?.owner_id);
            candidates.push({ source: 'commander_account', email: p?.email, name: p?.full_name || p?.display_name });
        }
        const allAddresses = new Set(candidates.map((c) => lowerEmail(c.email)).filter(Boolean));
        const pick = candidates.find((c) => usable(c.email, isBlockedEmail));

        const place = `${normName(roomName)}|${normName(v?.city)}|${String(v?.state || '').trim().toUpperCase()}`;
        if (
            requestedVenueIds.has(venueId) ||
            requestedPlaces.has(place) ||
            [...allAddresses].some((e) => requestedEmails.has(e))
        ) {
            leave('already_subscribed');
            continue;
        }
        if (!pick) { leave('no_usable_address'); continue; }

        const email = usable(pick.email, isBlockedEmail);
        const draft = buildRoomInviteDraft({ roomName, contactName: pick.name });
        recipients.push({
            venueId,
            roomName,
            city: clean(v?.city, 100),
            state: clean(v?.state, 4).toUpperCase(),
            email,
            source: pick.source,
            sourceLabel: SOURCE_LABEL.get(pick.source),
            subject: draft.subject,
            text: draft.text,
            draftHash: draftFingerprint(venueId, email, draft.subject, draft.text),
        });
    }
    recipients.sort((a, b) => a.roomName.localeCompare(b.roomName) || a.venueId - b.venueId);
    leftOut.sort((a, b) => a.roomName.localeCompare(b.roomName) || a.venueId - b.venueId);
    return { recipients, leftOut };
}

/**
 * The one gate in front of a send. A send goes out only when a signed-in admin
 * (not a cron secret, not an operator key) confirmed this room, this address
 * and this exact draft in this request. Anything else is refused.
 */
export function verifyRoomInviteConfirmation({ auth, recipient, confirmation } = {}) {
    if (!auth || auth.kind !== 'admin' || !auth.userId) return { ok: false, reason: 'admin_session_required' };
    if (!recipient) return { ok: false, reason: 'not_a_recipient' };
    const c = confirmation && typeof confirmation === 'object' ? confirmation : null;
    if (!c || c.confirmedByAdmin !== true) return { ok: false, reason: 'confirmation_required' };
    if (Number(c.venueId) !== Number(recipient.venueId)) return { ok: false, reason: 'confirmation_mismatch' };
    if (lowerEmail(c.email) !== recipient.email) return { ok: false, reason: 'confirmation_mismatch' };
    if (String(c.draftHash || '') !== recipient.draftHash) return { ok: false, reason: 'draft_changed' };
    if (roomInviteDraftProblems(recipient).length) return { ok: false, reason: 'draft_breaks_copy_rules' };
    return { ok: true };
}
