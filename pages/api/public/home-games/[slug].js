/**
 * ══════════════════════════════════════════════════════════════════════════
 *  PUBLIC HOME GAME — SINGLE GROUP API (by slug)
 *  GET /api/public/home-games/[slug]
 * ══════════════════════════════════════════════════════════════════════════
 *
 *  Resolves social_pages.slug (page_type='home_game') → linked commander_home_group
 *  and returns the full public profile: group, host, upcoming games, posts, counts.
 *
 *  No auth required. Private/unlisted groups return a reduced invitation identity.
 *  Current privacy is checked on every request; public projections are not cached.
 */

import { readVerifiedHosts } from '../../../../src/lib/home-games/hostVerification.mjs';
import { requireServiceRoleKey } from '../../../../src/lib/server/serviceRoleKey';
import { isGroupPubliclyVisible } from '../../../../src/lib/home-games/locationUtils.js';
import { homeListingHidden } from '../../../../src/lib/home-games/publicVenueProjection.mjs';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { publicGameWindow, addPublicHomeGameSeatCounts, publicHomeGamesUnavailable, publicLocationFilter } from '../../../../src/lib/home-games/publicScheduleServer.mjs';
import { gamesAhead } from '../../../../src/lib/home-games/playerSchedule.mjs';
import { publicProfileSettings, publicRatingSummary } from '../../../../src/lib/home-games/publicProfile.mjs';
import { withHostReliability } from '../../../../src/lib/home-games/hostReliability.mjs';
import { homeGameTownListed } from '../../../../src/lib/home-games/geoDirectoryServer.mjs';
import { jitterCoord } from '../../../../src/lib/home-games/geoPrivacy.js';

const LISTING_CRAWLER = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless/i;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('public/home-games/[slug]');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET') {
      res.setHeader('Allow', ['GET']);
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const slug = safeQ(req.query.slug);
    if (!slug || typeof slug !== 'string') {
      return res.status(400).json({ success: false, error: 'Slug Required' });
    }

    const supabase = getSupabase();

    // 1. Resolve slug to social_page
    const { data: page, error: pageErr } = await supabase
      .from('social_pages')
      .select(
        'id, slug, name, description, avatar_url, cover_url, location_city, location_state, location_country, is_public, follower_count, post_count, view_count, linked_entity_type, linked_entity_id, home_listing:metadata->home_listing, created_at, updated_at'
      )
      .eq('slug', slug)
      .in('page_type', ['home_game', 'club'])
      .maybeSingle();

    if (pageErr) throw pageErr;
    if (!page) {
      return res.status(404).json({ success: false, error: 'Home Game Not Found' });
    }

    // 2. Fetch linked commander_home_group for live data
    const groupId = page.linked_entity_id;
    if (!groupId || page.linked_entity_type !== 'home_group') {
      return res.status(404).json({ success: false, error: 'Home Game Group Link Missing' });
    }

    const { data: group, error: groupErr } = await supabase
      .from('commander_home_groups')
      .select(
        `
        id, name, description, tagline, is_private, is_active,
        timezone, city, state, zip_code, default_game_type, default_stakes,
        typical_buyin_min, typical_buyin_max, max_players,
        typical_day, typical_time, frequency, member_count,
        cover_photo_url, profile_photo_url, club_code, owner_id,
        contact_phone, website_url,
        created_at, updated_at, last_activity_at, inactivity_hidden_sent_at, settings,
        profiles:owner_id (id, display_name, avatar_url)
      `
      )
      .eq('id', groupId)
      .maybeSingle();

    if (groupErr) throw groupErr;
    // BUG-FIX: removed `group.is_private` from this guard.
    // Private groups are VISIBLE on the public page — their join flow creates
    // a pending request instead of immediately adding the member. Returning 404
    // for private groups broke the entire join-request flow and made private
    // game pages unreachable.
    if (!group || !group.is_active) {
      return res.status(404).json({ success: false, error: 'Home Game Not Available' });
    }

    // Player Journey (2026-12-17): one count per group per local day in
    // hg_listing_views. Nothing about the viewer is stored or sent. Obvious
    // crawlers are skipped; a counting failure never affects the page.
    if (req.query.preview !== '1' && !LISTING_CRAWLER.test(String(req.headers?.['user-agent'] || ''))) {
      // try/catch as well as the await: a client that cannot count at all (no
      // rpc, a thrown call) must not turn the page into an outage either.
      try { await supabase.rpc('hg_count_listing_view', { p_group: group.id }); } catch { /* the count is best effort */ }
    }

    // A private or unlisted room is not in its town's directory, so the town may have no page at all
    // (the-midway-club linked to a 404 until 2027-01-01). The page links there only on a yes.
    let cityListed = false;
    if (req.query.preview !== '1') {
      try {
        cityListed = await homeGameTownListed(supabase, page.location_state || group.state, page.location_city || group.city);
      } catch (error) {
        console.warn('[public/home-games/[slug]] town directory unread:', error?.message || error);
      }
    }

    // 3b. Private / unlisted pages get a REDUCED payload.
    //     A private group's invite_code IS the credential that gates entry,
    //     and contact_phone / settings / per-event approximate coordinates
    //     are host PII. The page stays reachable (so the join-request flow
    //     still works) but only exposes identity + a join link, mirroring
    //     what pages/api/public/home-game/[code].js returns for private groups.
    if (group.is_private !== false || !isGroupPubliclyVisible(group) || homeListingHidden(page)) {
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(200).json(publicLocationFilter({
        success: true,
        data: {
          page: {
            id: page.id,
            slug: page.slug,
            name: page.name,
            description: null,
            avatar_url: page.avatar_url || group.profile_photo_url,
            cover_url: page.cover_url || group.cover_photo_url,
            city: page.location_city || group.city,
            state: page.location_state || group.state,
            country: page.location_country || 'US',
            city_listed: cityListed,
            follower_count: page.follower_count || 0,
            post_count: 0,
            view_count: page.view_count || 0,
            created_at: page.created_at,
          },
          group: {
            id: group.id,
            name: group.name,
            is_private: true,
            // club_code is a SHARE code, not a credential — /home-game/<code>
            // URLs are built from it and the join endpoint still enforces
            // approval. Without it, a private group's own join?slug= link
            // dead-ended at "That invite link is missing a code": the join
            // page resolves the slug through THIS reduced payload and found
            // nothing redeemable. (invite_code stays withheld — that one IS
            // the credential.)
            club_code: group.club_code,
            city: group.city,
            state: group.state,
            member_count: group.member_count || 0,
            // No games_hosted: activity volume is part of what a private group hides.
          },
          host: group.profiles
            ? { id: group.profiles.id, display_name: group.profiles.display_name, avatar_url: group.profiles.avatar_url }
            : null,
          upcoming_games: [],
          posts: [],
          message: 'This Is A Private Group. Request An Invite To See Details.',
          links: {
            join_request: `/hub/commander/home-games/join?slug=${encodeURIComponent(page.slug)}`,
          },
        },
      }));
    }

    // 3. Upcoming games (next 20 scheduled)
    // Two days back is earlier than now in every zone; gamesAhead then keeps
    // only games whose start, in the room's own zone, is still to come. A date
    // alone left last night's unclosed game on the page as upcoming.
    const today = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
      // UNIFIED 2026-08-14: "upcoming" means status IN ('scheduled','confirmed')
      // on every public surface. This endpoint previously used
      // .neq('status','cancelled'), which also surfaced draft (unpublished),
      // in_progress and same-day completed games — so the slug page offered
      // seat requests on events that request-seat.js (which checks
      // scheduled/confirmed) then rejected, and the two public endpoints
      // disagreed about the same group's schedule.

    const ahead = await publicGameWindow((start, end) => supabase
      .from('commander_home_games')
      // Dan-fix/tournament-buildout: include format so the client can render
      // tournaments distinctly from cash games, plus structure/starting_stack
      // (both real columns on commander_home_games) so the public tournament
      // cards stop labelling every event 'Standard'. NOTE: do NOT add columns
      // here without confirming they exist — selecting a missing column
      // 42703's the whole query, silently emptying upcoming_games.
      .select(
        'id, title, description, game_type, stakes, format, structure, starting_stack, buyin_min, buyin_max, scheduled_date, start_time, end_time, max_players, min_players, allow_guests, guest_limit, rsvp_yes, rsvp_maybe, waitlist_count, rsvps_closed, rsvp_closes_at, status, food_drinks, neighborhood, approximate_lat, approximate_lng, timezone'
      )
      .eq('group_id', group.id)
      .gte('scheduled_date', today)
      .in('status', ['scheduled', 'confirmed'])
      .order('scheduled_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(start, end), (upcomingGames) => gamesAhead(upcomingGames, group.timezone));

    // rsvp_yes is a legacy party-row count. Capacity is guest-aware now, so
    // publish a privacy-safe aggregate seat count without exposing RSVP rows.
    // Also snap/jitter every event's approximate coordinates through the shared
    // home-game geoPrivacy primitive so raw host coordinates never leak here.
    const upcomingGamesWithSeats = await addPublicHomeGameSeatCounts(supabase, ahead);
    const upcomingGamesOut = upcomingGamesWithSeats.map((ev) => {
      const jittered = jitterCoord(group.id, ev.approximate_lat, ev.approximate_lng);
      return {
        ...ev,
        approximate_lat: jittered.lat,
        approximate_lng: jittered.lng,
      };
    });

    // 4. Recent public posts on the social page
    // audit F-33: this did not destructure `error`, so an RLS change or schema
    // drift rendered as "no posts" forever — silently, and inconsistently with
    // the upcoming-games query twelve lines above which does surface its error.
    const { data: posts, error: postsErr } = await supabase
      .from('social_page_posts')
      .select(
        'id, content, content_type, media_urls, like_count, comment_count, share_count, is_pinned, post_type, created_at, author_id'
      )
      .eq('page_id', page.id)
      .eq('visibility', 'public')
      .eq('is_approved', true)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(10);

    if (postsErr) {
      console.warn('[public/home-games/[slug]] posts query failed:', postsErr.message);
      throw postsErr;
    }

    // Hydrate post authors in one batch
    let postsOut = [];
    if (posts && posts.length) {
      const authorIds = Array.from(new Set(posts.map((p) => p.author_id).filter(Boolean)));
      let authors = {};
      if (authorIds.length) {
        const { data: profRows, error: authorsError } = await supabase
          .from('profiles')
          .select('id, display_name, avatar_url')
          .in('id', authorIds);
        if (authorsError) throw authorsError;
        (profRows || []).forEach((p) => {
          authors[p.id] = p;
        });
      }
      postsOut = posts.map((p) => ({
        ...p,
        author: authors[p.author_id] || null,
      }));
    }

    const verifiedHosts = await readVerifiedHosts(supabase, [group.id]);
    let ratingSummary = null;
    try {
      const { data: reviewRows } = await supabase
        .from('commander_home_game_reviews')
        .select('rating, is_hidden, reviewer_id, commander_home_games!inner(group_id)')
        .eq('commander_home_games.group_id', group.id)
        .order('created_at', { ascending: false })
        .limit(200);
      // Null below the minimum number of different reviewers.
      ratingSummary = publicRatingSummary(reviewRows);
    } catch { /* Non-fatal if reviews query is omitted in minimal mocks */ }
    const [{ host_reliability: hostReliability, games_hosted: gamesHosted }] = await withHostReliability(supabase, [{ id: group.id }]);
    return res.status(200).json(publicLocationFilter({
      success: true,
      data: {
        host_reliability: hostReliability,
        ...(ratingSummary ? { rating_summary: ratingSummary } : {}),
        page: {
          id: page.id,
          slug: page.slug,
          name: page.name,
          description: page.description,
          avatar_url: page.avatar_url || group.profile_photo_url,
          cover_url: page.cover_url || group.cover_photo_url,
          city: page.location_city || group.city,
          state: page.location_state || group.state,
          country: page.location_country || 'US',
          city_listed: cityListed,
          follower_count: page.follower_count || 0,
          post_count: page.post_count || 0,
          view_count: page.view_count || 0,
          created_at: page.created_at,
        },
        group: {
          id: group.id,
          name: group.name,
          host_verified: verifiedHosts.has(String(group.id)),
          description: group.description || group.tagline || '',
          tagline: group.tagline,
          default_game_type: group.default_game_type,
          default_stakes: group.default_stakes,
          typical_buyin_min: group.typical_buyin_min,
          typical_buyin_max: group.typical_buyin_max,
          max_players: group.max_players,
          frequency: group.frequency,
          typical_day: group.typical_day,
          typical_time: group.typical_time,
          member_count: group.member_count || 0,
          // Proven games only (hostReliability.mjs), null when unread. Never the stored counter.
          games_hosted: gamesHosted,
          // invite_code REMOVED 2026-08-14: it is the credential that redeems
          // membership and this endpoint is public and CDN-cached. discover
          // dropped it on 2026-08-12 (audit M-1); this endpoint was missed —
          // a runtime probe found it still serving codes for every group.
          // club_code (a share code, not a credential) is what links use.
          club_code: group.club_code,
          // Contact info — only present if host has set them
          ...(group.contact_phone ? { contact_phone: group.contact_phone } : {}),
          ...(group.website_url   ? { website_url:   group.website_url   } : {}),
          // The room's own clock and general area, which the page labels.
          timezone: group.timezone,
          city: group.city,
          state: group.state,
          // Raw settings stay out of this payload (audit 2026-08-14). That
          // removal also emptied the house rules, tables, tournaments and
          // schedule sections of the page, which read them. This is a named
          // projection of those fields only (publicProfile.mjs).
          settings: publicProfileSettings(group.settings),
          created_at: group.created_at,
        },
        host: group.profiles
          ? { id: group.profiles.id, display_name: group.profiles.display_name, avatar_url: group.profiles.avatar_url }
          : null,
        upcoming_games: upcomingGamesOut,
        posts: postsOut,
      },
    }));
  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    // eslint-disable-next-line no-console
    console.warn('[public/home-games/[slug]]', err);
    if (!res.headersSent) {
      return publicHomeGamesUnavailable(res);
    }
  }
}
