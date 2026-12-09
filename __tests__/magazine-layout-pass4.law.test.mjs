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
    // Pass 4 (benchmark rule 16): video frames carry their channel too.
    assert.match(artSrc, /pick\.role === 'photo' \|\| pick\.role === 'video'/);
    assert.match(rendererSrc, /credit=\{photoCredit\(page\)\} \/>/);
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

// LAW 5: a long contents list fits its page. Live Dec 3, 2026: contents page 4
// lost Inside Smarter.Poker (p18) off the foot and page 5 cut the Weekly Wire
// entry, because the page numbers, decks and section labels did not shrink
// with the copyfit and the floor stopped at 0.86.
const rendererSrc5 = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');
function loadCopyfit5() {
    const a = rendererSrc5.indexOf('// COPYFIT_START');
    const b = rendererSrc5.indexOf('// COPYFIT_END');
    assert.ok(a >= 0 && b > a);
    const code = rendererSrc5.slice(rendererSrc5.indexOf('\n', a) + 1, b).replace(/^export /gm, '');
    return new Function(`${code}\nreturn { fitMagazineBody, MAGAZINE_FIT_MIN, MAGAZINE_FIT_FLOOR_LIMIT };`)();
}
function fakePage({ textHeight, clientHeight, fitMin, optional = [] }) {
    const props = {};
    const opt = optional.map((o) => ({ dataset: { spmOptional: String(o.rank) }, style: { display: '' }, height: o.height }));
    const fit = () => Number(props['--spm-fit'] || 1);
    const body = {
        dataset: fitMin ? { spmFitMin: String(fitMin) } : {},
        style: { setProperty: (k, v) => (props[k] = v) },
        get clientHeight() {
            return clientHeight;
        },
        get scrollHeight() {
            return textHeight * fit() + opt.filter((o) => o.style.display !== 'none').reduce((t, o) => t + o.height, 0);
        },
        querySelector: () => null,
        querySelectorAll: (sel) => (sel === '[data-spm-optional]' ? opt : []),
    };
    return { body, opt };
}

test('LAW 5: a page with its own floor shrinks below 0.86 only after its optional blocks drop', () => {
    const { fitMagazineBody } = loadCopyfit5();
    // 1000 x 0.86 = 860 > 800 even with the picture gone, so the floor applies: 1000 x 0.8 = 800.
    const { body, opt } = fakePage({ textHeight: 1000, clientHeight: 800, fitMin: 0.72, optional: [{ rank: 20, height: 150 }] });
    const out = fitMagazineBody(body, 1000);
    assert.equal(out.scale, 0.8);
    assert.equal(opt[0].style.display, 'none', 'the contents picture goes before the text drops below 0.86');
});

test('LAW 5: a page that fits at 0.86 without its picture never uses the lower floor', () => {
    const { fitMagazineBody, MAGAZINE_FIT_MIN } = loadCopyfit5();
    const { body, opt } = fakePage({ textHeight: 900, clientHeight: 800, fitMin: 0.72, optional: [{ rank: 20, height: 150 }] });
    const out = fitMagazineBody(body, 1000);
    assert.ok(out.scale >= MAGAZINE_FIT_MIN, `scale ${out.scale}`);
    assert.equal(opt[0].style.display, 'none');
});

test('LAW 5: a page without its own floor keeps the standard minimum, and no floor goes below 0.7', () => {
    const { fitMagazineBody, MAGAZINE_FIT_MIN, MAGAZINE_FIT_FLOOR_LIMIT } = loadCopyfit5();
    assert.equal(fitMagazineBody(fakePage({ textHeight: 1000, clientHeight: 800 }).body, 1000).scale, MAGAZINE_FIT_MIN);
    assert.equal(MAGAZINE_FIT_FLOOR_LIMIT, 0.7);
    assert.equal(fitMagazineBody(fakePage({ textHeight: 2000, clientHeight: 800, fitMin: 0.3 }).body, 1000).scale, 0.7);
});

test('LAW 5: the contents pages set a 0.72 floor and every part of an entry scales with the fit', () => {
    assert.match(rendererSrc5, /<Frame page=\{page\} issueMeta=\{issueMeta\} mode=\{mode\} section="Contents" fitMin=\{0\.72\}>/);
    assert.match(rendererSrc5, /<div className="spm-body" data-spm-fit-min=\{fitMin \? String\(fitMin\) : undefined\}>/);
    const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
    for (const rule of [
        /\.spm-toc-entry__num \{\n    font-size: calc\(4cqw \* var\(--spm-fit, 1\)\);/,
        /\.spm-toc-entry__sub \{\n    font-size: calc\(1\.6cqw \* var\(--spm-fit, 1\)\);/,
        /\.spm-toc-group__title \{\n    font-size: calc\(1\.85cqw \* var\(--spm-fit, 1\)\);/,
    ]) {
        assert.match(css, rule);
    }
});

test('LAW 6: narrow two-column copy is ragged right and the decorative quote mark is silent', () => {
    const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
    assert.match(css, /\.spm-copy--cols \{\n    text-align: left;\n\}/);
    assert.match(css, /\.spm-pullquote::before \{\n    content: '\\201C' \/ '';\n\}/);
});

test('LAW 7: a text stack that spills under the picture counts as overflow, so the picture drops', () => {
    const { fitMagazineBody } = loadCopyfit5();
    // The body itself never overflows: the stack shrank and its last entries sit
    // under the picture. Only the stack's own scroll height shows the spill.
    const props = {};
    const fit = () => Number(props['--spm-fit'] || 1);
    const figure = { dataset: { spmOptional: '20' }, style: { display: '' } };
    const stack = {
        classList: { contains: (c) => c === 'spm-stack' },
        style: { display: '' },
        get scrollHeight() {
            return 1000 * fit();
        },
        get clientHeight() {
            return figure.style.display === 'none' ? 800 : 500;
        },
    };
    const body = {
        dataset: { spmFitMin: '0.72' },
        style: { setProperty: (k, v) => (props[k] = v) },
        children: [stack, figure],
        clientHeight: 800,
        scrollHeight: 800,
        querySelector: () => null,
        querySelectorAll: (sel) => (sel === '[data-spm-optional]' ? [figure] : []),
    };
    const out = fitMagazineBody(body, 1000);
    assert.equal(figure.style.display, 'none', 'the picture gives way to the list it was covering');
    assert.equal(out.scale, 0.8);
    assert.match(rendererSrc5, /el\.classList\?\.contains\('spm-stack'\) \|\| el\.classList\?\.contains\('spm-dir-fill'\)\) &&/);
});
