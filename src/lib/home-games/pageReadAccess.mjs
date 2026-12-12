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
export async function homeGamePageReadAccess(supabase, page, resolveUserId) {
  if (!isHomeGameSocialPage(page)) return { homeGame: false, restricted: false };
  let userId = null;
  try {
    userId = (typeof resolveUserId === 'function' ? await resolveUserId() : null) || null;
  } catch (authError) {
    console.warn('[home-game-read] caller lookup failed:', authError?.message || authError);
    userId = null;
  }
  const host = Boolean(userId) && page.owner_id === userId;
  try {
    const context = await homeGameFollowContext(supabase, page, userId);
    return { homeGame: true, restricted: !(context.public || context.approved || host) };
  } catch (lookupError) {
    console.warn('[home-game-read] group lookup failed:', lookupError?.message || lookupError);
    return { homeGame: true, restricted: !host };
  }
}

// What a caller with no standing gets for a private Home Game on the public
// venue route: the name, the picture and the private marker. Every other key
// is present with the same empty value a page with nothing filled in already
// produces, so a screen that reads this needs no new case.
export function privateHomeGameVenuePayload(page) {
  const meta = page?.metadata || {};
  return {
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
  };
}

// The same for the live floor route: an empty floor and the page's name.
export function privateHomeGameFloorPayload(page) {
  return {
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
  };
}
