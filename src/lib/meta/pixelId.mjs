/**
 * Single source of truth for the Meta dataset (pixel) id, shared by the
 * browser pixel and the server Conversions API.
 *
 * Default: the active verified "Smarter Poker" dataset in the verified Smarter
 * Poker business portfolio (30085043304518637), connected to Smarter Poker Ads
 * (2138826413405736). Replaced legacy dataset 2162276821049992 from the
 * unverified/restricted Smarter Software portfolio on 2026-12-18.
 * Override with NEXT_PUBLIC_META_PIXEL_ID. Set it to "off" (or "0" / "false" /
 * "disabled") to turn the pixel off without a code change.
 */
export const DEFAULT_META_PIXEL_ID = '1146750628163022';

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
