import { jitterCoord } from './geoPrivacy.js';
import { publicGameWindow, publicLocationFilter } from './publicScheduleServer.mjs';
import { gameStart } from './playerSchedule.mjs';
import { offeredGames, tournamentCard } from './venueSchedule.mjs';
import { publicHomeGameSettings } from './publicVenueProjection.mjs';
import { isHomeGameSocialPage } from './socialPrivacyServer.mjs';
import { homeGameFollowContext } from './socialFollowPrivacy.mjs';

// Who may read a Home Game page's details through a route that needs no
// sign-in (the public venue route, the live floor route).
//
// A Home Game page that is public by the same test the feed and the follow
// routes use (`homeGameFollowContext().public`: the group is active, the
// group is not private, the page is not unlisted) answers everyone as before.
// A private one answers only the host and players the host approved in
// Commander. Everyone else, signed in or not, is `restricted`.
//
// A social page follow alone is not standing: the public Follow route writes
// an approved follow for any signed-in player, while the main follow route
// itself requires Commander approval before a Home Game follow is approved.
//
// `resolveUserId` must return an id taken from a verified session, or null.
// A failed lookup is treated as private: a missing group is not proof that
// the game is public.
export async function homeGamePageReadAccess(supabase, page, resolveUserId, options) {
  if (!isHomeGameSocialPage(page)) return { homeGame: false, restricted: false };
  let userId = null;
  try {
    userId = (typeof resolveUserId === 'function' ? await resolveUserId() : null) || null;
  } catch (authError) {
    console.warn('[home-game-read] caller lookup failed:', authError?.message || authError);
    userId = null;
  }
  try {
    const context = await homeGameFollowContext(supabase, page, userId, options);
    if (context.public || context.approved) {
      return { homeGame: true, restricted: false, ...(options?.venue ? { group: context.group } : {}) };
    }
    return { homeGame: true, restricted: true };
  } catch (lookupError) {
    console.warn('[home-game-read] group lookup failed:', lookupError?.message || lookupError);
    return { homeGame: true, restricted: true };
  }
}

// What a caller with no standing gets for a private Home Game on the public
// venue route: the name, the picture and the private marker. Every other key
// is present with the same empty value a page with nothing filled in already
// produces, so a screen that reads this needs no new case.
export function privateHomeGameVenuePayload(page) {
  const meta = page?.metadata || {};
  return publicLocationFilter({
    venue: {
      id: page.id,
      name: page.name,
      slug: page.slug,
      venue_type: 'home_game',
      category: null,
      city: null,
      state: null,
      address: '',
      latitude: null,
      longitude: null,
      phone: null,
      website: null,
      profile_photo_url: page.avatar_url || meta.logo_url || null,
      cover_photo_url: null,
      about: null,
      tagline: null,
      follower_count: 0,
      is_social_page: true,
      social_page_id: page.id,
      is_private: true,
      commander_enabled: false,
      linked_venue_id: null,
      amenities: {},
      games_offered: [],
      stakes_cash: [],
      poker_tables: null,
      hours_weekday: null,
      hours_weekend: null,
      trust_score: null,
      is_featured: false,
      has_tournaments: false,
      photos: [],
      run_schedule: null,
      social_links: {},
    },
    live_games: [],
    waitlists: [],
    live_summary: null,
    high_hands: [],
    room_open: false,
    upcoming_tournaments: [],
    daily_schedule: [],
    promotions: [],
    waitlist_stats: null,
    links: {
      smarter_poker: page.slug
        ? `https://smarter.poker/club/${page.slug}`
        : `https://smarter.poker/club/${page.id}`,
      waitlist_join: null,
    },
  });
}

// The public venue link is never an address channel, even after approval.
// Use only the same Commander row that granted access. Never enrich a home
// game by matching another venue's name, page geocoder or social metadata.
export async function homeGameVenuePayload(db, page, group) {
  const result = privateHomeGameVenuePayload(page);
  const { lat, lng } = jitterCoord(group.id, group.latitude, group.longitude);
  const settings = publicHomeGameSettings(group.settings);
  const stakes = [group.default_stakes, ...(settings.tables || []).map(table => table.stakes)];
  const now = Date.now();
  const from = new Date(now - 48 * 3600000).toISOString().slice(0, 10);
  const games = await publicGameWindow((first, last) => db.from('commander_home_games')
    .select('id, group_id, title, format, scheduled_date, start_time, timezone, status, buyin_min')
    .eq('group_id', group.id).eq('format', 'tournament')
    .in('status', ['scheduled', 'confirmed']).gte('scheduled_date', from)
    .order('scheduled_date').order('start_time').order('id').range(first, last),
  rows => rows.flatMap(game => tournamentCard(group, game, now).map(card => ({
    id: card.id, name: card.tournament_name, buy_in_amount: card.buy_in,
    scheduled_start: new Date(gameStart(game, group.timezone)).toISOString(), status: game.status,
  }))));
  delete result.venue.is_private;
  Object.assign(result.venue, {
    city: group.city || null, state: group.state || null,
    latitude: lat, longitude: lng, location_precision: 'approximate',
    about: 'Contact The Host Directly For The Address.',
    follower_count: page.follower_count || 0,
    games_offered: offeredGames(group),
    stakes_cash: [...new Set(stakes.filter(value => typeof value === 'string' && value.trim()))],
    poker_tables: Number(settings.tables_count) || null,
    has_tournaments: games.length > 0,
  });
  result.upcoming_tournaments = games;
  if (page.slug) result.links.smarter_poker = 'https://smarter.poker/hub/home-games/' + encodeURIComponent(page.slug);
  return publicLocationFilter(result);
}

// The same for the live floor route: an empty floor and the page's name.
export function privateHomeGameFloorPayload(page) {
  return publicLocationFilter({
    success: true,
    data: [],
    waitlists: [],
    summary: null,
    high_hands: [],
    high_hand_ticker: null,
    progressive_jackpots: [],
    active_tournaments: [],
    interest_signals: [],
    waitlist_fairness: null,
    room_open: false,
    source: null,
    venue_id: null,
    venue_type: null,
    checkins_24h: 0,
    is_private: true,
    page: {
      id: page.id,
      name: page.name || null,
      slug: page.slug || null,
      canonical_slug: page.slug || null,
      location_city: null,
      location_state: null,
      avatar_url: page.avatar_url || null,
    },
  });
}
