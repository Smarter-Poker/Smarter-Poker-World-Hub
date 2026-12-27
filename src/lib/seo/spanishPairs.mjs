/**
 * English pages that have a Spanish version, and the hreflang links both of
 * them print. One list, so neither side can name the other alone.
 */
const SITE = 'https://smarter.poker';

export const SPANISH_PAIRS = Object.freeze([
  { en: '/tools/poker-odds-calculator', es: '/es/calculadora-de-probabilidades-de-poker' },
  { en: '/features/poker-dealer-toke-tracker', es: '/es/registro-de-propinas-para-dealers' },
]);

/** The alternates for either page of a pair, or undefined for any other page. */
export function hreflangPair(path) {
  const pair = SPANISH_PAIRS.find((p) => p.en === path || p.es === path);
  return pair && [
    { hrefLang: 'en', href: `${SITE}${pair.en}` },
    { hrefLang: 'es', href: `${SITE}${pair.es}` },
    { hrefLang: 'x-default', href: `${SITE}${pair.en}` },
  ];
}
