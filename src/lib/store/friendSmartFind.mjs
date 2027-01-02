/**
 * SMART FIND FOR SEND DIAMONDS (owner, 2027-01-01): "a search bar to manually
 * start typing with smart find, that starts recommending after the first 2
 * letters". The same order as Club Arena's Wallet (src/utils/friendSearch.ts
 * there): the name itself, a name that starts with the text, a name whose words
 * or player number start with it, the text anywhere inside. A one-letter slip
 * is forgiven only when nothing matches as typed, and never for a digit: a
 * player number is exact or it is somebody else.
 */
export const FRIEND_SEARCH_MIN = 2;
const FUZZY_MIN = 4;

/** Lowercase, accents off, split on everything that is not a letter or digit. */
function wordsOf(text) {
  return (
    String(text ?? '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** How many letters or digits were typed; spaces and symbols do not count. */
export function friendSearchLength(text) {
  return Array.from(wordsOf(text).join('')).length;
}

/** True when one insert, delete, swap or wrong letter turns `a` into `b`. */
function withinOneSlip(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  );
}

const NO_MATCH = 5;

/** 0 is the name itself; NO_MATCH is somebody else. */
function rankOf(name, typedWords, typed) {
  const words = wordsOf(name);
  const whole = words.join('');
  if (!whole) return NO_MATCH;
  if (whole === typed) return 0;
  if (whole.startsWith(typed)) return 1;
  if (typedWords.every((t) => words.some((w) => w.startsWith(t)))) return 2;
  if (typedWords.every((t) => whole.includes(t))) return 3;
  const slipped =
    typed.length >= FUZZY_MIN &&
    !/\d/.test(typed) &&
    [whole, ...words].some((w) =>
      [typed.length - 1, typed.length, typed.length + 1].some((n) =>
        withinOneSlip(typed, w.slice(0, n))
      )
    );
  return slipped ? 4 : NO_MATCH;
}

/** Every friend that matches, best first; ties go by name. */
export function findFriends(friends, text) {
  const typedWords = wordsOf(text);
  const typed = typedWords.join('');
  if (friendSearchLength(text) < FRIEND_SEARCH_MIN) return [];
  const label = (f) => f.display_name || f.username || '';
  const ranked = (Array.isArray(friends) ? friends : [])
    .map((friend) => ({
      friend,
      rank: Math.min(
        ...[friend.display_name, friend.username, friend.player_number].map((name) =>
          rankOf(name, typedWords, typed)
        )
      ),
    }))
    .filter(({ rank }) => rank < NO_MATCH)
    .sort((a, b) => a.rank - b.rank || label(a.friend).localeCompare(label(b.friend)));
  const asTyped = ranked.filter(({ rank }) => rank < 4);
  return (asTyped.length > 0 ? asTyped : ranked).map(({ friend }) => friend);
}
