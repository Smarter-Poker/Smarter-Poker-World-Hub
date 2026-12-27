/**
 * Poker rooms, casinos, sportsbooks and sweepstakes casinos are never listed as
 * a task, for real money or for play chips. Both quality gates ask this file.
 *
 * It judges what the partner wrote: title, description, requirements and
 * category. An ordinary card, dice or tile game does not match: "cards",
 * "solitaire", "spades" and "dice" are not here on purpose, and a bare "slots"
 * counts only in a title, because sorting puzzles have slots to fill.
 */
const OWN_NAME = /\bsmarter[\s.]*poker\b/gi;

const GAMBLING_GAME = new RegExp([
  'poker',
  '\\btexas\\s*hold',
  "\\bhold\\s*['\\u2019]?em\\b",
  '\\bcasinos?\\b',
  '\\b(?:black\\s?jack|roulette|baccarat|craps|keno|sic\\s?bo|pai\\s?gow|teen\\s?patti)\\b',
  '\\bslots?\\s+(?:machines?|games?|spins?|reels?|tournaments?)\\b',
  '\\b(?:vegas|jackpot|777|social|video)\\s+slots?\\b',
  '\\bsports?\\s?-?books?\\b',
  '\\bbookmakers?\\b',
  '\\bsports?\\s+(?:betting|bets?|wager\\w*)\\b',
  '\\bbetting\\b',
  '\\bplace\\s+(?:an?\\s+|your\\s+)?(?:first\\s+|real[\\s-]money\\s+)?bets?\\b',
  '\\bprediction\\s+markets?\\b',
  '\\bdaily\\s+fantasy\\b',
  '\\bsweeps(?:takes)?\\s+(?:coins?|slots?|gaming)\\b',
].join('|'), 'i');

/**
 * Names whose own words do not say what they are. Each is a poker room, a
 * casino or a betting product: OG.com is a sports prediction market, WorldWinner
 * stakes cash on blackjack and slots, Modern Spin Quest is a casino app.
 */
const NAMED = /\b(?:wsop|clubwpt|draft\s?kings|fan\s?duel|bet\s?mgm|bet\s?rivers|bet365|caesars|bovada|chumba|pulsz|mcluck|wow\s?vegas|luckyland|stake\.(?:us|com)|fliff|prize\s?picks|underdog\s+fantasy|kalshi|polymarket|og\.com|slotomania|house\s+of\s+fun|double\s?down|huuuge|jackpot\s+(?:party|city|magic)|cash\s+frenzy|world\s?winner|(?:modern\s+)?spin\s?quest)\b/i;

const TITLE_SLOTS = /\bslots\b/i;

const wordsOf = (value) => (Array.isArray(value) ? value.join(' ') : String(value || '')).replace(OWN_NAME, ' ');

export function isCompetitorOffer(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const title = wordsOf(`${offer.title || ''} ${offer.name || ''}`);
  const text = [title, ...[offer.description, offer.requirements, offer.category, offer.categories].map(wordsOf)].join(' ');
  return TITLE_SLOTS.test(title) || GAMBLING_GAME.test(text) || NAMED.test(text);
}
