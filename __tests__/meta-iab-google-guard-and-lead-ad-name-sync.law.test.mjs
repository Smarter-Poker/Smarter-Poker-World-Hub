import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('LAW: Meta/WebView IAB visitors never see a dead-end clickable Google button on signup, login, or quick-signup sheet', () => {
  const signup = readRepo('pages/auth/signup.js');
  // Every Google provider button on /auth/signup is strictly gated behind !iabInfo?.googleBlocked
  const signupGoogleButtons = signup.match(/className="bridge-provider bridge-google"/g) || [];
  assert.equal(signupGoogleButtons.length, 2, 'signup.js has two provider-order branches for Google');
  const signupGatedGoogle = signup.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?bridge-google/g) || [];
  assert.equal(
    signupGatedGoogle.length,
    2,
    'both Google button branches on signup.js MUST be hidden when iabInfo.googleBlocked is true',
  );
  // IAB visitors get a direct Email/Phone CTA that focuses Route B Phone or Email/Password right in-page
  assert.match(signup, /data-testid="signup-iab-email-phone-cta"/);
  assert.match(signup, /handleFocusEmailOrPhoneSignup/);
  assert.match(signup, /signup-route-b-phone/);
  // Defense-in-depth: even programmatic Google calls inside IAB focus the Email/Phone form
  assert.match(signup, /oauth_blocked_iab[\s\S]*?handleFocusEmailOrPhoneSignup\(\{ skipBeacon: true \}\)/);

  const login = readRepo('pages/auth/login.js');
  const loginGoogleButtons = login.match(/className="bridge-provider bridge-google"/g) || [];
  assert.equal(loginGoogleButtons.length, 2);
  const loginGatedGoogle = login.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?bridge-google/g) || [];
  assert.equal(
    loginGatedGoogle.length,
    2,
    'both Google button branches on login.js MUST be hidden when iabInfo.googleBlocked is true',
  );
  assert.match(login, /data-testid="login-iab-google-hidden"/);

  const sheet = readRepo('src/components/seo/SmarterQuickSignupSheet.jsx');
  const sheetGoogleButtons = sheet.match(/data-testid="quick-signup-google-btn"/g) || [];
  assert.equal(sheetGoogleButtons.length, 2);
  const sheetGatedGoogle = sheet.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?quick-signup-google-btn/g) || [];
  assert.equal(
    sheetGatedGoogle.length,
    2,
    'both Google button branches on SmarterQuickSignupSheet MUST be hidden when iabInfo.googleBlocked is true',
  );
  assert.match(sheet, /data-testid="quick-signup-iab-google-hidden"/);
});

test('LAW: Meta lead ad_name tagging cannot drop to NULL across webhook, prefill-link, hourly sync RPC, and installed migrations', () => {
  // 1. meta-leads webhook fetches Graph whenever !fieldData || !adName, falls back to club_invite_ad_offer_map.label,
  //    and backfills ad_id / form_id / ad_name / offer_type on existing rows.
  const webhook = readRepo('pages/api/webhooks/meta-leads.js');
  assert.match(webhook, /if \(\(!fieldData \|\| !adName\) && graphToken\)/);
  assert.match(webhook, /\.select\('offer_type, label'\)/);
  assert.match(webhook, /if \(!adName && typeof mapped\[0\]\.label === 'string'/);
  assert.match(webhook, /if \(evt\.adId && !existing\.ad_id\) backfillPatch\.ad_id = evt\.adId/);
  assert.match(webhook, /if \(evt\.formId && !existing\.form_id\) backfillPatch\.form_id = evt\.formId/);

  // 2. lead-prefill-link falls back to club_invite_ad_offer_map.label when adName is omitted
  const prefill = readRepo('pages/api/internal/lead-prefill-link.js');
  assert.match(prefill, /\.select\('offer_type, label'\)/);
  assert.match(prefill, /if \(!adName && typeof mapped\[0\]\.label === 'string'/);

  // 3. Hourly cron calls fn_sync_meta_lead_intake_ad_names() so out-of-order lead_contacts / intake rows self-heal
  const cron = readRepo('pages/api/cron/signup-welcome-back.js');
  assert.match(cron, /sb\.rpc\('fn_sync_meta_lead_intake_ad_names'\)/);

  // 4. Both installed SQL migrations exist, enforce SECURITY DEFINER + service_role ACL, and match installed-after-baseline.json
  const hist = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const byPath = new Map((hist.files || []).map((f) => [f.path, f]));
  const expected = [
    'supabase/migrations/20261221160901_meta_lead_ad_name_sync_rpcs.sql',
    'supabase/migrations/20261221160937_meta_lead_intake_ad_name_backfill_and_sync_rpc.sql',
  ];
  for (const rel of expected) {
    const sql = readRepo(rel);
    assert.doesNotMatch(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION/i, `${rel} must use plain CREATE FUNCTION`);
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /REVOKE ALL ON FUNCTION/);
    const rec = byPath.get(rel);
    assert.ok(rec, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    assert.equal(rec.sha256, actualSha, `${rel} sha256 must match installed-after-baseline.json`);
  }
  const syncSql = readRepo(expected[1]);
  assert.match(syncSql, /CREATE FUNCTION public\.fn_sync_meta_lead_intake_ad_names\(\)/);
  assert.match(syncSql, /FROM smarter_private\.lead_contacts lc/);
  assert.match(syncSql, /FROM public\.club_invite_ad_offer_map aom/);
  assert.match(syncSql, /GRANT EXECUTE ON FUNCTION public\.fn_sync_meta_lead_intake_ad_names\(\) TO service_role/);
});
