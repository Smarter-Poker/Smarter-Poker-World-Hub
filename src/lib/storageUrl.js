/**
 * Shared public storage URL & Supabase origin resolver.
 *
 * CommonJS on purpose so next.config.js, src/lib/security/imageHosts.js,
 * Next.js pages, Edge API routes, and client components can all import it
 * cleanly without duplicating hardcoded storage origins.
 *
 * When NEXT_PUBLIC_STORAGE_CDN_URL is unset, every helper preserves the exact
 * existing Supabase public storage URL behavior.
 */

const DEFAULT_SUPABASE_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';

const SUPABASE_PUBLIC_STORAGE_RE = /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/(.+)$/;

/**
 * Resolve the active Supabase project origin (trimmed, no trailing slashes).
 * Falls back to DEFAULT_SUPABASE_ORIGIN when env vars are unset.
 */
function getSupabaseOrigin(env) {
  const raw = env
    ? (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '')
    : (
        (typeof process !== 'undefined' && process.env && process.env.NEXT_PUBLIC_SUPABASE_URL) ||
        (typeof process !== 'undefined' && process.env && process.env.SUPABASE_URL) ||
        ''
      );
  const trimmed = String(raw).trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_SUPABASE_ORIGIN;
}

/**
 * Resolve the optional off-Supabase public storage CDN base URL (e.g. Cloudflare R2).
 * Returns '' when NEXT_PUBLIC_STORAGE_CDN_URL is unset.
 */
function getStorageCdnBaseUrl(env) {
  const raw = env
    ? (env.NEXT_PUBLIC_STORAGE_CDN_URL || '')
    : (
        (typeof process !== 'undefined' && process.env && process.env.NEXT_PUBLIC_STORAGE_CDN_URL) ||
        ''
      );
  return String(raw).trim().replace(/\/+$/, '');
}

/**
 * Parse the hostname from getStorageCdnBaseUrl(env), or null if unset/invalid.
 */
function getStorageCdnHostname(env) {
  const base = getStorageCdnBaseUrl(env);
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.hostname ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Parse the origin (scheme + host + optional port) from getStorageCdnBaseUrl(env),
 * or '' if unset/invalid. Useful for CSP directives and preconnect hints.
 */
function getStorageCdnOrigin(env) {
  const base = getStorageCdnBaseUrl(env);
  if (!base) return '';
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Build a public storage object URL for a bucket and object path.
 * Uses NEXT_PUBLIC_STORAGE_CDN_URL when configured, otherwise Supabase public storage.
 */
function buildPublicStorageUrl(bucket, path, env) {
  const cleanBucket = String(bucket || '').replace(/^\/+|\/+$/g, '');
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const cdnBase = getStorageCdnBaseUrl(env);
  if (cdnBase) {
    return cleanPath ? `${cdnBase}/${cleanBucket}/${cleanPath}` : `${cdnBase}/${cleanBucket}`;
  }
  const supabaseOrigin = getSupabaseOrigin(env);
  return cleanPath
    ? `${supabaseOrigin}/storage/v1/object/public/${cleanBucket}/${cleanPath}`
    : `${supabaseOrigin}/storage/v1/object/public/${cleanBucket}`;
}

/**
 * Rewrite an existing Supabase public storage URL to the configured CDN base URL.
 * Returns the original URL untouched if CDN is unset or the URL does not match.
 */
function rewriteStorageUrl(url, env) {
  if (typeof url !== 'string' || !url) return url;
  const cdnBase = getStorageCdnBaseUrl(env);
  if (!cdnBase) return url;
  const match = SUPABASE_PUBLIC_STORAGE_RE.exec(url);
  if (!match) return url;
  return `${cdnBase}/${match[1]}`;
}

module.exports = {
  DEFAULT_SUPABASE_ORIGIN,
  getSupabaseOrigin,
  getStorageCdnBaseUrl,
  getStorageCdnHostname,
  getStorageCdnOrigin,
  buildPublicStorageUrl,
  rewriteStorageUrl,
};
