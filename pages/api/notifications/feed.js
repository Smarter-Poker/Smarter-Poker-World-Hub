/**
 * GET /api/notifications/feed
 * ═══════════════════════════════════════════════════════════════
 * Unified notification feed: social + poker/page notifications,
 * actor profiles pre-joined, read status resolved server-side.
 *
 * Replaces 2 separate API calls + 2 client-side Supabase queries
 * with a single round-trip. Returns in <500ms on warm instances.
 *
 * Response:
 *   { success: true, notifications: [...], totalUnread: number }
 * ═══════════════════════════════════════════════════════════════
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { enrichOperationalResolution } from '../../../src/lib/notifications/operationalResolution.mjs';
import { enrichClubJoinNotices } from '../../../src/lib/notifications/clubJoinNotice.mjs';
import { resolveNotificationRoute } from '../../../src/lib/notificationRoute';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { loadTurnedOffKeys, withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

/**
 * Title-case for display, WITHOUT destroying acronyms.
 *
 * Dan's house rule is that forward-facing copy has the first letter of every
 * word capitalised. The original implementation did that by lowercasing the
 * rest of each word, which is fine for prose and wrong for a poker product,
 * because this table is full of acronyms:
 *
 *     'A Seat Just Opened At PLO5 1.00/2.00'  ->  '... At Plo5 1.00/2.00'
 *     'A Seat Just Opened At NLH 3.00/6.00'   ->  '... At Nlh 3.00/6.00'
 *     'Weekly player P&L failed'              ->  'Weekly Player P&l Failed'
 *     "club/union settlement"                 ->  'Club/union Settlement'
 *
 * All four were visible in the notifications list. NLH, PLO, PLO5, MTT, SNG,
 * BBJ, VIP, GTO, ICM, EV are not typos to be corrected.
 *
 * Rules:
 *   - a token with no lowercase letters and at least two characters is left
 *     exactly as it is (NLH, PLO5, P&L, SHARK CLUB, roman numerals);
 *   - otherwise capitalise the first letter of each alphabetic run, so
 *     hyphens and slashes get their own capital ('win-loss' -> 'Win-Loss',
 *     'club/union' -> 'Club/Union') instead of only the first fragment.
 */
function enforceTitleCase(str) {
    if (!str) return '';
    return String(str)
        .split(' ')
        .map((word) => {
            if (!word) return word;
            // Already an acronym / deliberately capitalised. Leave it alone.
            const letters = word.replace(/[^A-Za-z]/g, '');
            if (letters.length >= 2 && letters === letters.toUpperCase()) return word;
            // Capitalise each alphanumeric/alphabetic run: handles hyphens, slashes, dots.
            //   1. A run containing a digit (`p95`, `v2`, `a224b68ae`) is a name/identifier,
            //      not an English word — leave it untouched (matches worker/index.js).
            //   2. A run directly after an apostrophe (`week's`, `don't`) or an inline
            //      parenthetical plural suffix (`subscription(s)`) is not a new word.
            return word.toLowerCase().replace(/[A-Za-z0-9]+/g, (run, offset, full) => {
                if (/[0-9]/.test(run)) return run;
                const prev = offset > 0 ? full[offset - 1] : '';
                if (prev === "'" || prev === '\u2019') return run;
                if (prev === '(' && offset >= 2 && /[A-Za-z0-9]/.test(full[offset - 2])) return run;
                return run.charAt(0).toUpperCase() + run.slice(1);
            });
        })
        .join(' ');
}

const OPERATIONAL_COPY_TYPES = new Set([
    'system', 'club_security', 'page_completion_nudge', 'weekly_wire_published',
    'monthly_magazine_published', 'engine_break_failed', 'engine_break_recovered',
    'estate_digest', 'admin_test', 'self_test', 'diagnostic', 'financial_digest',
    'weekly_payout_report', 'weekly_horse_promo_report', 'weekly_settlement_summary',
    'financial_incident', 'financial_incident_resolved', 'financial_attestation',
    'guarantee_bank_short', 'guarantee_bank_recovered',
]);

function formatOperationalFeedText(text, type, data) {
    if (typeof text !== 'string' || !text || !text.includes('_')) return text ?? '';
    const t = typeof type === 'string' ? type.trim().toLowerCase() : '';
    const src = typeof data?.source === 'string' ? data.source.trim() : '';
    const isOperational = OPERATIONAL_COPY_TYPES.has(t) ||
        src === 'owner-real-alert' ||
        src === 'owner-route-reader-silence' ||
        (typeof data?.alert === 'string' && data.alert.trim().length > 0) ||
        (typeof data?.alertname === 'string' && data.alertname.trim().length > 0);
    if (!isOperational) return text;
    return text.replace(/[^\s()[\]{}<>"',;:!?]+/g, (word) => {
        if (word.includes('/') || word.includes('://') || word.startsWith('@')) return word;
        const trailingDotsMatch = /\.+$/.exec(word);
        const trailingDots = trailingDotsMatch ? trailingDotsMatch[0] : '';
        const core = trailingDots ? word.slice(0, -trailingDots.length) : word;
        if (!/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(core)) return word;
        let parts = core.split('_').filter(Boolean);
        if (parts.length < 2) return word;
        if (parts[0]?.toLowerCase() === 'fn' && parts.length >= 3) {
            const second = parts[1]?.toLowerCase();
            parts = (second === 'ca' || second === 'sp') && parts.length >= 4 ? parts.slice(2) : parts.slice(1);
        }
        const seg = (s) => (s && s === s.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s);
        if (parts[0]?.toLowerCase() === 'all' && parts[1]?.toLowerCase() === 'in') {
            return ['All-In', ...parts.slice(2).map(seg)].join(' ') + trailingDots;
        }
        return parts.map(seg).join(' ') + trailingDots;
    });
}

// ── Server-side in-memory TTL cache (retired — always fresh) ─────────────────
// Retained as a no-op export for existing callers; serverless lambdas do not
// share process memory, so caching feeds per-lambda served stale rows for 15s
// after cross-lambda mark-read / delete mutations.
export function invalidateFeedCache() {
    // no-op: feed is always read fresh with private, no-store
}

// A keyset cursor preserves equal-time rows across the two notification sources.
// Social rows sort before page rows at the same instant, then by native UUID.
function compareRows(a, b) {
    const stamp = row => Date.parse(row.created_at) * 1000 +
        Number((String(row.created_at).match(/\.(\d+)/)?.[1] || '').padEnd(6, '0').slice(3, 6));
    return stamp(b) - stamp(a) ||
        (a._source === b._source ? String(b.id).localeCompare(String(a.id)) : a._source === 'social' ? -1 : 1);
}

function decodeCursor(raw) {
    if (!raw) return null;
    if (typeof raw !== 'string' || raw.length > 512) throw new Error('Invalid Notification Cursor');
    let cursor;
    try { cursor = JSON.parse(raw); } catch { throw new Error('Invalid Notification Cursor'); }
    if (!['social', 'poker'].includes(cursor?.source) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor?.at || '') ||
        !Number.isFinite(Date.parse(cursor.at)) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor?.id || '')) {
        throw new Error('Invalid Notification Cursor');
    }
    return cursor;
}

function afterCursor(query, source, cursor) {
    if (!cursor) return query;
    if (source === cursor.source) {
        return query.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
    }
    return source === 'poker' ? query.lte('created_at', cursor.at) : query.lt('created_at', cursor.at);
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/feed');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const supabase = getSupabase();
        const { user: serverUser } = await getServerUserWithFallback(req, supabase);
        if (!serverUser) {
            return res.status(401).json({ success: false, error: 'Auth required' });
        }
        const userId = serverUser.id;
        // Realtime detail changes (including rows below page one) use the same
        // authenticated view, switches and enrichment as a normal page.
        let ids = null;
        if (req.query.ids !== undefined) {
            const raw = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
            if (req.query.cursor || !raw.length || raw.length > 30 ||
                raw.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
                return res.status(400).json({ success: false, error: 'Invalid Notification IDs' });
            }
            ids = [...new Set(raw)];
        }
        const { history = '', search = '', clubId, since, until, tracked, inbox = '' } = req.query;
        const validId = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
        const validTime = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
            Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
        const savedIds = typeof tracked === 'string' ? tracked.split(',') : [];
        if ((clubId !== undefined && (!history || !validId(clubId))) ||
            (tracked !== undefined && (history !== 'joins' || !savedIds.length || savedIds.length > 30 || !savedIds.every(validId))) ||
            ((since !== undefined || until !== undefined) && (!history || !validTime(since) || !validTime(until) || since >= until))) {
            return res.status(400).json({ success: false, error: 'Invalid Join History Scope' });
        }
        if (!['','all','personal','unread','pages','older'].includes(inbox) || (inbox && history) ||
            !['', 'joins', 'dismissed'].includes(history) || typeof search !== 'string' ||
            search.length > 80 || (!history && !inbox && search) || /[\x00-\x1f*]/.test(search)) {
            return res.status(400).json({ success: false, error: 'Invalid Join History Search' });
        }
        const requestedLimit = Number.parseInt(req.query.limit || '50', 10);
        const limit = ids?.length || Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 50, 1), 100);
        let cursor;
        try { cursor = decodeCursor(req.query.cursor); } catch (error) {
            if (sendServiceKeyMissing(res, error)) return;
            return res.status(400).json({ success: false, error: error.message });
        }
        if (history && cursor && cursor.source !== 'social') {
            return res.status(400).json({ success: false, error: 'Invalid Join History Cursor' });
        }
        // Always read authoritative state from Postgres (no per-lambda cache drift).

        // A type the player turned off is never shown (Dan, 2026-12-17): the
        // rows the database stored turned off and the older rows of that type
        // are left out in SQL, so a page is never spent on hidden rows.
        const turnedOffKeys = await loadTurnedOffKeys(supabase, userId);

        // ── Phase 1: Fetch social notifications + page_followers in parallel ──
        // Read personal_notifications as the caller (security_invoker=true) so the
        // feed obeys the exact same RLS visibility boundary as mark-read/delete/unread-count.
        const personal = withTurnedOffFilters(callerSupabase(req)
            .from('personal_notifications')
            .select('id, type, title, message, data, read, is_read, created_at, user_id, actor_id, action_url, link')
            .eq('user_id', userId), FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys, [], history === 'dismissed');
        // PostgREST uses a quoted literal for punctuation in a logical
        // expression. Escape LIKE wildcards first, then the literal itself.
        const term = search.trim().replace(/[\\%_]/g, '\\$&').replace(/["\\]/g, '\\$&');
        const messageSearch = 'title.ilike."%'+term+'%",message.ilike."%'+term+'%"';
        if (inbox && term) personal.or(messageSearch);
        if (inbox==='unread') personal.not('read','is',true).not('is_read','is',true);
        if (history) {
            // Match the durable receipt predicate of dismiss_personal_notifications.
            // Search the original player/club text before pagination. Never splice
            // untrusted text into a PostgREST .or() expression.
            personal.or('type.eq.member_joined,and(type.eq.club_invite_joined,or(data->>join_delivery.eq.true,data->>membership_status.in.(active,approved)))');
            if (clubId) personal.eq('data->>club_id', clubId.toLowerCase());
            if (since) personal.gte('created_at', since).lt('created_at', until);
            // Intersect targeted refreshes with tracked receipts before querying.
            if (savedIds.length) ids = ids ? ids.filter(id=>savedIds.includes(id)) : savedIds;
            if (search.trim()) personal.ilike('message', '%' + search.trim().replace(/[\\%_]/g, '\\$&') + '%');
        }
        const [socialResult, followsResult] = await Promise.all([
            // in-list: bounded by 30 validated notification UUIDs
            inbox==='pages' || ids?.length === 0 ? { data: [] } : afterCursor(ids ? personal.in('id', ids) : personal, 'social', cursor)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(limit + 1),

            ids || history || inbox==='personal' ? { data: [] } : supabase
                .from('page_followers')
                .select('page_type, page_id')
                .eq('user_id', userId)
                .limit(100),
        ]);

        // A refused authoritative read is not a confirmed empty feed.
        if (socialResult.error) throw socialResult.error;
        if (followsResult.error) throw followsResult.error;
        const socialNotifs = (socialResult.data || []).map(n => ({ ...n, _source: 'social' }));

        // ── Phase 2: Fetch poker notifs (only if user follows pages) ──
        // BUG-FIX: Removed dead Promise.resolve() placeholder. page_notifications
        // and notification_reads now run sequentially only when needed (can't
        // parallelize because we need page_notification IDs first).
        // Phases 2, 3.5 and 4 depend only on Phase 1, not on each other, so they
        // run together: three sequential Supabase round trips became one wait.
        const pokerPromise = (async () => {
        let pokerNotifs = [];
        // Match the existing poker notification route's filter boundary.
        // Follow ids are user-provided text and must not reshape a service query.
        const safeFollows = (followsResult.data || []).filter(f =>
            /^[A-Za-z0-9_]{1,32}$/.test(String(f.page_type || '')) &&
            /^[A-Za-z0-9_-]{1,64}$/.test(String(f.page_id || ''))
        );
        if (safeFollows.length > 0) {
            const orConditions = safeFollows
                .map(f => `and(page_type.eq.${f.page_type},page_id.eq.${f.page_id})`)
                .join(',');

            const followed = supabase
                .from('page_notifications')
                .select('*')
                .or(orConditions);
            if (term) followed.or(messageSearch);
            const { data: pageNotifRows, error: pageError } = await afterCursor(followed, 'poker', cursor)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(limit + 1);
            if (pageError) throw pageError;

            if (pageNotifRows && pageNotifRows.length > 0) {
                const allIds = pageNotifRows.map(n => n.id);
                const { data: reads, error: readError } = await supabase
                    .from('notification_reads')
                    .select('notification_id')
                    .eq('user_id', userId)
                    // in-list: bounded by the page (limit + 1, at most 101 ids)
                    .in('notification_id', allIds)
                    .limit(allIds.length);
                if (readError) throw readError;

                const readSet = new Set((reads || []).map(r => r.notification_id));
                pokerNotifs = pageNotifRows.map(pn => ({
                    id: 'poker-' + pn.id,
                    user_id: userId,
                    title: pn.title || 'Page Update',
                    message: pn.message || pn.content || '',
                    type: pn.notification_type || 'page_update',
                    read: readSet.has(pn.id),
                    created_at: pn.created_at,
                    data: { page_type: pn.page_type, page_id: pn.page_id },
                    _source: 'poker',
                    actor_name: pn.title || 'Page Update',
                    actor_avatar_url: null,
                    actor_username: null,
                }));
            }
        }
        return pokerNotifs;
        })();

        // ── Phase 3.5 input: home_group notifications are social rows, so their
        // group ids are known before the merge (a superset of the page shown).
        const groupIds = [...new Set(
            socialNotifs
                .filter(n => n.type === 'home_group_friend_joined' || n.type === 'home_group_announcement')
                .map(n => n.data?.group_id)
                .filter(id => id && typeof id === 'string' && id.match(/^[0-9a-f-]{36}$/i))
        )];
        const groupsPromise = groupIds.length > 0
            // BUG-36 FIX: Cast group IDs explicitly as uuid type to avoid type mismatch
            ? supabase
                .from('commander_home_groups')
                .select('id, name')
                // in-list: bounded by the page (limit + 1, at most 101 ids)
                .in('id', groupIds)
                .limit(groupIds.length)
            : Promise.resolve({ data: [] });

        // ── Phase 4: Enrich social notifications with actor profiles (server-side) ──
        // BUG-FIX: Also collect friend_id for home_group_friend_joined type notifications
        // so those get avatar/username resolution too (was previously invisible to enrichment).
        const actorIds = [...new Set(
            socialNotifs
                .map(n => {
                    // BUG-17 fix: friend_request stores sender_id (not actor_id) — include it
                    // Also check the top-level actor_id column (not just data JSONB)
                    // BUG-FIX: Also check liker_id and commenter_id from legacy triggers
                    return n.actor_id || n.data?.actor_id || n.data?.sender_id || n.data?.friend_id || n.data?.liker_id || n.data?.commenter_id;
                })
                .filter(Boolean)
        )];

        // BUG-FIX: Old regex /^([A-Za-z]+\s+[A-Za-z]+)/ required TWO words,
        // breaking enrichment for single-name actors. Now also tries single-word match.
        const actorNames = [...new Set(
            socialNotifs
                .filter(n => !n.actor_id && !n.data?.actor_id && !n.data?.sender_id && !n.data?.friend_id && !n.data?.liker_id && !n.data?.commenter_id)
                .map(n => {
                    if (typeof n.title !== 'string') return null;
                    const twoWord = n.title.match(/^([A-Za-z]+\s+[A-Za-z]+)/);
                    if (twoWord) return twoWord[1];
                    const oneWord = n.title.match(/^([A-Za-z][A-Za-z0-9_]+)/);
                    return oneWord ? oneWord[1] : null;
                })
                .filter(Boolean)
        )];

        let profileById = {};
        let profileByName = {};

        const profilesPromise = (async () => {
            if (actorIds.length > 0 || actorNames.length > 0) {
                const [byIdResult, byNameResult] = await Promise.all([
                    actorIds.length > 0
                        ? supabase.from('profiles')
                            .select('id, username, display_name, avatar_url')
                            // in-list: bounded by the page (limit + 1, at most 101 ids)
                            .in('id', actorIds)
                            .limit(actorIds.length)
                        : Promise.resolve({ data: [] }),
                    actorNames.length > 0
                        ? supabase.from('profiles')
                            .select('id, username, display_name, avatar_url')
                            // in-list: bounded by the page (limit + 1, at most 101 names)
                            .in('display_name', actorNames)
                            .limit(Math.max(50, actorNames.length))
                        : Promise.resolve({ data: [] }),
                ]);

                (byIdResult.data || []).forEach(p => { profileById[p.id] = p; });
                (byNameResult.data || []).forEach(p => {
                    if (p.display_name) profileByName[p.display_name.toLowerCase()] = p;
                });
            }
        })();

        // ── Phase 3: Merge + sort ──
        const [pokerNotifs, groupsResult] = await Promise.all([pokerPromise, groupsPromise, profilesPromise]);
        const candidates = [...socialNotifs, ...pokerNotifs].sort(compareRows);
        const combined = candidates.slice(0, limit);
        const last = combined.at(-1);
        const nextCursor = candidates.length > limit && last ? JSON.stringify({
            source: last._source, at: last.created_at,
            id: last._source === 'poker' ? last.id.slice(6) : last.id,
        }) : null;

        // ── Phase 3.5: BUG-28 FIX: Enrich home_group notifications with real group names ──
        // home_group_friend_joined messages were showing raw slugs like 'PHASE40_DM_FEATURE'
        // because the message was stored at insert-time with the slug. Now we resolve the
        // real group name from commander_home_groups and rewrite the message.
        // groupNameById maps id -> string name, or id -> null if group exists but has no name
        // Use a Set to track which IDs were found vs not found at all
        let groupNameById = {};
        let groupFoundIds = new Set();
        (groupsResult?.data || []).forEach(g => {
            groupFoundIds.add(g.id);
            groupNameById[g.id] = g.name || null;
        });


        // ── Phase 5: Apply actor profile enrichment to combined list ──
        const enrichedRows = combined.map(n => {
            // Poker/page notifications carry no actor profile, but they still
            // need a destination — they were previously handed to the client
            // with no `link` at all and relied on each renderer guessing.
            if (n._source === 'poker') {
                return { ...n, link: resolveNotificationRoute(n) };
            }

            const actorId = n.actor_id || n.data?.actor_id || n.data?.sender_id || n.data?.friend_id || n.data?.liker_id || n.data?.commenter_id;
            const profile = actorId
                ? profileById[actorId]
                : (() => {
                    if (typeof n.title !== 'string') return null;
                    const twoWord = n.title.match(/^([A-Za-z]+\s+[A-Za-z]+)/);
                    const key = twoWord?.[1] ?? n.title.match(/^([A-Za-z][A-Za-z0-9_]+)/)?.[1];
                    return key ? profileByName[key.toLowerCase()] : null;
                })();

            // ── The bold prefix ──────────────────────────────────────────
            // The row renders `<b>{actor_name}</b> {message}`, so whatever
            // lands here IS the headline and the rest of the title is never
            // shown. The old fallback took the first two words of the title
            // unconditionally, which is right for "Mason Bekavac commented on
            // your post" and silently truncates every system notification:
            //
            //   'Finish Setting Up Your Page'    -> 'Finish Setting'
            //   'Weekly player P&L failed'       -> 'Weekly player'
            //   'Push Health Alert'              -> 'Push Health'
            //   'Midway Union weekly statement'  -> 'Midway Union'
            //
            // All four were visible in the notifications list with their
            // headline cut off mid-sentence. The two-word slice now applies
            // ONLY when the remainder of the title reads like a social action,
            // i.e. we are actually looking at a person doing something.
            const SOCIAL_VERB = /^(commented|liked|replied|mentioned|shared|posted|started|sent|accepted|added|followed|invited|is\s+now|wants)/i;
            const personFromTitle = (() => {
                if (typeof n.title !== 'string') return null;
                // Names carry apostrophes and hyphens: O'Ryan, Al-Rashid,
                // Anne-Marie. The original [A-Za-z]+ split "Chase O'Ryan"
                // into "Chase O" and left "'Ryan ..." as the remainder.
                const m = n.title.match(/^([A-Za-z][A-Za-z'\u2019-]*\s+[A-Za-z][A-Za-z'\u2019-]*)\s+(.*)$/);
                if (!m) return null;
                return SOCIAL_VERB.test(m[2]) ? m[1] : null;
            })();

            const displayNameRaw = profile?.display_name || profile?.username
                || n.data?.actor_name || n.data?.sender_name
                || personFromTitle
                || n.title
                || 'Someone';
            

            // A poker alias is case-sensitive. Do not substitute an old signup
            // display name or title-case a player's chosen spelling.
            const isJoin = (n.type === 'club_invite_joined' || n.type === 'member_joined') && n.data?.club_id;
            const displayName = isJoin && profile?.username
                ? profile.username
                : enforceTitleCase(formatOperationalFeedText(displayNameRaw, n.type, n.data));

            // BUG-28 FIX: Rewrite home_group message with real group name
            // BUG-36 FIX: Handle groups with null name (dev/test groups) and deleted groups.
            //   - Group found with real name → use real name
            //   - Group found but name is null → generic fallback (dev group)
            //   - Group not in DB at all → generic fallback (deleted group)
            let message = n.message;
            // Only rewrite home_group_friend_joined slug placeholders; never overwrite
            // host-authored home_group_announcement body copy.
            if (n.type === 'home_group_friend_joined' && n.data?.group_id) {
                const gid = n.data.group_id;
                const realGroupName = groupNameById[gid];  // string or null
                if (realGroupName) {
                    // Group exists and has a real name
                    message = `Your friend is now in ${realGroupName} - check it out`;
                } else {
                    // Group not found OR found with null/empty name → avoid showing slug
                    message = 'Your friend joined a Home Game - check it out';
                }
            }
            message = enforceTitleCase(formatOperationalFeedText(message, n.type, n.data));

            const row = {
                ...n,
                read: n.read === true || n.is_read === true,
                title: typeof n.title === 'string' ? formatOperationalFeedText(n.title, n.type, n.data) : '',
                message,
                actor_avatar_url: profile?.avatar_url || null,
                actor_name: displayName,
                actor_username: profile?.username || null,
            };

            // ── Resolve the destination ONCE, here, server-side ───────────
            // Every renderer used to re-implement this and each covered a
            // different subset, which is why "Seat Open" (1219 rows, no
            // link column) was a dead tap in Club Arena. Routing must run
            // AFTER actor enrichment above, because friend_* notifications
            // resolve to /hub/user/<username> and the username only exists
            // once data.sender_id has been joined to profiles.
            // See src/lib/notificationRoute.js and its test.
            return { ...row, link: resolveNotificationRoute(row) };

        });

        // Join notices carry the membership's CURRENT state so the list can
        // offer Approve / Deny only while the request is still open
        // (src/lib/notifications/clubJoinNotice.mjs).
        const enriched = await enrichClubJoinNotices(supabase,
            await enrichOperationalResolution(supabase, enrichedRows, userId), userId);

        // BUG-FIX: notifications table uses is_read as canonical; read is an alias
        // that may not be populated on all rows. Check both to avoid under-counting.
        const totalUnread = enriched.filter(n => !n.read && !n.is_read).length;

        const payload = {
            success: true,
            notifications: inbox==='unread' ? enriched.filter(n=>!n.read && !n.is_read) : enriched,
            serverTime: Date.now(),
            totalUnread,
            nextCursor,
        };

        // User-specific notification state must never serve stale responses after mark-read/delete.
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Cache', 'MISS');

        return res.status(200).json(payload);


    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_) {}
        console.warn('[/api/notifications/feed] Error:', err);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }
    }
}
