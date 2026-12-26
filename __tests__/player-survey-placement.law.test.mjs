import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('Earn Diamonds panel shows the featured survey card', () => {
  const panel = read('src/components/diamond-store/OfferwallEarnPanel.jsx');
  const feed = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  const store = read('pages/hub/diamond-store.js');
  assert.match(panel, /FeaturedSurveyCard/);
  assert.match(feed, /FeaturedSurveyCard/);
  assert.match(read('src/lib/offerwall/openTask.mjs'), /PLAYER_SURVEY_PATH = '\/hub\/player-survey'/);
  assert.match(store, /<UnifiedEarnFeed \/>/);
});

test('privacy policy says survey answers are saved and never sold', () => {
  const terms = read('pages/terms.js');
  assert.match(terms, /Player Survey/);
  assert.match(terms, /We Never Sell This Data/);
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

test('survey relations revoke service_role ALL and grant only used operations', () => {
  const sql = read('supabase/migrations/20261223020414_player_survey_explicit_access.sql');
  for (const relation of [
    'player_profile_survey',
    'player_profile_survey_attempts',
    'player_survey_referral_chip_awards',
  ]) {
    assert.match(sql, new RegExp(`REVOKE ALL ON public\\.${relation} FROM PUBLIC, anon, authenticated, service_role`));
  }
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON public\.player_profile_survey TO service_role/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON public\.player_profile_survey_attempts TO service_role/);
  assert.match(sql, /GRANT SELECT, INSERT ON public\.player_survey_referral_chip_awards TO service_role/);
  assert.doesNotMatch(sql, /GRANT ALL ON public\.player_/);
});
