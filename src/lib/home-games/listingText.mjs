// Pure mirror of smarter_private.hg_listing_text_problem (migration
// 20261217152914_home_game_trust_safety.sql). The database refuses the write
// with LISTING_TEXT_NOT_ALLOWED; this lets an editor warn before saving.
// LISTING_TEXT_RULES and LISTING_TEXT_ALLOWANCES must stay identical, entry for
// entry, to hg_listing_text_rules() and hg_listing_text_allowances();
// __tests__/home-game-listing-text.test.mjs compares the two files and the
// PostgreSQL test runs both screens over the same sentences.
// Every rule is written in the shared subset of JavaScript and PostgreSQL
// regular expressions: (?: ), ?, *, +, [ ], \s, \d and literal text.

export const LISTING_TEXT_RULES = Object.freeze([
  String.raw`rake[sd]?`,
  String.raw`raking`,
  String.raw`rake\s+taken`,
  String.raw`house\s+(?:fee|cut|take|edge|charge)s?`,
  String.raw`seat\s+(?:fee|charge|rental)s?`,
  String.raw`time\s+(?:charge|fee|collection)s?`,
  String.raw`table\s+(?:fee|charge|rental)s?`,
  String.raw`hosting\s+(?:fee|charge)s?`,
  String.raw`host\s+(?:fee|charge)s?`,
  String.raw`cover\s+charges?`,
  String.raw`juice`,
  String.raw`vig`,
  String.raw`vigorish`,
  String.raw`per[\s-]*hand\s+(?:fee|charge)s?`,
  String.raw`(?:\d+(?:\.\d+)?\s*)?%\s*of\s+(?:the\s+)?pots?`,
  String.raw`percent\s+of\s+(?:the\s+)?pots?`,
]);

export const LISTING_TEXT_ALLOWANCES = Object.freeze([
  String.raw`(?:no|zero|never\s+an?y?|without\s+an?y?)\s+(?:rake|house\s+(?:fee|cut)|seat\s+(?:fee|charge)|time\s+charge|table\s+fee|hosting\s+fee)s?`,
  String.raw`rake[\s-]*free`,
]);

const allowances = LISTING_TEXT_ALLOWANCES.map(rule => new RegExp(`(^|[^a-z0-9])(?:${rule})(?=$|[^a-z0-9])`, 'g'));
const rules = LISTING_TEXT_RULES.map(rule => new RegExp(`(?:^|[^a-z0-9])(${rule})(?:$|[^a-z0-9])`));

// Returns null when the text may be saved, otherwise the same reason the
// database returns.
export function listingTextProblem(text) {
  if (typeof text !== 'string' || text.trim() === '') return null;
  let body = ` ${text.toLowerCase()} `;
  for (const allowance of allowances) body = body.replace(allowance, '$1 ');
  for (const rule of rules) {
    const found = body.match(rule);
    if (found) return `Remove "${found[1].trim()}". Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting.`;
  }
  return null;
}

// First problem across the fields a listing writes (name, tagline, description).
export function listingFieldsProblem(fields = {}) {
  for (const key of ['name', 'tagline', 'description']) {
    const problem = listingTextProblem(fields[key]);
    if (problem) return { field: key, problem };
  }
  return null;
}
