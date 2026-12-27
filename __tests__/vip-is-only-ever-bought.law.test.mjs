/**
 * LAW: VIP IS ONLY EVER BOUGHT (Dan, 2026-12-17, BINDING).
 *
 * Dan, verbatim, 22:46 CT: "$1 VIP ONLY COVERS EVERYTHING". Earlier the same
 * evening: "eliminate the 'verify your phone number' for one month free vip,
 * that doesn't exist anymore, its $1 VIP Only." and "they can still get 500
 * diamonds for verifying there phone number".
 *
 * The only ways to hold VIP are to buy it WITH MONEY: the $1 first month and
 * the $20 monthly Card subscription (there is no $10 price: Dan, 2026-12-25),
 * card-paid gift terms, and Lifetime by card. DIAMONDS DO NOT BUY VIP (Dan, 2026-12-22; section 7
 * below): the first version of this law listed "paid Diamond terms" as a
 * purchase and allowlisted the Diamond route by name, which is how a Diamond
 * route survived an audit called "VIP is only ever bought". No promotion, signup bonus, welcome-back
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
    // The end of `out`, whitespace runs kept as one. Trimming all of `out` at
    // every slash read each file again from the top: 140 s of a release.
    let tail = '';
    const put = (text) => {
        out += text;
        for (const ch of text) if (/\S/.test(ch) || /\S$/.test(tail)) tail = (tail + ch).slice(-16);
    };
    while (i < src.length) {
        const c = src[i];
        const n = src[i + 1];
        if (quote) {
            put(c);
            if (c === '\\') { put(n ?? ''); i += 2; continue; }
            if (c === quote) quote = null;
            i += 1;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') { quote = c; put(c); i += 1; continue; }
        if (c === '/' && n !== '/' && n !== '*' && /[(,=:[!&|?{};+\-*%<>~^]$|^$|\breturn$|\btypeof$/.test(tail.trimEnd().slice(-7))) {
            // A regex literal: copy it through so a quote inside it cannot
            // open a string.
            let inClass = false;
            put(c); i += 1;
            while (i < src.length && src[i] !== '\n') {
                const r = src[i];
                put(r);
                if (r === '\\') { put(src[i + 1] ?? ''); i += 2; continue; }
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
            while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') put('\n'); i += 1; }
            i += 2;
            continue;
        }
        put(c);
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
    // Stripe card: $1 first month, $20 monthly, yearly; Lifetime by card.
    apply_vip_subscription_projection: ['pages/api/store/webhooks/stripe.js'],
    settle_vip_lifetime_card_purchase_atomic: ['pages/api/store/webhooks/stripe.js'],
    reconcile_vip_lifetime_card_reversal_atomic: ['pages/api/store/webhooks/stripe.js'],
    // Diamond-for-VIP functions. RETIRED 2026-12-22: VIP is bought with money
    // only. The database refuses on its own; naming one anywhere fails here.
    purchase_vip_with_diamonds_atomic: [],
    purchase_vip_with_diamonds_atomic_v2: [],
    purchase_vip_with_diamonds_atomic_v3: [],
    fn_purchase_vip_card: [],
    // Paid gift cards (card only since 2026-12-22), settled and redeemed.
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
    assert.doesNotMatch(read('src/components/horses/PromoPanel.jsx'), /['"]vip_days['"]/, 'the /admin promo form must not offer vip_days');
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
    // The $1 card, shown once to a member whose own free month is over (Dan, 2026-12-26).
    'src/lib/store/vipWeekOffer.mjs': ["title = 'Your Free VIP Month Has Ended'"],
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

// ── 7. VIP is bought with money, never with Diamonds (Dan, 2026-12-22) ─────
//
// A production audit on 2026-12-22 found that Diamonds still bought VIP:
// 2,000 / 20,000 / 50,000 Diamonds on the store page and in Club Arena, and a
// VIP gift a friend redeemed could be paid from the sender's wallet. One
// membership had been sold that way (2026-11-02). It existed because the terms
// were given Diamond prices on 2026-09-05, and because section 2 of this very
// law allowlisted the Diamond route as a "purchase".
//
// The database refuses now (Club Arena migration 20261223045248: the function
// that debited the wallet and wrote the membership answers
// vip_is_only_bought_with_money, a Diamond-paid gift is refused before the
// wallet, and vip_pricing can hold no active row). This section holds the code.

test('law: the Diamond-for-VIP route is a tombstone that reads nothing and grants nothing', () => {
    const route = stripComments(read('pages/api/store/purchase-vip-with-diamonds.js'));
    assert.match(route, /status: 410/, 'the retired route must answer 410');
    assert.match(route, /VIP_IS_ONLY_BOUGHT_WITH_MONEY/);
    for (const forbidden of [/\.rpc\(/, /\.from\(/, /createClient/, /req\.body/, /stripe/i, /diamonds\s*[-+]=|add_diamonds|deduct_diamonds/]) {
        assert.doesNotMatch(route, forbidden, `the retired route must not ${forbidden}`);
    }
});

test('law: no VIP plan is ever marked ready for Diamond checkout', () => {
    const data = stripComments(read('src/data/diamondStoreData.js'));
    const start = data.indexOf('export const VIP_MEMBERSHIP = {');
    assert.ok(start > -1, 'VIP_MEMBERSHIP must stay in src/data/diamondStoreData.js');
    const plans = data.slice(start, data.indexOf('\n};', start));
    assert.doesNotMatch(plans, /diamondCheckoutReady:\s*true/, 'VIP is not sold for Diamonds on any term');
    assert.equal((plans.match(/diamondCheckoutReady:\s*false/g) || []).length, 3, 'monthly, yearly and lifetime each say Diamond checkout is off');
    const catalog = stripComments(read('pages/api/club-arena/store-catalog.js'));
    assert.doesNotMatch(catalog, /diamondCheckoutReady:\s*true/, 'the Club Arena catalog must not publish a Diamond-ready VIP plan');
    assert.match(catalog, /entry\.diamondCheckoutReady !== false/, 'the catalog self-check must treat a Diamond-ready plan as a defect');
});

test('law: no surface offers, reviews or sends a Diamond payment for VIP', () => {
    const RETIRED = [
        /purchase-vip-with-diamonds/,
        /runDiamondPlanPurchase|openVipDiamondReview|vipDiamondCommerceIntent/,
        /Pay With Diamonds Instead/,
        /Lifetime VIP Is Bought With Diamonds/,
        /Every VIP Term Also Accepts Diamonds/,
        /Diamond-funded month/i,
        /Or 2,000 Diamonds For 30 Days/,
        /Card Or 50,000 Diamond/,
        /Pay Diamonds And Send Gift/,
        /Pay Once With A Card Or Diamonds/,
        /Alternative One-Time Diamond Payment/,
    ];
    const ALLOWED = new Set(['pages/api/store/purchase-vip-with-diamonds.js']);
    const offenders = [];
    for (const file of COPY_FILES) {
        if (ALLOWED.has(file)) continue;
        const raw = read(file);
        const text = file.endsWith('.md') ? raw : stripComments(raw);
        for (const re of RETIRED) {
            if (re.test(text)) offenders.push(`${file}: ${re}`);
        }
    }
    assert.deepEqual(offenders, [], `VIP is bought with money only (Dan, 2026-12-22):\n${offenders.join('\n')}`);
});

test('law: a VIP gift is paid by card - the contract builds no Diamond offer and the route refuses one before the database', async () => {
    const { vipGiftOffer } = await import(path.join(ROOT, 'src/lib/store/vipGiftContract.mjs'));
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    const catalog = { monthly: { price: 20 }, yearly: { price: 200 }, lifetime: { price: 500 } };
    for (const plan of ['monthly', 'yearly', 'lifetime']) {
        assert.equal(vipGiftOffer(a, b, plan, 'diamonds', catalog), null, `${plan}: no Diamond gift offer`);
        assert.equal(vipGiftOffer(a, b, plan, 'card', catalog)?.currency, 'usd');
    }
    const route = stripComments(read('pages/api/store/vip-gifts.js'));
    const refusal = route.indexOf("body.method === 'diamonds'");
    const send = route.indexOf("rpc('send_vip_gift_atomic'");
    assert.ok(refusal > 0 && send > refusal, 'vip-gifts.js must refuse a Diamond-paid gift before it reaches the database');
    assert.match(route.slice(refusal, send), /vip_is_only_bought_with_money/);
});

