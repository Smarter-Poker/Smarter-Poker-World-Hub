/**
 * PUSH DIGEST COPY (Dan, 2026-12-11)
 *
 * When one dispatch run holds several notices of the same type for the same
 * person, push-dispatch collapses them into ONE push. The old copy for that
 * push was "12 new notifications" with "Latest: dudewhasup Joined KINGS CLUB
 * From Your Invite..." underneath: it named one player out of twelve and told
 * the agent nothing about the other eleven.
 *
 * A digest of invite joins now names who joined, newest first, and counts the
 * rest: "dudewhasup, Kurt678 And 10 More Joined KINGS CLUB." It is built from
 * the rows' own text, which the database writes in one fixed shape
 * (`fn_club_invite_emit_joined`: "<name> Joined <club> From Your Invite." or
 * "<name> Requested To Join <club> From Your Invite."), so no extra query sits
 * on the dispatcher's hot path. A row that does not match that shape is still
 * counted; it just cannot lend a name.
 *
 * Joins and requests to join are never merged into one sentence: "requested"
 * asks the operator to act and "joined" does not. They are digested apart.
 *
 * Copy rules: no em dashes, nothing over the push body budget, and Title Case
 * is applied by the service worker at render time (push-title-case test).
 */

export const DIGEST_THRESHOLD = 3;

const BODY_MAX = 160;
const NAME_MAX = 24;
const CLUB_MAX = 40;
const NAMED = 2;

const INVITE_RE = /^(.+?) (Joined|Requested To Join) (.+?) From Your Invite\./;

/** Parse one club_invite_joined row's body into who, what and where. */
export function parseInviteJoinBody(body) {
    if (typeof body !== 'string') return null;
    const m = body.trim().match(INVITE_RE);
    if (!m) return null;
    const name = m[1].trim();
    const club = m[3].trim();
    if (!name || !club) return null;
    return { name, club, action: m[2] === 'Joined' ? 'joined' : 'requested' };
}

/**
 * The grouping key for digesting. Same person, same event; invite joins are
 * additionally split by joined versus requested to join.
 */
export function digestGroupKey(row) {
    // Combine confirmed administrator and inviter receipts within the batch.
    // Never absorb welcome messages, requests or rewards sharing an event.
    if (row.confirmedJoin) return row.recipient_user_id + '|confirmed-join';
    const base = `${row.recipient_user_id}|${row.event}`;
    if (row.event !== 'club_invite_joined') return base;
    const parsed = parseInviteJoinBody(row.body);
    const action = parsed?.action
        || (/Requested To Join/i.test(String(row.title || '')) ? 'requested' : 'joined');
    return `${base}|${action}`;
}

function clip(text, max) {
    const s = String(text).replace(/\s+/g, ' ').trim();
    return s.length <= max ? s : `${s.slice(0, max - 3).trimEnd()}...`;
}

function newestFirst(rows) {
    return [...rows].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
}

/** "A", "A And B", "A, B And 10 More" */
function nameList(names, total) {
    const shown = names.slice(0, NAMED).map((n) => clip(n, NAME_MAX));
    const more = total - shown.length;
    if (shown.length === 0) return `${total} Players`;
    if (more <= 0) return shown.length === 1 ? shown[0] : `${shown[0]} And ${shown[1]}`;
    return `${shown.join(', ')} And ${more} More`;
}

/**
 * Title, body and tag for a digest of invite joins, or null when the rows are
 * not invite joins. Rows may arrive in any order.
 */
export function composeInviteJoinDigest(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return null;
    if (!rows.every((r) => r?.event === 'club_invite_joined')) return null;
    const ordered = newestFirst(rows);
    const parsed = ordered.map((r) => parseInviteJoinBody(r.body));
    const action = parsed.find(Boolean)?.action
        || (/Requested To Join/i.test(String(ordered[0].title || '')) ? 'requested' : 'joined');

    const names = [];
    const seen = new Set();
    const clubs = [];
    for (const p of parsed) {
        if (!p) continue;
        const key = p.name.toLowerCase();
        if (!seen.has(key)) { seen.add(key); names.push(p.name); }
        if (!clubs.includes(p.club)) clubs.push(p.club);
    }
    const total = ordered.length;
    const who = nameList(names, total);
    const verb = action === 'requested' ? 'Requested To Join' : 'Joined';
    let where;
    if (clubs.length === 0) where = 'Your Club';
    else if (clubs.length === 1) where = clip(clubs[0], CLUB_MAX);
    else {
        const others = clubs.length - 1;
        where = `${clip(clubs[0], CLUB_MAX)} And ${others} Other Club${others === 1 ? '' : 's'}`;
    }
    const body = clip(`${who} ${verb} ${where}.`, BODY_MAX);
    const title = action === 'requested'
        ? `${total} Players Requested To Join`
        : `${total} Players Joined From Your Invite`;
    const carrier = ordered[0];
    return { title, body, tag: `digest:${carrier.event}:${action}:${carrier.recipient_user_id}` };
}

/**
 * The digest push for a group, newest row carrying. `label` is the plural noun
 * for the generic copy ("messages"), used for every event with no copy of its
 * own.
 */
export function composeDigest(group, label = 'notifications') {
    const special = composeInviteJoinDigest(group);
    if (special) return special;
    const carrier = newestFirst(group)[0];
    return {
        title: `${group.length} new ${label}`,
        body: carrier.body
            ? `Latest: ${String(carrier.body).slice(0, 140)}`
            : `You have ${group.length} unread ${label}.`,
        tag: `digest:${carrier.event}:${carrier.recipient_user_id}`,
    };
}
