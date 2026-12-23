/**
 * Map provider categories and offer text onto the Earn Diamonds chips.
 * Every offer lands in exactly one category. Nothing is blocked.
 */

export const FEED_CATEGORIES = [
  { id: 'surveys', label: 'Surveys' },
  { id: 'games', label: 'Games' },
  { id: 'app-installs', label: 'App Installs' },
  { id: 'videos', label: 'Videos' },
  { id: 'signups', label: 'Sign-Ups/Trials' },
  { id: 'shopping', label: 'Shopping/Cashback' },
  { id: 'quizzes', label: 'Quizzes' },
  { id: 'other', label: 'Other' },
];

const RULES = [
  ['surveys', /\bsurvey|questionnaire|poll\b/i],
  ['quizzes', /\bquiz|trivia\b/i],
  ['videos', /\bvideo|watch|ptc|paid.?to.?click\b/i],
  ['shopping', /\bshop|cashback|purchase|buy|order|checkout|coupon\b/i],
  ['signups', /\bsign.?up|signup|trial|register|registration|subscribe|lead|email.?submit|pin.?submit|cpi\b/i],
  ['games', /\bgame|cpe|level|casino|puzzle\b/i],
  ['app-installs', /\binstall|cpi|app\b/i],
];

const MINUTES = {
  surveys: 8,
  games: 20,
  'app-installs': 3,
  videos: 2,
  signups: 4,
  shopping: 10,
  quizzes: 4,
  other: 6,
};

export function mapOfferCategory(raw) {
  const text = Array.isArray(raw) ? raw.join(' ') : String(raw || '');
  for (const [id, pattern] of RULES) {
    if (pattern.test(text)) return id;
  }
  return 'other';
}

export function estimateMinutes(category, explicit) {
  const minutes = Number(explicit);
  if (Number.isFinite(minutes) && minutes > 0) return Math.max(1, Math.round(minutes));
  return MINUTES[category] || MINUTES.other;
}

export function categoryLabel(id) {
  return FEED_CATEGORIES.find((item) => item.id === id)?.label || 'Other';
}
