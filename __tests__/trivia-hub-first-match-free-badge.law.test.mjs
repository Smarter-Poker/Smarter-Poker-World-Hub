/**
 * World Hub "First Match Free" badge on the Trivia card (2026-12-22).
 *
 * Dan asked for the Trivia entry card on the World Hub to tell a player when
 * their first PvP match is free. This law pins:
 *
 *  1. The badge shows only for a signed-in account whose authoritative PvP
 *     quote says firstMatchFree.eligible. Ineligible, phone still required,
 *     signed out, PvP not released, a refused or failed quote: no badge.
 *  2. Signed out never sends a request; a failure is never cached for good.
 *  3. The hub and the Trivia lobby share one per-account quote cache.
 *  4. The copy is exactly "First Match Free", Title Case, no emoji, and never
 *     names who or what an opponent is (no human, horse, house or AI words).
 *  5. It belongs to the centred Trivia card, reserves no layout, ignores the
 *     pointer, uses the #SmarterDesign chrome readout and no yellow or gold.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    HUB_FIRST_MATCH_FREE_LABEL,
    hubFirstMatchFreeBadgeView,
    loadHubFirstMatchFreeBadge,
} from '../src/lib/trivia/hubFirstMatchFreeBadge.mjs';
import {
    PVP_QUOTE_CACHE_TTL_MS,
    PVP_QUOTE_PATH,
    readPvpQuote,
    resetPvpQuoteCache,
} from '../src/lib/trivia/pvpQuoteClient.mjs';
import { toPvpQuoteDto } from '../src/lib/trivia/pvpMatchmakingPolicy.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const QUOTE_FIELDS = {
    success: true,
    engine: 'pvp-v2',
    serverNow: '2026-12-22T16:00:00.000Z',
    rulesVersion: 'pvp.standard@2',
    joinsEnabled: true,
    questionCount: 20,
    cancellation: 'search_only_before_match',
    tie: 'stake_refund',
    stakes: [10, 25, 50, 100].map((stake) => ({
        stake, pot: stake * 2, rake: Math.floor(stake * 0.2), possibleReturn: stake * 2 - Math.floor(stake * 0.2), netWin: stake - Math.floor(stake * 0.2),
    })),
};
const eligibleQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0, firstMatchFree: { eligible: true, stake: 10, reason: 'eligible' } });
const usedQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 30, firstMatchFree: { eligible: false, stake: 10 } });
const phoneQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0, firstMatchFree: { eligible: false, stake: 10, reason: 'phone_required' } });
const forgedQuote = toPvpQuoteDto({ ...QUOTE_FIELDS, balance: 0, firstMatchFree: { eligible: true, stake: 7 } });

const respond = (status, payload) => ({ ok: status >= 200 && status < 300, status, json: async () => payload });
function countingFetch(impl) {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, init }); return impl(url, init); };
    return { calls, fetchImpl };
}

test('an eligible signed-in account sees the badge', async () => {
    resetPvpQuoteCache();
    assert.deepEqual(hubFirstMatchFreeBadgeView({ signedIn: true, quote: eligibleQuote }), { label: 'First Match Free', stake: 10 });
    const { calls, fetchImpl } = countingFetch(() => respond(200, eligibleQuote));
    const badge = await loadHubFirstMatchFreeBadge({ accountKey: 'user-eligible', fetchImpl });
    assert.equal(badge?.label, 'First Match Free');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, PVP_QUOTE_PATH, 'eligibility comes from the existing authenticated quote API');
    assert.equal(calls[0].init.method, 'GET');
});

test('an ineligible account sees nothing: used, phone required, forged stake, malformed', async () => {
    for (const quote of [usedQuote, phoneQuote, forgedQuote, null, {}, { firstMatchFree: { eligible: 'true', stake: 10 } }]) {
        assert.equal(hubFirstMatchFreeBadgeView({ signedIn: true, quote }), null);
    }
    resetPvpQuoteCache();
    for (const [i, quote] of [usedQuote, phoneQuote, forgedQuote].entries()) {
        const { fetchImpl } = countingFetch(() => respond(200, quote));
        assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: `user-ineligible-${i}`, fetchImpl }), null);
    }
});

test('signed out sees nothing and sends no request', async () => {
    resetPvpQuoteCache();
    assert.equal(hubFirstMatchFreeBadgeView({ signedIn: false, quote: eligibleQuote }), null);
    assert.equal(hubFirstMatchFreeBadgeView({ quote: eligibleQuote }), null);
    const { calls, fetchImpl } = countingFetch(() => respond(200, eligibleQuote));
    for (const accountKey of [null, undefined, '', 0]) {
        assert.equal(await loadHubFirstMatchFreeBadge({ accountKey, fetchImpl }), null);
    }
    assert.equal(calls.length, 0, 'no quote is read without a signed-in account');
});

test('any failure to load shows nothing and never throws', async () => {
    resetPvpQuoteCache();
    const failures = [
        () => respond(401, { success: false, error: 'authentication_required' }),
        () => respond(503, { success: false, error: 'pvp_unavailable' }),
        () => respond(500, { success: false, error: 'pvp_unavailable' }),
        () => respond(200, { success: false, error: 'rules_unavailable' }),
        () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } }),
        () => { throw new Error('offline'); },
        () => Promise.reject(new Error('aborted')),
    ];
    for (const [i, impl] of failures.entries()) {
        const { fetchImpl } = countingFetch(impl);
        assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: `user-fail-${i}`, fetchImpl }), null, `failure ${i}`);
    }
    // A synchronous throw from the fetch itself is contained too.
    assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: 'user-sync-throw', fetchImpl: () => { throw new Error('boom'); } }), null);
    assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: 'user-no-fetch' }), null);
});

test('a network failure is retried next time; a refusal is remembered for the window', async () => {
    resetPvpQuoteCache();
    let offline = true;
    const { calls, fetchImpl } = countingFetch(() => {
        if (offline) throw new Error('offline');
        return respond(200, eligibleQuote);
    });
    assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: 'user-retry', fetchImpl }), null);
    offline = false;
    assert.equal((await loadHubFirstMatchFreeBadge({ accountKey: 'user-retry', fetchImpl }))?.label, 'First Match Free');
    assert.equal(calls.length, 2);

    const refused = countingFetch(() => respond(503, { success: false, error: 'pvp_unavailable' }));
    await readPvpQuote('user-refused', { fetchImpl: refused.fetchImpl });
    await readPvpQuote('user-refused', { fetchImpl: refused.fetchImpl });
    assert.equal(refused.calls.length, 1, 'a closed feature is not hammered while the Trivia card stays centred');
    await readPvpQuote('user-refused', { fetchImpl: refused.fetchImpl, nowMs: Date.now() + PVP_QUOTE_CACHE_TTL_MS + 1 });
    assert.equal(refused.calls.length, 2, 'the refusal is read again after the window');
});

test('the hub and the lobby share one per-account quote read', async () => {
    resetPvpQuoteCache();
    let resolve;
    const { calls, fetchImpl } = countingFetch(() => new Promise((r) => { resolve = r; }));
    const hub = loadHubFirstMatchFreeBadge({ accountKey: 'user-shared', fetchImpl });
    const lobby = readPvpQuote('user-shared', { fetchImpl });
    resolve(respond(200, eligibleQuote));
    const [badge, quote] = await Promise.all([hub, lobby]);
    assert.equal(calls.length, 1, 'concurrent readers share one request');
    assert.equal(badge?.label, 'First Match Free');
    assert.equal(quote?.firstMatchFree?.eligible, true);
    await readPvpQuote('user-shared', { fetchImpl });
    assert.equal(calls.length, 1, 'a fresh answer is reused');
    const other = countingFetch(() => respond(200, usedQuote));
    assert.equal(await loadHubFirstMatchFreeBadge({ accountKey: 'user-other', fetchImpl: other.fetchImpl }), null, 'another account never reuses this answer');
    assert.equal(other.calls.length, 1);

    const card = read('src/components/trivia/pvp/PvpInviteCard.jsx');
    assert.match(card, /readPvpQuote\(accountKey, \{ fetchImpl: authedFetch \}\)/);
    assert.doesNotMatch(card, /const quoteCache = new Map/, 'no second private cache in the lobby card');
});

test('the copy is exactly First Match Free and never names an opponent type', () => {
    assert.equal(HUB_FIRST_MATCH_FREE_LABEL, 'First Match Free');
    const titleCase = HUB_FIRST_MATCH_FREE_LABEL.split(' ').every((word) => /^[A-Z][a-z]*$/.test(word));
    assert.ok(titleCase, 'Title Case like the rest of the hub');
    const banned = /\bhumans?\b|\bhorses?\b|\bhouse\b|\bAI\b|\bbots?\b|\bcomputer\b|\breal (?:player|person|people)\b/i;
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
    const view = hubFirstMatchFreeBadgeView({ signedIn: true, quote: eligibleQuote });
    assert.doesNotMatch(Object.values(view).join(' '), banned);
    for (const rel of [
        'src/lib/trivia/hubFirstMatchFreeBadge.mjs',
        'src/components/trivia/HubFirstMatchFreeBadge.jsx',
        'src/components/trivia/HubFirstMatchFreeBadge.module.css',
    ]) {
        const src = read(rel);
        assert.doesNotMatch(src, emoji, `${rel} carries no emoji`);
        assert.doesNotMatch(stripComments(src), banned, `${rel} renders no opponent-type word`);
    }
});

test('the badge belongs to the centred Trivia card and is gated on the signed-in account', () => {
    const hub = read('src/world/WorldHub.tsx');
    assert.match(hub, /import HubFirstMatchFreeBadge from '\.\.\/components\/trivia\/HubFirstMatchFreeBadge';/);
    assert.match(hub, /<HubErrorBoundary name="First Match Free Badge" fallback=\{<><\/>\}>\s*<HubFirstMatchFreeBadge active=\{centredCardId === 'trivia'\} accountKey=\{accountId\} \/>/,
        'mounted inside the carousel stage beside the Nightly plate, isolated by an error boundary');
    // The hub home stays free of adverts: nothing new is mounted in pages/hub/index.js.
    assert.doesNotMatch(read('pages/hub/index.js'), /HubFirstMatchFreeBadge/);

    const badge = read('src/components/trivia/HubFirstMatchFreeBadge.jsx');
    assert.match(badge, /if \(active !== true \|\| !accountKey\) return undefined;/, 'no request until the Trivia card is centred for a signed-in account');
    assert.match(badge, /if \(active !== true \|\| !accountKey \|\| !badge\) return null;/, 'nothing renders unless eligible');
    assert.match(badge, /runAfterLoadIdle\(/, 'the quote read never competes with the cold hub load');
    assert.match(badge, /loadHubFirstMatchFreeBadge\(\{ accountKey, fetchImpl: authedFetch \}\)/);
    assert.match(badge, /setBadge\(null\);/, 'a stale badge is cleared when the card or account changes');
});

test('the badge reserves no layout, ignores the pointer and uses no yellow or gold', () => {
    const css = read('src/components/trivia/HubFirstMatchFreeBadge.module.css');
    const rules = stripComments(css);
    assert.match(rules, /position: absolute;/, 'no layout shift when it appears');
    assert.match(rules, /pointer-events: none;/, 'taps and swipes still reach the card');
    assert.match(rules, /chrome-readout\.webp/, 'the #SmarterDesign chrome readout frame shared with the Nightly plate');
    assert.doesNotMatch(rules, /gradient|:hover/);
    assert.doesNotMatch(rules, /\b(?:yellow|gold|goldenrod|amber|khaki|orange)\b/i);
    const hexes = rules.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || [];
    const rgbs = [...rules.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)].map((m) => m.slice(1, 4).map(Number));
    const colours = [
        ...hexes.map((hex) => {
            const h = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1);
            return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
        }),
        ...rgbs,
    ];
    assert.ok(colours.length > 0);
    for (const [r, g, b] of colours) {
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        if (sat < 0.25 || max === min) continue;
        let hue;
        if (max === r) hue = (60 * ((g - b) / (max - min)) + 360) % 360;
        else if (max === g) hue = 60 * ((b - r) / (max - min)) + 120;
        else hue = 60 * ((r - g) / (max - min)) + 240;
        assert.ok(hue < 30 || hue > 75, `rgb(${r}, ${g}, ${b}) reads as yellow or gold (hue ${hue.toFixed(0)})`);
    }
});
