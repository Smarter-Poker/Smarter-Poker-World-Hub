/**
 * Smart 1-tap Poker Alias Suggestions for Step 2 signup.
 *
 * Pure ES module (safe in both browser and Node tests). Generates 3 distinct,
 * clean, 4-18 char alphanumeric aliases derived from the player's first/last
 * name so mobile OAuth users never stall on "Alias Taken".
 */

const SUFFIX_WORDS = ['Ace', 'Flush', 'River', 'Kings', 'Chips', 'Bluff', 'AllIn'];
const RESERVED_LOWER = new Set([
  'admin', 'administrator', 'support', 'moderator', 'staff', 'system', 'smarterpoker', 'official',
]);

function cleanAlpha(raw) {
  return String(raw || '').replace(/[^A-Za-z]/g, '');
}

export function buildPokerAliasSuggestions({ firstName = '', lastName = '', takenAlias = '', count = 3 } = {}) {
  const first = cleanAlpha(firstName).slice(0, 10);
  const lastInitial = cleanAlpha(lastName).slice(0, 1).toUpperCase();
  const baseFirst = first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : 'Poker';
  const takenLower = String(takenAlias || '').trim().toLowerCase();

  // Deterministic seed from name so SSR/hydration or repeat renders stay stable
  let seed = 0;
  for (let i = 0; i < baseFirst.length; i += 1) seed = (seed * 31 + baseFirst.charCodeAt(i)) % 997;
  const num2 = String(17 + (seed % 82));
  const numAlt = String(21 + ((seed * 7) % 78));
  const wordA = SUFFIX_WORDS[seed % SUFFIX_WORDS.length];
  const wordB = SUFFIX_WORDS[(seed + 3) % SUFFIX_WORDS.length];

  const candidates = [
    `${baseFirst}${lastInitial}${num2}`,
    `${baseFirst}${wordA}`,
    `${baseFirst}${lastInitial || ''}${wordB}`,
    `${baseFirst}${numAlt}`,
    `Big${baseFirst}${num2}`,
    `${baseFirst}Poker${num2}`,
  ];

  const results = [];
  const seen = new Set();
  for (const raw of candidates) {
    const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '').slice(0, 18);
    if (cleaned.length < 4) continue;
    const low = cleaned.toLowerCase();
    if (low === takenLower || RESERVED_LOWER.has(low) || seen.has(low)) continue;
    seen.add(low);
    results.push(cleaned);
    if (results.length >= count) break;
  }
  return results;
}
