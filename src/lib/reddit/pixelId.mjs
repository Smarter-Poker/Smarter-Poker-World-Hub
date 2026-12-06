/**
 * Single source of truth for the Reddit Pixel id, shared by the browser pixel
 * and the server Conversions API (CAPI v3).
 *
 * The pixel is OFF until a real id is set. Reddit ad-account / pixel ids look
 * like "a2_xxxxxxxxxxxx" (older ones "t2_xxxxxx"). Set NEXT_PUBLIC_REDDIT_PIXEL_ID
 * in Vercel (hub-vanguard, Production + Preview) to the id shown in
 * Reddit Ads Manager > Events Manager. "off" / "0" / "false" / "disabled" turns
 * it off again without a code change.
 *
 * PLACEHOLDER: replace a2_REPLACE_ME by setting the env var. The placeholder
 * itself never loads the pixel (it fails the id check on purpose).
 */
export const REDDIT_PIXEL_ID_PLACEHOLDER = 'a2_REPLACE_ME';

const PIXEL_RE = /^(a2|t2)_[a-z0-9]{4,32}$/;
const OFF_RE = /^(off|0|false|disabled|none)$/i;

/**
 * @param {string|undefined} raw Value of NEXT_PUBLIC_REDDIT_PIXEL_ID.
 * @returns {string} A Reddit pixel id, or '' when unset, disabled, the placeholder, or malformed.
 */
export function resolveRedditPixelId(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value || OFF_RE.test(value) || value === REDDIT_PIXEL_ID_PLACEHOLDER) return '';
  return PIXEL_RE.test(value) ? value : '';
}
