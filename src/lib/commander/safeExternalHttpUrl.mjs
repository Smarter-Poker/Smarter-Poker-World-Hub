/**
 * Validate an external website URL before rendering in an <a href={...}> link.
 * Only permits well-formed http:// and https:// URLs; rejects javascript:,
 * data:, vbscript:, file:, protocol-relative, and malformed strings.
 */
export function safeExternalHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
