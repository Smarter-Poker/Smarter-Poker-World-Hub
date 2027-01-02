/**
 * THE COLUMNS /api/poker/venues MAY PUBLISH (2026-11-30).
 *
 * The rich venue endpoint read poker_venues with select('*') and answered
 * with every column. On 2026-11-29 the default call was 1.28 MB, and every
 * row carried operator and scraper internals nobody renders: whether the
 * room's staff need a PIN, its Commander commission model and tier, its
 * waitlist and tournament settings, its onboarding step, the full-text
 * search vector, the scrape HTML hash, batch id, URLs and timestamps.
 *
 * The endpoint now selects this explicit allow-list and projects every
 * poker_venues row (database, JSON fallback or canonical redirect) onto it
 * plus the fields the endpoint itself derives. A column that is not listed
 * here is not public; adding one is a decision, made in this file.
 *
 * Merged social-page entries and home groups are built field by field in the
 * endpoint and are not poker_venues rows, so they are left as built.
 *
 * Pure: no imports.
 */

/** poker_venues columns a public venue surface may show or needs to decide what to show. */
export const PUBLIC_VENUE_COLUMNS = Object.freeze([
  'id', 'name', 'slug', 'venue_type',
  'address', 'city', 'state', 'country', 'zip',
  'latitude', 'longitude', 'lat', 'lng', 'timezone',
  'phone', 'website', 'social_links',
  'hours', 'hours_weekday', 'hours_weekend',
  'games_offered', 'stakes_cash', 'poker_tables', 'tournament_schedule', 'has_tournaments',
  'trust_score', 'is_featured', 'follower_count',
  'profile_photo_url', 'cover_photo_url', 'logo_url', 'tagline', 'about',
  'pokeratlas_slug', 'pokeratlas_url', 'poker_atlas_url',
  'commander_enabled', 'is_claimed',
  'is_active', 'is_suppressed', 'canonical_venue_id',
  // source and data_quality decide whether an unverified self-registration's
  // contact details may be shown (publicVenuePrivacy.mjs); scrape_status and
  // scrape_confidence break ties between duplicate map pins.
  'source', 'data_quality', 'scrape_status', 'scrape_confidence',
  'last_verified_at', 'website_health_status', 'last_scraped', 'last_scraped_at', 'location_integrity_revision',
]);

export const PUBLIC_VENUE_SELECT = PUBLIC_VENUE_COLUMNS.join(',');

/** Fields /api/poker/venues derives for a venue row (never stored columns). */
export const PUBLIC_VENUE_DERIVED_FIELDS = Object.freeze([
  'distance_km', 'distance_mi', 'location_quality', 'contact_quality',
  'canonical_redirect_from', 'detailUrl',
  'is_social_page', 'social_page_id', 'social_page_slug',
  'live_summary', 'address_redacted', 'neighborhood',
  'daily_tournaments', 'daily_tournaments_source', 'schedule_unavailable',
  'schedule_read_error', 'schedule_freshness', 'usual_tournaments', 'venue_news', 'game_schedule',
  'next_tournament_preview', 'today_event', 'next_event',
  'today_tournaments', 'next_tournaments', 'is_today',
]);

/**
 * poker_venues columns that are never public. Not used to filter (the
 * allow-list above decides); kept so a test can prove none of them leaks.
 */
export const INTERNAL_VENUE_COLUMNS = Object.freeze([
  'email', 'claimed_by', 'claimed_at', 'primary_contact_id',
  'staff_pin_required', 'commission_type', 'auto_text_enabled',
  'waitlist_settings', 'tournament_settings', 'accepts_home_games',
  'captain_enabled', 'captain_tier', 'captain_activated_at',
  'commander_tier', 'commander_activated_at',
  'onboarding_step', 'registration_completed_at',
  'social_hub_page_id', 'social_hub_page_url',
  'search_vector', 'scrape_html_hash', 'scrape_batch_id', 'scrape_timestamp',
  'scrape_url', 'scrape_source', 'schedule_scrape_url', 'schedule_last_scraped_at',
  'home_group_id', 'commander_home_table_id', 'source_priority',
  'retired_at', 'retired_by', 'retired_reason',
]);

const ALLOWED = new Set([...PUBLIC_VENUE_COLUMNS, ...PUBLIC_VENUE_DERIVED_FIELDS]);

/** A poker_venues row has a whole-number id; home groups and social pages do not. */
export function isPokerVenueRow(row) {
  return Boolean(row) && typeof row === 'object' && /^\d+$/.test(String(row.id ?? ''));
}

/** Project a poker_venues row onto the public allow-list. Other values pass through. */
export function projectPublicVenueRow(row) {
  if (!isPokerVenueRow(row)) return row;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (ALLOWED.has(key)) out[key] = value;
  }
  return out;
}
