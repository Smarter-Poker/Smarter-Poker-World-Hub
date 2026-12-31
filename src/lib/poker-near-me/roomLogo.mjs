import { safeImageUrl } from '../security/imageHosts.js';

/**
 * A room logo at the size it is shown. Rooms upload whatever they have: one was
 * 2.9 MB for a 44-pixel map pin. The site's image resizer sends about 3 KB instead.
 * Anything it cannot resize, such as a vector, keeps its own address.
 */
export function roomLogo(url, width = 128) {
  const clean = safeImageUrl(url) || '';
  if (!/^https:\/\/[a-z0-9.-]+\/storage\/v1\/object\/public\//i.test(clean)) return clean;
  const host = clean.split('/')[2].toLowerCase();
  if (!host.endsWith('.supabase.co') && !host.endsWith('.smarter.poker')) return clean;
  if (/\.(svg|gif)(\?|$)/i.test(clean)) return clean;
  return `/_next/image?url=${encodeURIComponent(clean)}&w=${width}&q=75`;
}
