/**
 * ONE ANSWER DECIDES EVERY GATE (2026-12-23)
 *
 * Who is VIP, Lifetime, on the free first week or on the All-Access pass is
 * answered by one database function, `fn_vip_entitlement_report`, read in one
 * place, src/lib/gates/serverFeatureGate.js.
 *
 * WHY: the gate and five API routes each worked VIP out from profiles.is_vip.
 * The five had never heard of a pass, so a player could buy one, see the screen
 * open and be refused by the route behind it. None of them knew the free week,
 * and the pass purchase refuses a player on it, so that player would have been
 * given neither the feature nor a way to buy it.
 *
 * This fails when an API route reads VIP columns and is not on the list below
 * with the reason it is not deciding access.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const VIP_COLUMN = /\b(?:is_vip|vip_expires_at|vip_tier)\b/;

/** API routes that name a VIP column and open nothing with it. */
const NOT_ACCESS = {
    'pages/api/admin/meta-lookalike-seed.js': 'staff export: picks an audience',
    'pages/api/auth/ensure-profile.js': 'writes the non-VIP birth state',
    'pages/api/cron/vip-stipend.js': 'pays Lifetime members what they bought',
    'pages/api/freerolls/live.js': 'a freeroll type is called vip_tier',
    'pages/api/friends/index.js': 'badge beside a name',
    'pages/api/horses/anti-abuse.js': 'staff console display',
    'pages/api/horses/club-arena-admin.js': 'staff console display',
    'pages/api/messenger/get-messages.js': 'badge beside a name',
    'pages/api/news/digest.js': 'wording of an email',
    'pages/api/rewards/progress.js': 'shows the daily cap award_diamonds_v2 applies from the same columns',
    'pages/api/social/who-shared.js': 'badge beside a name',
    'pages/api/store/cancel-vip.js': 'Stripe metadata',
    'pages/api/store/checkout-status.js': 'receipt of a membership purchase',
    'pages/api/store/create-checkout-session.js': 'sells the membership',
    'pages/api/store/diamond-transactions.js': 'shows the membership',
    'pages/api/store/switch-vip-plan.js': 'changes the membership',
    'pages/api/store/vip-membership-status.js': 'shows the membership',
    'pages/api/store/webhooks/stripe.js': 'settles the membership',
    'pages/api/user/get-header-stats.js': 'header badge',
    'pages/api/user/profile.js': 'badge beside a name',
    'pages/api/vip/check-status.js': 'reports the membership; a gate asks feature-access',
};

/** Every API route that opens or refuses a VIP feature, and the key it asks for. */
const GATED = {
    'pages/api/bankroll/export-pdf.js': 'bankroll_pro',
    'pages/api/bankroll/export.js': 'bankroll_pro',
    'pages/api/bankroll/projection.js': 'bankroll_pro',
    'pages/api/bankroll/scan-dealer-document.js': 'bankroll_pro',
    'pages/api/bankroll/scan-receipt.js': 'bankroll_pro',
    'pages/api/bankroll/tax-packet.js': 'bankroll_pro',
    'pages/api/bankroll/tax-report.js': 'bankroll_pro',
    'pages/api/gto/generate-scenario.js': 'gto_training',
    'pages/api/jarvis/bankroll-analysis.js': 'bankroll_pro',
    'pages/api/poker/ai-hand-reader.js': 'hand_history',
    'pages/api/poker/player-notes.js': 'bankroll_pro',
    'pages/api/poker/venue-activity.js': 'poker_near_me',
};

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel, out);
        else if (/\.(js|ts|mjs|cjs)$/.test(entry.name)) out.push(rel);
    }
    return out;
}

test('no API route works VIP out for itself', () => {
    const readers = walk('pages/api').filter((rel) => VIP_COLUMN.test(code(rel))).sort();
    assert.deepEqual(readers, Object.keys(NOT_ACCESS).sort(),
        'a route that opens or refuses a feature calls checkServerFeatureAccess. One that only shows or sells a membership is listed here with its reason.');
});

test('every gated route asks the one check, and a failed read is Try Again', () => {
    for (const [rel, key] of Object.entries(GATED)) {
        const src = code(rel);
        assert.match(src, new RegExp(`const access = await checkServerFeatureAccess\\([^;]*, '${key}'\\);`), rel);
        assert.match(src, /if \((?:sendGateUnavailable\(res, access\)|isGateUnavailable\(access\))\)/, `${rel} must not answer a failed read with a paywall`);
        assert.match(src, /!access\.hasAccess/, rel);
    }
});

test('the gate itself reads the entitlement function and no VIP column', () => {
    const gate = code('src/lib/gates/serverFeatureGate.js');
    assert.match(gate, /rpc\('fn_vip_entitlement_report', \{ p_user_id: userId \}\)/);
    assert.doesNotMatch(gate, VIP_COLUMN);
    assert.doesNotMatch(gate, /from\('profiles'\)/);
});

test('a Diamond charge is waived for a member, not for the free week or a pass', () => {
    const spend = code('pages/api/diamonds/spend.js');
    assert.match(spend, /readVipEntitlement\(supabase, userId\)/);
    assert.match(spend, /if \(!entitlement \|\| profileErr \|\| !profile\)/, 'an unread membership charges nobody');
    assert.match(spend, /const \{ isVip \} = entitlement;/);
    assert.doesNotMatch(spend, /hasAccess|isTrial/);
});
