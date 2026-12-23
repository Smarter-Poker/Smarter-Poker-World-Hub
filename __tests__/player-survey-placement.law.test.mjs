import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('Earn Diamonds panel shows the featured survey card', () => {
  const panel = read('src/components/diamond-store/OfferwallEarnPanel.jsx');
  assert.match(panel, /FeaturedSurveyCard/);
});

test('privacy policy says survey answers are saved and never sold', () => {
  const terms = read('pages/terms.js');
  assert.match(terms, /Player Survey/);
  assert.match(terms, /We never sell this data/);
});

test('settings can view survey answers', () => {
  const settings = read('pages/hub/settings.js');
  assert.match(settings, /SurveyAnswersSettings/);
});

test('survey reward is server only and catalogued at 1000', () => {
  const catalog = read('src/config/diamondRewards.js');
  assert.match(catalog, /player_profile_survey: \{[\s\S]*?diamonds: 1000,[\s\S]*?countsTowardDailyCap: false/);
});

test('survey award stays outside the offerwall daily cap', () => {
  const complete = read('pages/api/player-survey/complete.js');
  const server = read('src/lib/playerSurvey/server.mjs');
  assert.match(server, /award_diamonds_v2|awardSurveyDiamonds|safeAward/);
  assert.doesNotMatch(complete, /fn_offerwall_settle|OFFERWALL_DAILY_DIAMOND_CAP/);
  assert.doesNotMatch(server, /fn_offerwall_settle|OFFERWALL_DAILY_DIAMOND_CAP/);
});
