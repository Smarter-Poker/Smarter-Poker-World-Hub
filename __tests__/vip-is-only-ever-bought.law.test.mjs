/**
 * LAW: VIP IS ONLY EVER BOUGHT (Dan, 2026-12-17, BINDING).
 *
 * Dan, verbatim, 22:46 CT: "$1 VIP ONLY COVERS EVERYTHING". Earlier the same
 * evening: "eliminate the 'verify your phone number' for one month free vip,
 * that doesn't exist anymore, its $1 VIP Only." and "they can still get 500
 * diamonds for verifying there phone number".
 *
 * The only ways to hold VIP are to buy it: the $1 first month, the $10
 * comeback and $20 monthly Card subscription, the paid Diamond and gift terms,
 * in-app purchases and Lifetime. No promotion, signup bonus, welcome-back
 * offer, Reddit /start bonus, referral, promo code, trial or giveaway grants
 * VIP time, and no copy advertises free VIP. The non-VIP parts of those
 * promotions (Diamonds, promo chips) stay. Nobody who already holds VIP loses
 * any of it.
 *
 * Why it broke (2026-12-18 audit, .agent/audits/2026-12-18-vip-is-only-bought.md):
 * "every signup gets a 30-Day VIP Card" was the product for months, and each
 * new promotion copied it by writing is_vip / vip_expires_at itself - the
 * Reddit /start bonus, the 3-week welcome-back offer, promo codes (VIP30,
 * vip_days, free_trial, lifetime_commander_club_vip) - while the funnel copy
 * ("Claim 30-Day Free VIP", "+30 Days VIP" for 3 referrals) kept advertising
 * it. When phone verification stopped paying the month there was no single
 * place that said who may write VIP, so each grant had to be found by hand.
 * This law is that place: app code never writes a VIP column except to make
 * a brand-new profile non-VIP, the database functions that DO grant VIP are
 * reachable only from the named purchase files, and the old grants and copy
 * cannot return.
 *
 * The database side: migration 20261218045322 removed the free 30-day VIP
 * from initialize_player_profile and heal_auth_integrity and retired the VIP
 * promo code rows; the pin below keeps that file's assertions in place.
 *
 * Run: node --test __tests__/vip-is-only-ever-bought.law.test.mjs
 * Against another tree: VIP_LAW_ROOT=/path/to/checkout node --test ...
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.VIP_LAW_ROOT
    ? path.resolve(process.env.VIP_LAW_ROOT)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const SOURCE_EXT = /\.(m?jsx?|tsx?)$/;
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'tests', 'test', '.next']);

function walk(relDir, out = []) {
    const abs = path.join(ROOT, relDir);
    if (!fs.existsSync(abs)) return out;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        const rel = path.join(relDir, entry.name);
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name)) continue;
            walk(rel, out);
        } else if (SOURCE_EXT.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
            out.push(rel.split(path.sep).join('/'));
        }
    }
    return out;
}

// App source: pages/ and src/. Generated database types only name functions.
const APP_FILES = [...walk('pages'), ...walk('src')].filter((f) => !f.startsWith('src/types/'));

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Blank out // and /* *\/ comments (keeping newlines, so line numbers hold)
 * while leaving string and template literals alone. Comments may quote the
 * history and Dan's ruling; only code and the copy it ships are checked.
 */
function stripComments(src) {
    let out = '';
    let i = 0;
    let quote = null;
    while (i < src.length) {
        const c = src[i];
        const n = src[i + 1];
        if (quote) {
            out += c;
            if (c === '\\') { out += n ?? ''; i += 2; continue; }
            if (c === quote) quote = null;
            i += 1;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i += 1; continue; }
        if (c === '/' && n !== '/' && n !== '*' && /[(,=:[!&|?{};+\-*%<>~^]$|^$|\breturn$|\btypeof$/.test(out.replace(/\s+$/, '').slice(-7))) {
            // A regex literal: copy it through so a quote inside it cannot
            // open a string.
            let inClass = false;
            out += c; i += 1;
            while (i < src.length && src[i] !== '\n') {
                const r = src[i];
                out += r;
                if (r === '\\') { out += src[i + 1] ?? ''; i += 2; continue; }
                if (r === '[') inClass = true;
                else if (r === ']') inClass = false;
                else if (r === '/' && !inClass) { i += 1; break; }
                i += 1;
            }
            continue;
        }
        if (c === '/' && n === '/') {
            while (i < src.length && src[i] !== '\n') i += 1;
            continue;
        }
        if (c === '/' && n === '*') {
            i += 2;
            while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') out += '\n'; i += 1; }
            i += 2;
            continue;
        }
        out += c;
        i += 1;
    }
    return out;
}

// ── 1. No app code writes VIP onto a profile ───────────────────────────────
//
// A write is `.from('profiles')` followed (in the same statement) by
// .update(/.insert(/.upsert( whose object sets is_vip, vip_tier or
// vip_expires_at, or a statement that assigns one of those keys onto an
// object a file then writes to profiles. The only value app code may write is
// the non-VIP birth state (false / null): ensure-profile creates a profile
// with no VIP. Every real grant is a database function called from a purchase
// file (rule 2). Measured on origin/main before this law: the Reddit /start
// bonus, the welcome-back offer, promo redemption's grantVipUntil (twice) and
// redeem-promo-code's lifetime code wrote VIP here.
const NON_VIP_VALUE = /^(false|null|undefined)$/;
const VIP_KEY_VALUE = /\b(is_vip|vip_tier|vip_expires_at)\s*:\s*([^,\n}]+)/g;
const PROFILE_WRITE = /\.from\(\s*['"](?:public\.)?profiles['"]\s*\)/g;

function profileVipWrites(file, text = read(file)) {
    const found = [];
    PROFILE_WRITE.lastIndex = 0;
    let m;
    while ((m = PROFILE_WRITE.exec(text))) {
        // The statement: from this .from('profiles') to the next ';' or the
        // next .from( (whichever comes first), capped for safety.
        const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 8000);
        const stop = rest.search(/;|\.from\(/);
        const stmt = stop === -1 ? rest : rest.slice(0, stop);
        const call = stmt.match(/\.(update|insert|upsert)\(/);
        if (!call) continue;
        const payload = stmt.slice(call.index);
        for (const kv of payload.matchAll(VIP_KEY_VALUE)) {
            const value = kv[2].trim().replace(/\s*\/\/.*$/, '');
            if (!NON_VIP_VALUE.test(value)) {
                found.push(`${file}:${lineOf(text, m.index)} writes ${kv[1]}: ${value}`);
            }
        }
        // `.update(updates)` / `.upsert(row)`: an object built earlier in the
        // file. Any assignment of a VIP key to a non-VIP value in the same
        // file counts.
        const arg = payload.match(/^\.(?:update|insert|upsert)\(\s*([A-Za-z_$][\w$]*)\s*[,)]/);
        if (arg) {
            const name = arg[1].replace(/[$]/g, '\\$');
            const assign = new RegExp(`\\b${name}(?:\\.|\\[['"])(is_vip|vip_tier|vip_expires_at)(?:['"]\\])?\\s*=(?!=)\\s*([^;\\n]+)`, 'g');
            for (const a of text.matchAll(assign)) {
                if (!NON_VIP_VALUE.test(a[2].trim())) found.push(`${file}:${lineOf(text, a.index)} assigns ${a[1]} = ${a[2].trim()}`);
            }
        }
    }
    return found;
}

test('law: no app source writes VIP onto a profile; the only VIP value app code writes is the non-VIP birth state', () => {
    const offenders = APP_FILES.flatMap((file) => profileVipWrites(file));
    assert.deepEqual(offenders, [], `VIP is only ever bought (Dan, 2026-12-17). Grant VIP through a purchase RPC, never a profile write:\n${offenders.join('\n')}`);
});

test('law: the scanner sees a profile VIP write (it cannot pass by being blind)', () => {
    // The exact shapes that shipped, so a regex change that stops matching
    // them fails here instead of passing silently.
    const shapes = [
        `await sb.from('profiles').update({ is_vip: true, vip_tier: 'monthly', vip_expires_at: next }).eq('id', id);`,
        `await db.from('profiles')\n  .update({ is_vip: true, vip_expires_at: null })\n  .eq('id', userId);`,
        `const updates = {};\nupdates.vip_expires_at = until;\nawait db.from('profiles').update(updates).eq('id', id);`,
    ];
    for (const [i, shape] of shapes.entries()) {
        assert.ok(profileVipWrites(`sample-${i}.js`, shape).length > 0, `scanner missed shape ${i}: ${shape}`);
    }
    // And the legitimate birth state is not a grant.
    assert.deepEqual(profileVipWrites('birth.js', `await sb.from('profiles').insert({ id, is_vip: false, vip_tier: null, vip_expires_at: null })`), []);
});

// ── 2. The database functions that grant VIP are called only by purchases ──
//
// Every function that writes VIP in production (read from pg_proc on
// 2026-12-18) and where it may be named in app source. Admin and fixture
// tools that are not purchases are listed with no app caller: naming one
// anywhere in pages/ or src/ fails this law.
const VIP_GRANTING_FUNCTIONS = Object.freeze({
    // Stripe card: $1 first month, $10 comeback, $20 monthly, yearly; Lifetime by card.
    apply_vip_subscription_projection: ['pages/api/store/webhooks/stripe.js'],
    settle_vip_lifetime_card_purchase_atomic: ['pages/api/store/webhooks/stripe.js'],
    reconcile_vip_lifetime_card_reversal_atomic: ['pages/api/store/webhooks/stripe.js'],
    // Diamond-paid VIP terms.
    purchase_vip_with_diamonds_atomic: ['pages/api/store/purchase-vip-with-diamonds.js'],
    purchase_vip_with_diamonds_atomic_v3: ['pages/api/store/purchase-vip-with-diamonds.js'],
    // Paid gift cards (card or Diamonds), settled and redeemed.
    settle_vip_gift_atomic: ['src/lib/store/vipGiftStripe.js'],
    redeem_vip_gift_atomic: ['pages/api/store/vip-gifts.js'],
    // In-app purchases (RevenueCat).
    fn_iap_settle_event: ['pages/api/store/webhooks/revenuecat.js'],
    // Legacy Stripe projection; no app caller.
    activate_vip: [],
    // Club Arena certification fixture (reserved example.invalid accounts,
    // 1-180 minutes, service role, audited). Not a player grant; no app caller.
    fn_ca_certification_vip_grant: [],
});

test('law: a database function that grants VIP is named only by its purchase file', () => {
    const offenders = [];
    for (const file of APP_FILES) {
        const text = read(file);
        for (const [fn, allowed] of Object.entries(VIP_GRANTING_FUNCTIONS)) {
            const re = new RegExp(`['"\`]${fn}['"\`]`, 'g');
            for (const m of text.matchAll(re)) {
                if (!allowed.includes(file)) offenders.push(`${file}:${lineOf(text, m.index)} names ${fn}`);
            }
        }
    }
    assert.deepEqual(offenders, [], `Only purchase paths may call a VIP-granting function (Dan, 2026-12-17):\n${offenders.join('\n')}`);
    for (const [fn, allowed] of Object.entries(VIP_GRANTING_FUNCTIONS)) {
        for (const file of allowed) assert.ok(exists(file), `${fn} is allowlisted to ${file}, which no longer exists: update this law`);
    }
});

// ── 3. The retired free grants stay retired ────────────────────────────────

test('law: promo codes never grant VIP - grantVipUntil is gone and VIP reward types are refused before any reward', async () => {
    const lib = read('src/lib/promo/promoRedemption.js');
    assert.doesNotMatch(lib, /export\s+(async\s+)?function\s+grantVipUntil\b/, 'grantVipUntil wrote VIP for promo codes; it must not return');
    const { VIP_PROMO_REWARD_TYPES, promoRewardGrantsVip } = await import(path.join(ROOT, 'src/lib/promo/promoRedemption.js'));
    for (const t of ['vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip']) {
        assert.ok(VIP_PROMO_REWARD_TYPES.includes(t), `${t} must be a refused VIP reward type`);
        assert.equal(promoRewardGrantsVip(t), true);
    }
    assert.equal(promoRewardGrantsVip('diamonds'), false);
    assert.equal(promoRewardGrantsVip('commander_discount'), false);

    for (const route of ['pages/api/promo/redeem.js', 'pages/api/promo/redeem-promo-code.js']) {
        const src = read(route);
        const guard = src.indexOf('promoRewardGrantsVip(');
        assert.ok(guard > 0, `${route} must refuse VIP reward types`);
        const firstReward = src.search(/add_diamonds_to_balance|switch\s*\(\s*promo\.reward_type/);
        assert.ok(firstReward > guard, `${route} must refuse a VIP reward before paying anything`);
        assert.doesNotMatch(src, /grantVipUntil/, `${route} must not grant VIP`);
        assert.doesNotMatch(src, /case\s+['"](vip_days|vip_trial|lifetime_commander_club_vip)['"]/, `${route} must not grant a VIP reward`);
        assert.doesNotMatch(src, /reward_type\s*===\s*['"](vip_days|free_trial)['"]/, `${route} must not grant a VIP reward`);
    }

    const admin = read('pages/api/promo/admin-promo-codes.js');
    const list = admin.match(/const VALID_REWARD_TYPES = \[([\s\S]*?)\];/);
    assert.ok(list, 'admin-promo-codes.js must keep its VALID_REWARD_TYPES allowlist');
    for (const t of ['vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip']) {
        assert.doesNotMatch(list[1], new RegExp(`['"]${t}['"]`), `an operator must not be able to create a ${t} promo code`);
    }
    assert.doesNotMatch(read('src/components/horses/PromoPanel.jsx'), /['"]vip_days['"]/, 'the /horses promo form must not offer vip_days');
});

test('law: the Reddit /start bonus and the welcome-back offer pay Diamonds and chips, never VIP', async () => {
    const reddit = await import(path.join(ROOT, 'src/lib/redditStart/welcomeBonus.mjs'));
    assert.equal(reddit.REDDIT_START_VIP_DAYS, 0);
    assert.equal(reddit.REDDIT_START_DIAMONDS, 500);
    assert.equal(reddit.REDDIT_START_CHIPS, 25);
    const wb = await import(path.join(ROOT, 'src/lib/promoCampaigns/welcomeBackOffer.mjs'));
    assert.equal(wb.WELCOME_BACK_VIP_DAYS, 0);
    assert.equal(wb.WELCOME_BACK_DIAMONDS, 500);
    assert.equal(wb.WELCOME_BACK_CHIPS, 25);
    assert.doesNotMatch(read('src/lib/promoCampaigns/welcomeBackOffer.mjs'), /reward_type:\s*['"]vip_days['"]/, 'the welcome-back claim row must not carry a VIP reward');
    for (const field of ['subject', 'headline', 'body', 'smsBody']) {
        assert.doesNotMatch(String(wb.DEFAULT_WELCOME_BACK_DRAFT[field]), /vip/i, `welcome-back ${field} must not promise VIP`);
    }
    const doc = read('src/lib/redditStart/document.mjs');
    assert.doesNotMatch(doc, /Days VIP|reward-vip/i, '/start must not promise Days Of VIP');
    assert.doesNotMatch(read('public/start/boot.mjs'), /reward-vip|vipDays/, '/start must not render a VIP reward');
});

test('law: the 30-Day VIP Card welcome popup never opens', () => {
    const ctx = read('src/contexts/AvatarContext.jsx');
    assert.doesNotMatch(ctx, /setShowWelcomeModal\(\s*true\s*\)/, 'its art announces a free 30-Day VIP Card');
    assert.doesNotMatch(stripComments(read('src/components/gates/NewUserWelcomeModal.jsx')), /30-Day VIP/i);
});

test('law: the new-account gift cool down is an account-age window, never a VIP card window', () => {
    const gift = read('pages/api/live/gift.js');
    assert.match(gift, /senderAgeDays\s*<\s*NEW_USER_BLOCK_DAYS/, 'the cool down is measured from account age');
    assert.match(gift, /const NEW_USER_BLOCK_DAYS = 30;/, 'same 30-day window as before');
    assert.doesNotMatch(stripComments(gift), /VIP Card/i);
});

// ── 4. No copy advertises free VIP ─────────────────────────────────────────
//
// Matched on code lines (comments may quote the history and Dan's ruling).
const FREE_VIP_COPY = [
    /free\s+vip(?!\s+(players?|members?|tables?|freerolls?))/i,
    /\bvip\s+(trial|for\s+free)\b/i,
    /\b(30|thirty)[- ]days?\s+(of\s+)?(free\s+)?vip\b/i,
    /\b(1|one)[- ]month\s+(of\s+)?(free\s+)?vip\s+free\b/i,
    /\b(1|one)[- ]month\s+free\s+vip\b/i,
    /\b(30|thirty)-day\s+vip\s+card\b/i,
    /\bvip\s+card\s+(activated|window)\b/i,
    /\bdays\s+vip\b/i,
];
// Status labels shown only to a member who already holds a complimentary term
// from before the ruling (they keep it; nothing is revoked). They describe what
// the member holds, never offer it.
const EXISTING_TERM_LABELS = Object.freeze({
    'pages/hub/settings.js': ["' · Free VIP Month'"],
    'pages/hub/vip-membership/manage.js': ["return 'Free VIP Month'", 'Your free VIP month ends on its own'],
    'pages/hub/diamond-store.js': ['Your Free VIP Runs Until'],
});
const COPY_FILES = [
    ...APP_FILES,
    ...walk('public/start'),
    ...(exists('src/lib/liveHelp/jarvisKnowledgeBase.md') ? ['src/lib/liveHelp/jarvisKnowledgeBase.md'] : []),
];

test('law: no page, email, SMS, knowledge base or SEO copy advertises free VIP', () => {
    const offenders = [];
    for (const file of COPY_FILES) {
        const raw = read(file);
        const lines = (file.endsWith('.md') ? raw : stripComments(raw)).split('\n');
        lines.forEach((code, i) => {
            if (!FREE_VIP_COPY.some((re) => re.test(code))) return;
            if ((EXISTING_TERM_LABELS[file] || []).some((label) => code.includes(label))) return;
            offenders.push(`${file}:${i + 1}: ${code.trim().slice(0, 160)}`);
        });
    }
    assert.deepEqual(offenders, [], `VIP is only ever bought; no copy may offer it free (Dan, 2026-12-17):\n${offenders.join('\n')}`);
});

// ── 5. The database migration keeps its teeth ──────────────────────────────

test('law: migration 20261218045322 removes the free 30-day VIP from profile creation and retires VIP promo codes', () => {
    const dir = 'supabase/migrations';
    const file = fs.readdirSync(path.join(ROOT, dir)).find((f) => f.startsWith('20261218045322_'));
    assert.ok(file, 'the migration that removed free VIP from initialize_player_profile / heal_auth_integrity must exist');
    const sql = read(`${dir}/${file}`);
    const body = (fn) => {
        const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
        assert.ok(start > 0, `${fn} must be replaced`);
        return sql.slice(start, sql.indexOf('$function$;', start));
    };
    for (const fn of ['initialize_player_profile', 'heal_auth_integrity']) {
        const b = body(fn);
        assert.doesNotMatch(b, /INTERVAL\s*'30 days'/i, `${fn} must not date a free VIP term`);
        assert.doesNotMatch(b, /is_vip\s*=/i, `${fn} must not set is_vip on an existing profile`);
        assert.doesNotMatch(b, /vip_expires_at\s*=/i, `${fn} must not set vip_expires_at on an existing profile`);
    }
    assert.match(sql, /post-apply failed: % active promo codes still grant VIP/);
    assert.match(sql, /post-apply failed: a profile''s VIP changed inside this migration/);
});
