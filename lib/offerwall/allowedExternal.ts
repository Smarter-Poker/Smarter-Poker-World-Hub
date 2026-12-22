/**
 * Offerwall external navigation allowlist.
 *
 * The only destinations an offerwall may leave the app for are the app stores,
 * and only for a credited app install. Everything else stays inside the wall.
 * The future native webview should call this same helper from its
 * shouldStartLoad / navigation handler before allowing a URL to leave.
 *
 * Allowed:
 *   https://apps.apple.com/...
 *   https://itunes.apple.com/...
 *   https://play.google.com/...
 *   market://...
 *   itms-apps://...
 *
 * Rejected: every other host, http, javascript, data, credentials in the URL,
 * and a custom scheme whose host is not an Apple store host when a host is present.
 */

const STORE_HTTPS_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com', 'play.google.com']);
const APPLE_STORE_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com']);

export function allowedOfferwallExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.username || url.password) return null;

  const protocol = url.protocol.toLowerCase();
  if (protocol === 'https:') {
    if (!STORE_HTTPS_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  }

  if (protocol === 'market:') {
    return url.toString();
  }

  if (protocol === 'itms-apps:') {
    const host = url.hostname.toLowerCase();
    if (host && !APPLE_STORE_HOSTS.has(host)) return null;
    return url.toString();
  }

  return null;
}

export function offerwallOutboundPath(raw: unknown): string | null {
  const allowed = allowedOfferwallExternalUrl(raw);
  if (!allowed) return null;
  return `/api/offerwall/out?u=${encodeURIComponent(allowed)}`;
}
