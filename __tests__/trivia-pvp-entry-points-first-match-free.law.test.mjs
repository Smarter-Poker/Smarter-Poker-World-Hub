/**
 * Trivia PvP adoption law (2026-12-17, ledger row 171).
 *
 * PvP shipped behind a page reachable only from deep in the trivia lobby,
 * every match required a diamond stake and nothing invited a player in. In
 * the 30 days before this change real players played one match against a
 * house opponent and two against each other. This law pins the three repairs:
 *
 *  1. Entry points: the lobby and the Nightly result show a PvP call to action
 *     whenever (and only when) the server release flag is on; a signed-out
 *     player signs in and returns to PvP.
 *  2. First Match Free: one treasury-funded first match per real account, at
 *     the lowest rules stake, through the same escrow, settlement, rules,
 *     timer and question set as any match; never for admin/test identities,
 *     never re-grantable, and the receipt says so.
 *  3. The Nightly result invites a finished entrant into 1v1. No new push
 *     channel is added (the Nightly has no post-result notification to reuse).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import {
    PVP_ENTRY_PATH,
    PVP_SIGN_IN_PATH,
    pvpEntryPointView,
    pvpStakeCovered,
    readFirstMatchFree,
} from '../src/lib/trivia/pvpEntryPointModel.mjs';
import { toPvpDto, toPvpQuoteDto } from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';
import { defaultPvpStake, pvpStakeEnterable, pvpStakeKeyboardTarget } from '../src/components/trivia/pvp/pvpModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const QUOTE_FIELDS = {
    success: true,
    engine: 'pvp-v2',
    serverNow: '2026-12-17T16:00:00.000Z',
    rulesVersion: 'pvp.standard@2',
    joinsEnabled: true,
    horseFallbackEnabled: true,
    questionCount: 20,
    humanFirst: true,
    horseLabel: 'Smarter Horse',
    horseWaitSeconds: { min: 15, max: 30 },
    cancellation: 'search_only_before_match',
    tie: 'stake_refund',
    stakes: [10, 25, 50, 100].map((stake) => ({
        stake, pot: stake * 2, rake: Math.floor(stake * 0.2), possibleReturn: stake * 2 - Math.floor(stake * 0.2), netWin: stake - Math.floor(stake * 0.2),
    })),
};
const eligibleQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0, firstMatchFree: { eligible: true, stake: 10 } }, { horsesAllowed: true });
const usedQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 30, firstMatchFree: { eligible: false, stake: 10 } }, { horsesAllowed: true });

function allCopy(view) {
    return view ? [view.title, view.summary, view.cta, view.badge || '', ...view.facts].join(' ') : '';
}

test('nothing renders while the PvP release flag is off, for every account state', () => {
    for (const authState of ['loading', 'authenticated', 'signed-out']) {
        for (const pvpEnabled of [false, undefined, 'true', 1]) {
            assert.equal(pvpEntryPointView({ pvpEnabled, authState, quote: eligibleQuote }), null, `${authState}/${String(pvpEnabled)}`);
        }
    }
});

test('signed out: the call to action signs in and returns to PvP, with no free promise', () => {
    const view = pvpEntryPointView({ pvpEnabled: true, authState: 'signed-out', quote: eligibleQuote });
    assert.equal(view.href, PVP_SIGN_IN_PATH);
    assert.equal(PVP_SIGN_IN_PATH, '/auth/login?redirect=%2Fhub%2Ftrivia%2Fpvp');
    assert.equal(view.cta, 'Sign In To Play 1v1');
    assert.equal(view.badge, null);
    assert.equal(view.firstMatchFree, false);
});

test('signed in: First Match Free shows only when the server quote says eligible', () => {
    const free = pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: eligibleQuote });
    assert.equal(free.href, PVP_ENTRY_PATH);
    assert.equal(free.badge, 'First Match Free');
    assert.equal(free.cta, 'Play My Free Match');
    assert.deepEqual(free.facts, ['Live Opponent', '20 Questions', 'First Match Free']);

    const paid = pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: usedQuote });
    assert.equal(paid.badge, null);
    assert.equal(paid.cta, 'Find A 1v1 Match');
    assert.ok(paid.facts.includes('Stakes From 10 Diamonds'));

    const unread = pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: null });
    assert.equal(unread.badge, null, 'no quote yet is never a free promise');
    for (const malformed of [{ firstMatchFree: { eligible: 'true', stake: 10 } }, { firstMatchFree: { eligible: true } }, { firstMatchFree: { eligible: true, stake: -10 } }]) {
        assert.equal(readFirstMatchFree(malformed).eligible, false);
    }
});

test('entry-point copy never names an opponent type and has no emoji', () => {
    const views = [
        pvpEntryPointView({ pvpEnabled: true, authState: 'signed-out', surface: 'lobby' }),
        pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: eligibleQuote, surface: 'nightly' }),
        pvpEntryPointView({ pvpEnabled: true, authState: 'authenticated', quote: usedQuote, surface: 'lobby' }),
    ];
    for (const view of views) {
        const copy = allCopy(view);
        assert.doesNotMatch(copy, /horse|house player|human|\bbots?\b/i);
        assert.doesNotMatch(copy, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    }
    const card = read('src/components/trivia/pvp/PvpInviteCard.jsx');
    assert.doesNotMatch(card.replace(/\/\*[\s\S]*?\*\//g, ''), /horse|house player/i);
});

test('the free stake is enterable with no balance; nothing else is', () => {
    assert.equal(pvpStakeCovered(eligibleQuote, 10), true);
    assert.equal(pvpStakeCovered(eligibleQuote, 25), false);
    assert.equal(pvpStakeEnterable(eligibleQuote, 10), true);
    assert.equal(pvpStakeEnterable(eligibleQuote, 25), false);
    assert.equal(pvpStakeEnterable(usedQuote, 25), true, 'a paid stake still follows the balance');
    assert.equal(pvpStakeEnterable(usedQuote, 50), false);
    assert.equal(defaultPvpStake(eligibleQuote), 10);
    assert.equal(pvpStakeKeyboardTarget(eligibleQuote.stakes, 0, 10, 'ArrowRight', 10), 10, 'only the free stake is reachable at zero balance');
});

test('the quote projection keeps only a rules stake as the free stake', () => {
    assert.deepEqual(eligibleQuote.firstMatchFree, { eligible: true, stake: 10, reason: null });
    const forged = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0, firstMatchFree: { eligible: true, stake: 7 } });
    assert.deepEqual(forged.firstMatchFree, { eligible: false, stake: null, reason: null });
    const absent = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0 });
    assert.equal(absent.firstMatchFree.eligible, false);
});

test('the receipt carries First Match Free and the covered stake', () => {
    const dto = toPvpDto({
        state: 'result',
        ticket: null,
        match: { id: '11111111-1111-4111-8111-111111111111', stake: 10, first_match_free: true, opponent: {} },
        result: {
            outcome: 'loss', decision: 'win', stake: 10, payout: 0, net: 0,
            first_match_free: true, covered_stake: 10, receipts: [],
            stake_reference: 'pvp_stake_x', settlement_reference: 'pvp_settlement_x', settled_at: '2026-12-17T16:20:08Z',
        },
    });
    assert.equal(dto.match.firstMatchFree, true);
    assert.equal(dto.result.firstMatchFree, true);
    assert.equal(dto.result.coveredStake, 10);
    assert.equal(dto.result.net, 0, 'a free loss costs the player nothing');
    const ui = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(ui, /First Match Free, \$\{formatDiamonds\(result\.coveredStake \?\? result\.stake\)\} Diamond Stake Covered/);
    assert.match(ui, /First Match Free: Your \$\{formatDiamonds\(freeStake\)\} Diamond Stake Is Covered/);
});

test('the lobby and the Nightly result render the entry point behind the server release flag', () => {
    const lobby = read('src/components/trivia/TriviaLobby.jsx');
    assert.match(lobby, /<PvpInviteCard\s+pvpEnabled=\{modeAvailability\?\.pvp === true\}\s+authState=\{authState\}\s+accountKey=\{accountKey\}\s+surface="lobby"/);
    const index = read('pages/hub/trivia/index.js');
    assert.match(index, /pvp: isTriviaPvpReleased\(process\.env\)/);

    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /pvpEnabled: isTriviaPvpReleased\(process\.env\)/);
    assert.match(page, /export default function TournamentsPage\(\{ pvpEnabled = false \}\)/);
    assert.match(page, /pvpEnabled=\{pvpEnabled\}/);
    // The flag must reach the component that renders the Nightly result (CI caught a ReferenceError).
    assert.match(page, /<TournamentPageExperience key=\{accountKey\} user=\{user\} authLoading=\{authLoading\} pvpEnabled=\{pvpEnabled\} \/>/);
    assert.match(page, /function TournamentPageExperience\(\{ user, authLoading, pvpEnabled = false \}\)/);
    const steps = read('src/components/trivia/tournaments/NightlyKnockedOutNextSteps.jsx');
    assert.match(steps, /<PvpInviteCard[\s\S]*?pvpEnabled=\{pvpEnabled\}[\s\S]*?surface="nightly"/);

    const card = read('src/components/trivia/pvp/PvpInviteCard.jsx');
    assert.match(card, /runAfterLoadIdle\(/, 'the quote read never competes with the cold lobby load');
    assert.match(card, /authState !== 'authenticated'/, 'a signed-out visitor triggers no quote request');
    assert.match(card, /prefetch=\{false\}/);
    const css = read('src/components/trivia/pvp/PvpInviteCard.module.css');
    assert.match(css, /min-height: 64px/);
    assert.match(css, /min-height: 44px/, 'the call to action is a full touch target');
    assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /:hover/);
});

const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url));
const grantsFile = migrations.find((name) => name.endsWith('_trivia_pvp_first_match_grants.sql'));
const freeFile = migrations.find((name) => name.endsWith('_trivia_pvp_first_match_free.sql'));

test('one grant per account, append-only, never for admin/test identities or horses', () => {
    assert.ok(grantsFile && freeFile, 'both First Match Free migrations are present');
    const grants = read(`supabase/migrations/${grantsFile}`);
    assert.match(grants, /user_id uuid PRIMARY KEY/);
    assert.match(grants, /EXECUTE FUNCTION public\.trivia_pvp_append_only_guard\(\)/);
    assert.match(grants, /REVOKE ALL ON public\.trivia_pvp_first_match_grants FROM PUBLIC, anon, authenticated/);
    const free = read(`supabase/migrations/${freeFile}`);
    for (const id of ['2d1cd6c3-5700-4af9-a271-d4863fdab20d', '47965354-0e56-43ef-931c-ddaab82af765', '3bb71bfe-f723-427c-aac7-a853ba04a014']) {
        assert.ok(free.includes(`'${id}'`), `${id} is refused`);
    }
    assert.match(free, /COALESCE\(pr\.role, 'user'\) NOT IN \('god', 'admin'\)/);
    assert.match(free, /NOT EXISTS \(SELECT 1 FROM public\.trivia_pvp_first_match_grants g WHERE g\.user_id = p_user_id\)/);
    assert.match(free, /m\.player1_id = p_user_id AND m\.id IS DISTINCT FROM p_exclude_match/);
    assert.match(free, /m\.player2_id = p_user_id AND m\.id IS DISTINCT FROM p_exclude_match/);
});

test('the free seat uses the same escrow, settlement and session path and fails closed', () => {
    const free = read(`supabase/migrations/${freeFile}`);
    assert.match(free, /p_stake = public\.trivia_pvp_first_match_free_stake_v1\(p_rules_version_id\)/, 'only the lowest rules stake');
    assert.match(free, /s := public\.trivia_ledger_entry_settlement\('pvp_match', p_match_id, p_beneficiary_id, p_amount\);/, 'same settlement escrow');
    assert.match(free, /PERFORM public\.trivia_ledger_treasury_guard\(p_amount\);/, 'same treasury guard as a horse seat');
    assert.match(free, /'treasury:trivia', 'amount', -p_amount/);
    assert.match(free, /RAISE EXCEPTION USING ERRCODE = 'P5002', MESSAGE = 'treasury_unavailable'/, 'a refused grant creates no match and charges nothing');
    assert.match(free, /v_p1_treasury THEN 'treasury_return'/, 'a free tie or refund returns to the treasury, not to a wallet');
    assert.match(free, /v_is_horse OR v_side = ANY \(v_free_sides\) THEN 'treasury'/);
    assert.match(free, /fmf_patch\(p_def text, p_old text, p_new text, p_label text\)/);
    assert.match(free, /did not match exactly once/, 'a drifted function body aborts the migration');
    assert.doesNotMatch(free, /insert into public\.(notifications|user_notifications|push)/i, 'no new push channel');
});

test('the hardening ledger records why PvP went untried', () => {
    const ledger = read('docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md');
    assert.match(ledger, /First Match Free/);
    assert.match(ledger, /trivia-pvp-entry-points-first-match-free\.law\.test\.mjs/);
});
