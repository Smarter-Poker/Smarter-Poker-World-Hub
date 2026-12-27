/**
 * Warm the Earn Diamonds feed from the app shell. A signed-in player who later
 * opens Earn Diamonds or Kings Club Micro Tasks paints the last good list at
 * once. A signed-out or failed read writes nothing.
 */
import { getFreshAccessToken } from '../authUtils';
import { FEED_PATH } from './unifiedEarnFeed.mjs';
import { writeFeedCache } from './feedClientCache.mjs';
import { nativeAppRequestHeaders } from './nativeAppClient.mjs';

export async function preloadEarnDiamondsFeed({
  fetchImpl = fetch,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null,
  readToken = getFreshAccessToken,
} = {}) {
  if (!storage || typeof fetchImpl !== 'function') return false;
  let token = null;
  try {
    token = await readToken();
  } catch {
    return false;
  }
  if (!token) return false;
  try {
    const response = await fetchImpl(FEED_PATH, {
      headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}` }),
    });
    if (!response?.ok) return false;
    const payload = await response.json().catch(() => null);
    if (!payload || typeof payload !== 'object' || !payload.userId) return false;
    return writeFeedCache(storage, payload.userId, payload);
  } catch {
    return false;
  }
}
