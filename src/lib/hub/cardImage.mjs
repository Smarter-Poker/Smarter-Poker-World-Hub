// Hub card art is drawn at 1024 x 1536. A grid cell or a list thumbnail asks the
// image service for its own size: about 30 KB in place of 230 KB.
const ART = /^\/cards\/[a-z0-9-]+\.webp(\?v=[a-z0-9-]+)?$/;

/** Props for an <img>. `sizes` is how wide the picture is drawn. */
export function cardImage(url, sizes, widths) {
  if (typeof url !== 'string' || !ART.test(url)) return { src: url };
  const at = width => `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
  return { src: url, sizes, srcSet: widths.map(width => `${at(width)} ${width}w`).join(', ') };
}
