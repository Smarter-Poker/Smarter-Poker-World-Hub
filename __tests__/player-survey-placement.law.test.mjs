import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadJsx } from './helpers/render-jsx.mjs';
import { QUESTIONS } from '../src/lib/playerSurvey/questions.mjs';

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

test('Settings shows the real choices, sends only what changed, and says when it could not read', async () => {
  const { act, create } = createRequire(import.meta.url)('react-test-renderer');
  const React = createRequire(import.meta.url)('react');
  const { default: Settings } = await loadJsx(join(root, 'src/components/player-survey/SurveyAnswersSettings.jsx'), {
    authUtils: { getFreshAccessToken: async () => 't' },
  });
  const multi = QUESTIONS.find((question) => question.type === 'multi');
  const single = QUESTIONS.find((question) => question.type === 'single');
  const [first, second] = multi.options.map((option) => option.id);
  let readable = false;
  let sent = null;
  const before = globalThis.fetch;
  globalThis.fetch = async (_path, init) => {
    if (init.method === 'PATCH') {
      sent = JSON.parse(init.body).answers;
      return { ok: true, status: 200, json: async () => ({ saved: true, answers: sent }) };
    }
    return readable
      ? { ok: true, status: 200, json: async () => ({ answers: { [multi.id]: [first], [single.id]: single.options[0].id }, questions: QUESTIONS }) }
      : { ok: false, status: 500, json: async () => ({ error: 'x' }) };
  };
  try {
    let page;
    await act(async () => { page = create(React.createElement(Settings)); });
    const text = () => JSON.stringify(page.toJSON());
    assert.match(text(), /Your Survey Answers Could Not Be Loaded/);
    assert.doesNotMatch(text(), /No Player Survey Answers Yet/);
    readable = true;
    const press = (label) => act(async () => { await page.root.findAll((node) => node.type === 'button' && node.children.includes(label))[0].props.onClick(); });
    await press('Try Again');
    const group = page.root.findAll((node) => node.type === 'div' && node.props['aria-label'] === multi.prompt)[0];
    const boxes = group.findAllByType('input');
    assert.deepEqual(boxes.map((box) => box.props.type), multi.options.map(() => 'checkbox'));
    await act(async () => boxes[1].props.onChange({ target: { checked: true } }));
    await press('Save Answers');
    assert.deepEqual(sent, { [multi.id]: [first, second] });
    assert.match(text(), /Answers Saved/);
  } finally {
    globalThis.fetch = before;
  }
});
