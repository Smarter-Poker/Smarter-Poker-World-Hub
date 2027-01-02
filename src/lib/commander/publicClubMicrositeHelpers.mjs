/**
 * SEO-Indexed Public Live Club Microsite Helpers (`pages/clubs/[slug].js`, P3-23).
 *
 * Resolves numeric venue IDs (`/clubs/1828`), leading-ID slugs (`/clubs/1828-lodge-card-club`),
 * and slugified `poker_venues` records, redacts operator PII via `redactPublicVenue`,
 * normalizes live cash tables, calibrated P50-P80 wait-time bands, and live tournament
 * clocks, and serializes XSS-hardened Schema.org `LocalBusiness` / `EntertainmentBusiness`
 * and `Event` JSON-LD with every `<` escaped as `\u003c`.
 */
import { redactPublicVenue } from '../poker-near-me/publicVenuePrivacy.mjs';
import { isPublishableStreetAddress } from '../poker-near-me/structuredData.js';

export const PUBLIC_CLUB_VENUE_COLUMNS = [
  'id',
  'name',
  'slug',
  'pokeratlas_slug',
  'city',
  'state',
  'country',
  'address',
  'zip',
  'phone',
  'website',
  'hours',
  'hours_weekday',
  'hours_weekend',
  'about',
  'tagline',
  'logo_url',
  'profile_photo_url',
  'cover_photo_url',
  'poker_tables',
  'venue_type',
  'games_offered',
  'stakes_cash',
  'has_tournaments',
  'timezone',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'is_active',
  'is_sandbox',
  'is_suppressed',
  'canonical_venue_id',
  'source',
  'data_quality',
  'email',
  'claimed_by',
  'primary_contact_id',
].join(', ');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ONLINE_ARENA_ONLY_SLUGS = new Set(['kings-club', 'shark-club']);

function sanitizeAscii(value) {
  return String(value ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .trim();
}

export function slugifyClubSegment(value) {
  return sanitizeAscii(value)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildCanonicalClubSlug(venue) {
  if (!venue || venue.id == null) return '';
  const explicit = slugifyClubSegment(venue.slug || '');
  if (explicit) {
    return /^\d+/.test(explicit) ? explicit : `${venue.id}-${explicit}`;
  }
  const nameSlug = slugifyClubSegment(venue.name || '');
  return nameSlug ? `${venue.id}-${nameSlug}` : String(venue.id);
}

export function parseClubSlugIdentifier(rawSlug) {
  const cleaned = sanitizeAscii(rawSlug).toLowerCase();
  if (!cleaned) {
    return { valid: false, numericId: null, slugPart: '', fullSlug: '', isOnlineArenaSlug: false };
  }
  if (UUID_RE.test(cleaned) || ONLINE_ARENA_ONLY_SLUGS.has(cleaned)) {
    return { valid: true, numericId: null, slugPart: cleaned, fullSlug: cleaned, isOnlineArenaSlug: true };
  }
  if (/^\d+$/.test(cleaned)) {
    return { valid: true, numericId: Number(cleaned), slugPart: '', fullSlug: cleaned, isOnlineArenaSlug: false };
  }
  const leadingMatch = cleaned.match(/^(\d+)-([a-z0-9-]+)$/);
  if (leadingMatch) {
    return {
      valid: true,
      numericId: Number(leadingMatch[1]),
      slugPart: leadingMatch[2],
      fullSlug: cleaned,
      isOnlineArenaSlug: false,
    };
  }
  return {
    valid: /^[a-z0-9-]+$/.test(cleaned),
    numericId: null,
    slugPart: cleaned,
    fullSlug: cleaned,
    isOnlineArenaSlug: false,
  };
}

export function isEligiblePublicClubVenue(row) {
  if (!row || typeof row !== 'object') return false;
  if (!row.name || row.id == null) return false;
  if (row.is_suppressed === true || row.is_sandbox === true) return false;
  if (row.is_active === false) return false;
  if (String(row.venue_type || '').toLowerCase() === 'home_game') return false;
  return true;
}

export function shapePublicClubVenue(rawRow) {
  if (!isEligiblePublicClubVenue(rawRow)) return null;
  const redacted = redactPublicVenue(rawRow);
  const str = (v) => (typeof v === 'string' && v.trim() ? sanitizeAscii(v) : null);
  const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

  return {
    id: Number(redacted.id),
    canonical_venue_id: num(redacted.canonical_venue_id),
    slug: buildCanonicalClubSlug(redacted),
    name: str(redacted.name) || 'Live Poker Club',
    city: str(redacted.city),
    state: str(redacted.state),
    country: str(redacted.country) || 'US',
    address: str(redacted.address),
    zip: str(redacted.zip),
    phone: str(redacted.phone),
    website: str(redacted.website),
    hours: str(redacted.hours) || str(redacted.hours_weekday) || str(redacted.hours_weekend),
    hours_weekday: str(redacted.hours_weekday),
    hours_weekend: str(redacted.hours_weekend),
    description: str(redacted.about) || str(redacted.tagline),
    logo_url: str(redacted.logo_url) || str(redacted.profile_photo_url) || str(redacted.cover_photo_url),
    cover_photo_url: str(redacted.cover_photo_url),
    poker_tables: num(redacted.poker_tables),
    venue_type: str(redacted.venue_type) || 'poker_club',
    timezone: str(redacted.timezone) || 'America/Chicago',
    latitude: num(redacted.latitude) ?? num(redacted.lat),
    longitude: num(redacted.longitude) ?? num(redacted.lng),
    games_offered: Array.isArray(redacted.games_offered)
      ? redacted.games_offered.map((g) => sanitizeAscii(g)).filter(Boolean).slice(0, 12)
      : [],
    stakes_cash: Array.isArray(redacted.stakes_cash)
      ? redacted.stakes_cash.map((s) => sanitizeAscii(s)).filter(Boolean).slice(0, 12)
      : [],
  };
}

export async function resolveClubVenueFromDb(db, rawSlug) {
  const parsed = parseClubSlugIdentifier(rawSlug);
  if (!parsed.valid || parsed.isOnlineArenaSlug || !db) return null;

  if (parsed.numericId !== null && Number.isInteger(parsed.numericId) && parsed.numericId > 0) {
    const { data: byId } = await db
      .from('poker_venues')
      .select(PUBLIC_CLUB_VENUE_COLUMNS)
      .eq('id', parsed.numericId)
      .maybeSingle();
    if (isEligiblePublicClubVenue(byId)) {
      return shapePublicClubVenue(byId);
    }
  }

  for (const col of ['slug', 'pokeratlas_slug']) {
    const targetSlug = parsed.slugPart || parsed.fullSlug;
    if (!targetSlug) continue;
    const { data: bySlug } = await db
      .from('poker_venues')
      .select(PUBLIC_CLUB_VENUE_COLUMNS)
      .eq(col, targetSlug)
      .maybeSingle();
    if (isEligiblePublicClubVenue(bySlug)) {
      return shapePublicClubVenue(bySlug);
    }
  }

  const candidateWords = (parsed.slugPart || parsed.fullSlug)
    .split('-')
    .filter((w) => w.length >= 3)
    .slice(0, 3);

  if (candidateWords.length > 0) {
    const pattern = `%${candidateWords.join('%')}%`;
    const { data: candidates } = await db
      .from('poker_venues')
      .select(PUBLIC_CLUB_VENUE_COLUMNS)
      .eq('is_active', true)
      .ilike('name', pattern)
      .limit(15);

    if (Array.isArray(candidates)) {
      const target = parsed.slugPart || parsed.fullSlug;
      const exact = candidates.find(
        (c) =>
          isEligiblePublicClubVenue(c)
          && (slugifyClubSegment(c.name) === target
            || slugifyClubSegment(`${c.name}-${c.city || ''}`) === target
            || slugifyClubSegment(c.name).replace(/^the-/, '') === target.replace(/^the-/, ''))
      );
      const best = exact || candidates.find(isEligiblePublicClubVenue);
      if (best) return shapePublicClubVenue(best);
    }
  }

  return null;
}

export function normalizeLiveSnapshotPayload(rawSnapshot) {
  const root =
    rawSnapshot && typeof rawSnapshot === 'object' && !Array.isArray(rawSnapshot)
      ? rawSnapshot.data && typeof rawSnapshot.data === 'object' && !Array.isArray(rawSnapshot.data)
        ? rawSnapshot.data
        : rawSnapshot
      : {};

  const rawGames = Array.isArray(root.active_games)
    ? root.active_games
    : Array.isArray(root.cash_games)
      ? root.cash_games
      : Array.isArray(root.live_games)
        ? root.live_games
        : Array.isArray(root.tables)
          ? root.tables
          : [];

  const rawPredictions = Array.isArray(root.wait_time_bands)
    ? root.wait_time_bands
    : Array.isArray(root.wait_predictions)
      ? root.wait_predictions
      : Array.isArray(root.predictions)
        ? root.predictions
        : [];

  const waitBands = rawPredictions
    .map((band, idx) => {
      if (!band || typeof band !== 'object') return null;
      const gameType = sanitizeAscii(band.game_type || 'NLH').toUpperCase();
      const stakes = sanitizeAscii(band.stakes || '$1/$3');
      const p50Raw = Number(band.p50_minutes ?? band.p50);
      const p80Raw = Number(band.p80_minutes ?? band.p80);
      const estRaw = Number(band.estimated_minutes ?? band.estimated_wait);
      let p50 = Number.isFinite(p50Raw) ? Math.max(0, Math.round(p50Raw)) : null;
      let p80 = Number.isFinite(p80Raw) ? Math.max(0, Math.round(p80Raw)) : null;
      if ((p50 === null || p80 === null) && Number.isFinite(estRaw)) {
        const est = Math.max(0, Math.round(estRaw));
        p50 = est === 0 ? 0 : Math.max(1, Math.round(est * 0.85));
        p80 = est === 0 ? 0 : Math.max(p50 + 5, Math.round(est * 1.35));
      }
      if (p50 === null || p80 === null) return null;
      const low = Math.min(p50, p80);
      const high = Math.max(p50, p80);
      const bandLabel = low === 0 && high === 0 ? 'Immediate Seating' : `${low}-${high} Min`;
      return {
        id: String(band.id || `${gameType}-${stakes}-${idx}`),
        game_type: gameType,
        stakes,
        p50_minutes: low,
        p80_minutes: high,
        band_label: bandLabel,
        waiting_count: Math.max(0, Math.trunc(Number(band.waiting_count ?? band.current_waitlist ?? 0) || 0)),
      };
    })
    .filter(Boolean);

  const cashTables = rawGames
    .map((g, idx) => {
      if (!g || typeof g !== 'object') return null;
      const status = String(g.status || 'running').toLowerCase();
      if (status === 'closed' || status === 'completed') return null;
      const gameType = sanitizeAscii(g.game_type || 'NLH').toUpperCase();
      const stakes = sanitizeAscii(g.stakes || '$1/$3');
      const seated = Math.max(0, Math.trunc(Number(g.player_count ?? g.seated_count ?? g.current_players ?? 0) || 0));
      const maxPlayers = Math.max(2, Math.trunc(Number(g.max_players ?? g.max_seats ?? 9) || 9));
      const waitlistCount = Math.max(0, Math.trunc(Number(g.waitlist_count ?? g.waiting_count ?? 0) || 0));
      const p50 = g.p50_minutes != null && Number.isFinite(Number(g.p50_minutes)) ? Math.max(0, Math.round(Number(g.p50_minutes))) : null;
      const p80 = g.p80_minutes != null && Number.isFinite(Number(g.p80_minutes)) ? Math.max(0, Math.round(Number(g.p80_minutes))) : null;
      const matchedBand = waitBands.find(
        (b) => b.game_type === gameType && b.stakes.replace(/\$/g, '') === stakes.replace(/\$/g, '')
      );
      const resolvedP50 = p50 ?? matchedBand?.p50_minutes ?? null;
      const resolvedP80 = p80 ?? matchedBand?.p80_minutes ?? null;
      const waitLabel =
        resolvedP50 !== null && resolvedP80 !== null
          ? resolvedP50 === 0 && resolvedP80 === 0
            ? 'Immediate Seating'
            : `${Math.min(resolvedP50, resolvedP80)}-${Math.max(resolvedP50, resolvedP80)} Min`
          : null;

      return {
        id: String(g.id || `table-${idx + 1}`),
        table_number: g.table_number != null ? String(g.table_number) : null,
        game_type: gameType,
        stakes,
        player_count: seated,
        max_players: maxPlayers,
        open_seats: Math.max(0, maxPlayers - seated),
        waitlist_count: waitlistCount,
        p50_minutes: resolvedP50,
        p80_minutes: resolvedP80,
        wait_band_label: waitLabel,
        status: status === 'starting' || status === 'forming' ? 'Forming' : 'Running',
      };
    })
    .filter(Boolean);

  const rawTournaments = Array.isArray(root.tournaments)
    ? root.tournaments
    : Array.isArray(root.active_tournaments)
      ? root.active_tournaments
      : Array.isArray(root.upcoming_tournaments)
        ? root.upcoming_tournaments
        : [];

  const tournaments = rawTournaments
    .map((t, idx) => {
      if (!t || typeof t !== 'object') return null;
      const status = String(t.status || 'scheduled').toLowerCase();
      const isLive = ['running', 'paused', 'break', 'hand_for_hand', 'final_table', 'active'].includes(status);
      const buyin = Number(t.buyin_amount ?? t.buy_in ?? 0) || 0;
      const fee = Number(t.buyin_fee ?? t.entry_fee ?? 0) || 0;
      const guarantee = Number(t.guaranteed_prize ?? t.guarantee ?? 0) || 0;
      const clockSec = Number(t.seconds_remaining ?? t.clock_seconds_remaining);
      const clockDisplay =
        typeof t.clock_display === 'string' && t.clock_display.trim()
          ? sanitizeAscii(t.clock_display)
          : Number.isFinite(clockSec) && clockSec >= 0
            ? `${String(Math.floor(clockSec / 60)).padStart(2, '0')}:${String(Math.floor(clockSec % 60)).padStart(2, '0')}`
            : null;

      return {
        id: String(t.id || `tournament-${idx + 1}`),
        name: sanitizeAscii(t.name || 'Club Poker Tournament'),
        game_type: sanitizeAscii(t.game_type || t.tournament_type || 'NLH').toUpperCase(),
        tournament_type: sanitizeAscii(t.tournament_type || t.bounty_type || ''),
        is_mystery_bounty: Boolean(
          t.is_mystery_bounty
          || t.has_mystery_bounty
          || String(t.tournament_type || t.bounty_type || '').toLowerCase().includes('mystery')
          || String(t.name || '').toLowerCase().includes('mystery bounty')
        ),
        mystery_bounty_top_prize: Number(t.mystery_bounty_top_prize ?? t.top_mystery_bounty ?? 0) || null,
        mystery_bounty_reveals: Array.isArray(t.mystery_bounty_reveals)
          ? t.mystery_bounty_reveals
          : Array.isArray(t.mystery_reveals)
            ? t.mystery_reveals
            : [],
        status,
        is_live: isLive,
        scheduled_start: t.scheduled_start || t.start_time || null,
        buyin_amount: (t.buyin_amount ?? t.buy_in) == null ? null : buyin,
        buyin_fee: fee,
        guaranteed_prize: guarantee,
        current_level: Number(t.current_level ?? t.level ?? 0) || null,
        blinds_label: t.small_blind && t.big_blind ? `${t.small_blind}/${t.big_blind}` : sanitizeAscii(t.blinds_label || ''),
        clock_display: clockDisplay,
        players_remaining: Number(t.players_remaining ?? 0) || null,
        current_entries: Number(t.current_entries ?? t.total_entries ?? 0) || null,
      };
    })
    .filter(Boolean);

  return {
    reachable: Boolean(rawSnapshot),
    updated_at: root.updated_at || root.generated_at || null,
    cash_tables: cashTables,
    wait_bands: waitBands,
    tournaments,
    mystery_bounty_reveals: Array.isArray(root.mystery_bounty_reveals)
      ? root.mystery_bounty_reveals
      : [],
    total_active_tables: Number(root.total_active_tables ?? cashTables.length) || cashTables.length,
    total_waiting:
      Number(root.total_waiting)
      || cashTables.reduce((acc, row) => acc + row.waitlist_count, 0)
      || waitBands.reduce((acc, row) => acc + row.waiting_count, 0),
  };
}

export function buildClubMicrositeJsonLd(venue, snapshot, siteOrigin = 'https://smarter.poker') {
  const canonicalUrl = `${siteOrigin}/clubs/${encodeURIComponent(venue.slug || String(venue.id))}`;
  const hasAddressParts = Boolean(venue.city || venue.state || isPublishableStreetAddress(venue.address));
  const postalAddress = hasAddressParts
    ? {
        '@type': 'PostalAddress',
        ...(isPublishableStreetAddress(venue.address) ? { streetAddress: venue.address } : {}),
        ...(venue.city ? { addressLocality: venue.city } : {}),
        ...(venue.state ? { addressRegion: venue.state } : {}),
        ...(venue.zip ? { postalCode: venue.zip } : {}),
        addressCountry: venue.country || 'US',
      }
    : undefined;

  const businessNode = {
    '@type': ['EntertainmentBusiness', 'LocalBusiness'],
    '@id': `${canonicalUrl}#club`,
    name: venue.name,
    url: canonicalUrl,
    ...(venue.description ? { description: venue.description } : {}),
    ...(venue.logo_url ? { image: venue.logo_url.startsWith('/') ? `${siteOrigin}${venue.logo_url}` : venue.logo_url } : {}),
    ...(venue.phone ? { telephone: venue.phone } : {}),
    ...(venue.hours ? { openingHours: venue.hours } : {}),
    ...(postalAddress ? { address: postalAddress } : {}),
    ...(venue.latitude != null && venue.longitude != null
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: venue.latitude,
            longitude: venue.longitude,
          },
        }
      : {}),
  };

  const eventNodes = (snapshot?.tournaments || [])
    .filter((t) => Boolean(t.scheduled_start))
    .slice(0, 12)
    .map((t) => {
      const startIso = new Date(t.scheduled_start).toISOString();
      const endIso = new Date(Date.parse(t.scheduled_start) + 4 * 3600_000).toISOString();
      const totalPrice = Math.max(0, (Number(t.buyin_amount) || 0) + (Number(t.buyin_fee) || 0));
      return {
        '@type': 'Event',
        name: `${t.name} At ${venue.name}`,
        startDate: startIso,
        endDate: endIso,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
          '@type': 'Place',
          name: venue.name,
          ...(postalAddress ? { address: postalAddress } : {}),
        },
        organizer: {
          '@type': 'Organization',
          name: venue.name,
          url: canonicalUrl,
        },
        // No buy-in on file is not a free tournament.
        ...(t.buyin_amount != null
          ? {
              offers: {
                '@type': 'Offer',
                price: totalPrice,
                priceCurrency: 'USD',
                availability: 'https://schema.org/InStock',
                url: `${siteOrigin}/hub/commander/venues/${venue.id}`,
              },
            }
          : {}),
      };
    });

  return {
    '@context': 'https://schema.org',
    '@graph': [businessNode, ...eventNodes],
  };
}

/**
 * XSS-Hardened JSON-LD serializer escaping every `<` as `\u003c` (plus `>`, `&`, U+2028, U+2029)
 * so user/venue text containing `</script>` can never break out of `<script type="application/ld+json">`.
 */
export function serializeClubMicrositeJsonLd(ld) {
  return JSON.stringify(ld)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
