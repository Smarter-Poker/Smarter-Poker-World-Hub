import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import { isPublicDirectoryClub, publicClubSummary } from './publicClubDirectory.mjs';

export async function fetchPublicDirectoryClubs(caller = 'public-club-directory') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull(caller);
  if (!url || !key) return { clubs: [], degraded: true };
  try {
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from('clubs')
      .select('club_id, name, slug, description, member_count, is_public, is_private, status, lifecycle_status')
      .eq('is_public', true)
      .order('member_count', { ascending: false })
      .limit(100);
    if (error) throw error;
    return {
      clubs: (data || []).filter(isPublicDirectoryClub).map(publicClubSummary),
      degraded: false,
    };
  } catch (_) {
    return { clubs: [], degraded: true };
  }
}
