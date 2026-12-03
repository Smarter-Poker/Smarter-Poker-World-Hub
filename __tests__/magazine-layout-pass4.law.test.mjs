/**
 * PHASE 2 LAW SUITE - MAGAZINE LAYOUT PASS 4 (STORY PAGES NEVER PRINT HALF BLANK)
 *
 * The live audit of /hub/magazine/2026-11 (2026-12-03) found continued story
 * pages with no picture printing a half blank column. Future issues get:
 *
 *   LAW 1: Every page of a cover or secondary story asks the vault for a
 *          related photo of its own, not only the opener and one inside page.
 *   LAW 2: A story page with no stat box gets up to three numbers the story
 *          states outright ("4,172 Entries", "$750,000 Guarantee"), each
 *          labelled by the noun that follows it in the copy. A number with no
 *          plain noun after it, a year, or a lone number prints nothing.
 *   LAW 3: Benchmark rules (top magazines' print and digital editions): every
 *          story photo prints its credit, the flipbook has a spread thumbnail
 *          strip one tap away, and every reader control is a 44px touch target.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickStoryStats } from '../src/lib/magazine/magazineArtDirection.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const artSrc = fs.readFileSync(path.join(REPO, 'src/lib/magazine/magazineArtDirection.mjs'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');
const readerSrc = fs.readFileSync(path.join(REPO, 'pages/hub/magazine/[issue].js'), 'utf8');

test('LAW 1: every page of a cover or secondary story asks for a related photo', () => {
    assert.match(
        artSrc,
        /ri === 0 \|\| p\.kind === 'cover_feature' \|\| p\.kind === 'secondary_feature' \|\| p\.kind\.startsWith\('capture_the_moment'\)/
    );
    assert.doesNotMatch(artSrc, /p\.kind === 'cover_feature' && ri === 2/);
});

test('LAW 2: a story page states its own numbers, labelled by the copy', () => {
    assert.deepEqual(
        pickStoryStats(['The $750,000 Mini Main guarantee was crushed as 4,172 entries poured in during August.']),
        [
            { value: '$750,000', label: 'Guarantee' },
            { value: '4,172', label: 'Entries' },
        ]
    );
    assert.deepEqual(pickStoryStats(['A venue-record 1,824 entries topped the $1.5 million guarantee.']), [
        { value: '1,824', label: 'Entries' },
        { value: '$1.5M', label: 'Guarantee' },
    ]);
});

test('LAW 2: years, unlabelled numbers and a lone number print no stat box', () => {
    assert.deepEqual(pickStoryStats(['He has 20 years in the game and 3 bracelets.']), []);
    assert.deepEqual(pickStoryStats(['The 2025 Series drew 900 entries.']), []);
    assert.deepEqual(pickStoryStats(['Maxwell Guo won $386,231.']), []);
});

test('LAW 2: the stat box goes on story pages that have none, through the editorial hygiene pass', () => {
    assert.match(artSrc, /if \(!\(Array\.isArray\(p\.stats\) && p\.stats\.length\)\) p\.stats = pickStoryStats\(p\.paragraphs \|\| \[\]\);/);
});

test('LAW 3: a story photo carries its credit from the vault byline', () => {
    assert.match(artSrc, /credit: stripMagazineDashes\(String\(row\.author_byline/);
    assert.match(artSrc, /p\.imageCredit = pick\.role === 'photo'/);
    assert.match(rendererSrc, /credit=\{cleanText\(page\?\.imageCredit\) \? `Photo: \$\{cleanText\(page\.imageCredit\)\}` : ''\}/);
});

test('LAW 3: the flipbook has a spread thumbnail strip with small optimized pictures', () => {
    assert.match(readerSrc, /className="sp-mag-thumbs" aria-label="Magazine Spread Thumbnails"/);
    assert.match(readerSrc, /aria-current=\{sIdx === boundedSpreadIndex \? 'true' : undefined\}/);
    assert.match(readerSrc, /return optimizedImageUrl\(url, 256\);/);
    assert.match(readerSrc, /if \(el && el\.complete && !el\.naturalWidth\) el\.style\.visibility = 'hidden';/);
    assert.match(readerSrc, /loading="lazy"/);
});

test('LAW 3: every reader control is a 44px touch target', () => {
    assert.match(
        readerSrc,
        /\.sp-mag-toolbar-actions button, \.sp-mag-flipbook-nav button, \.sp-mag-toc-drawer button, \.sp-mag-thumbs button \{ min-height: 44px; \}/
    );
    assert.match(readerSrc, /className="sp-mag-toc-drawer"/);
    assert.match(readerSrc, /className="sp-mag-flipbook-nav"/);
});

test('LAW 3: strategy answer options and the closing note scale with the copyfit', () => {
    const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
    assert.match(css, /\.spm-option \{\n    font-size: calc\(2\.1cqw \* var\(--spm-fit, 1\)\);/);
    assert.match(css, /\.spm-caption--note \{\n    font-size: calc\(1\.6cqw \* var\(--spm-fit, 1\)\);/);
});

test('LAW 3: test questions never shrink under the answer key, which prints upside down', () => {
    const quiz = rendererSrc.slice(rendererSrc.indexOf('function TheTestQuizLayout'), rendererSrc.indexOf('function DirectoryGridLayout'));
    assert.match(quiz, /className="spm-stack spm-stack--keep"/);
    assert.match(quiz, /className="spm-answer-key__body"/);
    const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
    assert.match(css, /\.spm-answer-key__body \{\n    transform: rotate\(180deg\);/);
});

test('LAW 3: a crowded page drops its QR block before it clips copy', () => {
    assert.doesNotMatch(rendererSrc, /<div className="spm-push">/);
    assert.match(rendererSrc, /<div className="spm-push" data-spm-optional="3">/);
});

test('LAW 3: a house ad never pushes its QR off the page; the art gives up height', () => {
    const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
    assert.match(css, /\.spm-ad__art \{\n    flex: 1 1 38%;\n    height: auto;\n    min-height: 14%;/);
    assert.match(css, /\.spm-ad__body \{\n    flex: 0 0 auto;\n\}/);
});

// Root cause of the blank thumbnails (Dec 3, 2026): Next 16 answers 400 for any
// /_next/image quality not listed in images.qualities (default [75]). Every
// optimizer URL written in source must use an allowed quality.
test('LAW 4: every hand-built /_next/image URL uses a quality next.config allows', () => {
    const cfg = fs.readFileSync(path.join(REPO, 'next.config.js'), 'utf8');
    const listed = cfg.match(/qualities:\s*\[([^\]]*)\]/);
    const allowed = listed ? listed[1].split(',').map((n) => Number(n.trim())).filter(Boolean) : [75];
    const bad = [];
    const walk = (dir) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) { if (ent.name !== 'node_modules' && !ent.name.startsWith('.')) walk(full); continue; }
            if (!/\.(m?js|jsx|tsx?)$/.test(ent.name)) continue;
            const src = fs.readFileSync(full, 'utf8');
            for (const m of src.matchAll(/_next\/image\?url=[^`'"\n]*?&q=(\d+)/g)) {
                if (!allowed.includes(Number(m[1]))) bad.push(`${path.relative(REPO, full)}: q=${m[1]}`);
            }
            for (const m of src.matchAll(/function optimizedImageUrl\([^)]*quality = (\d+)/g)) {
                if (!allowed.includes(Number(m[1]))) bad.push(`${path.relative(REPO, full)}: default quality ${m[1]}`);
            }
        }
    };
    walk(path.join(REPO, 'pages'));
    walk(path.join(REPO, 'src'));
    assert.deepEqual(bad, [], `qualities allowed: ${allowed.join(', ')}`);
});
