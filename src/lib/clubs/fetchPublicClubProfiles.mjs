import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import { isPublicDirectoryClub } from './publicClubDirectory.mjs';
import { findPublicClubBySlug, publicClubProfile } from './publicClubProfile.mjs';

const CLUB_SELECT = [
  'club_id',
  'name',
  'slug',
  'description',
  'tagline',
  'member_count',
  'table_count',
  'game_types',
  'game_variants',
  'logo_url',
  'is_public',
  'is_private',
  'status',
  'lifecycle_status',
].join(', ');

export async function fetchPublicClubRows(caller = 'public-club-profiles') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull(caller);
  if (!url || !key) return { rows: [], degraded: true };
  try {
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from('clubs')
      .select(CLUB_SELECT)
      .eq('is_public', true)
      .order('member_count', { ascending: false })
      .limit(100);
    if (error) throw error;
    return { rows: (data || []).filter(isPublicDirectoryClub), degraded: false };
  } catch (_) {
    return { rows: [], degraded: true };
  }
}

export async function fetchPublicClubProfiles(caller = 'public-club-profiles') {
  const result = await fetchPublicClubRows(caller);
  return {
    clubs: result.rows.map(publicClubProfile).filter(Boolean),
    degraded: result.degraded,
  };
}

export async function fetchPublicClubProfileBySlug(slug, caller = 'public-club-profile') {
  const result = await fetchPublicClubRows(caller);
  if (result.degraded) return { club: null, degraded: true };
  const row = findPublicClubBySlug(result.rows, slug);
  return { club: row ? publicClubProfile(row) : null, degraded: false };
}
