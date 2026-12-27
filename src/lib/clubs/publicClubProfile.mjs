/**
 * Public club profile shaping. Only opted in directory clubs get a page.
 * Chip treasuries, rake, join codes and owner ids never leave this module.
 */

import { cityTitleToSlug } from '../home-games/locationUtils.js';
import { isPublicDirectoryClub } from './publicClubDirectory.mjs';

export const PUBLIC_CLUB_INDEX_PATH = '/hub/poker-clubs';

export function publicClubSlug(club) {
  const stored = String(club?.slug || '').trim().toLowerCase();
  if (stored && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stored)) return stored;
  const nameSlug = cityTitleToSlug(club?.name);
  const id = Number(club?.club_id);
  if (nameSlug && Number.isSafeInteger(id) && id > 0) return `${nameSlug}-${id}`;
  if (Number.isSafeInteger(id) && id > 0) return `club-${id}`;
  return '';
}

export function publicClubProfilePath(club) {
  const slug = publicClubSlug(club);
  return slug ? `${PUBLIC_CLUB_INDEX_PATH}/${slug}` : '';
}

export function publicClubProfile(club) {
  if (!isPublicDirectoryClub(club)) return null;
  const slug = publicClubSlug(club);
  if (!slug) return null;
  const games = [...new Set([
    ...(Array.isArray(club.game_types) ? club.game_types : []),
    ...(Array.isArray(club.game_variants) ? club.game_variants : []),
  ].map((game) => String(game || '').trim()).filter(Boolean))];
  return {
    clubId: Number(club.club_id),
    slug,
    name: String(club.name || '').trim(),
    description: String(club.description || club.tagline || '').trim().slice(0, 400),
    tagline: String(club.tagline || '').trim().slice(0, 160),
    memberCount: Number(club.member_count) > 0 ? Number(club.member_count) : 0,
    tableCount: Number(club.table_count) > 0 ? Number(club.table_count) : 0,
    games,
    href: `${PUBLIC_CLUB_INDEX_PATH}/${slug}`,
    joinHref: `/hub/club-arena/clubs/${encodeURIComponent(String(club.club_id))}`,
    logoUrl: typeof club.logo_url === 'string' && /^https:\/\//i.test(club.logo_url) ? club.logo_url : '',
  };
}

export function publicClubJsonLd(profile, canonicalUrl) {
  if (!profile) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': canonicalUrl,
    name: profile.name,
    url: canonicalUrl,
    ...(profile.description ? { description: profile.description } : {}),
    ...(profile.logoUrl ? { logo: profile.logoUrl } : {}),
    ...(profile.memberCount
      ? {
          interactionStatistic: {
            '@type': 'InteractionCounter',
            interactionType: 'https://schema.org/JoinAction',
            userInteractionCount: profile.memberCount,
          },
        }
      : {}),
  };
}

export function findPublicClubBySlug(clubs, slug) {
  const wanted = String(slug || '').trim().toLowerCase();
  if (!wanted) return null;
  return (Array.isArray(clubs) ? clubs : []).find((club) => publicClubSlug(club) === wanted) || null;
}
