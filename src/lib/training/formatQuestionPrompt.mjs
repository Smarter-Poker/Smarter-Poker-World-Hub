/**
 * TRAINING QUESTION PROMPT FORMATTER
 * ─────────────────────────────────────────────────────────────────────────────
 * Ensures every Training arena question prompt uses crisp Title Case, spells
 * out abbreviated poker positions ("MP" -> "Middle Position", "CO" -> "Cutoff",
 * etc.), and uses natural poker phrasing ("With 5 BB Effective", "You Have 33").
 */

const ACRONYMS = new Set([
  'BB', 'EV', 'GTO', 'ICM', 'SPR', 'MDF', 'PKO', 'MTT', 'SNG',
  'NLH', 'PLO', 'PLO4', 'PLO5', 'PLO6', 'PLO8', 'RNG', 'VPIP', 'PFR',
]);

// Card / hand notations such as AKs, AKo, QJs, A5s, As, Kd, AsKd, AsKsQhJh, 33, AA, T9s
const HAND_TOKEN_RE = /^(?:[AKQJT2-9]{2}[so]?|(?:(?:10|[AKQJT2-9])[shdc♠♥♦♣])+)$/;

function titleCaseWord(token) {
  if (!token) return token;

  // Handle slash-joined words like Push/Fold, Bet/Fold, Check/Call
  if (token.includes('/')) {
    return token.split('/').map(titleCaseWord).join('/');
  }
  // Handle hyphen-joined words like All-In, 3-Bet, C-Bet, Heads-Up
  if (token.includes('-')) {
    return token.split('-').map(titleCaseWord).join('-');
  }

  const m = token.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'+]+(?:\.[A-Za-z0-9'+]+)*)([^A-Za-z0-9]*)$/);
  if (!m) return token;
  const [, lead, core, trail] = m;

  const upper = core.toUpperCase();
  if (ACRONYMS.has(upper)) {
    return `${lead}${upper}${trail}`;
  }
  // Preserve exact poker hand notations like AKs, A5s, KQo, As, Kd, 33
  if (HAND_TOKEN_RE.test(core)) {
    return `${lead}${core}${trail}`;
  }
  // Preserve numeric stack/size tokens like 5BB -> 5BB, 2.5x -> 2.5X, 33%
  if (/^\d+(?:\.\d+)?[xX]$/.test(core)) {
    return `${lead}${core.toUpperCase()}${trail}`;
  }
  if (/^\d+(?:\.\d+)?bb$/i.test(core)) {
    return `${lead}${core.slice(0, -2)}BB${trail}`;
  }
  if (/^[A-Za-z]/.test(core)) {
    return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
  }
  return token;
}

/**
 * Format any Training question prompt into spelled-out Title Case.
 * Example:
 *   "Action folds to you in MP at 5 BB effective. You hold 33. Push or Fold?"
 *   -> "Action Folds To You In Middle Position With 5 BB Effective. You Have 33. Push Or Fold?"
 */
export function formatTrainingQuestionPrompt(rawPrompt) {
  if (typeof rawPrompt !== 'string') return '';
  let text = rawPrompt.trim();
  if (!text || text === 'Loading question...') return text;

  // 1. Expand abbreviated position names (preserving numeric "5 BB" stack/pot sizes)
  text = text
    .replace(/\bUTG\+2\b/g, 'Under The Gun +2')
    .replace(/\bUTG\+1\b/g, 'Under The Gun +1')
    .replace(/\bUTG\b/g, 'Under The Gun')
    .replace(/\bMP\+2\b/g, 'Middle Position +2')
    .replace(/\bMP\+1\b/g, 'Middle Position +1')
    .replace(/\bMP\b/g, 'Middle Position')
    .replace(/\bLJ\b/g, 'Lojack')
    .replace(/\bHJ\b/g, 'Hijack')
    .replace(/\bCO\b/g, 'Cutoff')
    .replace(/\bBTN\b/g, 'Button')
    .replace(/\bSB\b/g, 'Small Blind')
    .replace(/\b(in|from|vs\.?|versus|to|on|the|facing)\s+BB\b/gi, '$1 Big Blind')
    .replace(/\bBB\s+(opens?|raises?|limps?|calls?|checks?|bets?|3-?bets?|shoves?|jams?|defends?|folds?|leads?|donks?|has|faces?|is|holds?)\b/gi, 'Big Blind $1')
    .replace(/(\])\s+BB\s*[-–—]/g, '$1 Big Blind -')
    .replace(/^BB\b/, 'Big Blind')
    .replace(/\bEP\b/g, 'Early Position')
    .replace(/\bLP\b/g, 'Late Position')
    .replace(/\bOOP\b/g, 'Out Of Position')
    .replace(/\bIP\b/g, 'In Position');

  // 1b. Poker rule: action can NEVER "fold to" UTG (Under The Gun is first to act preflop;
  //     UTG+1 / UTG+2 are NOT first to act, so negative lookahead excludes +1/+2).
  text = text
    .replace(/\b(?:Action\s+)?folds?\s+to\s+you\s+(?:in\s+|from\s+|on\s+(?:the\s+)?)?Under\s+The\s+Gun\b(?!\s*\+)/gi, 'You Are First To Act Under The Gun')
    .replace(/\bIt\s+folds\s+to\s+you\s+(?:in\s+|from\s+|on\s+(?:the\s+)?)?Under\s+The\s+Gun\b(?!\s*\+)/gi, 'You Are First To Act Under The Gun')
    .replace(/\bUnder\s+The\s+Gun\b(?!\s*\+)(\s*[-–—]\s*)(?:Action\s+)?folds?\s+to\s+you\b/gi, 'Under The Gun$1You Are First To Act')
    .replace(/\bAction\s+folds?\s+to\s+Under\s+The\s+Gun\b(?!\s*\+)\s*,?\s*who\b/gi, 'Under The Gun Is First To Act And')
    .replace(/\bUnder\s+The\s+Gun\b(?!\s*\+)((?:\s*[•·]\s*[^•·]+)*?\s*[•·]\s*)(?:Action\s+)?folds?\s+to\s+you\b/gi, 'Under The Gun$1You Are First To Act');

  // 2. Natural phrasing requested by Dan ("With 5 BB Effective", "You Have 33")
  text = text
    .replace(/\bat\s+(\d+(?:\.\d+)?)\s*BB(?:\s+effective)?\b/gi, (match, num, offset, full) => {
      const before = full.slice(Math.max(0, offset - 24), offset);
      const hasEffective = /effective$/i.test(match);
      const suffix = hasEffective ? ' Effective' : '';
      if (/\bwith\s+\S+\s*$/i.test(before)) {
        return `(${num} BB${suffix})`;
      }
      return `With ${num} BB${suffix}`;
    })
    .replace(/\bYou\s+hold\b/gi, 'You Have')
    .replace(/\bHero\s+holds\b/gi, 'You Have');

  // 3. Title Case every word cleanly while keeping acronyms and card combos intact
  text = text
    .split(/\s+/)
    .map(titleCaseWord)
    .join(' ');

  return text;
}
