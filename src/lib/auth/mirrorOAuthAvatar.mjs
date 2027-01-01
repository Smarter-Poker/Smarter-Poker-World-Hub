/**
 * Mirror expiring Meta / Facebook OAuth avatar URLs into permanent Supabase
 * Storage so players who sign up with Facebook never lose their profile photo
 * when Meta's signed `platform-lookaside.fbsbx.com` URL expires.
 *
 * Security / Hardening:
 *  - Strict SSRF host allowlist (HTTPS only, Meta avatar CDNs only; rejects
 *    credentials, IP literals, non-443 ports, and non-Meta redirect targets).
 *  - The picture itself is decoded and stored as a JPEG. Never trust or list
 *    the type Meta names: it began answering `image/avif` whatever we ask for,
 *    the old four-type list refused it, and 16 players kept a link that expires
 *    (2026-12-30). HTML, JSON and SVG are not photos and are refused.
 *  - Hard 2 MB byte limit and 4 s AbortController timeout.
 *  - A photo Meta says does not exist (404), or whose link has expired, is
 *    `photo_missing`: the caller gives the player a portrait instead of keeping
 *    a dead link and asking Meta again on every visit.
 *  - Stored under `avatars/${userId}/oauth-facebook.jpg`, which is already
 *    covered by `theirPictures(userId)` in `pages/api/auth/delete-account.js`
 *    so account deletion removes the mirrored image automatically.
 *  - Fail-open on network/storage error: returns the original URL so OAuth
 *    signup is never blocked by a CDN hiccup.
 */

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const FETCH_TIMEOUT_MS = 4000;
const MAX_REDIRECTS = 3;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PHOTO_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff', 'jxl']);

/** The picture as a JPEG, or null when the bytes are not a photo. */
async function toJpeg(bytes) {
  try {
    const { default: sharp } = await import('sharp');
    const picture = sharp(bytes, { limitInputPixels: 32 * 1024 * 1024 });
    const { format } = await picture.metadata();
    if (!PHOTO_FORMATS.has(format)) return null;
    return await picture.rotate().flatten({ background: '#ffffff' })
      .jpeg({ quality: 90 }).toBuffer();
  } catch {
    return null;
  }
}

/** Meta signs each link with the second it stops working. */
function linkHasExpired(url) {
  const ends = Number(new URL(url).searchParams.get('ext'));
  return ends > 1_000_000_000 && ends * 1000 <= Date.now();
}

function isAllowedMetaAvatarHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (host === 'platform-lookaside.fbsbx.com') return true;
  if (host === 'graph.facebook.com') return true;
  if (host.endsWith('.fbcdn.net') && /^[a-z0-9.-]+$/.test(host)) return true;
  return false;
}

/**
 * True only for validated HTTPS Meta / Facebook avatar CDN URLs that expire.
 */
export function isExpiringMetaAvatarUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || !trimmed.startsWith('https://')) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  return isAllowedMetaAvatarHost(parsed.hostname);
}

/**
 * Safely fetch a Meta avatar while validating every redirect hop against the
 * Meta CDN host allowlist (preventing open-redirect SSRF).
 */
async function fetchAllowedMetaImage(initialUrl, fetchImpl, signal) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isExpiringMetaAvatarUrl(currentUrl)) {
      return { ok: false, reason: 'disallowed_host' };
    }
    const resp = await fetchImpl(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: { Accept: 'image/webp,image/jpeg,image/png,image/gif,*/*;q=0.1' },
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers?.get?.('location');
      if (!loc) return { ok: false, reason: 'empty_redirect' };
      try {
        currentUrl = new URL(loc, currentUrl).toString();
      } catch {
        return { ok: false, reason: 'bad_redirect' };
      }
      continue;
    }
    if (resp.status === 404 || resp.status === 410) {
      return { ok: false, reason: 'photo_missing' };
    }
    if (!resp.ok) {
      return { ok: false, reason: `http_${resp.status}` };
    }
    const contentLength = Number(resp.headers?.get?.('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_AVATAR_BYTES) {
      return { ok: false, reason: 'too_large' };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > MAX_AVATAR_BYTES) {
      return { ok: false, reason: buf.length ? 'too_large' : 'empty_body' };
    }
    const jpeg = await toJpeg(buf);
    return jpeg ? { ok: true, buffer: jpeg } : { ok: false, reason: 'not_a_photo' };
  }
  return { ok: false, reason: 'too_many_redirects' };
}

/**
 * Mirror an expiring Meta avatar URL to permanent Supabase Storage under
 * `avatars/${userId}/oauth-facebook.jpg`.
 *
 * Returns `{ mirrored: true, url, path }` on success or
 * `{ mirrored: false, url: avatarUrl, reason }` on skip/failure (never throws).
 */
export async function mirrorOAuthAvatar({
  avatarUrl,
  userId,
  storage,
  fetchImpl = globalThis.fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  if (!isExpiringMetaAvatarUrl(avatarUrl)) {
    return { mirrored: false, url: avatarUrl || null, reason: 'not_meta_avatar' };
  }
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) {
    return { mirrored: false, url: avatarUrl, reason: 'invalid_user_id' };
  }
  if (!storage || typeof storage.from !== 'function' || typeof fetchImpl !== 'function') {
    return { mirrored: false, url: avatarUrl, reason: 'missing_dependency' };
  }

  if (linkHasExpired(avatarUrl.trim())) {
    return { mirrored: false, url: avatarUrl, reason: 'photo_missing' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const fetched = await fetchAllowedMetaImage(avatarUrl.trim(), fetchImpl, controller.signal);
    if (!fetched.ok) {
      return { mirrored: false, url: avatarUrl, reason: fetched.reason };
    }
    const objectPath = `${userId}/oauth-facebook.jpg`;
    const bucket = storage.from('avatars');
    const { error: uploadErr } = await bucket.upload(objectPath, fetched.buffer, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
      upsert: true,
    });
    if (uploadErr) {
      return { mirrored: false, url: avatarUrl, reason: 'upload_failed' };
    }
    const { data: pub } = bucket.getPublicUrl(objectPath);
    const permanentUrl = pub?.publicUrl;
    if (!permanentUrl || typeof permanentUrl !== 'string') {
      return { mirrored: false, url: avatarUrl, reason: 'missing_public_url' };
    }
    return { mirrored: true, url: permanentUrl, path: objectPath };
  } catch {
    return { mirrored: false, url: avatarUrl, reason: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}
