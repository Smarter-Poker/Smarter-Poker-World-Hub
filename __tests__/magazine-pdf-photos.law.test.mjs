/**
 * MAGAZINE PDF PHOTOS LAW (2026-12-10, magazine pass 5)
 *
 * The downloadable PDF printed one picture, the cover, stretched to the page
 * width whatever its shape, and 43 text pages whose body copy was cut to six
 * paragraphs of eight lines each, often mid-sentence.
 *
 *   P1: A photo's size is read from its own JPEG frame header.
 *   P2: Only real photographs (imageRole "photo") from the magazine's own storage
 *       are printed, under the same SSRF allowlist as the cover.
 *   P3: Each photo is fetched once, however many pages name it.
 *   P4: Photos are cropped to fill their box at their own aspect ratio, never
 *       stretched, and a photo prints once in the issue.
 *   P5: Body copy steps its type size down to fit, and when it still cannot fit
 *       it ends on a whole sentence (a decimal like 11.7 is not a sentence end).
 *   P6: A built PDF with photo pages carries the page photos (checked where
 *       jspdf is installed, as in CI).
 *   P7: The PDF is overwritten in place and cached for a day, so every rebuild
 *       stores a versioned link and a reader never downloads yesterday's copy.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builderSrc = fs.readFileSync(path.join(root, 'src/lib/magazine/magazinePdfBuilder.mjs'), 'utf8');
const JPEG_32x18 = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAASACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK6j5YKKKKACiiigAooooA/9k=', 'base64');
const STORE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11';

const fakeFetch = (calls) => async (url) => {
    calls.push(url);
    return {
        ok: true,
        headers: { get: () => 'image/jpeg' },
        arrayBuffer: async () => JPEG_32x18.buffer.slice(JPEG_32x18.byteOffset, JPEG_32x18.byteOffset + JPEG_32x18.byteLength),
    };
};

const mod = await import('../src/lib/magazine/magazinePdfBuilder.mjs');

test('P1: jpegPixelSize reads the frame header', () => {
    assert.deepEqual(mod.jpegPixelSize(JPEG_32x18), { width: 32, height: 18 });
    assert.equal(mod.jpegPixelSize(Buffer.from('not a jpeg')), null);
});

test('P2: only allowlisted real photographs are printed', () => {
    assert.equal(mod.pdfPagePhotoUrl({ imageRole: 'photo', imageUrl: `${STORE}/a-web.jpg` }), `${STORE}/a-web.jpg`);
    assert.equal(mod.pdfPagePhotoUrl({ imageRole: 'art', imageUrl: `${STORE}/a-web.jpg` }), '');
    assert.equal(mod.pdfPagePhotoUrl({ imageRole: 'photo', imageUrl: 'https://evil.example.com/a.jpg' }), '');
    assert.equal(mod.pdfPagePhotoUrl({ imageRole: 'photo', imageUrl: '/images/a.webp' }), '');
});

test('P3: each photo is fetched once', async () => {
    const calls = [];
    const pages = [
        { imageRole: 'photo', imageUrl: `${STORE}/a-web.jpg` },
        { imageRole: 'photo', imageUrl: `${STORE}/a-web.jpg` },
        { imageRole: 'photo', imageUrl: `${STORE}/b-web.jpg` },
        { imageRole: 'spot', imageUrl: `${STORE}/c-web.jpg` },
    ];
    const photos = await mod.fetchMagazinePagePhotos(pages, fakeFetch(calls));
    assert.equal(calls.length, 2);
    assert.equal(photos.size, 2);
    assert.equal(photos.get(`${STORE}/b-web.jpg`).width, 32);
});

test('P4: photos are cropped, not stretched, and print once', () => {
    assert.doesNotMatch(builderSrc, /addImage\(coverJpegDataUri, 'JPEG', 0, 1\.85, PAGE_W, 5\.25\)/);
    assert.match(builderSrc, /function drawPhotoCover\(doc, img, x, y, w, h\)/);
    assert.match(builderSrc, /doc\.clip\(\);/);
    assert.match(builderSrc, /drawPhotoCover\(doc, coverPhoto, 0, 1\.85, PAGE_W, 5\.25\)/);
    assert.match(builderSrc, /!printedPhotoUrls\.has\(photoUrl\)/);
});

test('P5: body copy fits or ends on a whole sentence', () => {
    assert.doesNotMatch(builderSrc, /paragraphs\.slice\(0, 6\)/);
    // A stand-in for jsPDF: 20 characters a line.
    const doc = {
        splitTextToSize: (text) => {
            const out = [];
            for (let i = 0; i < String(text).length; i += 20) out.push(String(text).slice(i, i + 20));
            return out;
        },
    };
    const text = 'He won the main event. The call cost 11.7 big blinds and he made it. Then he left.';
    assert.equal(mod.lastWholeSentencesThatFit(doc, text, 7, 2), 'He won the main event.');
    assert.equal(
        mod.lastWholeSentencesThatFit(doc, text, 7, 4),
        'He won the main event. The call cost 11.7 big blinds and he made it.'
    );
    assert.equal(mod.lastWholeSentencesThatFit(doc, text, 7, 1), '');
});

test('P6: a built PDF carries the page photos', async (t) => {
    const hasJspdf = await import('jspdf').then(() => true, () => false);
    if (!hasJspdf) {
        t.skip('jspdf is not installed here; CI runs this case');
        return;
    }
    const calls = [];
    const pages = Array.from({ length: 8 }, (_, i) => ({
        pageNumber: i + 1,
        kind: i === 0 ? 'front_cover' : i === 7 ? 'back_cover' : 'cover_feature',
        headline: `Page ${i + 1}`,
        paragraphs: ['A short paragraph about the event.'],
        imageRole: i === 0 ? undefined : 'photo',
        imageUrl: i === 0 ? `${STORE}/cover-web.jpg` : `${STORE}/p${i}-web.jpg`,
    }));
    const buf = await mod.buildMagazineIssuePdfBuffer(
        { slug: '2026-11', title: 'Test', pageCount: 8, pages },
        { embedImages: true, fetchImpl: fakeFetch(calls) }
    );
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    const imageObjects = (buf.toString('latin1').match(/\/Subtype \/Image/g) || []).length;
    assert.ok(imageObjects >= 1, 'the PDF embeds images');
    assert.ok(calls.some((u) => u.endsWith('p3-web.jpg')), 'page photos are fetched');
});

test('P7: each rebuilt PDF gets a versioned link', () => {
    const route = fs.readFileSync(path.join(root, 'pages/api/news/magazine-pdf.js'), 'utf8');
    assert.match(route, /uploadedPublicUrl = publicUrl \? `\$\{publicUrl\}\?v=\$\{Date\.now\(\)\}` : null;/);
});
