/**
 * MAGAZINE WELCOME OFFER LAW (2026-12-25)
 *
 * Root cause: each issue stored its own copy of the inside front cover offer.
 * The offer changed on Dec 17, and the published November issue kept selling
 * the old one ("25 Free Chips + 30-Day Free VIP + 500 Free Diamonds") on the
 * web and in its PDF until it was found by hand on Dec 25.
 *
 *   WO1: one offer, in magazineSchema.mjs, and the compiler prints it from there.
 *   WO2: every issue's house welcome page shows today's offer when it is read,
 *        whatever copy the issue stored; a sold sponsor page is never touched.
 *   WO3: a PDF made with an older offer is stale and is rebuilt and restored.
 *   WO4: no retired offer wording survives in the magazine's source.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    MAGAZINE_WELCOME_OFFER,
    MAGAZINE_WELCOME_PARA_CHARS,
    isHouseWelcomePage,
    normalizeIssueManifest,
    welcomeOfferIsStale,
    welcomeOfferParagraphs,
} from '../src/lib/magazine/magazineSchema.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const OLD_P2 = {
    pageNumber: 2,
    kind: 'house_promo_spread',
    headline: '25 Free Chips + 30-Day Free VIP + 500 Free Diamonds',
    subheadline: 'Join Kings Club (Club Code 25450) On Club Arena And Train With 52 Free Poker Tools',
    byline: 'Exclusive Reader Welcome Package',
    ctaLabel: 'Claim Free Welcome Package',
    ctaUrl: '/auth/signup?promo=1',
    paragraphs: ['Verify your phone to claim 25 free Chips, a 30-day VIP membership and 500 Diamonds.'],
    stats: [{ label: 'VIP Membership', value: '30 Days', detail: 'Full Training & Pro Tools' }],
};

test('WO1: one offer, printed by the compiler from that one place', () => {
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /headline: MAGAZINE_WELCOME_OFFER\.headline/);
    assert.match(compiler, /paragraphs: welcomeOfferParagraphs\(\)/);
    assert.match(compiler, /stats: MAGAZINE_WELCOME_OFFER\.stats/);
    assert.ok(!compiler.includes(MAGAZINE_WELCOME_OFFER.paragraphs[0]), 'the offer text is not copied into the compiler');
    assert.ok(Object.isFrozen(MAGAZINE_WELCOME_OFFER));
});

test('WO2: an old stored offer reads as today\'s offer; a sponsor page is left alone', () => {
    const m = normalizeIssueManifest({ issuePeriod: '2026-11', pages: [{ pageNumber: 1, kind: 'cover' }, OLD_P2] });
    const p2 = m.pages[1];
    assert.equal(p2.headline, MAGAZINE_WELCOME_OFFER.headline);
    assert.equal(p2.byline, MAGAZINE_WELCOME_OFFER.byline);
    assert.deepEqual(p2.paragraphs, welcomeOfferParagraphs());
    assert.equal(p2.stats.length, MAGAZINE_WELCOME_OFFER.stats.length);
    assert.equal(p2.ctaUrl, OLD_P2.ctaUrl, 'the issue keeps its own signup link');
    assert.doesNotMatch(JSON.stringify(m), /30-Day Free VIP|30 Days/);
    const sold = { ...OLD_P2, headline: 'Acme Poker Room', meta: { sponsor: { id: 's1', name: 'Acme', slot: 'inside_front' } } };
    assert.equal(isHouseWelcomePage(sold), false);
    assert.equal(normalizeIssueManifest({ issuePeriod: '2026-11', pages: [sold] }).pages[0].headline, 'Acme Poker Room');
});

test('WO3: a PDF made with an older offer is rebuilt and the issue restored', () => {
    assert.equal(welcomeOfferIsStale([OLD_P2]), true);
    assert.equal(welcomeOfferIsStale([{ ...OLD_P2, headline: MAGAZINE_WELCOME_OFFER.headline }]), false);
    assert.equal(welcomeOfferIsStale(null), false);
    const route = read('pages/api/news/magazine-pdf.js');
    assert.match(route, /const welcomeOfferChanged = welcomeOfferIsStale\(chosen\.manifest_json\?\.pages\);/);
    assert.match(route, /hasValidCachedPdf && !playerStoryWithdrawn && !welcomeOfferChanged/);
    assert.match(route, /playerStoryWithdrawn \|\| welcomeOfferChanged \? \{ manifest_json: manifest \}/);
});

test('WO4: no retired offer wording survives in the magazine source', () => {
    const dir = path.join(root, 'src/lib/magazine');
    for (const f of fs.readdirSync(dir).filter((n) => /\.(mjs|js)$/.test(n))) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        assert.doesNotMatch(src, /30-Day Free VIP|25 Free Chips \+/, `${f} still sells the retired welcome package`);
        assert.doesNotMatch(src, /\$10 VIP/, `${f} names a $10 VIP price`);
    }
});

test('WO5: the offer as printed fits page 2, in every issue, so the release check never finds it running past the page', async () => {
    const { auditMagazineManifest, MAGAZINE_PAGE_BUDGETS } = await import('../src/lib/magazine/magazineQualityGate.mjs');
    assert.equal(MAGAZINE_PAGE_BUDGETS.house_promo_spread.para, MAGAZINE_WELCOME_PARA_CHARS, 'one budget, shared');
    assert.ok(MAGAZINE_WELCOME_OFFER.paragraphs[0].length <= MAGAZINE_WELCOME_PARA_CHARS, 'the offer itself fits: shorten it here if this fails');
    const printed = welcomeOfferParagraphs();
    assert.equal(printed[0], MAGAZINE_WELCOME_OFFER.paragraphs[0], 'the offer terms always print');
    assert.ok(printed.join('').length <= MAGAZINE_WELCOME_PARA_CHARS);
    // December 2026: a stored issue reprinted the two-paragraph offer whole (413 of 400) at the release check.
    const m = normalizeIssueManifest({ issuePeriod: '2026-12', pages: [{ pageNumber: 1, kind: 'front_cover' }, OLD_P2] });
    const { blocking } = auditMagazineManifest(m, {});
    assert.deepEqual(blocking.filter((b) => b.pageNumber === 2 && b.code === 'over_budget'), []);
    assert.doesNotMatch(read('src/lib/magazine/magazineSchema.mjs'), /paragraphs: \[\.\.\.o\.paragraphs\]/, 'no path prints the offer unfitted');
});
