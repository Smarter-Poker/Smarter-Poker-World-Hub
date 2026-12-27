/**
 * LAW: native Micro Tasks stay store-safe, survey matching stays opt-in,
 * Diamonds terms are accepted before a partner offer, and export/deletion
 * cover survey and Earn Diamonds rows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allowedInStoreSafeMode,
  filterStoreSafeOffers,
  isNativeAppRequest,
} from '../src/lib/offerwall/nativeAppMode.mjs';
import {
  applyCpxMatchParams,
  bitlabsImportBody,
  partnerMatchProfile,
} from '../src/lib/offerwall/surveyPartnerMatch.mjs';
import { publicEarnConsent, DIAMONDS_TERMS_VERSION } from '../src/lib/offerwall/earnConsent.mjs';
import { DIAMONDS_TERMS_SECTIONS } from '../src/lib/offerwall/diamondsTerms.mjs';
import { EARN_PRIVACY_TABLES } from '../src/lib/account/earnPrivacyRows.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('native signals turn store-safe mode on, and a query cannot turn it off', () => {
  assert.equal(isNativeAppRequest({ headers: { origin: 'capacitor://localhost' } }), true);
  assert.equal(isNativeAppRequest({ headers: { origin: 'https://localhost' } }), true);
  assert.equal(isNativeAppRequest({ headers: { 'user-agent': 'Mozilla/5.0 Capacitor' } }), true);
  assert.equal(isNativeAppRequest({ headers: { 'x-smarter-native-app': '1' } }), true);
  assert.equal(isNativeAppRequest({
    headers: { origin: 'https://smarter.poker', 'user-agent': 'Mozilla/5.0' },
    query: { storeSafe: '0', web: '1', native: '0' },
  }), false);
  assert.equal(isNativeAppRequest({
    headers: { origin: 'capacitor://localhost' },
    query: { storeSafe: '0', web: '1' },
  }), true);
});

test('store-safe mode keeps surveys and first-party tasks and hides install offers', () => {
  const survey = { provider: 'cpx', category: 'surveys', title: 'Survey' };
  const firstParty = { provider: 'smarterpoker', category: 'surveys', title: 'Player Survey' };
  const game = { provider: 'admantum', category: 'games', title: 'Install Game' };
  const install = { provider: 'offerwallgg', category: 'app-installs', title: 'Install App' };
  assert.equal(allowedInStoreSafeMode(survey), true);
  assert.equal(allowedInStoreSafeMode(firstParty), true);
  assert.equal(allowedInStoreSafeMode(game), false);
  assert.equal(allowedInStoreSafeMode(install), false);
  assert.deepEqual(
    filterStoreSafeOffers([survey, firstParty, game, install], true).map((row) => row.title),
    ['Survey', 'Player Survey'],
  );
  assert.equal(filterStoreSafeOffers([game], false).length, 1);
});

test('survey matching sends nothing without opt-in, and never invents a birthday', () => {
  const row = {
    answers: { gender: 'woman', country: 'US', postal_code: '10001', birth_year: '1992_2001' },
  };
  assert.equal(partnerMatchProfile(row, { optedIn: false, country: 'US' }), null);
  const profile = partnerMatchProfile(row, { optedIn: true, country: 'US' });
  assert.equal(profile.genderCpx, 'f');
  assert.equal(profile.zip, '10001');
  const params = new URLSearchParams();
  applyCpxMatchParams(params, profile);
  assert.equal(params.get('gender'), 'f');
  assert.equal(params.get('zip_code'), '10001');
  assert.equal(params.get('birthday_year'), null);
  assert.equal(bitlabsImportBody('user-1', profile).users[0].gender, 'FEMALE');
  assert.equal(partnerMatchProfile({ answers: { gender: 'nonbinary', country: 'US' } }, { optedIn: true }).genderCpx, '');
});

test('Diamonds terms cover holds, reversals, no cash value, and fraud', () => {
  const text = DIAMONDS_TERMS_SECTIONS.map((section) => `${section.heading} ${section.body}`).join(' ');
  assert.match(text, /No Cash Value/);
  assert.match(text, /Held For 7 Days/);
  assert.match(text, /Reverses/);
  assert.match(text, /Fraud/);
  assert.equal(publicEarnConsent({
    diamonds_terms_accepted_at: '2026-12-27T00:00:00Z',
    diamonds_terms_version: DIAMONDS_TERMS_VERSION,
    survey_match_opt_in: false,
  }).diamondsTermsAccepted, true);
});

test('feed, launch, start, privacy, export, and deletion stay wired', () => {
  assert.match(read('pages/api/offerwall/feed.js'), /isNativeAppRequest/);
  assert.match(read('pages/api/offerwall/feed.js'), /surveyMatchOptIn/);
  assert.match(read('pages/api/offerwall/launch.js'), /refuseOfferLaunch/);
  assert.match(read('pages/api/offerwall/start.js'), /refuseOfferLaunch/);
  assert.match(read('pages/api/offerwall/activity.js'), /refuseOfferLaunch/);
  assert.match(read('pages/api/offerwall/launch.js'), /evaluateMicroTaskFraud/);
  assert.match(read('pages/api/offerwall/start.js'), /evaluateMicroTaskFraud/);
  assert.match(read('pages/api/offerwall/activity.js'), /evaluateMicroTaskFraud/);
  assert.match(read('src/lib/offerwall/adapters/cpx.mjs'), /applyCpxMatchParams/);
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /filterStoreSafeOffers/);
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /storeSafe \? 'store' : 'web'/);
  assert.match(read('pages/terms.js'), /Survey Matching/);
  assert.match(read('pages/terms.js'), /We Never Sell This Data/);
  assert.match(read('pages/terms.js'), /Account ID/);
  assert.match(read('pages/terms.js'), /href="\/diamonds-terms"/);
  assert.doesNotMatch(read('pages/terms.js'), /Account Id/);
  assert.doesNotMatch(read('pages/terms.js'), /iSay/);
  assert.doesNotMatch(read('pages/terms.js'), /Are At \/diamonds-terms/);
  assert.match(read('pages/diamonds-terms.js'), /DIAMONDS_TERMS_SECTIONS/);
  assert.match(read('pages/api/account/export-data.js'), /buildPlayerDataExport/);
  assert.match(read('pages/hub/settings.js'), /\/api\/account\/export-data/);
  assert.match(read('pages/api/auth/delete-account.js'), /eraseEarnPrivacyRows/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /Accept Diamonds Terms/);
  assert.match(read('src/components/player-survey/PlayerSurveyApp.jsx'), /1,000|SURVEY_REWARD_DIAMONDS/);
  assert.match(read('src/lib/playerSurvey/constants.mjs'), /SURVEY_REWARD_DIAMONDS = 1000/);
  assert.deepEqual([...EARN_PRIVACY_TABLES], [
    'player_profile_survey_attempts',
    'player_profile_survey',
    'offerwall_player_profile',
    'earn_diamonds_consent',
    'micro_task_device_test_evidence',
    'micro_task_comeback_nudges',
    'micro_task_chip_conversions',
  ]);
  const policy = read('docs/offerwall-in-app-policy.md');
  assert.match(policy, /3\.2\.2\(x\)/);
  assert.match(policy, /9898684/);
  const migration = read('supabase/migrations/20261227104606_earn_diamonds_consent.sql');
  assert.match(migration, /REVOKE ALL ON public\.earn_diamonds_consent FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(migration, /GRANT SELECT ON public\.earn_diamonds_consent TO authenticated/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.earn_diamonds_consent TO service_role/);
  assert.doesNotMatch(migration, /GRANT ALL ON public\.earn_diamonds_consent/);
});
