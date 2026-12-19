/**
 * Mirror expiring Meta / Facebook OAuth avatar URLs into permanent Supabase
 * Storage so players who sign up with Facebook never lose their profile photo
 * when Meta's signed `platform-lookaside.fbsbx.com` URL expires.
 *
 * Security / Hardening:
 *  - Strict SSRF host allowlist (HTTPS only, Meta avatar CDNs only; rejects
 *    credentials, IP literals, non-443 ports, and non-Meta redirect targets).
 *  - Strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/gif`).
 *  - Hard 2 MB byte limit and 4 s AbortController timeout.
 *  - Stored under `avatars/${userId}/oauth-facebook.<ext>`, which is already
 *    covered by `theirPictures(userId)` in `pages/api/auth/delete-account.js`
 *    so account deletion removes the mirrored image automatically.
 *  - Fail-open on network/storage error: returns the original URL so OAuth
 *    signup is never blocked by a CDN hiccup.
 */

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const FETCH_TIMEOUT_MS = 4000;
const MAX_REDIRECTS = 3;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MIME_TO_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
});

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
    if (!resp.ok) {
      return { ok: false, reason: `http_${resp.status}` };
    }
    const rawType = String(resp.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = MIME_TO_EXT[rawType];
    if (!ext) {
      return { ok: false, reason: 'unsupported_mime' };
    }
    const contentLength = Number(resp.headers?.get?.('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_AVATAR_BYTES) {
      return { ok: false, reason: 'too_large' };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > MAX_AVATAR_BYTES) {
      return { ok: false, reason: buf.length ? 'too_large' : 'empty_body' };
    }
    return { ok: true, buffer: buf, contentType: rawType === 'image/jpg' ? 'image/jpeg' : rawType, ext };
  }
  return { ok: false, reason: 'too_many_redirects' };
}

/**
 * Mirror an expiring Meta avatar URL to permanent Supabase Storage under
 * `avatars/${userId}/oauth-facebook.<ext>`.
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const fetched = await fetchAllowedMetaImage(avatarUrl.trim(), fetchImpl, controller.signal);
    if (!fetched.ok) {
      return { mirrored: false, url: avatarUrl, reason: fetched.reason };
    }
    const objectPath = `${userId}/oauth-facebook.${fetched.ext}`;
    const bucket = storage.from('avatars');
    const { error: uploadErr } = await bucket.upload(objectPath, fetched.buffer, {
      contentType: fetched.contentType,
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
