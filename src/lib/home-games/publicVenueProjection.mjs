import { publicLocationFilter } from './memberPrivacy.mjs';

const SETTINGS_KEYS = ['schedule_summary', 'schedule_description', 'end_time', 'tables_count', 'schedules_tournaments'];
const TABLE_KEYS = ['game_type', 'stakes'];
const TOURNAMENT_KEYS = ['name', 'tournament_name', 'buy_in', 'starting_stack', 'structure', 'scheduled_date', 'scheduled_time', 'time', 'entries_cap', 'recurring', 'recurring_days', 'day', 'days', 'typical_day'];
const pick = (value, keys) => Object.fromEntries(keys
  .filter(key => Object.hasOwn(value || {}, key))
  .filter(key => value[key] === null || ['string', 'number', 'boolean'].includes(typeof value[key])
    || (key === 'recurring_days' && Array.isArray(value[key])))
  .map(key => [key, key === 'recurring_days' && Array.isArray(value[key])
    ? value[key].filter(day => typeof day === 'string') : value[key]]));

// Settings are host-editable JSON, not a public schema. Never leak invite
// credentials, exact addresses or future private keys through venue adapters.
export function publicHomeGameSettings(settings) {
  const result = pick(settings, SETTINGS_KEYS);
  if (Array.isArray(settings?.tables)) result.tables = settings.tables.map(row => pick(row, TABLE_KEYS));
  if (Array.isArray(settings?.tournaments)) result.tournaments = settings.tournaments.map(row => pick(row, TOURNAMENT_KEYS));
  return publicLocationFilter(result);
}

// An unlinked public Commander group may still appear. Once linked, a
// paused listing or an unknown decision withholds the public projection.
export function homeListingHidden(page) {
  return page?.is_public !== true || page.home_listing?.paused === true
    || page.metadata?.home_listing?.paused === true;
}

// A promoted club keeps its home_group link. Do not let the generic club
// mapper join it to a commercial venue, copy a social geocoder result, or
// publish a recurring schedule as an actual Commander occurrence.
export function publicVenueSocialPage(page, homeGroups) {
  if (page?.page_type !== 'home_game' && page?.linked_entity_type !== 'home_group') return page;
  if (page.linked_entity_type !== 'home_group' || homeListingHidden(page)) return null;
  const group = homeGroups.get(String(page.linked_entity_id));
  if (!group || String(group.social_page_id) !== String(page.id)) return null;
  return publicLocationFilter({
    id: page.id, slug: group.slug, page_type: 'home_game',
    linked_entity_id: group.id, linked_entity_type: 'home_group',
    name: group.name, description: group.description, avatar_url: group.profile_photo_url || page.avatar_url,
    location_city: group.city, location_state: group.state, follower_count: group.follower_count,
  });
}

export function publicHomeGroupsByLinkedPages(groups, pages) {
  const hiddenIds = new Set((pages || []).filter(homeListingHidden).map(page => String(page.linked_entity_id)));
  return (groups || []).filter(group => !hiddenIds.has(String(group.id)));
}
