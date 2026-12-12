/**
 * The playing-card art every Academy video draws: public/cards, the house
 * four-colour deck (spades black, hearts red, diamonds blue, clubs green),
 * the same art the Academy pages and the Club Arena tables show.
 *
 * Both renderers take their cards from here (renderCourse1Clips.mjs for the
 * Course 1 clips, renderCourse2Demos.mjs for the Course 2 demonstrations), so
 * no video draws a card of its own in other colours.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const SUIT_FILE = Object.freeze({ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' });

/** The ink of each suit in the four-colour deck, for reference and checks. */
export const FOUR_COLOUR_SUITS = Object.freeze({ s: 'black', h: 'red', d: 'blue', c: 'green' });

/** The public/ path of a card's art, e.g. 'Td' -> 'cards/diamonds_10.png'. */
export function cardArtFile(code) {
  const rank = String(code).slice(0, -1).toUpperCase();
  const suit = SUIT_FILE[String(code).slice(-1)];
  if (!suit || !/^(?:[2-9]|T|10|J|Q|K|A)$/.test(rank)) throw new Error(`bad card ${code}`);
  const name = rank === 'T' ? '10' : rank.toLowerCase();
  return `cards/${suit}_${name}.png`;
}

/** The bytes of a card's art (the file under public/). */
export function cardArtBytes(code) {
  return readFileSync(join(ROOT, 'public', cardArtFile(code)));
}
