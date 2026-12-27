/**
 * First-party Smarter.poker Player Survey adapter.
 * The Earn Diamonds feed can register this without a UI change.
 * requiredEnv is empty: this offer needs no partner keys.
 */

import { featuredSurveyOffer } from '../../playerSurvey/featured.mjs';
import { SURVEY_PROVIDER } from '../../playerSurvey/constants.mjs';

const adapter = {
  id: SURVEY_PROVIDER,
  name: 'Smarter.poker',
  requiredEnv: [],
  async fetchOffers(ctx) {
    if (ctx?.surveyCompleted) return [];
    const offer = featuredSurveyOffer({ userId: ctx?.userId, completed: false });
    return offer ? [offer] : [];
  },
  buildClickUrl(ctx) {
    return featuredSurveyOffer({ userId: ctx?.userId })?.clickUrl || '';
  },
  verifyPostback() {
    return { verified: false, status: 'first_party_no_postback' };
  },
  async getFallbackTile() {
    return null;
  },
};

export default adapter;
