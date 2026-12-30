/**
 * MAG LAW: The Cover Dan Picked Is The Cover That Goes Out (2026-12-30)
 *
 *   1. An issue with a picked cover gets it after every rebuild, whatever photo
 *      the night's news brought; an issue without one is left alone.
 *   2. The gate stops an issue that lost its picked cover, or whose cover sends
 *      readers to the wrong page.
 *   3. Every listed cover has both files, at the sizes the screen and the press need.
 *   4. Screens, email and the newsstand show the finished page with nothing over it.
 *   5. The PDF and the press file print it as the whole page, from our site only.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { COMMISSIONED_COVERS, applyCommissionedCover, auditCommissionedCover, commissionedCoverUrls, isCommissionedCoverUrl } =
    await import('../src/lib/magazine/commissionedCovers.mjs');
const { MAGAZINE_PAGE_KINDS, isValidIssuePeriod, magazineScreenImageUrl, normalizeIssueManifest } = await import('../src/lib/magazine/magazineSchema.mjs');

const COVER = {
    art: '2031-05-test-cover',
    alt: 'Test cover',
    headline: 'Step Inside: The Future Of The Game',
    subheadline: 'Train, Compete And Find Your Next Game',
    lines: [
        { label: 'New On Smarter.Poker', line: 'What We Added', pageNumber: 2, kind: 'new_on_smarter' },
        { label: 'Champions Board', line: 'Title Winners', pageNumber: 3, kind: 'champions' },
    ],
};
const COVERS = { '2031-05': COVER };
const PHOTO = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2031-05/3d4e5f60718293a4b5c6d7e8-web.jpg';
const issue = (period = '2031-05') => ({
    issuePeriod: period,
    coverHeadline: 'Tonight',
    coverImageUrl: PHOTO,
    coverLines: ['One'],
    pages: [
        { pageNumber: 1, kind: 'front_cover', headline: 'Tonight', imageUrl: PHOTO, masterImageUrl: PHOTO, imageRole: 'photo', imageRights: 'third_party', imageCredit: 'Someone' },
        { pageNumber: 2, kind: 'new_on_smarter' },
        { pageNumber: 3, kind: 'champions' },
    ],
});

test('COVER 1: the picked cover replaces the night photo and survives the normalizer', () => {
    const { web, print } = commissionedCoverUrls(COVER);
    const out = normalizeIssueManifest(applyCommissionedCover(issue(), COVERS));
    const front = out.pages[0];
    assert.equal(out.coverImageUrl, web);
    assert.equal(front.imageUrl, web);
    assert.equal(front.masterImageUrl, print);
    assert.equal(front.imageRole, 'art');
    assert.equal(front.imageRights, 'owned');
    assert.equal(front.imageCredit, '');
    assert.equal(out.coverHeadline, COVER.headline);
    assert.deepEqual(out.coverLines, ['New On Smarter.Poker: What We Added (p. 2)', 'Champions Board: Title Winners (p. 3)']);
    assert.equal(front.meta.commissionedCover.lines.length, 2);
    const other = issue('2031-06');
    assert.equal(applyCommissionedCover(other, COVERS), other);
    // The compiler puts it on last, after art direction has placed that night's photos.
    assert.match(read('src/lib/magazine/magazineCompiler.mjs'), /normalizeIssueManifest\(applyCommissionedCover\(finalizeMagazineIssueManifest\(/);
});

test('COVER 2: a lost cover or a wrong page number stops the issue', () => {
    assert.deepEqual(auditCommissionedCover(applyCommissionedCover(issue(), COVERS), COVERS), []);
    assert.deepEqual(auditCommissionedCover(issue(), COVERS).map((p) => p.code), ['picked_cover_missing']);
    const moved = applyCommissionedCover(issue(), COVERS);
    moved.pages[2] = { pageNumber: 3, kind: 'news_rail' };
    assert.deepEqual(auditCommissionedCover(moved, COVERS).map((p) => p.code), ['cover_line_page']);
    assert.deepEqual(auditCommissionedCover(issue('2031-06'), COVERS), []);
    assert.match(read('src/lib/magazine/magazineQualityGate.mjs'), /auditCommissionedCover\(manifest\)\) block\(1,/);
});

test('COVER 3: every listed cover has both files at the right size', async () => {
    const { jpegPixelSize } = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    for (const [period, cover] of Object.entries(COMMISSIONED_COVERS)) {
        assert.ok(isValidIssuePeriod(period), period);
        assert.ok(cover.art.startsWith(`${period}-`), `${cover.art} is named for its issue`);
        assert.ok(cover.alt && cover.headline && cover.subheadline);
        for (const l of cover.lines) assert.ok(MAGAZINE_PAGE_KINDS.includes(l.kind), `${l.label} names a real page kind`);
        const file = (size) => fs.readFileSync(path.join(ROOT, `public/images/magazine/covers/${cover.art}-${size}.jpg`));
        const web = file('web');
        assert.equal(jpegPixelSize(web).width, 1200);
        assert.ok(web.length < 700_000, 'the screen copy stays light');
        const print = file('print');
        const px = jpegPixelSize(print);
        assert.ok(px.width >= 2588 && px.height >= 3338, 'the page with its bleed prints at 300 dpi');
        assert.ok(print.length < 8 * 1024 * 1024, 'the PDF builder can load it');
    }
});

test('COVER 4: every screen shows the finished page with nothing over it', async () => {
    const { web } = commissionedCoverUrls(COVER);
    assert.equal(magazineScreenImageUrl(web, 640), `/_next/image?url=${encodeURIComponent('/images/magazine/covers/2031-05-test-cover-web.jpg')}&w=640&q=75`);
    assert.equal(isCommissionedCoverUrl(PHOTO), false);
    assert.equal(isCommissionedCoverUrl('https://evil.example.com/images/magazine/covers/a-web.jpg'), false);
    assert.equal(isCommissionedCoverUrl('https://smarter.poker/images/magazine/covers/../a-web.jpg'), false);
    const renderer = read('src/components/magazine/MagazineSpreadRenderer.js');
    const branch = renderer.slice(renderer.indexOf('if (hero && isCommissionedCoverUrl(hero))'), renderer.indexOf('<div className="spm-shade-top" />'));
    assert.match(branch, /spm-cover-spot/);
    assert.doesNotMatch(branch, /spm-masthead|spm-cover-story/);
    assert.match(read('src/components/magazine/MagazineNewsstandBanner.js'), /const designed = isCommissionedCoverUrl\(photo\);/);
    assert.match(read('src/lib/magazine/magazineEmailRenderer.mjs'), /if \(isCommissionedCoverUrl\(clean\)\) return clean;/);
});

test('COVER 5: the PDF fetches it from our site only and prints it as the whole page', async () => {
    const { isAllowedCommissionedCoverUrl } = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    const { print } = commissionedCoverUrls(COVER);
    assert.equal(isAllowedCommissionedCoverUrl(print), true);
    for (const bad of ['', '/images/magazine/covers/a-print.jpg', print.replace('https:', 'http:'), `${print}?x=1`, print.replace('smarter.poker', 'smarter.poker.evil.com')]) {
        assert.equal(isAllowedCommissionedCoverUrl(bad), false, bad);
    }
    assert.match(read('src/lib/magazine/magazinePdfBuilder.mjs'), /drawPhotoCover\(doc, coverPhoto, 0, 0, PAGE_W, PAGE_H\) === 'photo'\) return;/);
});
