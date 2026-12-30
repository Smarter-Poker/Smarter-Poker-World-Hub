// Public Home Games discovery answers guests, and leaves out hosts on either side
// of a block for a signed-in player. It can only do that when the request says who
// is asking, so every screen that lists games sends its session through here.
// A request with an Authorization header is never stored by the service worker
// (src/lib/pwa/apiCachePolicy.js), so one player's list never reaches another.
import { getAccessToken } from '../authUtils.js';

export function viewerHeaders(base = {}) {
  const token = getAccessToken();
  return token ? { ...base, Authorization: `Bearer ${token}` } : base;
}
