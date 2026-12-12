/**
 * ACADEMY CLIP PALETTE: the one source of every colour an Academy clip draws
 * ===========================================================================
 * Owner, 2026-12-11, looking at a still of the Course 1 card clip `suits`:
 * "why the fuck is that green background when we don't use green or yellow
 * anywhere on smarter.poker." The clips had been drawn on green felt with a
 * gold wordmark and a gold progress bar. They now use the #SmarterDesign inks
 * (docs/SMARTERDESIGN.md): an ink-navy canvas, one steel rim, cobalt for the
 * selected control, ice blue for emphasis, white titles and silver secondary
 * text. Never green, yellow, gold, amber, purple or pink. The only green that
 * may appear in a clip frame is the club suit printed on a four-colour card
 * (public/cards, the house deck), which is card art and not drawn from here.
 *
 * Every renderer in scripts/academy-video imports its colours from this file
 * and writes no colour literal of its own.
 * __tests__/academy-clip-palette.law.test.mjs holds both rules: a renderer with
 * a hex or rgb() literal fails, and a colour here whose hue is green, yellow,
 * gold, amber, purple or pink fails.
 *
 * The token names are the #SmarterDesign custom properties of
 * styles/smarterdesign.css (`--sd-white-ink`, `--sd-silver`, `--sd-ice`,
 * `--sd-cobalt-1`...). INK, STEEL and the gradients below are the navy grounds
 * and the brushed-steel rim the renderers build surfaces from.
 * ===========================================================================
 */

/** The #SmarterDesign tokens (docs/SMARTERDESIGN.md, Color). */
export const SD = Object.freeze({
  white: '#f2f7ff', // --sd-white-ink: titles and values
  silver: '#bdd0e2', // --sd-silver: secondary text
  silverDim: '#9fbacc', // --sd-silver-dim: labels, counts, meta
  ice: '#86daff', // --sd-ice: emphasis, highlight glows
  iceStrong: '#74dfff', // --sd-ice-strong: the strongest emphasis
  cobalt1: '#1981ec', // --sd-cobalt-1: the selected control, top stop
  cobalt2: '#0c55c0', // --sd-cobalt-2
  cobalt3: '#07377e', // --sd-cobalt-3
  cobalt4: '#125bba', // --sd-cobalt-4
  errorRed: '#ff5b6e', // --sd-error-red: real losses and errors only
  errorRule: '#f02849', // --sd-error-rule
});

/** Ink-navy grounds, lightest to darkest. */
export const INK = Object.freeze({
  glow: '#1d4e89', // the soft cobalt light at the top of a frame
  raised: '#132a44', // a tile's top
  panel: '#0f2136', // a plate's top
  canvasTop: '#0a1830',
  tile: '#0a1729', // a tile's bottom
  plate: '#060f1c', // a plate's bottom
  well: '#06101f', // a sunken readout (chip count, chart)
  label: '#07111f', // a seat's name plate
  narration: '#08121f', // the narration box
  canvas: '#050d1b',
  screen: '#0a1422', // the phone screen in the online scene
  bezel: '#030812',
  canvasBottom: '#02060d',
  seat: '#0b1220', // behind a seat's avatar
  track: '#1e293b', // an unfilled progress segment
  trackLine: '#334155', // a track's outline
  idle: '#475569', // an idle marker or outline
  pill: '#0b2540', // the step and Academy pills
  sunk: '#0b1b2e', // an empty ring
  dark: '#0f172a', // dark lettering on a light chip
  onLight: '#04101c', // lettering on an ice cell
  shadow: '#000000',
});

/** Brushed steel and chrome, for the one continuous rim. */
export const STEEL = Object.freeze({
  hi: '#e2e8f0',
  bright: '#d5dee8',
  mid: '#8794a6',
  low: '#6b7889',
  dark: '#2b3442',
  edge: '#0b0f16',
  chromeTop: '#ffffff',
  chromeMid: '#cbd5e1',
  chromeLow: '#8a99ad',
  rivetHi: '#f1f5f9',
  rivetMid: '#7c8798',
  rivetLow: '#1e2530',
  grey: '#64748b',
});

/** A navy table with a steel rail and an ice inner line (the Club Arena Ocean Blue look). */
export const TABLE = Object.freeze({
  feltCentre: '#0a5ca0',
  feltMid: '#04467f',
  feltEdge: '#03315b',
  railTop: '#3a4866',
  railMid: '#1c2438',
  railLow: '#0e1424',
  railEdge: '#060a14',
  railLine: '#74dfff',
  feltLine: '#86daff',
  onlineFelt: '#0b3f78',
  onlineRail: '#1f2937',
});

/** Action buttons: red only for Fold (a loss), cobalt for Call or Check, ice for Bet or Raise, steel for a note. */
export const BUTTON = Object.freeze({
  red: ['#e5485c', '#7a1426'],
  blue: [SD.cobalt1, SD.cobalt3],
  ice: ['#3fb6ee', '#0a4f8f'],
  gray: [STEEL.grey, INK.track],
});

/** Chips drawn in front of a seat: cobalt chip art with a silver edge (never gold). */
export const CHIP = Object.freeze({ top: '#2563eb', body: '#1e40af', edge: STEEL.hi });

/** The 13x13 starting-hand chart: three navy-blue regions, a marked hand in ice. */
export const MATRIX = Object.freeze({ pairs: '#4a5a70', suited: SD.cobalt2, offsuit: '#1e3a5f' });

/** Card stock behind the card art, and its edge. */
export const CARD = Object.freeze({ stock: '#ffffff', edge: STEEL.chromeMid });

/** Named tones a script can give a value, label, pill or row. */
export const TONES = Object.freeze({
  white: SD.white,
  silver: SD.silver,
  cyan: SD.ice,
  ice: SD.iceStrong,
  red: SD.errorRed,
  slate: SD.silverDim,
});

/** Every colour in this file, for the palette law. */
export function paletteColours() {
  const out = new Set();
  const add = (v) => {
    if (typeof v === 'string') out.add(v.toLowerCase());
    else if (Array.isArray(v)) v.forEach(add);
    else if (v && typeof v === 'object') Object.values(v).forEach(add);
  };
  [SD, INK, STEEL, TABLE, BUTTON, CHIP, MATRIX, CARD, TONES].forEach(add);
  return [...out];
}

/**
 * Hue (degrees), saturation and lightness of a #rgb or #rrggbb colour.
 * Returns null for anything else.
 */
export function hsl(hex) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const h6 = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h6.slice(i, i + 2), 16) / 255);
  return rgbHsl(r, g, b);
}

export function rgbHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return { h, s, l };
}

/**
 * The hues #SmarterDesign refuses: amber, gold, yellow and green (30 to 170
 * degrees), and purple, violet, lavender, pink and magenta (260 to 345). A
 * colour this grey (saturation under 0.12) or this dark or light reads as
 * navy, steel or white whatever its hue, so it passes.
 */
export function refusedHue(hex) {
  const c = hsl(hex);
  if (!c) return null;
  if (c.s < 0.12 || c.l < 0.06 || c.l > 0.96) return null;
  if (c.h >= 30 && c.h <= 170) return c.h < 75 ? 'yellow, gold or amber' : 'green';
  if (c.h >= 260 && c.h <= 345) return 'purple or pink';
  return null;
}

/**
 * A rendered pixel that is clearly green or yellow (not a dark navy shade, not
 * an anti-aliased steel edge): hue 40 to 170, saturation at least 0.35 and
 * lightness between 0.06 and 0.9 (dark felt green counts). Used by the frame check on rendered frames,
 * outside the card and avatar art.
 */
export function clearlyGreenOrYellow(r, g, b) {
  const { h, s, l } = rgbHsl(r / 255, g / 255, b / 255);
  return h >= 40 && h <= 170 && s >= 0.35 && l >= 0.06 && l <= 0.9;
}
