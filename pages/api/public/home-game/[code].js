/**
 * Public Home Game API
 * GET /api/public/home-game/[code] - Get public home game group info
 * No authentication required - returns only public data
 */
import { requireServiceRoleKey } from '../../../../src/lib/server/serviceRoleKey';
import { isGroupPubliclyVisible } from '../../../../src/lib/home-games/locationUtils.js';
import { homeListingHidden } from '../../../../src/lib/home-games/publicVenueProjection.mjs';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
// audit F-13: this was the only public home-games route with no limiter,
// and it is a club_code enumeration oracle that costs 3 service-role
// queries per hit.
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { canonicalPublicUrl } from '../../../../src/lib/publicOrigin.mjs';
import { gamesAhead } from '../../../../src/lib/home-games/playerSchedule.mjs';
import { publicGameWindow, addPublicHomeGameSeatCounts, publicHomeGamesUnavailable, publicLocationFilter } from '../../../../src/lib/home-games/publicScheduleServer.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('public/home-game/[code]');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  try {
    // CDN cache: fresh for 60s, serve stale up to 300s
    if (req.method === 'GET') {
      // Hosts can revoke publication immediately; never retain an old public projection.
      res.setHeader('Cache-Control', 'private, no-store');
    }

    if (req.method !== 'GET') {
      return res.status(405).json({
        success: false,
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Only GET allowed' }
      });
    }

    try {
      const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
      const code = safeQ(req.query.code);

      if (!code) {
        return res.status(400).json({
          success: false,
          error: { code: 'MISSING_CODE', message: 'Club code required' }
        });
      }

      // Fetch home game group by club_code.
      //
      // audit F-18: cover_photo_url / profile_photo_url / tagline are selected
      // because pages/home-game/[code].js renders them (incl. as og:image).
      //
      // REGRESSION NOTE (2026-08-14): the F-18 change originally annotated the
      // select with SQL-style `--` comments INSIDE this template literal. A
      // PostgREST select is a comma-separated column list, not SQL — the
      // comment lines were sent as columns, every query errored, and this
      // endpoint 404'd for EVERY valid club code until a runtime probe caught
      // it. Never put comments inside a .select() string.
      const { data: group, error: groupError } = await getSupabase()
        .from('commander_home_groups')
        .select(`
          id,
          name,
          timezone,
          description,
          club_code,
          cover_photo_url,
          profile_photo_url,
          tagline,
          is_private,
          requires_approval,
          city,
          state,
          default_game_type,
          default_stakes,
          typical_buyin_min,
          typical_buyin_max,
          max_players,
          typical_day,
          typical_time,
          frequency,
          member_count,
          games_hosted,
          created_at, last_activity_at, inactivity_hidden_sent_at,
          owner:owner_id (
            id,
            display_name,
            avatar_url
          )
        `)
        .eq('club_code', code)
        .eq('is_active', true)
        .maybeSingle();

      if (groupError) throw groupError;
      if (!group) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Home game group not found' }
        });
      }

      // The alternate share-code route must honor the same unlisting decision
      // as the slug route. A failed visibility read cannot grant publication.
      const { data: linkedPages, error: pageError } = await getSupabase()
        .from('social_pages')
        .select('id, slug, is_public, home_listing:metadata->home_listing')
        .eq('linked_entity_type', 'home_group')
        .eq('linked_entity_id', group.id);
      if (pageError) throw pageError;
      if (group.is_private !== false || !isGroupPubliclyVisible(group) || !Array.isArray(linkedPages) || linkedPages.some(homeListingHidden)) {
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.status(200).json(publicLocationFilter({
          success: true,
          data: {
            group: {
              id: group.id,
              name: group.name,
              club_code: group.club_code,
              is_private: true,
              requires_approval: group.requires_approval,
              city: group.city,
              state: group.state,
              member_count: group.member_count,
              host: group.owner?.display_name || 'Host'
            },
            upcoming_games: [],
            message: 'This is a private group. Request an invite to see details.',
            links: {
              join_request: `/hub/commander/home-games/join?code=${encodeURIComponent(code)}`,
              smarter_poker: canonicalPublicUrl(`/home-game/${encodeURIComponent(code)}`),
            }
          }
        }));
      }

      // For public groups, fetch upcoming games
      // Dan-fix/tournament-buildout: include format + description so the
      // client can render tournaments separately.
      // Limit raised from 5 → 20 to surface a host's full upcoming schedule.
      // CORRECTED 2026-08-12: the note here previously claimed
      // "commander_home_games has no starting_stack/structure column".
      // That is FALSE — both columns exist in production (verified against
      // information_schema on 2026-08-12). The stale note caused this route
      // to omit them while its sibling
      // pages/api/public/home-games/[slug].js selected them, so the two
      // public endpoints returned different shapes for the same game and
      // tournament cards served from THIS route labelled every event
      // "Standard".
      //
      // The underlying warning is still worth heeding, just not here:
      // selecting a column that does not exist 42703s the WHOLE query and
      // silently empties the list. Confirm a column exists before adding it.
      //
      // Two days back is earlier than now in every zone; gamesAhead then keeps
      // only games whose start, in the room's own zone, is still to come.
      const todayCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString().split('T')[0];
      const ahead = await publicGameWindow((start, end) => getSupabase()
        .from('commander_home_games')
        .select(`
          id,
          title,
          description,
          game_type,
          stakes,
          format,
          structure,
          starting_stack,
          buyin_min,
          buyin_max,
          scheduled_date,
          start_time,
          max_players,
          rsvps_closed,
          rsvp_closes_at,
          rsvp_yes,
          rsvp_maybe,
          status,
          timezone
        `)
        .eq('group_id', group.id)
        .in('status', ['scheduled', 'confirmed'])
        .gte('scheduled_date', todayCutoff)
        .order('scheduled_date', { ascending: true })
        .order('start_time', { ascending: true })
        .order('id', { ascending: true })
        .range(start, end), (upcomingGames) => gamesAhead(upcomingGames, group.timezone));

      const upcomingGamesOut = await addPublicHomeGameSeatCounts(getSupabase(), ahead);

      // Get recent game history (count only)
      const { count: recentGamesCount, error: recentGamesError } = await getSupabase()
        .from('commander_home_games')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', group.id)
        .eq('status', 'completed')
        .gte('scheduled_date', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
      if (recentGamesError) throw recentGamesError;

      const publicSlug = linkedPages.find((p) => p?.is_public !== false && !homeListingHidden(p) && typeof p?.slug === 'string')?.slug || null;

      return res.status(200).json(publicLocationFilter({
        success: true,
        data: {
          group: {
            id: group.id,
            slug: publicSlug,
            name: group.name,
            description: group.description,
            tagline: group.tagline,
            cover_photo_url: group.cover_photo_url,
            profile_photo_url: group.profile_photo_url,
            club_code: group.club_code,
            is_private: group.is_private,
            requires_approval: group.requires_approval,
            city: group.city,
            state: group.state,
            default_game_type: group.default_game_type,
            default_stakes: group.default_stakes,
            typical_buyin_min: group.typical_buyin_min,
            typical_buyin_max: group.typical_buyin_max,
            max_players: group.max_players,
            typical_day: group.typical_day,
            typical_time: group.typical_time,
            frequency: group.frequency,
            member_count: group.member_count,
            games_hosted: group.games_hosted,
            host: group.owner?.display_name || 'Host',
            // host_id enables the owner exception client-side: without it a
            // host viewing their own private group by code was shown
            // "Request to Join" (they often have no member row). The owner's
            // user id is already public on the slug endpoint as host.id.
            host_id: group.owner?.id || null,
            host_avatar: group.owner?.avatar_url
          },
          upcoming_games: upcomingGamesOut,
          stats: {
            games_last_90_days: recentGamesCount || 0,
            total_games_hosted: group.games_hosted,
            total_members: group.member_count
          },
          links: {
            join_request: `/hub/commander/home-games/join?code=${encodeURIComponent(code)}`,
            smarter_poker: canonicalPublicUrl(`/home-game/${encodeURIComponent(code)}`),
          }
        }
      }));
    } catch (error) {
      console.warn('Public home game API error:', error);
      return publicHomeGamesUnavailable(res);
    }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return publicHomeGamesUnavailable(res);
  }
}
