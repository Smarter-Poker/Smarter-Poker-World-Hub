/**
 * PHASE 2 LAW SUITE - MAGAZINE PAGE LAYOUT PASS 3 (COPYFIT, CREDITS, CONTENTS, LABELS)
 *
 * Locks the fixes from the page-by-page audit of /hub/magazine/2026-11 (2026-12-03):
 *
 *   LAW 1: Copyfit. Every page body is fitted on the client: the largest text
 *          scale (0.86 to 1.22) where the page fits and no fixed-shape picture
 *          is squeezed; a long page sheds optional blocks (highest
 *          data-spm-optional first); a picture squeezed to a sliver is left out.
 *          So no page prints a blank bottom half and no page clips its copy.
 *   LAW 2: A lead picture never overlaps the headline or copy under it: the
 *          frame can shrink (flex 0 1 auto, min-height 0) and the caption keeps
 *          its line.
 *   LAW 3: One credit line per story: "Story And Photo: X" when the picture is
 *          the story's own, never a "Photo: X" and a "Source: X" saying the same.
 *   LAW 4: Contents entries read in page order inside each group.
 *   LAW 5: Labels: brief categories in Title Case, "1 Reader Vote" / "N Reader
 *          Votes", the verdict label never repeats the big percentage, the cover
 *          footer names the issue month (not a cut-off tagline word), and a QR
 *          label never prints a tracking token.
 *   LAW 6: Draft privacy: the public magazine index lists published issues only,
 *          and the newsletter desk downloads draft PDFs with the bearer token.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const RENDERER = 'src/components/magazine/MagazineSpreadRenderer.js';
const CSS = 'src/components/magazine/magazine-print.css';
const rendererSrc = read(RENDERER);
const cssSrc = read(CSS);

function block(src, startMarker, endMarker) {
    const a = src.indexOf(startMarker);
    const b = src.indexOf(endMarker);
    assert.ok(a >= 0 && b > a, `markers ${startMarker} / ${endMarker} must exist in order`);
    return src.slice(src.indexOf('\n', a) + 1, b).replace(/^export /gm, '');
}

function loadPure() {
    const code = block(rendererSrc, '// RENDERER_PURE_HELPERS_START', '// RENDERER_PURE_HELPERS_END');
    return new Function(
        `${code}\nreturn { magazineTitleCase, magazineReaderVotesLabel, magazineVerdictLabel, sortMagazineTocEntries };`
    )();
}

function loadCopyfit() {
    const code = block(rendererSrc, '// COPYFIT_START', '// COPYFIT_END');
    return new Function(`${code}\nreturn { fitMagazineBody, MAGAZINE_FIT_MIN, MAGAZINE_FIT_MAX };`)();
}

/** A fake page body: content height grows with the text scale; optional blocks and figures can be hidden. */
function fakeBody({ textHeight, clientHeight, optional = [], figures = [], flexFigure = false }) {
    const props = {};
    const opt = optional.map((o) => ({ dataset: { spmOptional: String(o.rank) }, style: { display: '' }, height: o.height }));
    const figs = figures.map((f) => {
        const frame = { frameHeight: f.frameHeight, getBoundingClientRect: () => ({ width: 100, height: frame.frameHeight }) };
        return { dataset: {}, style: { display: '' }, frame, querySelector: () => frame };
    });
    const fit = () => Number(props['--spm-fit'] || 1);
    const body = {
        style: { setProperty: (k, v) => (props[k] = v) },
        get clientHeight() {
            return clientHeight;
        },
        get scrollHeight() {
            const optH = opt.filter((o) => o.style.display !== 'none').reduce((t, o) => t + o.height, 0);
            const figH = figs.filter((f) => f.style.display !== 'none').reduce((t, f) => t + f.frame.frameHeight, 0);
            return textHeight * fit() + optH + figH;
        },
        querySelector: (sel) => (flexFigure && sel === '.spm-figure__frame:not([data-spm-ratio])' ? {} : null),
        querySelectorAll: (sel) => {
            if (sel === '[data-spm-optional]') return opt;
            if (sel === '.spm-figure') return figs;
            return [];
        },
    };
    return { body, props, opt, figs };
}

test('LAW 1: a short page grows its text to the largest scale that still fits', () => {
    const { fitMagazineBody } = loadCopyfit();
    const { body, props } = fakeBody({ textHeight: 600, clientHeight: 700 });
    const out = fitMagazineBody(body, 1000);
    assert.equal(out.scale, 1.16, 'largest grid step with 600 x scale <= 700');
    assert.equal(props['--spm-fit'], '1.16');
    assert.equal(out.dropped, 0);
});

test('LAW 1: a very short page stops at the maximum scale', () => {
    const { fitMagazineBody, MAGAZINE_FIT_MAX } = loadCopyfit();
    const { body } = fakeBody({ textHeight: 200, clientHeight: 700 });
    assert.equal(fitMagazineBody(body, 1000).scale, MAGAZINE_FIT_MAX);
});

test('LAW 1: a long page shrinks, then drops the highest-ranked optional blocks first', () => {
    const { fitMagazineBody, MAGAZINE_FIT_MIN } = loadCopyfit();
    const { body, opt } = fakeBody({
        textHeight: 700,
        clientHeight: 700,
        optional: [
            { rank: 4, height: 80 },
            { rank: 12, height: 60 },
            { rank: 11, height: 60 },
        ],
    });
    const out = fitMagazineBody(body, 1000);
    // 700 x 0.86 = 602; + 200 optional = 802 > 700. Drop rank 12 (742), then rank 11 (682) and stop.
    assert.equal(out.dropped, 2);
    // Then the text regrows into the room the drops freed: 700 x 0.88 + 80 = 696.
    assert.ok(out.scale > MAGAZINE_FIT_MIN);
    assert.equal(out.scale, 0.88);
    assert.equal(opt[1].style.display, 'none');
    assert.equal(opt[2].style.display, 'none');
    assert.equal(opt[0].style.display, '', 'the lowest rank stays');
});

test('LAW 1: a picture squeezed to a sliver is left out of the page', () => {
    const { fitMagazineBody } = loadCopyfit();
    const { body, figs } = fakeBody({ textHeight: 400, clientHeight: 700, figures: [{ frameHeight: 60 }, { frameHeight: 300 }] });
    const out = fitMagazineBody(body, 1000); // 11% of 1000 = 110
    assert.equal(figs[0].style.display, 'none');
    // The sliver goes last, and the text regrows into its room: 400 x 1.0 + 300 = 700.
    assert.equal(out.scale, 1);
    assert.equal(figs[0].dataset.spmFitHidden, '1');
    assert.equal(figs[1].style.display, '');
});

test('LAW 1: a dropped block that fits again is put back, most important first', () => {
    const { fitMagazineBody } = loadCopyfit();
    const { body, opt } = fakeBody({
        textHeight: 600,
        clientHeight: 700,
        optional: [
            { rank: 12, height: 20 },
            { rank: 6, height: 200 },
        ],
    });
    // 516 + 220 = 736: drop rank 12 (716), still long, drop rank 6 (516). Rank 12 fits again (536) and comes back.
    const out = fitMagazineBody(body, 1000);
    assert.equal(opt[0].style.display, '', 'the small block is restored');
    assert.equal(opt[1].style.display, 'none');
    assert.equal(out.dropped, 1);
    // 600 x 1.12 + 20 = 692: the page regrows instead of ending half blank.
    assert.equal(out.scale, 1.12);
});

test('LAW 1: a page with a pull quote and a stats box keeps the stats and regrows after the quote drops', () => {
    const { fitMagazineBody } = loadCopyfit();
    const { body, opt } = fakeBody({
        textHeight: 600,
        clientHeight: 700,
        optional: [
            { rank: 6, height: 100 },
            { rank: 4, height: 150 },
        ],
    });
    const out = fitMagazineBody(body, 1000);
    assert.equal(opt[0].style.display, 'none');
    assert.equal(opt[1].style.display, '');
    assert.equal(out.scale, 0.9);
});

test('LAW 1: a page with a flexible picture never grows its text past 1.0', () => {
    const { fitMagazineBody } = loadCopyfit();
    const { body } = fakeBody({ textHeight: 200, clientHeight: 700, flexFigure: true });
    assert.equal(fitMagazineBody(body, 1000).scale, 1);
});

test('LAW 1: a fixed-shape picture may crop to 70% of its shape, never further, before blocks drop', () => {
    assert.match(rendererSrc, /export const MAGAZINE_FIGURE_KEEP = 0\.7;/);
    assert.match(rendererSrc, /const SQUEEZE_SCALE_FLOOR = 0\.9;/);
    assert.doesNotMatch(rendererSrc, /v >= 0\.94/);
});

test('LAW 4: contents pictures drop before contents entries, and groups read in page order', () => {
    assert.equal((rendererSrc.match(/flex="1 1 auto" optional=\{20\}/g) || []).length, 2);
    assert.match(rendererSrc, /grouped\.sort\(\(a, b\) => firstPage\(a\) - firstPage\(b\)\)/);
});

test('LAW 1: story copy scales with the copyfit inside the body-size range', () => {
    // Pass 4: one body size for every story, set from the copyfit scale and held
    // between 1.54% and 1.8% of the page width (benchmark rule 9).
    assert.match(cssSrc, /--spm-body-size: clamp\(1\.54cqw, calc\(1\.62cqw \* var\(--spm-fit, 1\)\), 1\.8cqw\);/);
    assert.doesNotMatch(rendererSrc, /fontSize: '(calc\()?2\.5cqw/);
});

test('LAW 1: the copyfit is wired into every page sheet and re-runs after fonts, images and resizes', () => {
    assert.match(rendererSrc, /useMagazineCopyfit\(sheetRef,/);
    assert.match(rendererSrc, /ref=\{sheetRef\}/);
    assert.match(rendererSrc, /querySelectorAll\('\.spm-body, \.spm-fit'\)/);
    assert.match(rendererSrc, /document\.fonts\?\.ready/);
    assert.match(rendererSrc, /new ResizeObserver/);
    assert.match(rendererSrc, /addEventListener\('load', onLoad, true\)/);
    for (const rule of ['.spm-copy', '.spm-brief__title', '.spm-brief__text', '.spm-toc-entry__title', '.spm-stat__value']) {
        const idx = cssSrc.lastIndexOf(`${rule} {`);
        assert.ok(idx >= 0, `${rule} must exist`);
    }
    assert.match(cssSrc, /var\(--spm-fit, 1\)/);
    assert.match(rendererSrc, /className="spm-pullquote" data-spm-optional=/);
    // Cards after the first may give way, except the ones a headline promises (magazine-promised-items).
    assert.match(rendererSrc, /data-spm-optional=\{i > 0 && i >= kept \? String\(10 \+ i\) : undefined\}/);
});

test('LAW 2: a lead picture can shrink, so it never covers the headline under it', () => {
    assert.match(cssSrc, /\.spm-figure__frame\s*\{[^}]*flex:\s*0 1 auto;[^}]*min-height:\s*0/);
    assert.match(cssSrc, /\.spm-figure > \.spm-caption\s*\{[^}]*flex-shrink:\s*0/);
    assert.match(rendererSrc, /data-spm-ratio=\{fixedShape \? ratioNumber\(ratio\) : undefined\}/);
});

test('LAW 3: one credit line per story', () => {
    assert.doesNotMatch(rendererSrc, /`Source: \$\{leadSource\}`/);
    assert.doesNotMatch(rendererSrc, /credit=\{leadSource && !caption \? `Photo: \$\{leadSource\}`/);
    // Since pass 4 (benchmark rule 16) the photo credit sits on the figure and the
    // story line names only the story, so the source is still printed once each.
    assert.match(rendererSrc, /`Story: \$\{leadSource\}`/);
    assert.match(rendererSrc, /credit=\{photoCredit\(page, art \? leadSource : ''\)\}/);
});

test('LAW 4: contents entries read in page order inside each group', () => {
    const { sortMagazineTocEntries } = loadPure();
    const out = sortMagazineTocEntries([
        { title: 'C', pageNumber: 30 },
        { title: 'X' },
        { title: 'A', pageNumber: 6 },
        { title: 'B', pageNumber: '18' },
    ]);
    assert.deepEqual(
        out.map((e) => e.title),
        ['A', 'B', 'C', 'X']
    );
    assert.match(rendererSrc, /entries: sortMagazineTocEntries\(/);
    assert.doesNotMatch(rendererSrc, /ratio="16 \/ 8" \/> : null\}/, 'the contents picture fills the space the list leaves');
});

test('LAW 5: brief categories read in Title Case', () => {
    const { magazineTitleCase } = loadPure();
    assert.equal(magazineTitleCase('news'), 'News');
    assert.equal(magazineTitleCase('tournament of champions'), 'Tournament Of Champions');
    assert.equal(magazineTitleCase('WSOP'), 'WSOP');
    assert.equal(magazineTitleCase('PokerGO'), 'PokerGO');
    assert.equal(magazineTitleCase(''), '');
    assert.match(rendererSrc, /magazineTitleCase\(it\.category\)/);
});

test('LAW 5: reader votes read "1 Reader Vote" and "N Reader Votes"', () => {
    const { magazineReaderVotesLabel } = loadPure();
    assert.equal(magazineReaderVotesLabel(1), '1 Reader Vote');
    assert.equal(magazineReaderVotesLabel(2), '2 Reader Votes');
    assert.equal(magazineReaderVotesLabel(1204), '1,204 Reader Votes');
    assert.doesNotMatch(rendererSrc, /reader votes`/);
});

test('LAW 5: the verdict label never repeats the big percentage', () => {
    const { magazineVerdictLabel } = loadPure();
    assert.equal(magazineVerdictLabel('74% Overbet 125% Pot', 74), 'Overbet 125% Pot');
    assert.equal(magazineVerdictLabel('74% of the time: check', 74), 'Check');
    assert.equal(magazineVerdictLabel('Overbet 125% Pot', 74), 'Overbet 125% Pot');
    assert.equal(magazineVerdictLabel('', 74), 'Solver Frequency');
    assert.equal(magazineVerdictLabel('74%', 74), 'Solver Frequency');
});

test('LAW 5: the cover footer names the issue and a QR label never prints a token', () => {
    assert.doesNotMatch(rendererSrc, /MAGAZINE_TAGLINE\.split/);
    assert.match(rendererSrc, /\['pt', 'ref', 'token', 'sig', 't', 'src', 'code'\]\.forEach/);
});

test('LAW 6: the public index lists published issues only; draft PDFs download with the token', () => {
    const indexSrc = read('pages/hub/magazine/index.js');
    assert.doesNotMatch(indexSrc, /\.in\('status', \['review', 'accumulating'\]\)/);
    assert.match(indexSrc, /\.eq\('status', 'published'\)/);
    const deskSrc = read('pages/admin/newsletter.js');
    assert.match(deskSrc, /async function downloadDraftMagazinePdf\(event\)/);
    const pdfLinks = deskSrc.match(/href=\{`\/api\/news\/magazine-pdf\?[^\n]*\n\s*onClick=\{downloadDraftMagazinePdf\}/g) || [];
    const allPdfLinks = deskSrc.match(/href=\{`\/api\/news\/magazine-pdf\?/g) || [];
    assert.ok(allPdfLinks.length > 0);
    assert.equal(pdfLinks.length, allPdfLinks.length, 'every desk PDF link uses the token download');
});
