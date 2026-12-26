import {
  SURVEY_MINUTES,
  SURVEY_FEATURED_ID,
  SURVEY_PATH,
  SURVEY_PROVIDER,
  SURVEY_REWARD_DIAMONDS,
} from './constants.mjs';

export function featuredSurveyOffer({ userId, completed = false } = {}) {
  if (completed) return null;
  const uid = String(userId || '').trim();
  const clickUrl = uid ? `${SURVEY_PATH}?uid=${encodeURIComponent(uid)}` : SURVEY_PATH;
  return {
    id: SURVEY_FEATURED_ID,
    provider: SURVEY_PROVIDER,
    title: 'Smarter.Poker Player Survey',
    description: `About ${SURVEY_MINUTES} Minutes. Saved Privately To Your Account. Rushed Or Careless Answers Earn No Diamonds. We Never Sell This Data.`,
    image: '',
    category: 'surveys',
    payoutDiamonds: SURVEY_REWARD_DIAMONDS,
    estimatedMinutes: SURVEY_MINUTES,
    devices: ['ios', 'android', 'desktop', 'web'],
    repeatable: false,
    clickUrl,
    kind: 'offer',
    featured: true,
  };
}
