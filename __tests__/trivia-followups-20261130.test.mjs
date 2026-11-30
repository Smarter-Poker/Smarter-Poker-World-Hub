/**
 * Follow-up guards from the 2026-11-30 Trivia integrity sweep.
 *
 *   1. Every refusal the Nightly entry path can now return (PR #3453 mapped them to
 *      409/503 instead of 500) has player copy, and the lock-conflict refusal offers a retry.
 *      The full-field copy no longer says "Human Field": horses are in the field.
 *   2. The Trivia hub menu offers no Hints toggle (nothing reads it; every mode is
 *      server-graded) and links to Settings rather than a Difficulty control that does
 *      not exist.
 *   3. The admin pool page measures what can actually be served and the review system
 *      that decides it, not raw rows, source labels or the retired audit table.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tournamentErrorMessage, tournamentEntryDialogAction } from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every Nightly entry refusal has its own player copy', () => {
    const generic = tournamentErrorMessage('internal_error');
    for (const code of ['retryable_conflict', 'settlement_not_open', 'participant_already_entered',
        'wallet_refused', 'wallet_not_found', 'reference_already_used_outside_ledger', 'tournament_full']) {
        const copy = tournamentErrorMessage(code);
        assert.notEqual(copy, generic, `${code} falls back to the generic error`);
        assert.doesNotMatch(copy, /human/i, `${code}: horses are in the field`);
    }
    assert.equal(tournamentEntryDialogAction('retryable_conflict'), 'retry');
    assert.equal(tournamentEntryDialogAction('participant_already_entered'), 'close');
});

test('the Trivia hub menu has no dead Hints toggle', () => {
    const menus = read('src/config/hamburgerMenus.js');
    const trivia = menus.slice(menus.indexOf("navigation('Daily Challenge', '/hub/trivia/daily')"));
    const block = trivia.slice(0, trivia.indexOf('bottomLinks'));
    assert.doesNotMatch(block, /toggle\('Hints'/);
    assert.doesNotMatch(block, /navigation\('Difficulty'/);
    assert.match(block, /navigation\('Settings', '\/hub\/trivia\/settings'\)/);
    const hub = read('pages/hub/trivia/index.js');
    assert.doesNotMatch(hub, /hintsEnabled|setShowHints|setHintsEnabled/);
});

test('the admin pool page measures servable supply and the review system', () => {
    const page = read('pages/admin/trivia-pool.js');
    assert.match(page, /from\('trivia_eligible_question_pool_v1'\)\.select\('question_id', \{ count: 'exact', head: true \}\)\.eq\('category', cat\)/);
    assert.doesNotMatch(page, /from\('trivia_quality_audits'\)/, 'the retired audit table is no longer written');
    assert.doesNotMatch(page, /\.in\('source', \[/, 'never measure the pipeline by source labels');
    assert.match(page, /from\('trivia_question_reviews'\)/);
    assert.doesNotMatch(page, /generate-trivia-questions/, 'the retired workers job is not described as the refill');
});

// An operator's approval in the curation queue is the human full review play requires
// (20261130052617 makes trivia_pool_batch_curate_v1 record it). Before that the approval
// only set audit_verified, so an approved question stayed out of play as 'no_full_review'.
test('an approval in the curation queue reports how many questions it put in play', () => {
    const api = read('pages/api/admin/trivia-pool-curate.js');
    assert.match(api, /fullReviewsRecorded: Number\(data\.full_reviews_recorded\) \|\| 0/);
    const page = read('pages/admin/trivia-pool.js');
    assert.match(page, /payload\.fullReviewsRecorded/);
    assert.match(page, /Approving It In The Batch\s+Curation Queue Records The Full Review And Puts It In Play/);
    const migration = read('supabase/migrations/20261130052617_trivia_operator_approval_is_a_full_review.sql');
    assert.match(migration, /v_actor, ''human'', NULL, NULL, ''human\/1''/);
    assert.match(migration, /''verdict'', ''verified''/);
});
