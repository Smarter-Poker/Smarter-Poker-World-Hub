/**
 * Magazine screen pictures are sent as optimized AVIF or WebP copies.
 *
 * The vaulted -web JPEGs run 100 to 300 KB each and the reader showed them
 * raw, so a phone downloaded the full JPEG for every page. On screen every
 * Supabase picture now goes through Next's image optimizer at 1200 wide; print
 * keeps the master file; an optimizer failure falls back to the raw file once.
 *
 *   LAW S1: magazineScreenImageUrl routes public Supabase objects through
 *           /_next/image at a width next.config allows, and leaves everything
 *           else (data: QR codes, local files, the fallback plate, SVG) alone.
 *   LAW S2: MagImg shows the optimized copy on screen and the raw file in print,
 *           and the error handler tries the raw file once before hiding a figure.
 *   LAW S3: the cover picture is fetched first (fetchPriority high).
 *   LAW S4: the Reader View hero and the archive covers use optimized copies.
 *   LAW S5: the magazine's own raster artwork (the masthead wordmark, a 144 KB
 *           lossless WebP that PageSpeed measured as the heaviest phone
 *           download on Dec 10 2026) goes through the optimizer too, in the
 *           reader and on the newsstand banner, which also shrinks its cover
 *           photograph and retries the raw file once if a copy fails.
 *   LAW S6: a screen picture offers 640, 828 and 1200 wide copies with the
 *           page's drawn width as sizes, so a phone stops fetching the 1200
 *           copy (PageSpeed mobile LCP was 5.7 s); the preload and the
 *           next-spread warm-up use the same srcset so nothing downloads twice.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    MAGAZINE_SCREEN_IMAGE_WIDTH,
    MAGAZINE_SCREEN_IMAGE_WIDTHS,
    MAGAZINE_SCREEN_IMAGE_SIZES,
    magazineScreenImageUrl,
    magazineScreenImageSrcSet,
} from '../src/lib/magazine/magazineSchema.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const renderer = read('src/components/magazine/MagazineSpreadRenderer.js');
const issue = read('pages/hub/magazine/[issue].js');
const archive = read('pages/hub/magazine/index.js');
const nextConfig = read('next.config.js');

const VAULT = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11/b5fd5eb56118d54e6009169d-web.jpg';

test('LAW S1: public Supabase pictures go through the optimizer; everything else is unchanged', () => {
    assert.equal(
        magazineScreenImageUrl(VAULT),
        `/_next/image?url=${encodeURIComponent(VAULT)}&w=1200&q=75`
    );
    assert.equal(magazineScreenImageUrl(VAULT, 640), `/_next/image?url=${encodeURIComponent(VAULT)}&w=640&q=75`);
    assert.equal(magazineScreenImageUrl(`  ${VAULT}  `), magazineScreenImageUrl(VAULT));
    for (const keep of [
        'data:image/png;base64,AAAA',
        '/images/bridge/smarter-poker-wordmark.webp',
        '/images/magazine/sub/logo.webp',
        '/images/magazine/mark.svg',
        '/api/news/email-image?fallback=1&w=960&h=540',
        'https://images.example.com/photo.jpg',
        'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/logo.svg',
        'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/sign/magazine-assets/x.jpg?token=t',
    ]) {
        assert.equal(magazineScreenImageUrl(keep), keep, keep);
    }
    assert.equal(magazineScreenImageUrl(''), '');
    assert.equal(magazineScreenImageUrl(null), '');
    // Every width the magazine asks for must be one the optimizer accepts.
    const sizes = nextConfig.match(/deviceSizes:\s*\[([^\]]+)\]/)[1].split(',').map((n) => Number(n.trim()));
    for (const w of [MAGAZINE_SCREEN_IMAGE_WIDTH, 640]) assert.ok(sizes.includes(w), `deviceSizes must include ${w}`);
    assert.match(nextConfig, /hostname: 'kuklfnapbkmacvwxktbh\.supabase\.co'/);
});

test('LAW S2: screen shows the optimized copy, print the master; a failed copy retries the raw file once', () => {
    const img = renderer.slice(renderer.indexOf('function MagImg('), renderer.indexOf('function MagLink('));
    assert.match(img, /const shown = isPrint\(mode\) \? src : magazineScreenImageUrl\(src\);/);
    assert.match(img, /src=\{shown\}/);
    assert.match(img, /data-raw=\{shown !== src \? src : undefined\}/);
    const handler = renderer.slice(renderer.indexOf('export function handleMagazineImageError'), renderer.indexOf('export function toInternalMagazineHref'));
    assert.match(handler, /if \(el\.dataset\.raw && !el\.dataset\.rawTried\) \{\s*el\.dataset\.rawTried = '1';[\s\S]*?el\.removeAttribute\('srcset'\);\s*el\.src = el\.dataset\.raw;\s*return;\s*\}/);
    assert.ok(handler.indexOf('rawTried') < handler.indexOf("el.dataset.fb = '1'"), 'the raw retry comes before the figure is hidden');
});

test('LAW S3: the cover picture is fetched first', () => {
    assert.match(renderer, /<MagImg src=\{hero\} alt=\{headline\} mode=\{mode\} priority \/>/);
    assert.match(renderer, /fetchPriority=\{priority && !isPrint\(mode\) \? 'high' : undefined\}/);
});

test('LAW S4: the Reader View hero and the archive covers use optimized copies', () => {
    assert.match(issue, /src=\{magazineScreenImageUrl\(readerPicture\)\}/);
    assert.match(archive, /src=\{magazineScreenImageUrl\(iss\.coverImageUrl, 640\) \|\| FALLBACK_MAGAZINE_IMAGE\}/);
});

test('LAW S5: the masthead wordmark and the newsstand cover are sent as optimized copies', () => {
    const mark = '/images/magazine/smarter-poker-wordmark.webp';
    assert.equal(magazineScreenImageUrl(mark), `/_next/image?url=${encodeURIComponent(mark)}&w=1200&q=75`);
    assert.equal(magazineScreenImageUrl(mark, 640), `/_next/image?url=${encodeURIComponent(mark)}&w=640&q=75`);
    // The reader draws the wordmark through MagImg, which optimizes on screen only.
    assert.match(renderer, /<MagImg src=\{WORDMARK\} alt=\{MAGAZINE_MASTHEAD\} className="spm-masthead__wordmark"/);
    assert.doesNotMatch(renderer, /<img[^>]*src=\{(?:WORDMARK|LOGO_LIGHT)\}/);
    const banner = read('src/components/magazine/MagazineNewsstandBanner.js');
    assert.match(banner, /src=\{magazineScreenImageUrl\(photo, 640\)\} onError=\{retryRawImage\(photo\)\}/);
    assert.match(banner, /src=\{magazineScreenImageUrl\(MASTHEAD, 640\)\} onError=\{retryRawImage\(MASTHEAD\)\}/);
    assert.doesNotMatch(banner, /src="\/images\/magazine\//);
    assert.match(banner, /if \(!el \|\| el\.dataset\.rawTried\) return;\s*el\.dataset\.rawTried = '1';\s*el\.src = raw;/);
});

test('LAW S6: screen pictures carry a srcset sized to the page, matched by the preload and the warm-up', () => {
    const sizes = nextConfig.match(/deviceSizes:\s*\[([^\]]+)\]/)[1].split(',').map((n) => Number(n.trim()));
    assert.deepEqual(MAGAZINE_SCREEN_IMAGE_WIDTHS, [640, 828, 1200]);
    for (const w of MAGAZINE_SCREEN_IMAGE_WIDTHS) assert.ok(sizes.includes(w), `deviceSizes must include ${w}`);
    assert.equal(MAGAZINE_SCREEN_IMAGE_SIZES, '(max-width: 800px) 100vw, 760px');
    assert.equal(
        magazineScreenImageSrcSet(VAULT),
        [640, 828, 1200].map((w) => `/_next/image?url=${encodeURIComponent(VAULT)}&w=${w}&q=75 ${w}w`).join(', ')
    );
    for (const none of ['data:image/png;base64,AAAA', 'https://images.example.com/photo.jpg', '', null]) {
        assert.equal(magazineScreenImageSrcSet(none), undefined, String(none));
    }
    const img = renderer.slice(renderer.indexOf('function MagImg('), renderer.indexOf('function MagLink('));
    assert.match(img, /const srcSet = isPrint\(mode\) \? undefined : magazineScreenImageSrcSet\(src\);/);
    assert.match(img, /srcSet=\{srcSet\}\s*sizes=\{srcSet \? MAGAZINE_SCREEN_IMAGE_SIZES : undefined\}/);
    assert.match(issue, /imageSrcSet=\{srcSet\}\s*imageSizes=\{srcSet \? MAGAZINE_SCREEN_IMAGE_SIZES : undefined\}/);
    assert.match(issue, /img\.sizes = MAGAZINE_SCREEN_IMAGE_SIZES;\s*img\.srcset = srcSet;\s*\}\s*img\.src = url;/);
    assert.match(issue, /srcSet=\{magazineScreenImageSrcSet\(readerPicture\)\}\s*sizes=\{MAGAZINE_SCREEN_IMAGE_SIZES\}/);
});
