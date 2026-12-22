/**
 * Magazine print laws (Dan, 2026-12-22).
 *
 *   PRINT 1  Every page photo carries its print rights from the vault: ours
 *            (a Smarter.Poker source), licensed (recorded on the vault row) or
 *            someone else's. The manifest keeps them.
 *   PRINT 2  The press edition prints a photo only when it is cleared AND sharp
 *            at 300 dpi in its box; anything else becomes our own vector art,
 *            with no outlet credit or caption, and the preflight says why.
 *   PRINT 3  The press edition's vector colour is CMYK.
 *
 * Why it broke: the vault kept no rights at all, so an outlet's photo and our
 * own art looked the same to the printer; the press PDF printed whatever web
 * photo it had (masters stop at 2400 px, about 286 dpi across a full page and
 * inside pages used 1200 px crops); and every colour went out as RGB.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const JPEG_32x18 = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAASACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK6j5YKKKKACiiigAooooA/9k=', 'base64');
const STORE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11';

/** The same tiny JPEG with its frame header saying 3600 x 2400: "sharp" to the size check. */
function bigJpeg() {
    const b = Buffer.from(JPEG_32x18);
    for (let i = 0; i < b.length - 9; i += 1) {
        if (b[i] === 0xff && b[i + 1] === 0xc0) {
            b.writeUInt16BE(2400, i + 5);
            b.writeUInt16BE(3600, i + 7);
            break;
        }
    }
    return b;
}

test('PRINT 1: print rights come from the vault and survive the manifest', async () => {
    const A = await import('../src/lib/magazine/magazineArtDirection.mjs');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news' }), 'third_party');
    assert.equal(A.vaultPhotoRights({ source_type: 'live_event' }), 'third_party');
    assert.equal(A.vaultPhotoRights({ source_type: 'video_library' }), 'third_party', 'a video frame belongs to its maker');
    assert.equal(A.vaultPhotoRights({ source_type: 'kings_club_tournament' }), 'owned');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news', metadata_json: { rights: 'licensed' } }), 'licensed');
    assert.equal(A.vaultPhotoRights({ source_type: 'poker_news', metadata_json: { rights: 'free' } }), 'third_party', 'only owned or licensed clear a photo');
    const S = await import('../src/lib/magazine/magazineSchema.mjs');
    const kept = S.normalizeIssueManifest({ pages: [{ pageNumber: 1, kind: 'front_cover', imageRole: 'photo', imageUrl: `${STORE}/a.jpg`, imageRights: 'licensed' }] });
    assert.equal(kept.pages[0].imageRights, 'licensed', 'the manifest keeps the rights');
    const dropped = S.normalizeIssueManifest({ pages: [{ pageNumber: 1, kind: 'front_cover', imageRights: 'mine' }] });
    assert.equal(dropped.pages[0].imageRights, '');
    const art = read('src/lib/magazine/magazineArtDirection.mjs');
    assert.match(art, /p\.imageRights = pick\.role === 'photo' \? ledger\.get\(magazineImageAssetKey\(pick\.url\)\)\?\.rights \|\| 'third_party' : '';/, 'unknown is someone else\u2019s');
});

test('PRINT 2 and 3: the press edition prints cleared, sharp photos only, in CMYK vector colour', async (t) => {
    const P = await import('../src/lib/magazine/magazinePdfBuilder.mjs');
    assert.equal(P.PRESS_MIN_DPI, 300);
    assert.equal(Math.round(P.effectivePhotoDpi({ width: 2400, height: 1600 }, 8.625, 5.375)), 278, 'a 2400 px master is not sharp across the cover');
    assert.ok(P.effectivePhotoDpi({ width: 3600, height: 2400 }, 8.625, 5.375) >= 300);
    assert.deepEqual(P.rgbToCmyk(0, 0, 0), [0, 0, 0, 1]);
    assert.deepEqual(P.rgbToCmyk(255, 255, 255), [0, 0, 0, 0]);
    assert.deepEqual(P.rgbToCmyk(9, 24, 40), [0.775, 0.4, 0, 0.843]);
    assert.equal(P.pressPhotoCleared({ imageRights: 'owned' }), true);
    assert.equal(P.pressPhotoCleared({ imageRights: 'third_party' }), false);
    assert.equal(P.pressPhotoCleared({}), false);
    const s = P.summarizePressReport([
        { page: 1, decision: 'house_art', reason: 'rights' },
        { page: 6, decision: 'house_art', reason: 'resolution', dpi: 120 },
        { page: 7, decision: 'photo', dpi: 310 },
    ]);
    assert.deepEqual([s.photos, s.houseArt, s.heldForRights, s.heldForResolution, s.vectorColor], [1, 2, 1, 1, 'cmyk']);

    const src = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.match(src, /function drawPhotoCover\(doc, img, x, y, w, h\) \{\n    if \(doc\.__smarterPress\) \[x, y, w, h\] = extendBoxToBleed\(x, y, w, h\);\n    if \(doc\.__smarterPress\) \{/, 'the press check sits in the one function every photo goes through');
    assert.match(src, /if \(drawn === 'art'\) return below \+ 0\.08;/, 'house art carries no outlet credit or caption');
    assert.match(src, /const pressCover = coverPhoto && pressPhotoCleared\(page\) \? coverPhoto : PRESS_HOUSE_ART;/);
    assert.match(src, /press && photo && !pressPhotoCleared\(page\) \? PRESS_HOUSE_ART : photo/);
    const route = read('pages/api/news/magazine-pdf.js');
    assert.match(route, /res\.setHeader\('X-Press-Preflight'/);

    const hasJspdf = await import('jspdf').then(() => true, () => false);
    if (!hasJspdf) {
        t.skip('jspdf is not installed here; CI builds the press file');
        return;
    }
    const big = bigJpeg();
    const fetchImpl = async (url) => {
        const body = /sharp/.test(url) ? big : JPEG_32x18;
        return { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
    };
    const pages = Array.from({ length: 8 }, (_, i) => ({
        pageNumber: i + 1,
        kind: i === 0 ? 'front_cover' : i === 7 ? 'back_cover' : 'cover_feature',
        headline: `Page ${i + 1}`,
        paragraphs: ['A short paragraph about the event.'],
        imageRole: i === 0 || i === 7 ? undefined : 'photo',
        imageCredit: 'PokerNews',
        imageRights: i === 1 ? 'third_party' : 'owned',
        imageUrl: i === 0 ? `${STORE}/cover-web.jpg` : i === 2 ? `${STORE}/p2-sharp.jpg` : `${STORE}/p${i}-web.jpg`,
    }));
    const buf = await P.buildMagazineIssuePdfBuffer({ slug: '2026-11', title: 'Test', pageCount: 8, pages }, { embedImages: true, fetchImpl, press: true });
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    const r = buf.pressReport;
    const byPage = new Map(r.pages.map((e) => [e.page, e]));
    assert.equal(byPage.get(2).reason, 'rights', 'someone else\u2019s photo never goes to the printer');
    assert.equal(byPage.get(3).decision, 'photo', 'an owned, sharp photo prints');
    assert.equal(byPage.get(4).reason, 'resolution', 'an owned but soft photo becomes our art');
    assert.equal(byPage.get(1).decision, 'house_art', 'the cover is never an empty box');
    assert.equal(r.vectorColor, 'cmyk');
    const reader = await P.buildMagazineIssuePdfBuffer({ slug: '2026-11', title: 'Test', pageCount: 8, pages }, { embedImages: true, fetchImpl });
    assert.equal(reader.pressReport, undefined, 'the reader PDF is unchanged');
});
