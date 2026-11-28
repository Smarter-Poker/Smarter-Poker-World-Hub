/**
 * srcSet for a local /public image through Next's image optimizer.
 *
 * The image headers painted a 1080x500 scene (about 65-110 KB) into roughly a
 * 220 CSS px slot on a phone. Through /_next/image the same scene arrives as
 * AVIF or WebP at the width the device needs: measured 2026-11-28 on
 * training-achievements-scene.webp (112,842 bytes), 640w AVIF is 17,644 bytes
 * and 828w AVIF 25,359. Nothing is added to public/ (CHECK 21 budget).
 *
 * Widths must be in next.config.js images.deviceSizes or imageSizes, or the
 * optimizer answers 400. Remote or data: URLs return undefined so the plain
 * src is used unchanged.
 */
export const HEADER_SCENE_WIDTHS = [640, 828, 1080];

export function optimizedImageUrl(src, width, quality = 75) {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${quality}`;
}

export function optimizedSrcSet(src, widths = HEADER_SCENE_WIDTHS, quality = 75) {
  if (typeof src !== 'string' || !src.startsWith('/') || src.startsWith('//')) return undefined;
  if (src.startsWith('/_next/')) return undefined;
  return widths.map((w) => `${optimizedImageUrl(src, w, quality)} ${w}w`).join(', ');
}

export default optimizedSrcSet;
