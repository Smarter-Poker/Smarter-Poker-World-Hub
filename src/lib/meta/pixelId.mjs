/**
 * Single source of truth for the Meta dataset (pixel) id, shared by the
 * browser pixel and the server Conversions API.
 *
 * Default: the "Smarter Poker" dataset in the Smarter Software business
 * portfolio. Override with NEXT_PUBLIC_META_PIXEL_ID. Set it to "off" (or
 * "0" / "false" / "disabled") to turn the pixel off without a code change.
 */
export const DEFAULT_META_PIXEL_ID = '2162276821049992';

const PIXEL_RE = /^\d{5,20}$/;
const OFF_RE = /^(off|0|false|disabled|none)$/i;

/**
 * @param {string|undefined} raw Value of NEXT_PUBLIC_META_PIXEL_ID (or similar).
 * @returns {string} A numeric pixel id, or '' when disabled or malformed.
 */
export function resolveMetaPixelId(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return DEFAULT_META_PIXEL_ID;
  if (OFF_RE.test(value)) return '';
  return PIXEL_RE.test(value) ? value : '';
}
