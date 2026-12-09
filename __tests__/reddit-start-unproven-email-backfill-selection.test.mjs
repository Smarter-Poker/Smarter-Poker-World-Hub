/**
 * Pins the selection rule of the one-off backfill in
 * scripts/security/reddit-start-unproven-email-backfill.mjs (nothing here or
 * there touches a database).
 * Run: node --test __tests__/reddit-start-unproven-email-backfill-selection.test.mjs
 *
 * WHY (W3H audit "Left", 2026-12-08). /api/reddit/start-signup confirms the
 * address without mailing it. Since #3794 it stamps
 * app_metadata.email_ownership = 'unproven'; accounts it created before that
 * carry no stamp and pass every mailbox-proven gate. The backfill must select
 * exactly those accounts: the ones emailSignupMetadata (the route's own
 * metadata builder) produced, confirmed, not yet stamped, not mailbox-proven.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { emailSignupMetadata } from '../src/lib/redditStart/account.mjs';
import {
  isPreMarkerRedditStartAccount as select,
  SELECTION_SQL,
  dryRunSql,
  applySql,
} from '../scripts/security/reddit-start-unproven-email-backfill.mjs';

const NOW = '2026-12-01T10:00:00.000Z';
const redditMeta = () => emailSignupMetadata({ alias: 'river_rat', email: 'p@example.invalid', nowIso: NOW });
const preMarkerRedditAccount = (overrides = {}) => ({
  id: 'u1',
  email_confirmed_at: NOW,
  deleted_at: null,
  user_metadata: redditMeta(),
  app_metadata: { provider: 'email', providers: ['email'] },
  ...overrides,
});
// The shape pages/auth/signup.js sends to supabase.auth.signUp.
const normalSignupMeta = {
  full_name: 'A B', poker_alias: 'normal_player', signup_exact_alias: true, city: 'Austin',
  birth_year: 1990, birth_month: 1, age_18_confirmed: true, phone: null, phone_verified: false,
};

test('selected: a confirmed account the reddit route built, with no stamp and no mailed-link proof', () => {
  assert.equal(select(preMarkerRedditAccount(), { email_verified: false }), true);
  assert.equal(select(preMarkerRedditAccount(), null), true, 'a missing profile row is not proof');
});

test('selected: a reddit account that later dismissed the phone prompt again is still selected', () => {
  const user = preMarkerRedditAccount();
  user.user_metadata = { ...user.user_metadata, phone_prompt_dismissed_at: '2026-12-05T00:00:00Z' };
  assert.equal(select(user, null), true);
});

test('not selected: an account the route created since #3794 (already stamped)', () => {
  const user = preMarkerRedditAccount({ app_metadata: { signup_route: 'reddit_start', email_ownership: 'unproven' } });
  assert.equal(select(user, null), false);
});

test('not selected: a reddit account that proved its mailbox through the mailed link', () => {
  assert.equal(select(preMarkerRedditAccount(), { email_verified: true }), false);
});

test('not selected: an ordinary signup, OAuth or invite account', () => {
  assert.equal(select(preMarkerRedditAccount({ user_metadata: normalSignupMeta }), null), false);
  assert.equal(select(preMarkerRedditAccount({ user_metadata: { full_name: 'G User', avatar_url: 'x' }, app_metadata: { provider: 'google' } }), null), false);
  assert.equal(select(preMarkerRedditAccount({ user_metadata: {} }), null), false);
});

test('not selected: unconfirmed, deleted, or missing records', () => {
  assert.equal(select(preMarkerRedditAccount({ email_confirmed_at: null }), null), false);
  assert.equal(select(preMarkerRedditAccount({ deleted_at: '2026-12-02T00:00:00Z' }), null), false);
  assert.equal(select(null, null), false);
});

test('the SQL carries every clause of the JavaScript rule, and the dry run only reads', () => {
  for (const clause of [
    "u.raw_user_meta_data ->> 'signup_exact_alias'",
    "u.raw_user_meta_data ->> 'age_confirmed_18_plus'",
    "u.raw_user_meta_data ->> 'terms_accepted_at'",
    'u.email_confirmed_at IS NOT NULL',
    "? 'email_ownership'",
    'coalesce(p.email_verified, false) IS NOT TRUE',
    'u.deleted_at IS NULL',
  ]) assert.ok(SELECTION_SQL.includes(clause), `missing clause: ${clause}`);
  const dry = dryRunSql();
  assert.match(dry, /^-- DRY RUN/);
  assert.doesNotMatch(dry, /\b(UPDATE|INSERT|DELETE|ALTER|DROP|TRUNCATE)\b/i, 'the dry run is a read');
});

test('the write cannot run without the reviewed count, and checks it before and after', () => {
  assert.match(applySql(), /<DRY_RUN_COUNT>/, 'no count, no runnable statement');
  assert.match(applySql(-1), /<DRY_RUN_COUNT>/);
  const sql = applySql(12);
  assert.match(sql, /v_expected integer := 12;/);
  assert.equal((sql.match(/IF v_count <> v_expected THEN/g) || []).length, 2);
  assert.match(sql, /jsonb_build_object\('email_ownership', 'unproven'/);
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
});
