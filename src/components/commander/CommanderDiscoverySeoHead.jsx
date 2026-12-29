/**
 * Dynamic Discovery SEO, OpenGraph, Canonical & XSS-Safe JSON-LD Head (`P8-16`)
 *
 * Shared discovery metadata & Schema.org structured-data head component for all
 * public Club Commander discovery surfaces:
 *   - `schemaType="venue"`       -> `EntertainmentBusiness`
 *   - `schemaType="tournament"`  -> `SportsEvent`
 *   - `schemaType="league"`      -> `SportsEvent`
 *   - `schemaType="home_game"`   -> `SportsEvent` (exact street address NEVER included)
 *   - `schemaType="collection"`  -> `CollectionPage`
 *
 * Security Invariants:
 *   1. JSON-LD is serialized with `.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')`
 *      (plus U+2028/U+2029) so untrusted venue/league/home-game names can NEVER break out of `</script>`.
 *   2. `home_game` structured data strictly omits street addresses, postal codes, GPS coordinates,
 *      invite codes, and host phone numbers, emitting only public title + city/state locality.
 */
import Head from 'next/head';

export const SITE_ORIGIN = 'https://smarter.poker';
export const SITE_NAME = 'Smarter.Poker';
export const DEFAULT_COMMANDER_OG_IMAGE = 'https://smarter.poker/images/og-club-commander.jpg';

const SAFE_ID_PARAM_RE = /^[A-Za-z0-9_-]{1,128}$/;
const STREET_LEAK_RE = /^\d+\s+[A-Za-z]|\b(?:\d{5}(?:-\d{4})?)\b/;

function sanitizeCleanAscii(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Normalize a canonical path or URL to an absolute `https://smarter.poker/...` URL
 * with clean path/ID and zero tracking query parameters or unexpanded `[id]` brackets.
 */
export function buildCommanderCanonicalUrl(rawCanonical, fallbackPath = '/hub/commander') {
  const candidate = typeof rawCanonical === 'string' && rawCanonical.trim()
    ? rawCanonical.trim()
    : fallbackPath;
  const cleanCandidate = candidate && !/\[[^\]]+\]/.test(candidate) ? candidate : fallbackPath;

  const withOrigin = /^https?:\/\//i.test(cleanCandidate)
    ? cleanCandidate.replace(/^https?:\/\/[^/]+/i, SITE_ORIGIN)
    : `${SITE_ORIGIN}${cleanCandidate.startsWith('/') ? '' : '/'}${cleanCandidate}`;

  const withoutHash = withOrigin.split('#')[0];
  const [rawBase, rawQuery = ''] = withoutHash.split('?');
  const base = rawBase === `${SITE_ORIGIN}/` ? `${SITE_ORIGIN}/` : rawBase.replace(/\/+$/, '');

  // Preserve clean `?id=<safeId>` exclusively for query-addressed discovery hubs such as tournament-hub
  if (rawQuery && base === `${SITE_ORIGIN}/hub/commander/tournament-hub`) {
    const params = new URLSearchParams(rawQuery);
    const idVal = (params.get('id') || '').trim();
    if (idVal && SAFE_ID_PARAM_RE.test(idVal)) {
      return `${base}?id=${encodeURIComponent(idVal)}`;
    }
  }

  return base || `${SITE_ORIGIN}/hub/commander`;
}

/**
 * Resolve a venue cover/logo or relative path to an absolute HTTPS OpenGraph image URL,
 * falling back to Smarter.Poker's verified 1200x630 Club Commander preview card.
 */
export function resolveCommanderOgImage(rawImage) {
  if (typeof rawImage !== 'string' || !rawImage.trim()) {
    return DEFAULT_COMMANDER_OG_IMAGE;
  }
  const trimmed = rawImage.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${SITE_ORIGIN}${trimmed}`;
  return DEFAULT_COMMANDER_OG_IMAGE;
}

function resolveSchemaEventStatus(rawStatus) {
  const norm = String(rawStatus || '').trim().toLowerCase();
  if (norm === 'cancelled' || norm === 'canceled') {
    return 'https://schema.org/EventCancelled';
  }
  if (norm === 'postponed') {
    return 'https://schema.org/EventPostponed';
  }
  return 'https://schema.org/EventScheduled';
}

function sanitizeHomeGameLocality(rawVal) {
  const clean = sanitizeCleanAscii(rawVal, '');
  if (!clean || STREET_LEAK_RE.test(clean)) return '';
  return clean.slice(0, 80);
}

/**
 * Build a Schema.org JSON-LD object for `venue`, `tournament`, `league`, `home_game`, or `collection`.
 */
export function buildCommanderDiscoverySchema({
  schemaType = 'collection',
  title = 'Club Commander',
  description = '',
  canonicalUrl = `${SITE_ORIGIN}/hub/commander`,
  ogImageUrl = DEFAULT_COMMANDER_OG_IMAGE,
  entity = null,
  extraSchemas = null,
} = {}) {
  const rec = entity && typeof entity === 'object' ? entity : {};
  const cleanTitle = sanitizeCleanAscii(title, 'Club Commander');
  const cleanDesc = sanitizeCleanAscii(
    description,
    'Live Poker Room Waitlists, Tournaments, Leagues, And Home Games On Smarter.Poker Club Commander.'
  );

  let primaryNode;

  if (schemaType === 'venue') {
    const venueName = sanitizeCleanAscii(rec.name, cleanTitle);
    const street = sanitizeCleanAscii(rec.address, '');
    const city = sanitizeCleanAscii(rec.city, '');
    const state = sanitizeCleanAscii(rec.state, '');
    const hasAddress = Boolean(street || city || state);

    primaryNode = {
      '@type': 'EntertainmentBusiness',
      name: venueName,
      description: cleanDesc,
      url: canonicalUrl,
      image: ogImageUrl,
      ...(hasAddress
        ? {
            address: {
              '@type': 'PostalAddress',
              ...(street ? { streetAddress: street } : {}),
              ...(city ? { addressLocality: city } : {}),
              ...(state ? { addressRegion: state } : {}),
              addressCountry: sanitizeCleanAscii(rec.country, 'US'),
            },
          }
        : {}),
      ...(sanitizeCleanAscii(rec.phone, '') ? { telephone: sanitizeCleanAscii(rec.phone, '') } : {}),
    };
  } else if (schemaType === 'tournament' || schemaType === 'league') {
    const eventName = sanitizeCleanAscii(rec.name || rec.title, cleanTitle);
    const venueName = sanitizeCleanAscii(
      rec.venue_name || rec.poker_venues?.name || rec.venue?.name,
      'Club Commander Poker Venue'
    );
    const city = sanitizeCleanAscii(rec.city || rec.poker_venues?.city || rec.venue?.city, '');
    const state = sanitizeCleanAscii(rec.state || rec.poker_venues?.state || rec.venue?.state, '');
    const rawStart =
      rec.scheduled_start
      || rec.start_date
      || rec.season_start
      || rec.startDate
      || rec.created_at
      || null;
    const rawEnd = rec.end_date || rec.season_end || rec.endDate || null;

    primaryNode = {
      '@type': 'SportsEvent',
      name: eventName,
      description: cleanDesc,
      sport: 'Poker',
      ...(typeof rawStart === 'string' && rawStart.trim() ? { startDate: rawStart.trim() } : {}),
      ...(typeof rawEnd === 'string' && rawEnd.trim() ? { endDate: rawEnd.trim() } : {}),
      eventStatus: resolveSchemaEventStatus(rec.status),
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: {
        '@type': 'Place',
        name: venueName,
        ...(city || state
          ? {
              address: {
                '@type': 'PostalAddress',
                ...(city ? { addressLocality: city } : {}),
                ...(state ? { addressRegion: state } : {}),
                addressCountry: 'US',
              },
            }
          : {}),
      },
      organizer: {
        '@type': 'Organization',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/hub/commander`,
      },
      url: canonicalUrl,
      image: ogImageUrl,
    };
  } else if (schemaType === 'home_game') {
    // STRICT HOME-GAME PRIVACY SHIELD: never emit streetAddress, postalCode, coordinates, invite_code, or phone.
    const publicName = sanitizeCleanAscii(rec.name || rec.title, cleanTitle);
    const safeCity = sanitizeHomeGameLocality(rec.city);
    const safeState = sanitizeHomeGameLocality(rec.state);
    const areaLabel = [safeCity, safeState].filter(Boolean).join(', ') || 'Private Home Game Area';
    const rawStart = rec.next_game_date || rec.scheduled_date || rec.startDate || null;

    primaryNode = {
      '@type': 'SportsEvent',
      name: publicName,
      description: cleanDesc,
      sport: 'Poker',
      ...(typeof rawStart === 'string' && rawStart.trim() ? { startDate: rawStart.trim() } : {}),
      eventStatus: resolveSchemaEventStatus(rec.status),
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: {
        '@type': 'Place',
        name: areaLabel,
        ...(safeCity || safeState
          ? {
              address: {
                '@type': 'PostalAddress',
                ...(safeCity ? { addressLocality: safeCity } : {}),
                ...(safeState ? { addressRegion: safeState } : {}),
                addressCountry: 'US',
              },
            }
          : {}),
      },
      organizer: {
        '@type': 'Organization',
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/hub/commander/home-games`,
      },
      url: canonicalUrl,
      image: ogImageUrl,
    };
  } else {
    primaryNode = {
      '@type': 'CollectionPage',
      name: cleanTitle,
      description: cleanDesc,
      url: canonicalUrl,
      isPartOf: {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        name: SITE_NAME,
        url: SITE_ORIGIN,
      },
    };
  }

  const extras = Array.isArray(extraSchemas)
    ? extraSchemas
        .filter((node) => node && typeof node === 'object' && !Array.isArray(node))
        .map((node) => {
          const { '@context': _ignoredContext, ...rest } = node;
          return rest;
        })
    : [];

  if (extras.length > 0) {
    return {
      '@context': 'https://schema.org',
      '@graph': [primaryNode, ...extras],
    };
  }

  return {
    '@context': 'https://schema.org',
    ...primaryNode,
  };
}

/**
 * XSS-proof JSON-LD serializer: escapes `<`, `>`, `&`, U+2028, and U+2029 so
 * untrusted strings containing `</script>` or `<!--` can never break out of `<script>`.
 */
export function serializeDiscoveryJsonLd(schemaObj) {
  return JSON.stringify(schemaObj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export default function CommanderDiscoverySeoHead({
  title,
  description,
  canonical,
  fallbackPath = '/hub/commander',
  ogImage,
  schemaType = 'collection',
  entity = null,
  extraSchemas = null,
  noindex = false,
  omitTitle = false,
}) {
  const cleanTitle = sanitizeCleanAscii(title, 'Club Commander');
  const fullTitle = cleanTitle.includes(SITE_NAME) ? cleanTitle : `${cleanTitle} | ${SITE_NAME}`;
  const cleanDescription = sanitizeCleanAscii(
    description,
    'Live Poker Room Waitlists, Tournaments, Leagues, And Home Games On Smarter.Poker Club Commander.'
  );
  const canonicalUrl = buildCommanderCanonicalUrl(canonical, fallbackPath);
  const ogImageUrl = resolveCommanderOgImage(
    ogImage || entity?.cover_photo_url || entity?.logo_url || entity?.profile_photo_url
  );

  const schemaDoc = !noindex
    ? buildCommanderDiscoverySchema({
        schemaType,
        title: cleanTitle,
        description: cleanDescription,
        canonicalUrl,
        ogImageUrl,
        entity,
        extraSchemas,
      })
    : null;

  return (
    <Head>
      {!omitTitle && <title key="title">{fullTitle}</title>}
      <meta key="description" name="description" content={cleanDescription} />
      <link key="canonical" rel="canonical" href={canonicalUrl} />
      <meta
        key="robots"
        name="robots"
        content={
          noindex
            ? 'noindex, nofollow'
            : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
        }
      />

      {/* OpenGraph Discovery Metadata */}
      <meta key="og-title" property="og:title" content={cleanTitle} />
      <meta key="og-description" property="og:description" content={cleanDescription} />
      <meta key="og-url" property="og:url" content={canonicalUrl} />
      <meta key="og-type" property="og:type" content="website" />
      <meta key="og-site-name" property="og:site_name" content={SITE_NAME} />
      <meta key="og-image" property="og:image" content={ogImageUrl} />

      {/* Twitter Card Metadata */}
      <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
      <meta key="twitter-title" name="twitter:title" content={cleanTitle} />
      <meta key="twitter-description" name="twitter:description" content={cleanDescription} />
      <meta key="twitter-image" name="twitter:image" content={ogImageUrl} />

      {/* XSS-Safe Structured Data */}
      {schemaDoc && (
        <script
          key="commander-discovery-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeDiscoveryJsonLd(schemaDoc) }}
        />
      )}
    </Head>
  );
}
