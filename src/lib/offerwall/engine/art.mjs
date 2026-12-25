/**
 * Hero art assignment for stocked Micro Task offers.
 * Mapping matches the Tournament offer cards thread: category pools plus a
 * deterministic hash pick. The featured Smarter.Poker Survey uses
 * diamond-tiered-podium. Image files are owned by that UI thread.
 */

import { SURVEY_FEATURED_ID, SURVEY_PROVIDER } from '../../playerSurvey/constants.mjs';

export const MICRO_TASK_ART_BASE = '/images/micro-tasks';
export const FEATURED_SURVEY_SLUG = 'diamond-tiered-podium';
export const FEATURED_SURVEY_ID = `${SURVEY_PROVIDER}:${SURVEY_FEATURED_ID}`;
export const LEGACY_FEATURED_SURVEY_ID = 'smarter:player_profile_survey';

export const MICRO_TASK_ART = Object.freeze({
  survey: Object.freeze(['survey-clipboard-checkmarks']),
  'app-install': Object.freeze(['download-arrow-cube-chips', 'phone-diamond-chip-burst']),
  video: Object.freeze([
    'play-button-spotlight-chips',
    'monitor-diamond-burst-skyline',
    'glass-play-button-screen',
  ]),
  game: Object.freeze([
    'game-controller-phone-chip-burst',
    'card-backs-lightning-table',
    'prize-wheel-flying-chips',
  ]),
  signup: Object.freeze(['rising-glass-bars-blank-card']),
  quiz: Object.freeze(['question-mark-statue-chips', 'hologram-cube-king-piece']),
  daily: Object.freeze([
    'ace-of-spades-checkmark-crystal',
    'rising-chip-stacks-diamond',
    'blue-flame-chalice-chips',
    'calendar-checkmark-chips',
  ]),
  refer: Object.freeze([
    'network-globe-rings-chips',
    'megaphone-network-skyline',
    'connected-medallions-lightning',
  ]),
  'phone-verify': Object.freeze(['security-shield-padlock-chips', 'shield-checkmark-chips']),
  featured: Object.freeze([
    'diamond-crown-chip-mountain-skyline',
    'diamond-pedestal-skyline',
    'championship-bracelet-chips',
    'star-energy-ring-skyline',
    'briefcase-three-stars-diamonds',
  ]),
  shopping: Object.freeze(['shopping-bag-diamonds-chips']),
  generic: Object.freeze([
    'diamond-heart-pulse-chips',
    'steering-wheel-shield-night-city',
    'diamond-arches-chip-spill',
    'floating-diamond-chips-skyline',
    'holographic-growth-chart-chips',
    'compass-location-pin',
    'treasure-chest-open-glow',
    'vault-door-chip-spill',
  ]),
});

const CATEGORY_TO_ART = Object.freeze({
  surveys: 'survey',
  survey: 'survey',
  'app-installs': 'app-install',
  'app-install': 'app-install',
  videos: 'video',
  video: 'video',
  games: 'game',
  game: 'game',
  signups: 'signup',
  signup: 'signup',
  quizzes: 'quiz',
  quiz: 'quiz',
  shopping: 'shopping',
  daily: 'daily',
  refer: 'refer',
  'phone-verify': 'phone-verify',
  featured: 'featured',
  other: 'generic',
});

function offerText(offer) {
  return `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''} ${offer?.provider || ''}`.toLowerCase();
}

export function hashPick(seed, list) {
  const rows = Array.isArray(list) ? list : [];
  if (!rows.length) return '';
  let hash = 2166136261;
  const text = String(seed || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return rows[(hash >>> 0) % rows.length];
}

export function isFeaturedSmarterSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    provider === SURVEY_PROVIDER
    || provider === 'smarter'
    || provider === 'player-survey'
    || provider === 'smarter-survey'
  ) {
    return true;
  }
  return /smarter\.?poker\s+(player\s+)?survey/i.test(String(offer.title || ''));
}

export function artCategoryForOffer(offer) {
  if (isFeaturedSmarterSurvey(offer)) return 'featured-survey';
  const text = offerText(offer);
  if (/\b(phone|sms|mobile)\b.*\b(verif|confirm)/i.test(text) || /\bverify (your )?phone\b/i.test(text)) {
    return 'phone-verify';
  }
  if (/\b(refer|invite|referral)\b/i.test(text)) return 'refer';
  if (/\b(daily|streak|check[- ]?in)\b/i.test(text)) return 'daily';
  if (offer?.featured === true) return 'featured';
  const mapped = CATEGORY_TO_ART[String(offer?.category || '').trim().toLowerCase()];
  return mapped || 'generic';
}

export function microTaskArtSlug(offer) {
  const category = artCategoryForOffer(offer);
  if (category === 'featured-survey') return FEATURED_SURVEY_SLUG;
  const pool = MICRO_TASK_ART[category] || MICRO_TASK_ART.generic;
  return hashPick(offer?.id || offer?.title || category, pool);
}

export function microTaskArtSrc(offer, width = 1200) {
  const slug = microTaskArtSlug(offer);
  const suffix = Number(width) <= 600 ? '@600' : '';
  return `${MICRO_TASK_ART_BASE}/${slug}${suffix}.webp`;
}

export function assignOfferCategory(offer) {
  if (isFeaturedSmarterSurvey(offer)) return 'surveys';
  const current = String(offer?.category || '').trim().toLowerCase();
  if (CATEGORY_TO_ART[current] && current !== 'other') {
    if (current === 'survey') return 'surveys';
    if (current === 'app-install') return 'app-installs';
    if (current === 'video') return 'videos';
    if (current === 'game') return 'games';
    if (current === 'signup') return 'signups';
    if (current === 'quiz') return 'quizzes';
    return current;
  }
  const text = offerText(offer);
  if (/\bsurvey|questionnaire|poll\b/i.test(text)) return 'surveys';
  if (/\bquiz|trivia\b/i.test(text)) return 'quizzes';
  if (/\bvideo|watch|ptc|paid.?to.?click\b/i.test(text)) return 'videos';
  if (/\bshop|cashback|purchase|buy|order\b/i.test(text)) return 'shopping';
  if (/\bsign.?up|signup|trial|register\b/i.test(text)) return 'signups';
  if (/\bgame|cpe|level|puzzle\b/i.test(text)) return 'games';
  if (/\binstall|cpi|\bapp\b/i.test(text)) return 'app-installs';
  return 'other';
}
