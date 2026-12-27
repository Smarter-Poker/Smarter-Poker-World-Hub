/**
 * Public club directory rows. Only clubs that opted in with is_public.
 * Auto named one member fixtures stay off the public directory.
 */

const FIXTURE_NAME = /^(Audit Club\b.*|Poker Club [0-9a-f]{8})$/i;

export function isPublicDirectoryClub(club) {
  if (!club || club.is_public !== true) return false;
  if (club.is_private === true) return false;
  const status = String(club.status || club.lifecycle_status || '').toLowerCase();
  if (status && status !== 'active') return false;
  const name = String(club.name || '').trim();
  if (!name || FIXTURE_NAME.test(name)) return false;
  return Number(club.club_id) > 0;
}

export function publicClubPath(club) {
  const stored = String(club?.slug || '').trim().toLowerCase();
  if (stored && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stored)) return `/hub/poker-clubs/${stored}`;
  const id = Number(club?.club_id);
  const nameSlug = String(club?.name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]+/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  if (nameSlug && Number.isSafeInteger(id) && id > 0) return `/hub/poker-clubs/${nameSlug}-${id}`;
  return `/hub/poker-clubs/club-${encodeURIComponent(String(club.club_id))}`;
}

export function publicClubSummary(club) {
  return {
    clubId: Number(club.club_id),
    name: String(club.name || '').trim(),
    description: String(club.description || '').trim().slice(0, 280),
    memberCount: Number(club.member_count) || 0,
    href: publicClubPath(club),
  };
}
