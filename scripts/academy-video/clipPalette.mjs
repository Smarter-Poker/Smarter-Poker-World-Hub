/**
 * The #SmarterDesign colours every Academy video frame is drawn in
 * (docs/SMARTERDESIGN.md, "Cross-repo palette"): an ink-navy ground, a steel
 * and silver rim, cobalt for the selected thing, ice blue for emphasis, white
 * and silver text, and red only for a real loss or a warning.
 *
 * Owner rule (Dan, 2026-12-11): Smarter.Poker uses no green and no yellow.
 * No video frame has a green background, felt, bar, glow or accent, and no
 * yellow, gold or amber anywhere. The only green a frame may show is the club
 * suit of the four-colour card art (cardArt.mjs), which is a picture, not a
 * drawn colour. forbiddenColour() is the check the laws use.
 */

export const CLIP_PALETTE = Object.freeze({
  // Ground and surfaces (ink navy).
  navyTop: '#0A1830',
  navyBottom: '#040B16',
  panel: '#0B1B2E',
  panelEdge: '#1E3A5F',
  feltTop: '#0F2F57',
  feltBottom: '#07182E',
  // Steel and silver rim.
  steelLight: '#E2E8F0',
  steel: '#9FBACC',
  steelDark: '#3B4A5C',
  // Text.
  white: '#F2F7FF',
  silver: '#BDD0E2',
  silverDim: '#9FBACC',
  // Emphasis.
  ice: '#86DAFF',
  iceStrong: '#74DFFF',
  // Selected.
  cobalt1: '#1981EC',
  cobalt2: '#0C55C0',
  cobalt3: '#07377E',
  cobalt4: '#125BBA',
  // A real loss or a warning only.
  red: '#FF8A93',
  // The face of a playing card behind its art.
  cardFace: '#FFFFFF',
});

function rgbOf(value) {
  const text = String(value).trim();
  let m = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const hex = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  m = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Hue (0-360) and saturation (0-1, HSL) of a #hex or rgb()/rgba() colour, or null. */
export function hueOf(value) {
  const rgb = rgbOf(value);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { hue: 0, saturation: 0 };
  const saturation = d / (1 - Math.abs(2 * l - 1));
  let hue;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  return { hue, saturation };
}

/**
 * Why a colour may not be drawn in a frame, or null when it may: green,
 * yellow, gold and amber (hue 20 to 170) and purple, violet, pink and magenta
 * (hue 260 to 345). Greys and near-greys (saturation under 0.15) pass.
 */
export function forbiddenColour(value) {
  const hs = hueOf(value);
  if (!hs || hs.saturation < 0.15) return null;
  if (hs.hue >= 20 && hs.hue < 75) return 'yellow, gold or amber';
  if (hs.hue >= 75 && hs.hue <= 170) return 'green';
  if (hs.hue >= 260 && hs.hue <= 345) return 'purple or pink';
  return null;
}

/** Every colour literal (#hex, rgb(), rgba()) in an SVG or source text, card art data URIs left out. */
export function colourLiterals(text) {
  const plain = String(text).replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, '');
  return [...plain.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)/gi)].map((m) => m[0]);
}
