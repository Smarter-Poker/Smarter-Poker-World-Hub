/**
 * The app's own picture for a task, as the partner sent it, served from our own
 * address so a player's device never contacts the partner.
 *
 * The sync stores the picture's address with the task (micro_task_offers.app_image)
 * and only that stored address is ever fetched: a request names an offer, never a
 * URL. The bytes are passed on unchanged.
 */
import { assertFetchableUrl, fetchGuarded } from '../security/fetchableUrl.js';
import { isSafePublicHttpUrl } from './launchInspect.mjs';

export const ART_PATH = '/api/offerwall/art';
export const MAX_ART_BYTES = 1024 * 1024;
const FETCH_MS = 4000;
const MAX_HOPS = 3;
// No SVG: it can carry script.
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
const OFFER_ID = /^[a-z0-9_-]{2,40}:[^\s/\\?#]{1,120}$/i;

/** The address to store for a partner's picture, or null when it cannot be used. */
export function storableAppImage(raw) {
  const text = String(raw || '').trim();
  if (!isSafePublicHttpUrl(text)) return null;
  const url = new URL(text);
  return url.protocol === 'https:' && !url.port ? url.toString() : null;
}

export function appImagePath(offerId) {
  return `${ART_PATH}?id=${encodeURIComponent(offerId)}`;
}

/** Stored picture address for an offer. '' when it has none; throws when it cannot be read. */
export async function storedAppImage(supabase, offerId) {
  if (!OFFER_ID.test(String(offerId || ''))) return '';
  const { data, error } = await supabase.from('micro_task_offers').select('app_image').eq('id', offerId).maybeSingle();
  if (error) throw new Error(error.message);
  return storableAppImage(data?.app_image) || '';
}

async function readCapped(response) {
  if (Number(response.headers.get('content-length')) > MAX_ART_BYTES) throw new Error('too_large');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    // Leaving the loop cancels the rest of the download.
    if (size > MAX_ART_BYTES) throw new Error('too_large');
    chunks.push(chunk);
  }
  if (!size) throw new Error('empty');
  return Buffer.concat(chunks);
}

/** `{ type, body }`, or throws. Every hop is https on the same site and resolves to a public address. */
export async function fetchAppImage(raw, { lookup, fetchGuardedFn = fetchGuarded } = {}) {
  const start = new URL(raw);
  const guard = lookup ? { lookup } : {};
  if (start.protocol !== 'https:' || !(await assertFetchableUrl(start, guard))) throw new Error('blocked');
  const response = await fetchGuardedFn(start.toString(), {
    headers: { Accept: [...TYPES].join(',') },
    signal: AbortSignal.timeout(FETCH_MS),
  }, MAX_HOPS, { ...guard, sameHostRedirects: true });
  const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!response.ok || !TYPES.has(type) || (response.url && !response.url.startsWith('https:'))) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error(response.ok ? `type_${type || 'none'}` : `http_${response.status}`);
  }
  return { type, body: await readCapped(response) };
}
