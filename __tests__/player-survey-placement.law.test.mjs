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

test('completed answers are private and not editable in Settings', () => {
  const settings = read('pages/hub/settings.js');
  assert.doesNotMatch(settings, /SurveyAnswersSettings|player-survey\/profile/);
  assert.doesNotMatch(read('src/components/player-survey/PlayerSurveyApp.jsx'), /Survey Answers In Settings/i);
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

test('The resumable survey shows the real choices, sends only what changed, and says when it could not read', async () => {
  const { act, create } = createRequire(import.meta.url)('react-test-renderer');
  const React = createRequire(import.meta.url)('react');
  const { default: Survey } = await loadJsx(join(root, 'src/components/player-survey/PlayerSurveyApp.jsx'), {
    SurveyCelebration: { default: () => null }, BankrollImageHeader: { default: () => null },
    NextEasyTask: { default: () => null }, SynthAudioEngine: { synthAudio: { play() {} } },
    authUtils: { getFreshAccessToken: async () => 't' },
  });
  const multi = QUESTIONS.find((question) => question.type === 'multi');
  const single = QUESTIONS.find((question) => question.type === 'single');
  const [first, second] = multi.options.map((option) => option.id);
  let readable = false;
  let sent = null;
  const before = globalThis.fetch;
  globalThis.fetch = async (_path, init) => {
    assert.ok(!_path.endsWith('/profile'));
    if (init.method === 'POST' && !_path.endsWith('/session')) {
      assert.ok(_path.endsWith('/answer'));
      sent = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ saved: true, answers: sent }) };
    }
    return readable
      ? { ok: true, status: 200, json: async () => ({ started: true, answers: { [multi.id]: [first] }, questions: [multi, single] }) }
      : { ok: false, status: 500, json: async () => ({ error: 'x' }) };
  };
  try {
    let page;
    await act(async () => { page = create(React.createElement(Survey)); });
    const text = () => JSON.stringify(page.toJSON());
    assert.match(text(), /Check Survey Status/);
    assert.doesNotMatch(text(), /Agree And Start/);
    readable = true;
    const press = (label) => act(async () => { await page.root.findAll((node) => node.type === 'button' && node.children.includes(label))[0].props.onClick(); });
    await act(async () => { page.unmount(); page = create(React.createElement(Survey)); });
    assert.match(text(), /Rush Through/);
    await press('Resume Survey');
    await press('Back');
    const group = page.root.findAll((node) => node.type === 'div' && node.props['aria-label'] === multi.prompt)[0];
    const boxes = group.findAllByType('button');
    assert.deepEqual(boxes.map((box) => box.props['aria-pressed']), multi.options.map(o => o.id === first));
    await act(async () => boxes[1].props.onClick());
    await press('Save And Continue');
    assert.deepEqual(sent, { questionId: multi.id, value: [first, second] });
    assert.ok(text().includes(single.prompt));
  } finally {
    globalThis.fetch = before;
  }
});

test('each survey device key has one owner and only the service may claim it', () => {
  const sql = read('supabase/migrations/20261226220640_player_survey_device_claims.sql');
  assert.match(sql, /device_hash text PRIMARY KEY/);
  assert.match(sql, /ALTER TABLE public\.player_survey_devices ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.player_survey_devices FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_player_survey_device\(uuid,text,text,boolean\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /ON CONFLICT \(device_hash\) DO NOTHING;[\s\S]+device_hash IN \(p_signed_hash, p_login_hash\) AND user_id <> p_user_id/);
  assert.match(sql, /EXCEPTION WHEN SQLSTATE 'PS001' THEN\s+RETURN false/);
});

test('a fresh browser still has to claim the server-recorded phone in the same transaction', () => {
  const sql = read('supabase/migrations/20261227014145_player_survey_verified_phone.sql');
  assert.match(sql, /JOIN public\.ca_signup_promo_verified_phones v ON v\.user_id = s\.user_id/);
  assert.match(sql, /p\.phone_verified IS TRUE/);
  assert.match(sql, /phone_key IS NULL OR current_binding IS NULL[\s\S]+original_binding IS DISTINCT FROM current_binding/);
  assert.match(sql, /ARRAY\[p_signed_hash, p_login_hash, phone_key\][\s\S]+ON CONFLICT \(device_hash\) DO NOTHING/);
  assert.match(sql, /device_hash IN \(p_signed_hash, p_login_hash, phone_key\) AND user_id <> p_user_id/);
  assert.match(sql, /EXCEPTION WHEN SQLSTATE 'PS001' THEN\s+RETURN false/);
  assert.match(read('pages/hub/verify-phone.js'), /phone_verified === true && !surveyCheck/);
});
