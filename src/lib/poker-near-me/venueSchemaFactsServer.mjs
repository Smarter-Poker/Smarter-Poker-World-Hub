/**
 * The room facts an event's structured data needs, read on the server
 * (PNM search visibility, 2026-12-01).
 *
 * A series row names its room by venue_id but carries none of the room's
 * address or time zone, so the series page published its tournaments with
 * a city and no offset. This reads the listed room once, through the same
 * listed-room rule and privacy rule as every public venue surface, and
 * returns only what eventSchema.mjs publishes. Any failure, or a room that
 * is not listed, returns null and the page keeps its city-only markup.
 */
import { createClient } from '../supabaseServerClient';
import { applyListedRoomFilter } from './listedRooms.mjs';
import { redactPublicVenue } from './publicVenuePrivacy.mjs';

export const VENUE_SCHEMA_FACT_FIELDS = 'id,name,venue_type,address,city,state,zip,timezone,source,data_quality';

export function toVenueSchemaFacts(row) {
  if (!row || typeof row !== 'object' || !row.id || !row.name) return null;
  const safe = redactPublicVenue(row);
  return {
    id: Number(safe.id),
    name: String(safe.name),
    venue_type: safe.venue_type || null,
    address: safe.address || null,
    city: safe.city || null,
    state: safe.state || null,
    zip: safe.zip || null,
    timezone: safe.timezone || null,
  };
}

export async function fetchVenueSchemaFacts(venueId, { client = null } = {}) {
  const id = Number(venueId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  try {
    const supabase = client || createClient();
    const { data, error } = await applyListedRoomFilter(
      supabase.from('poker_venues').select(VENUE_SCHEMA_FACT_FIELDS),
    ).eq('id', id).maybeSingle();
    if (error) return null;
    return toVenueSchemaFacts(data);
  } catch {
    return null;
  }
}
