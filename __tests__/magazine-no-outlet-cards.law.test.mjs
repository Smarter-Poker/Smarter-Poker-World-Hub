/**
 * MAG LAW: Another Outlet's Advertisement Never Prints
 *
 * On December 30, 2026 the December cover was a Pokerfuse share card: a poster
 * with that site's name, logo, address and headline on it. Every Pokerfuse story
 * reaches us with its card as the picture (18 of 18 in December), the vault kept
 * it as a photograph, and the biggest story of the month carried it to page 1.
 *
 *   1. A share card is recognized by its address, its mirrored address, its size
 *      or the harvester's flag; a real outlet photograph is not.
 *   2. The vault refuses to keep one, and the harvester never asks for one.
 *   3. The compiler prints it on no page, by no route, even when it leads.
 *   4. The quality gate blocks it on the cover and on every inside page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { isOutletShareCardUrl, isShareCardSize, isOutletShareCardVaultRecord, isVanguardPlateVaultRecord } = await import(
    '../src/lib/magazine/magazineSchema.mjs'
);

const STORE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public';
const MIRROR = `${STORE}/images/news-mirror`;
const photo = (hex) => ({
    vaulted_image_url: `${STORE}/magazine-assets/2031-12/${hex}-web.jpg`,
    vaulted_master_url: `${STORE}/magazine-assets/2031-12/${hex}-master.jpg`,
});
const CARD_HEX = '5f460cd9ac4aba3170e63edd';
const card = (over = {}) => ({
    id: 'v-card',
    issue_period: '2031-12',
    section: 'cover_candidate',
    source_type: 'poker_news',
    source_id: 'card-1',
    author_byline: 'Pokerfuse',
    headline: 'Paradise Festival Crowns A Record Main Event Champion',
    body_text: ['one', 'two', 'three'].map((n) => `The festival drew a record field on day ${n}, and the room stayed full until the last hand of the night was dealt.`).join('\n\n'),
    original_image_url: `${MIRROR}/pokerfuse.com/aa8e2cd2c8f9e0746da8f7406f29df4c`,
    ...photo(CARD_HEX),
    image_width: 1200,
    image_height: 630,
    metadata_json: { usedFallbackImage: false },
    editorial_score: 99,
    ...over,
});
const story = (i, over = {}) => ({
    id: `v-${i}`,
    issue_period: '2031-12',
    section: i < 4 ? 'feature_story' : 'news_brief',
    source_type: 'poker_news',
    source_id: `s-${i}`,
    author_byline: 'PokerNews',
    headline: `${['Harbor', 'Prairie', 'Canyon', 'Summit', 'Lakeside', 'Redwood', 'Desert', 'Island', 'Capital', 'Border'][i]} Room Opens Its Winter Series`,
    body_text: ['first', 'second', 'third'].map((n) => `Players filled the ${n} flight early, and the floor added tables twice before the dinner break ended for everyone.`).join('\n\n'),
    original_image_url: `${MIRROR}/pnimg.net/${String(i).padStart(32, '0')}`,
    ...photo(`3d4e5f60718293a4b5c6d7e${i}`),
    image_width: 2400,
    image_height: 1600,
    metadata_json: { usedFallbackImage: false },
    editorial_score: 60 - i,
    ...over,
});

test('CARD 1: a share card is told from a photograph', () => {
    for (const u of [
        'https://pokerfuse.com/share/pf/27018/33003e05c306.jpg',
        `${MIRROR}/pokerfuse.com/aa8e2cd2c8f9e0746da8f7406f29df4c`,
        '//www.pokerfuse.com/share/pf/1/a.jpg',
        `${MIRROR}/upswingpoker.com/61e90c7c7a8fea64aeece499f005a106`,
        'https://example-outlet.com/og-image/story-12.png',
        'https://example-outlet.com/opengraph/story-12',
    ]) assert.equal(isOutletShareCardUrl(u), true, u);
    for (const u of [
        'https://pnimg.net/w/articles/0/6b0/8f8d10cfc1.jpg',
        `${MIRROR}/media.poker.org/040835942e1994b8d76f78e7dcb2c413`,
        'https://media.poker.org/prod/images/article_landscape/09c7431b908b-124.jpg',
        'https://smarter.poker/api/og/magazine-card?issue=2031-12',
        '/images/magazine/smarter-poker-wordmark.webp',
        '',
        null,
    ]) assert.equal(isOutletShareCardUrl(u), false, String(u));
    assert.equal(isShareCardSize(1200, 630), true);
    assert.equal(isShareCardSize(2400, 1260), true);
    // Sizes real outlet photographs arrived at in November and December.
    for (const [w, h] of [[1200, 640], [1200, 797], [1008, 566], [1000, 536], [2400, 1288], [2400, 1600], [1600, 900], [600, 400]])
        assert.equal(isShareCardSize(w, h), false, `${w}x${h}`);

    assert.equal(isOutletShareCardVaultRecord(card()), true);
    assert.equal(isOutletShareCardVaultRecord(card({ original_image_url: 'https://new-outlet.com/p/9.jpg' })), true, 'size alone');
    assert.equal(isOutletShareCardVaultRecord(card({ original_image_url: '', image_width: 1600, image_height: 2000, metadata_json: { outletShareCard: true } })), true, 'flag');
    assert.equal(
        isOutletShareCardVaultRecord(story(1, { original_image_url: `${MIRROR}/upswingpoker.com/61e90c7c7a8fea64aeece499f005a106`, image_width: 900, image_height: 509 })),
        true,
        "a rival's course banner at a photograph's size"
    );
    assert.equal(isOutletShareCardVaultRecord(story(1)), false);
    assert.equal(isOutletShareCardVaultRecord({ source_type: 'platform_update', image_width: 1200, image_height: 630 }), false, 'our own card is ours');
    assert.equal(isVanguardPlateVaultRecord(card()), true, 'every existing photo rule treats it as no photo');
});

test('CARD 2: the harvester never asks for one, and the vault refuses one by size', () => {
    const src = read('src/lib/magazine/vaultHarvester.mjs');
    const calls = src.split('await vaultMagazineImage(client, {').slice(1).map((c) => c.slice(0, 700));
    const outletCalls = calls.filter((c) => /sourceUrl:[^\n]*image_url/.test(c));
    assert.equal(outletCalls.length, 2, 'every outlet picture path is known to this law');
    for (const c of outletCalls) {
        assert.match(c, /!isOutletShareCardUrl\(/);
        assert.match(c, /refuseShareCards: true/);
    }
    assert.equal((src.match(/outletShareCard:/g) || []).length, 2);
    assert.match(read('src/lib/magazine/imageVault.mjs'), /if \(refuseShareCards && isShareCardSize\(w, h\)\)/);
});

test('CARD 3: the compiler prints it on no page, even when its story leads the month', async () => {
    const { buildMagazineManifestFromVault } = await import('../src/lib/magazine/magazineCompiler.mjs');
    for (const lead of [card(), card({ section: 'news_brief' }), card({ is_pinned: true })]) {
        const vaultItems = [lead, ...Array.from({ length: 10 }, (_, i) => story(i))];
        const manifest = buildMagazineManifestFromVault({ issueNumber: 2, volumeNumber: 1, issuePeriod: '2031-12', vaultItems, overrides: { nowMs: Date.UTC(2026, 11, 30) } });
        const printed = JSON.stringify(manifest);
        assert.ok(!printed.includes(CARD_HEX), `card printed (${lead.section})`);
        assert.ok(!printed.includes('news-mirror/pokerfuse.com'), 'the source picture is no way round');
        assert.match(manifest.coverImageUrl, /3d4e5f60718293a4b5c6d7e\d-web\.jpg$/, 'the cover still carries a real photo');
    }
});

test('CARD 4: the quality gate blocks one on the cover and on an inside page', async () => {
    const { auditMagazineManifest } = await import('../src/lib/magazine/magazineQualityGate.mjs');
    const url = photo(CARD_HEX).vaulted_image_url;
    const page = (n, kind, imageUrl) => ({ pageNumber: n, kind, headline: 'A Page', imageRole: 'photo', imageUrl, masterImageUrl: imageUrl, items: [], paragraphs: [] });
    const run = (cover, inside) =>
        auditMagazineManifest({ issuePeriod: '2031-12', coverImageUrl: cover, coverLines: [], pages: [page(1, 'front_cover', cover), page(2, 'cover_feature', inside)] }, { vaultItems: [card(), story(1), story(2)], now: new Date(Date.UTC(2026, 11, 30)) });
    const good1 = photo('3d4e5f60718293a4b5c6d7e1').vaulted_image_url;
    const good2 = photo('3d4e5f60718293a4b5c6d7e2').vaulted_image_url;
    const hits = (r) => r.blocking.filter((i) => i.code === 'outlet_card').map((i) => i.pageNumber);
    assert.ok(hits(run(url, good2)).includes(1));
    assert.ok(hits(run(good1, url)).includes(2));
    assert.deepEqual(hits(run(good1, good2)), []);
});
