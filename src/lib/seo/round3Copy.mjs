/**
 * Round 3 public copy rules for new organic pages.
 * Title Case headings, no hyphenated compounds in visible copy, no em dash,
 * and none of the banned phrases. URLs and stakes such as $2/$5 are allowed.
 */

export const SIGNUP_DIAMONDS_SENTENCE =
  'Every Player Gets 500+ Free Diamonds When They Sign Up.';

export const NO_BUY_IN_SENTENCE = 'No Buy-In Necessary.';

export const CLUB_COMMANDER_PRICE_SENTENCE =
  'Club Commander For Rooms Starts At $1 For The First Month, Then A Monthly Plan.';

export const ROUND3_BANNED_PHRASES = Object.freeze([
  '18+',
  'play chips',
  'no real money',
  'no real-money',
]);

export function visibleCopyIssues(text) {
  const value = String(text || '');
  const issues = [];
  if (/\u2014/.test(value)) issues.push('em dash');
  for (const phrase of ROUND3_BANNED_PHRASES) {
    if (value.toLowerCase().includes(phrase.toLowerCase())) issues.push(phrase);
  }
  if (/\b\d+\s*BB\b/i.test(value) || /\bBB amounts?\b/i.test(value)) issues.push('BB amounts');
  return issues;
}

export function assertRound3Copy(text, label = 'copy') {
  const issues = visibleCopyIssues(text);
  if (issues.length) {
    throw new Error(`${label} breaks round 3 copy rules: ${issues.join(', ')}`);
  }
  return text;
}
