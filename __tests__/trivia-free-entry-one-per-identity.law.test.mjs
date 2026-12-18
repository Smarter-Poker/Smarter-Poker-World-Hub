/**
 * One free Trivia entry per person, not per account (ledger row 179, 2026-12-17).
 *
 * First Match Free and the First Nightly Free entry asked only for an account
 * older than 24 hours, so a player could open a second account and collect
 * each freebie again. Both now use the platform's signup-promo identity rule:
 * a verified phone, and no other account on the same phone or a shared device
 * already holding the same free entry, checked under a per-phone lock.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
    PVP_VERIFY_PHONE_PATH,
    PVP_VERIFY_PHONE_LABEL,
    pvpEntryPointView,
    readFirstMatchFree,
} from '../src/lib/trivia/pvpEntryPointModel.mjs';
import { toPvpQuoteDto } from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migration = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .filter((name) => name.endsWith('_trivia_free_entry_one_per_identity.sql'));
const sql = migration.length === 1 ? read(`supabase/migrations/${migration[0]}`) : '';

const base = {
    balance: 0, rulesVersion: 'pvp.standard@2', joinsEnabled: true, questionCount: 20,
    stakes: [10, 25].map((stake) => ({ stake, pot: stake * 2, rake: 2, possibleReturn: stake * 2 - 2, netWin: stake - 2 })),
};

test('exactly one migration carries the identity rule, and it is pinned', () => {
    assert.equal(migration.length, 1);
    for (const fn of ['trivia_pvp_first_match_free_eligible_v1', 'trivia_nightly_first_entry_free_eligible_v1',
        'trivia_ledger_first_pvp_free_entry', 'trivia_ledger_first_nightly_free_entry', 'trivia_pvp_quote_v3']) {
        assert.match(sql, new RegExp(`'public\\.${fn}\\(`), `${fn} is pinned before it is changed`);
    }
    assert.match(sql, /post-check failed/);
});

test('both free entries require the identity rule, and both grants take the per-phone lock first', () => {
    assert.match(sql, /trivia_free_entry_identity_v1\(p_user_id, ''pvp''\) = ''ok''/);
    assert.match(sql, /trivia_free_entry_identity_v1\(p_user_id, ''nightly''\) = ''ok''/);
    assert.match(sql, /WHEN NOT EXISTS \(SELECT 1 FROM me\) THEN 'phone_required'/);
    assert.match(sql, /v\.phone_hash = \(SELECT phone_hash FROM me\)\) THEN 'identity_used'/);
    assert.match(sql, /lower\(d\.device_id\) IN \(SELECT device_id FROM my_devices\)\) THEN 'identity_used'/);
    for (const fn of ['trivia_pvp_first_match_free_eligible_v1\\(p_beneficiary_id, p_match_id\\)',
        'trivia_nightly_first_entry_free_eligible_v1\\(p_beneficiary_id\\)']) {
        assert.match(sql, new RegExp(`PERFORM public\\.trivia_free_entry_identity_lock_v1\\(p_beneficiary_id\\);\\\\n    IF NOT public\\.${fn}`));
    }
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_free_entry_identity_v1[\s\S]*FROM PUBLIC, anon, authenticated/);
});

test('an account that only lacks a verified phone is shown how to qualify, never a free promise', () => {
    const quote = toPvpQuoteDto({ ...base, firstMatchFree: { eligible: false, stake: 10, reason: 'phone_required' } }, { horsesAllowed: true });
    assert.equal(quote.firstMatchFree.reason, 'phone_required');
    assert.deepEqual(readFirstMatchFree(quote), { eligible: false, stake: 10, phoneRequired: true });
    const view = pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote });
    assert.equal(view.badge, null);
    assert.equal(view.firstMatchFree, false);
    assert.deepEqual(view.phoneLink, { href: PVP_VERIFY_PHONE_PATH, label: PVP_VERIFY_PHONE_LABEL });
    assert.equal(PVP_VERIFY_PHONE_PATH, '/hub/verify-phone?redirect=%2Fhub%2Ftrivia%2Fpvp');

    const used = toPvpQuoteDto({ ...base, firstMatchFree: { eligible: false, stake: 10, reason: null } }, { horsesAllowed: true });
    assert.equal(pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: used }).phoneLink, null);
    const forged = toPvpQuoteDto({ ...base, firstMatchFree: { eligible: false, stake: 10, reason: 'anything' } }, { horsesAllowed: true });
    assert.equal(forged.firstMatchFree.reason, null);
    assert.equal(pvpEntryPointView({ pvpEnabled: true, authState: 'signed-out', quote }).phoneLink, null);
});

test('both PvP screens render the confirm-phone link from the server reason', () => {
    assert.match(read('src/components/trivia/pvp/PvpInviteCard.jsx'), /view\.phoneLink \?[\s\S]*data-pvp-verify-phone="true"/);
    assert.match(read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'),
        /quote\?\.firstMatchFree\?\.reason === 'phone_required' \?[\s\S]*PVP_VERIFY_PHONE_PATH/);
});
