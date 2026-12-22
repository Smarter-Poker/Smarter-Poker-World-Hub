// What a player says they were looking for, kept only as a few plain words.
// Anything that could point at a person is taken out before it is stored.
export const LOOKING_FOR_MAX = 120;

export function cleanLookingFor(value) {
  if (typeof value !== 'string' || value.length > 2000) return '';
  const words = value
    .normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}<>]/gu, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ')
    // Phone, card and account numbers, spaced or not. '1/2' and '200' stay.
    .replace(/\+?\d(?:[\s().-]?\d){5,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return words.length < 2 ? '' : words.slice(0, LOOKING_FOR_MAX).trim();
}
