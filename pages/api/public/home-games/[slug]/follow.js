/**
 * ══════════════════════════════════════════════════════════════════════════
 *  PUBLIC HOME GAMES — FOLLOW / UNFOLLOW API (phase40 hardened)
 *  POST   /api/public/home-games/[slug]/follow   — follow this page
 *  DELETE /api/public/home-games/[slug]/follow   — unfollow
 *  GET    /api/public/home-games/[slug]/follow   — check if current user follows
 * ══════════════════════════════════════════════════════════════════════════
 *
 *  Auth required (Bearer token). Follows live in `social_page_followers`.
 *
 *  follower_count consistency:
 *    The existing DB trigger `trg_page_follower_count` atomically increments
 *    and decrements `social_pages.follower_count` whenever a row is inserted,
 *    deleted, or has its status transitioned to/from 'approved'. Inserting
 *    with status='approved' makes the trigger do the counting for us —
 *    NO read-modify-write in application code, which closes the TOCTOU race
 *    the previous version had under concurrent follows.
 *
 *  Approval (F6b, decided 2026-12-11):
 *    A Home Game follow is a request. Like /api/social/pages/follow, POST
 *    records it as 'pending' until the host approves it in Commander, and a
 *    pending (or rejected) row is never moved to 'approved' by the follower.
 *    Club pages follow in one step as before.
 *
 *  Privacy / safety:
 *    Unlisted or paused pages cannot be followed:
 *    POST returns 404 so a stale slug can no longer add followers to a page
 *    the host has taken down, inflate its follower_count, or push a
 *    notification to the host. GET and DELETE stay open on purpose — an
 *    existing follower must always be able to see their state and unfollow,
 *    and neither of those leaks anything about the page. Follower identities
 *    are never leaked to anonymous callers.
 */

import { createClient } from '../../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../../src/lib/apiErrorHandler';
import { sendPushNotification } from '../../../../../src/lib/commander/pushNotifications';
import { homeGameFollowContext } from '../../../../../src/lib/home-games/socialFollowPrivacy.mjs';
import { playersBlocked } from '../../../../../src/lib/home-games/playerBlocks.server.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY Not Configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

async function resolveUser(req) {
    const auth = req.headers.authorization || '';
    const token = auth.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { data, error } = await getSupabase().auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
}

// Resolve slug -> social_page (must be home_game + public).
async function resolvePage(slug) {
    const { data, error } = await getSupabase()
        .from('social_pages')
        .select('id, page_type, is_public, follower_count, slug, name, linked_entity_id, linked_entity_type, home_listing:metadata->home_listing')
        .eq('slug', slug)
        // audit F-10: this filtered page_type='home_game' only, while
        // [slug].js and vouch.js both accept 'club'. A home group promoted to
        // a club keeps its public page but changes page_type, so Follow 404'd
        // on exactly the groups most likely to have followers.
        .in('page_type', ['home_game', 'club'])
        .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return data;
}

// Re-read the current follower_count after a mutation. The count is maintained
// by `trg_page_follower_count` and updated atomically, so a fresh SELECT gives
// the post-trigger value. Best-effort: if the reread fails for any reason we
// fall back to the pre-mutation count + delta so the response still looks
// sensible; this mirrors what the UI displayed before the mutation anyway.
async function readFollowerCount(pageId, fallback) {
    try {
        const { data } = await getSupabase()
            .from('social_pages')
            .select('follower_count')
            .eq('id', pageId)
            .maybeSingle();
        if (data && typeof data.follower_count === 'number') return data.follower_count;
    } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
    return fallback;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    try {
        const method = (req.method || 'GET').toUpperCase();

        // GET under read limit; POST/DELETE under write limit.
        const limit = method === 'GET' ? LIMITS.read : LIMITS.write;
        if (!applyRateLimit(req, res, limit)) return;

        if (!['GET', 'POST', 'DELETE'].includes(method)) {
            res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
            return res.status(405).json({ success: false, error: 'Method Not Allowed' });
        }

        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const slug = safeQ(req.query.slug);
        if (!slug || typeof slug !== 'string') {
            return res.status(400).json({ success: false, error: 'Slug Required' });
        }

        const page = await resolvePage(slug);
        if (!page) {
            return res.status(404).json({ success: false, error: 'Home Game Not Found' });
        }

        const user = await resolveUser(req);
        if (!user) {
            return res.status(401).json({ success: false, error: 'Authentication Required' });
        }

        const supabase = getSupabase();

        // ── GET: current follow state ─────────────────────────────────────
        if (method === 'GET') {
            const { data: follow } = await supabase
                .from('social_page_followers')
                .select('id, created_at, status, notifications_enabled')
                .eq('page_id', page.id)
                .eq('user_id', user.id)
                .maybeSingle();
            return res.status(200).json({
                success: true,
                is_following: !!(follow && follow.status === 'approved'),
                pending: !!(follow && follow.status === 'pending'),
                follower_count: page.follower_count || 0,
                follow: follow || null,
            });
        }

        // ── POST: follow (idempotent) ─────────────────────────────────────
        if (method === 'POST') {
            // A stale page flag cannot reopen a paused listing. Existing
            // followers can still unsubscribe while it is unpublished.
            if (page.is_public !== true || page.home_listing?.paused === true) {
                return res.status(404).json({ success: false, error: 'Home Game Not Found' });
            }

            // A player the host banned or declined, and a group that is no
            // longer active, get the same refusal /api/social/pages/follow
            // gives. Without it this route was the way around that refusal:
            // it wrote an approved follow for anyone who was signed in.
            const homeContext = await homeGameFollowContext(supabase, page, user.id);
            // A block between the player and the host reads as the same refusal.
            if (homeContext.homeGame && (!homeContext.active || homeContext.denied
                || await playersBlocked(supabase, user.id, [homeContext.ownerId]))) {
                return res.status(403).json({ success: false, error: 'This Home Game Is Not Accepting Your Follow Request' });
            }

            // F6b: a Home Game follow waits for the host, exactly as
            // /api/social/pages/follow records it. Only a host action in
            // Commander (the moderation path of the main route) approves it.
            const requiresApproval = homeContext.homeGame === true || page.page_type === 'home_game';
            const followStatus = requiresApproval ? 'pending' : 'approved';

            const { data: existing } = await supabase
                .from('social_page_followers')
                .select('id, status')
                .eq('page_id', page.id)
                .eq('user_id', user.id)
                .maybeSingle();

            if (existing && (existing.status === 'approved' || existing.status === followStatus)) {
                // Already approved, or already waiting: nothing to change. A
                // pending row stays pending; the follower cannot upgrade it.
                const approved = existing.status === 'approved';
                return res.status(200).json({
                    success: true,
                    is_following: approved,
                    pending: !approved,
                    status: existing.status,
                    already: true,
                    follower_count: page.follower_count || 0,
                });
            }

            if (existing) {
                // A rejected (or other non-approved) row becomes a fresh
                // request for a Home Game, or an approved follow on a club.
                const { error: updErr } = await supabase
                    .from('social_page_followers')
                    .update({ status: followStatus, notifications_enabled: true })
                    .eq('id', existing.id);
                if (updErr) throw updErr;
            } else {
                // The count trigger counts only approved rows, so a pending
                // insert leaves follower_count alone until the host approves.
                const { error: insErr } = await supabase
                    .from('social_page_followers')
                    .insert({
                        page_id: page.id,
                        user_id: user.id,
                        role: 'follower',
                        status: followStatus,
                        notifications_enabled: true,
                    });
                if (insErr) {
                    // Unique-constraint race: another request beat us. Treat as success.
                    const isUnique = /duplicate|unique|23505/i.test(insErr.message || '') ||
                                     insErr.code === '23505';
                    if (!isUnique) throw insErr;
                }
            }

            const newCount = await readFollowerCount(
                page.id,
                (page.follower_count || 0) + (requiresApproval ? 0 : 1),
            );

            // Tell the host (a request to approve, or a new follower).
            // Non-blocking — never fails the main request.
            try { await dispatchFollowNotification(supabase, { page, follower_user_id: user.id, pending: requiresApproval }); }
            catch (e) { console.warn('[follow] notify threw:', e?.message || e); }

            return res.status(201).json({
                success: true,
                is_following: !requiresApproval,
                pending: requiresApproval,
                status: followStatus,
                already: false,
                follower_count: newCount,
            });
        }

        // ── DELETE: unfollow (idempotent) ─────────────────────────────────
        if (method === 'DELETE') {
            const { data: existing } = await supabase
                .from('social_page_followers')
                .select('id, status')
                .eq('page_id', page.id)
                .eq('user_id', user.id)
                .maybeSingle();

            if (!existing) {
                return res.status(200).json({
                    success: true,
                    is_following: false,
                    was_following: false,
                    follower_count: page.follower_count || 0,
                });
            }

            const wasApproved = existing.status === 'approved';

            const { error: delErr } = await supabase
                .from('social_page_followers')
                .delete()
                .eq('id', existing.id);
            if (delErr) throw delErr;

            const expectedDelta = wasApproved ? -1 : 0;
            const newCount = await readFollowerCount(
                page.id,
                Math.max(0, (page.follower_count || 0) + expectedDelta)
            );

            return res.status(200).json({
                success: true,
                is_following: false,
                was_following: wasApproved,
                follower_count: newCount,
            });
        }

        // Unreachable — guard above returns 405.
        return res.status(405).end();
    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        // eslint-disable-next-line no-console
        console.warn('[public/home-games/slug/follow]', err);
        if (!res.headersSent) {
            // Internal error text is logged above, never returned to the caller.
            return res.status(500).json({ success: false, error: 'Internal Server Error' });
        }
    }
}

/**
 * dispatchFollowNotification
 * Sends in-app notification + push to the host whenever someone follows
 * their home game page. Deduped to once per follower and page per 24 hours so
 * re-follows (e.g. unfollow then re-follow) don't spam.
 */
async function dispatchFollowNotification(supabase, { page, follower_user_id, pending = false }) {
    try {
        // Resolve the group owner (host) via social_pages.linked_entity_id
        const { data: groupRow } = await supabase
            .from('commander_home_groups')
            .select('owner_id, name')
            .eq('id', page.linked_entity_id)
            .maybeSingle();

        const host_user_id = groupRow?.owner_id;
        if (!host_user_id || host_user_id === follower_user_id) return;

        // 24-hour dedup.
        // Filters on the `data` JSONB column — the canonical payload column on
        // public.notifications. Filtering a column the table doesn't have makes
        // PostgREST 42703 the whole query, which would leave `recent` null and
        // silently disable dedup (host gets a push on every follow/unfollow
        // toggle), so the error is logged rather than swallowed.
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: recent, error: recentErr } = await supabase
            .from('notifications')
            .select('id')
            .eq('user_id', host_user_id)
            .eq('type', 'home_game_new_follower')
            .gte('created_at', oneDayAgo)
            .filter('data->>follower_id', 'eq', String(follower_user_id))
            // Per page: following a host's second game is news of its own.
            .filter('data->>page_id', 'eq', String(page.id))
            .limit(1);
        if (recentErr) {
            console.warn('[follow] dedup lookup failed:', recentErr.message);
        }
        if (recent && recent.length > 0) return;

        // Resolve follower display name
        const { data: profile } = await supabase
            .from('profiles')
            .select('display_name, username')
            .eq('id', follower_user_id)
            .maybeSingle();
        // display_name || username only: this name goes to the host, and a
        // legal or first name is owner-only (OWNER_ONLY_PROFILE_COLUMNS).
        const followerName = profile?.display_name || profile?.username || 'Someone';

        const gameName = groupRow?.name || page.name || 'Your Home Game';
        const manageUrl = `https://smarter.poker/hub/commander/home-games/${encodeURIComponent(page.linked_entity_id)}/manage?tab=saves`;
        const titleText = pending
            ? `${followerName} Wants To Follow ${gameName}`
            : `${followerName} Is Now Following ${gameName}`;
        const bodyText = pending
            ? `Approve Or Decline The Request In Commander.`
            : `Tap To View Your Home Game Page.`;
        const metadata = {
            follower_id: String(follower_user_id),
            follower_name: followerName,
            page_id: String(page.id),
            page_slug: page.slug,
            group_name: gameName,
        };

        // In-app notification.
        // Only real columns on public.notifications: user_id, type, title,
        // message, data, read, actor_id, link. Adding anything else (metadata /
        // action_url / is_read) fails the whole insert with 42703, which used to
        // mean the host never got the bell notification AND the dedup anchor
        // above never existed.
        const { error: err_notifications_vjuvs } = await supabase.from('notifications').insert({
            user_id: host_user_id,
            // _push:'inline' stops fn_mirror_notification_to_push_outbox mirroring
            // this row -- the explicit sendPushNotification() below already
            // handles push. Without it the user got TWO pushes for one follow.
            type: 'home_game_new_follower',
            title: titleText,
            message: bodyText,
            data: { ...(metadata || {}), _push: 'inline' },
            actor_id: follower_user_id,
            link: manageUrl,
            read: false,
        });
        if (err_notifications_vjuvs) console.warn('[Supabase] Silent mutation failed in notifications:', err_notifications_vjuvs.message);

        // Push notification
        await sendPushNotification({
            externalUserIds: [host_user_id],
            title: titleText,
            message: bodyText,
            url: manageUrl,
            data: { ...metadata, notification_type: 'home_game_new_follower' },
        });
    } catch (e) {
        console.warn('[follow] dispatchFollowNotification failed (non-fatal):', e?.message || e);
    }
}
