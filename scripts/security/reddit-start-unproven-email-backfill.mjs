#!/usr/bin/env node
/**
 * One-off backfill, REVIEWED BEFORE IT RUNS: mark accounts created by
 * /api/reddit/start-signup before #3794 as `app_metadata.email_ownership =
 * 'unproven'`.
 *
 * WHY (security review F2.1, consumers; W3H audit "Left", 2026-12-08).
 * /api/reddit/start-signup creates accounts with `email_confirm: true` and
 * sends no mail, so Supabase Auth reports their address as confirmed though
 * nobody proved they own the mailbox. Since #3794 the route stamps
 * `email_ownership: 'unproven'` and src/lib/emailVerifiedGate.js
 * (readMailboxProof) treats such an account as unproven until the mailed link
 * sets profiles.email_verified. Accounts the route created BEFORE #3794 carry
 * no stamp, so they still pass every mailbox-proven gate (card checkout,
 * diamond and VIP purchases, Club Arena marketplace, staff email linking).
 *
 * THIS FILE NEVER CONNECTS TO A DATABASE. It prints SQL:
 *   node scripts/security/reddit-start-unproven-email-backfill.mjs            dry-run count (read only)
 *   node scripts/security/reddit-start-unproven-email-backfill.mjs --apply-sql --expected=<dry-run count>
 *                                                                              the write, for review
 * The write is run once, by hand, through the reviewed database route, after
 * the dry-run count has been read and recorded. It sets one key; it changes
 * no password, session, balance or profile row, and the account keeps its
 * sign-in. Undo: remove the key for the ids the apply statement returned.
 *
 * SELECTION RULE (every clause must hold; isPreMarkerRedditStartAccount is the
 * same rule in JavaScript and is what the test pins):
 *   1. user_metadata.signup_exact_alias = true
 *   2. user_metadata.age_confirmed_18_plus = true
 *        (set only by emailSignupMetadata in src/lib/redditStart/account.mjs;
 *         the normal signup form writes age_18_confirmed instead)
 *   3. user_metadata.terms_accepted_at is present
 *        (also set only by emailSignupMetadata)
 *   4. email_confirmed_at is set (an unconfirmed account already fails the gate)
 *   5. app_metadata.email_ownership is absent (not stamped already; every
 *      account the route created since #3794 is stamped)
 *   6. profiles.email_verified is not true (an account that clicked the mailed
 *      link has proven the mailbox; stamping it would change nothing)
 *   7. the account is not deleted (auth.users.deleted_at is null)
 * Over-inclusion risk: user_metadata is writable by its own user through
 * supabase.auth.updateUser, so an account could add clauses 1-3 to itself; the
 * only effect is that its own purchases ask for the mailed link. Nothing
 * outside the reddit route writes clauses 2-3 (searched in World Hub, Club
 * Arena and Commander, 2026-12-09).
 */

export const REDDIT_START_MARKER_KEYS = Object.freeze({
  exactAlias: 'signup_exact_alias',
  ageConfirmed: 'age_confirmed_18_plus',
  termsAcceptedAt: 'terms_accepted_at',
});

const isTrue = (value) => value === true || value === 'true';

/**
 * @param {{ user_metadata?: object, app_metadata?: object, email_confirmed_at?: string|null, deleted_at?: string|null }} user
 *   an auth.users record (Admin API shape)
 * @param {{ email_verified?: boolean }|null} profile  the profiles row, or null
 */
export function isPreMarkerRedditStartAccount(user, profile = null) {
  if (!user || typeof user !== 'object') return false;
  const meta = user.user_metadata || {};
  const app = user.app_metadata || {};
  if (!isTrue(meta[REDDIT_START_MARKER_KEYS.exactAlias])) return false;
  if (!isTrue(meta[REDDIT_START_MARKER_KEYS.ageConfirmed])) return false;
  if (meta[REDDIT_START_MARKER_KEYS.termsAcceptedAt] == null || meta[REDDIT_START_MARKER_KEYS.termsAcceptedAt] === '') return false;
  if (!user.email_confirmed_at) return false;
  if (Object.prototype.hasOwnProperty.call(app, 'email_ownership')) return false;
  if (profile?.email_verified === true) return false;
  if (user.deleted_at) return false;
  return true;
}

/** The SQL WHERE clause for the same rule over auth.users u LEFT JOIN public.profiles p. */
export const SELECTION_SQL = `
      coalesce(u.raw_user_meta_data ->> 'signup_exact_alias', '') = 'true'
  AND coalesce(u.raw_user_meta_data ->> 'age_confirmed_18_plus', '') = 'true'
  AND coalesce(u.raw_user_meta_data ->> 'terms_accepted_at', '') <> ''
  AND u.email_confirmed_at IS NOT NULL
  AND NOT (coalesce(u.raw_app_meta_data, '{}'::jsonb) ? 'email_ownership')
  AND coalesce(p.email_verified, false) IS NOT TRUE
  AND u.deleted_at IS NULL`.trim();

/** Read only. Run first; record the numbers in the audit file before any write. */
export function dryRunSql() {
  return `-- DRY RUN (read only): pre-#3794 /api/reddit/start-signup accounts with no email_ownership stamp.
SELECT
  count(*)                                                  AS would_mark,
  count(*) FILTER (WHERE u.confirmation_sent_at IS NULL)    AS confirmed_with_no_mail_sent,
  min(u.created_at)                                         AS oldest_created_at,
  max(u.created_at)                                         AS newest_created_at
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE ${SELECTION_SQL};`;
}

/**
 * The write. One transaction and one DO block: it counts the selection, refuses
 * (rolling everything back) unless that equals the reviewed dry-run count, then
 * stamps exactly those rows and checks the row count again. Without a count the
 * placeholder is left in and the statement does not parse, so it cannot run by
 * accident.
 */
export function applySql(expectedCount) {
  const expected = Number.isInteger(expectedCount) && expectedCount >= 0 ? String(expectedCount) : '<DRY_RUN_COUNT>';
  return `-- APPLY (writes auth.users.raw_app_meta_data). Run once, after review, with the dry-run count.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
DO $backfill$
DECLARE
  v_expected integer := ${expected};
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
   WHERE ${SELECTION_SQL.replace(/\n/g, '\n   ')};
  IF v_count <> v_expected THEN
    RAISE EXCEPTION 'reddit-start backfill: selection is % rows, reviewed dry run said %', v_count, v_expected;
  END IF;
  UPDATE auth.users target
     SET raw_app_meta_data = coalesce(target.raw_app_meta_data, '{}'::jsonb)
                             || jsonb_build_object('email_ownership', 'unproven',
                                                   'email_ownership_backfilled_at', now()::text)
   WHERE target.id IN (
     SELECT u.id
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
      WHERE ${SELECTION_SQL.replace(/\n/g, '\n      ')}
   );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> v_expected THEN
    RAISE EXCEPTION 'reddit-start backfill: stamped % rows, expected %', v_count, v_expected;
  END IF;
END
$backfill$;
COMMIT;`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const apply = process.argv.includes('--apply-sql');
  const expectedArg = process.argv.find((a) => a.startsWith('--expected='));
  const expected = expectedArg ? Number(expectedArg.slice('--expected='.length)) : undefined;
  process.stdout.write(`${apply ? applySql(expected) : dryRunSql()}\n`);
}
