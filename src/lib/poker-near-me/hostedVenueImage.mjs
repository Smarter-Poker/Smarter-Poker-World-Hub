/**
 * THE ONLY VENUE IMAGES WE PUBLISH AS FACT (2026-11-30).
 *
 * The ItemList JSON-LD on every state and city page used
 * `cover_photo_url || profile_photo_url`, and the location page projection
 * put `profile_photo_url` ahead of `logo_url`. Both are mostly third-party
 * URLs (PokerAtlas S3, signed Facebook CDN links that expire, casino
 * favicons). Measured 2026-11-29: 163 such URLs across the location pages,
 * 19 of them broken (11 returning 403, 7 returning 404, one 502, one
 * timeout). Structured data is a claim we make to search engines; an image
 * in it should be one we serve and know exists.
 *
 * An image is publishable when it is one of ours:
 *   - the venue's 640x400 logo plate, a checked-in file under
 *     /images/venues/plates/ (venuePlates.js lists exactly the files present);
 *   - a path on smarter.poker;
 *   - an object in this project's public Supabase storage (the venue-logos
 *     mirror, club logos uploaded through Club Commander).
 * Anything else is dropped. A venue without one of ours has no image in the
 * markup, which is a gap, not a wrong answer.
 */
import { hasVenuePlate, venuePlateUrl } from '../../components/poker-near-me/venuePlates.js';

export const SITE_ORIGIN = 'https://smarter.poker';
export const HOSTED_STORAGE_PREFIX = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/';

/** The absolute URL when the image is ours, otherwise null. */
export function hostedImageUrl(value) {
  const url = String(value || '').trim();
  if (!url) return null;
  // `//host/path` is protocol-relative: another host, not a local path.
  if (url.startsWith('/') && !url.startsWith('//')) return `${SITE_ORIGIN}${url}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.origin === SITE_ORIGIN) return parsed.href;
  if (parsed.href.startsWith(HOSTED_STORAGE_PREFIX)) return parsed.href;
  return null;
}

/**
 * The best image of ours for a venue: its logo plate, then its mirrored logo,
 * then a hosted cover or profile photo. Null when we host none.
 */
export function hostedVenueImageUrl(venue) {
  if (!venue) return null;
  if (hasVenuePlate(venue.id)) return hostedImageUrl(venuePlateUrl(venue.id));
  for (const candidate of [venue.logo_url, venue.cover_photo_url, venue.profile_photo_url]) {
    const hosted = hostedImageUrl(candidate);
    if (hosted) return hosted;
  }
  return null;
}
