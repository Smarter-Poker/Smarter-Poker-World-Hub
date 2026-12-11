/**
 * PHASE 2 LAW SUITE - MAGAZINE BENCHMARK RULES (PASS 4)
 *
 * The 25-rule benchmark in the magazine research (December 2026) measures the
 * issue against the type and layout of top print magazines. Each law below
 * pins one rule so a later edit cannot quietly undo it.
 *
 *   Rule 8:  a feature opener's headline is at least 4x the body, the deck is
 *            2.4% to 3.1% of the page width, the byline within 2 pt of body.
 *   Rule 9:  body copy is 1.54% to 1.8% of the page width at every copyfit
 *            scale, leading 125% to 135%.
 *   Rule 10: full-width copy runs in two columns, never one line across.
 *   Rule 12: every feature opens on a drop cap three lines deep and closes on
 *            the end mark.
 *   Rule 14: columns never strand one line (orphans and widows 2, pretty wrap).
 *   Rule 15: a pull quote is 2x to 3x the body.
 *   Rule 1:  the cover lead is ten words or fewer; a longer one splits at its
 *            colon into a lead and a strap.
 *   Rule 16: every photo carries a credit, and an item-led caption adds a
 *            sentence the headline does not already say.
 *   Rule 17: a photo under 1260 px never prints across the full page width, and the
 *            schema carries the stored width through to the renderer.
 *   Rule 11: no entry of a directory list runs under the scan box below it.
 *   Rule 20: an ad page is labelled Advertisement and carries the
 *            responsible-gaming helpline.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { captionFromItem } from '../src/lib/magazine/magazineArtDirection.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const css = fs.readFileSync(path.join(REPO, 'src/components/magazine/magazine-print.css'), 'utf8');
const renderer = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');

function rule(selector) {
    const idx = css.indexOf(`\n${selector} {`);
    assert.ok(idx >= 0, `${selector} exists`);
    return css.slice(idx, css.indexOf('}', idx));
}

const BODY = { min: 1.54, base: 1.62, max: 1.8 };

test('Rule 9: body copy stays between 1.54% and 1.8% of the page width, leading 125% to 135%', () => {
    const m = /--spm-body-size: clamp\(([\d.]+)cqw, calc\(([\d.]+)cqw \* var\(--spm-fit, 1\)\), ([\d.]+)cqw\);/.exec(rule('.spm-body'));
    assert.ok(m, 'the body defines its size from the copyfit scale');
    assert.deepEqual([Number(m[1]), Number(m[2]), Number(m[3])], [BODY.min, BODY.base, BODY.max]);
    for (const sel of ['.spm-copy', '.spm-brief__text', '.spm-point__text', '.spm-answer-key p']) {
        const block = rule(sel);
        assert.match(block, /font-size: var\(--spm-body-size, 1\.62cqw\);/, `${sel} uses the body size`);
        const lh = Number((/line-height: ([\d.]+);/.exec(block) || [])[1]);
        assert.ok(lh >= 1.25 && lh <= 1.35, `${sel} leading ${lh}`);
    }
    assert.match(rule('.spm-overlay-story .spm-copy'), /font-size: var\(--spm-body-size, 1\.62cqw\);/);
});

test('Rule 8: opener headline is at least 4x body, deck 2.4% to 3.1%, byline at body size', () => {
    const k = Number((/font-size: calc\(var\(--spm-body-size, 1\.62cqw\) \* ([\d.]+)\);/.exec(rule('.spm-headline--opener')) || [])[1]);
    assert.ok(k >= 4, `opener headline is ${k}x body`);
    const deck = Number((/font-size: ([\d.]+)cqw;/.exec(rule('.spm-deck')) || [])[1]);
    assert.ok(deck >= 2.4 && deck <= 3.1, `deck ${deck}cqw`);
    assert.match(rule('.spm-byline'), /font-size: var\(--spm-body-size, 1\.62cqw\);/);
    assert.match(renderer, /<SectionHead kicker=\{kicker\} headline=\{headline\} size="opener"/);
    assert.match(renderer, /isLeft \? 'spm-headline--opener' : 'spm-headline--md'/);
});

test('Rule 10: full-width running copy is set in two columns', () => {
    assert.match(rule('.spm-copy--cols'), /column-count: 2;/);
    assert.match(renderer, /<Copy paragraphs=\{paragraphs\} dropcap=\{isOpener\} cols endmark=\{isLast\} \/>/);
    assert.match(renderer, /<Copy paragraphs=\{\[leadCopy\]\} cols \/>/, 'rail lead');
    assert.match(renderer, /<Copy paragraphs=\{\[lead\.summary\]\} cols \/>/, 'video lead');
    assert.match(renderer, /<Copy paragraphs=\{page\?\.paragraphs\} cols \/>/, 'standings intro');
    assert.doesNotMatch(renderer, /fontSize: 'calc\(2\.5cqw/, 'no oversized text-only story override');
});

test('Rule 12: features open on a three-line drop cap and close on the end mark', () => {
    assert.match(css, /font-size: calc\(var\(--spm-body-size, 1\.62cqw\) \* 1\.34 \* 3 \* 1\.18\);/);
    assert.match(css, /@supports \(initial-letter: 3\)[\s\S]*?initial-letter: 3;/);
    assert.match(renderer, /isLast && pt === numbered\[numbered\.length - 1\]/, 'numbered columns end on the mark too');
});

test('Rule 14 and 15: no stranded lines; pull quotes 2x to 3x body', () => {
    const copy = rule('.spm-copy');
    assert.match(copy, /orphans: 2;/);
    assert.match(copy, /widows: 2;/);
    assert.match(copy, /text-wrap: pretty;/);
    const k = Number((/font-size: calc\(var\(--spm-body-size, 1\.62cqw\) \* ([\d.]+)\);/.exec(rule('.spm-pullquote')) || [])[1]);
    assert.ok(k >= 2 && k <= 3, `pull quote ${k}x body`);
});

/** Pulls one top-level function out of the JSX renderer and evaluates it with the given helpers. */
function rendererFunction(name, helpers) {
    const start = renderer.indexOf(`export function ${name}(`);
    assert.ok(start >= 0, `${name} is exported`);
    const end = renderer.indexOf('\n}\n', start);
    const body = renderer.slice(start, end + 2).replace(/^export /, '');
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(helpers), `${body}\nreturn ${name};`)(...Object.values(helpers));
}
const cleanText = (v, fb = '') => String(v ?? '').replace(/\s+/g, ' ').trim() || fb;

test('Rule 1: a cover lead over ten words splits into a short lead and a strap', () => {
    const split = rendererFunction('splitCoverLead', { cleanText, COVER_LEAD_MAX_WORDS: 10 });
    assert.deepEqual(split('Cherokee Closes The 2026 Circuit: 18 Rings And A $1.5M Main Event'), {
        lead: 'Cherokee Closes The 2026 Circuit',
        strap: '18 Rings And A $1.5M Main Event',
    });
    assert.deepEqual(split('Inside The Month In Poker'), { lead: 'Inside The Month In Poker', strap: '' });
    assert.match(renderer, /<h2 className="spm-headline spm-headline--xl">\{coverLead\}<\/h2>/);
    assert.match(renderer, /rawLines\.slice\(0, 3\)\.map\(parseCoverLine\)/, 'no more than three coverlines');
    assert.ok(css.includes('\n.spm-cover-strap {'), 'the strap is styled');
});

test('Rule 16: photos carry credits and item captions add a sentence', () => {
    const credit = rendererFunction('photoCredit', { cleanText });
    assert.equal(credit({ imageRole: 'photo', imageCredit: 'PokerNews' }), 'Photo: PokerNews');
    assert.equal(credit({ imageRole: null, imageCredit: '' }, 'Poker.org'), 'Photo: Poker.org');
    assert.equal(credit({ imageRole: 'video', imageCredit: 'PokerGO' }), 'Video: PokerGO');
    assert.equal(credit({ imageRole: 'art', imageCredit: 'x' }), '', 'house art carries no credit');
    for (const where of [/credit=\{photoCredit\(page, art \? leadSource : ''\)\}/, /credit=\{photoCredit\(page\)\} mode=\{mode\} flex="1 1 auto"/, /const credit = photo \? photoCredit\(page\) : '';/]) {
        assert.match(renderer, where);
    }
    assert.match(renderer, /const leadCopy = caption && leadSummary\.startsWith\(caption\)/, 'the caption sentence is not printed twice');
    assert.match(renderer, /thumb \? `Story And Photo: \$\{source\}` : source/, 'a brief with a thumbnail credits its photo');
    const cap = captionFromItem({
        headline: 'Ramin Hajiyev Wins His Third Triton Title',
        summary: 'Ramin Hajiyev held the chip lead from start to finish and banked $2.8M for his third Triton title in Cyprus. He beat a field of 98.',
    });
    const words = cap.split(' ').length;
    assert.ok(words >= 10 && words <= 40, `caption is ${words} words`);
    assert.ok(cap.includes('$2.8M'), 'a figure does not end the sentence');
});

test('Rule 20: ad pages are labelled and carry the responsible-gaming line', () => {
    assert.match(renderer, /<div className="spm-ad__label">Advertisement<\/div>/);
    assert.match(renderer, /import \{ HELPLINE \} from '\.\.\/commander\/ResponsibleGamingInfo';/);
    assert.match(renderer, /className="spm-ad__responsible"/);
    assert.match(renderer, /\$\{HELPLINE\.name\}, \$\{HELPLINE\.phone\}/);
    assert.ok(css.includes('\n.spm-ad__label {') && css.includes('\n.spm-ad__responsible {'));
});

test('Rule 17: a photo too small for a full-width figure runs beside its story', () => {
    const lowRes = rendererFunction('isLowResolutionPhoto', { MAGAZINE_SHARP_PHOTO_WIDTH: 1260 });
    assert.equal(lowRes({ imageWidth: 700 }), true);
    assert.equal(lowRes({ imageWidth: 1600 }), false);
    assert.equal(lowRes({}), false, 'an unknown width keeps the full-width layout');
    assert.match(renderer, /export const MAGAZINE_SHARP_PHOTO_WIDTH = 1260;/);
    assert.match(renderer, /const sideLead = Boolean\(lead && art && isLowResolutionPhoto\(page\)\);/);
    assert.match(renderer, /\{sideLead \? \(/);
    // The shorter lead hands its room to the briefs, and its narrow column is ragged right.
    assert.match(renderer, /<Briefs items=\{rest\} mode=\{mode\} fill=\{sideLead\} \/>/);
    assert.match(rule('.spm-lead-side .spm-copy'), /text-align: left;/);
    assert.match(rule('.spm-lead-side'), /grid-template-columns: 1fr 1fr;/);
    assert.match(renderer, /side=\{isLowResolutionPhoto\(page\)\}/, 'a small feature photo runs at 62% with a side caption');
    assert.match(rule('.spm-figure--side'), /grid-template-columns: 62% 1fr;/);
    const art = fs.readFileSync(path.join(REPO, 'src/lib/magazine/magazineArtDirection.mjs'), 'utf8');
    assert.match(art, /p\.imageWidth = pick\.role === 'photo' \? Number\(ledger\.get\(magazineImageAssetKey\(pick\.url\)\)\?\.width \|\| 0\) : 0;/);
});

test('Rule 17: the stored photo width reaches the renderer through the manifest schema', async () => {
    // 2026-12-09: art direction stored imageWidth, but normalizeIssueManifest rebuilt each
    // page without it, so every small photo still printed full width on the live issue.
    const { normalizeIssueManifest } = await import('../src/lib/magazine/magazineSchema.mjs');
    const page = (n, extra) => ({ pageNumber: n, layout: 'news_rail', headline: `Page ${n}`, imageUrl: `/img/${n}.jpg`, ...extra });
    const manifest = normalizeIssueManifest({ pages: [page(1, { imageWidth: 700 }), page(2, { imageWidth: '1600' }), page(3, {}), page(4, { imageWidth: 'wide' })] });
    const widths = Object.fromEntries(manifest.pages.map((p) => [p.pageNumber, p.imageWidth]));
    assert.equal(widths[1], 700);
    assert.equal(widths[2], 1600);
    assert.equal(widths[3], 0, 'an unknown width stays 0 so the page keeps its full-width layout');
    assert.equal(widths[4], 0);
});

test('Rule 5.4: a story page with no picture gives By The Numbers the leftover room', () => {
    // 2026-12-09: with body copy held to 1.8% of the page and set in two columns, the
    // text-only cover story pages 13 and 15 left the bottom third of the page blank.
    assert.match(renderer, /const statsFill = isStory && !pic && !allNumbered;/);
    assert.match(renderer, /<Stats stats=\{page\.stats\} cols=\{statsFill \? 1 : 3\} \/>/);
    assert.match(rule('.spm-box--fill'), /flex: 1 1 auto;/, 'the box grows into the leftover room');
    assert.match(rule('.spm-box--fill .spm-stats'), /align-content: space-evenly;/);
    const value = /font-size: ([\d.]+)cqw/.exec(rule('.spm-box--fill .spm-stat__value'));
    assert.ok(value, 'the filled figure has its own size');
    const ratio = Number(value[1]) / 1.62;
    assert.ok(ratio >= 3 && ratio <= 6, `filled figure is ${ratio.toFixed(1)}x body, rule 5.4 wants 3x to 6x`);
});

test('Rule 10: copy too short to split runs as one column at a readable measure', () => {
    // 2026-12-09: a two-line intro on page 18 split one and a half lines to a side, and
    // page 19's sat in the left column with the right one empty.
    assert.match(renderer, /export const MAGAZINE_TWO_COLUMN_MIN_CHARS = 280;/);
    assert.match(renderer, /const short = cols && list\.join\(' '\)\.length < MAGAZINE_TWO_COLUMN_MIN_CHARS;/);
    assert.match(renderer, /cols \? \(short \? ' spm-copy--measure' : ' spm-copy--cols'\) : ''/);
    const measure = /max-width: ([\d.]+)em;/.exec(rule('.spm-copy--measure'));
    assert.ok(measure, 'the single column has a measure');
    assert.match(rule('.spm-copy--measure'), /text-align: left;/, 'a single short column is ragged right, never stretched');
    const chars = Number(measure[1]) * 2; // serif body averages about 0.5em a character
    assert.ok(chars >= 45 && chars <= 75, `about ${chars} characters a line, rule 10 wants 45 to 75`);
});

test('Rule 11: a directory list that runs under the scan box counts as overflow, so its last entry gives way', () => {
    const src = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');
    const a = src.indexOf('// COPYFIT_START');
    const b = src.indexOf('// COPYFIT_END');
    assert.ok(a >= 0 && b > a);
    const code = src.slice(src.indexOf('\n', a) + 1, b).replace(/^export /gm, '');
    const { fitMagazineBody } = new Function(`${code}\nreturn { fitMagazineBody };`)();
    // The body never grows: the list shrank to its flex share and the third
    // video sits under the scan box. Only the list's own scroll height shows it.
    const props = {};
    const last = { dataset: { spmOptional: '12' }, style: { display: '' } };
    const list = {
        classList: { contains: (c) => c === 'spm-dir-fill' },
        style: { display: '' },
        get scrollHeight() {
            return last.style.display === 'none' ? 300 : 420;
        },
        clientHeight: 330,
    };
    const body = {
        dataset: {},
        style: { setProperty: (k, v) => (props[k] = v) },
        children: [list],
        clientHeight: 800,
        scrollHeight: 800,
        querySelector: () => null,
        querySelectorAll: (sel) => (sel === '[data-spm-optional]' ? [last] : []),
    };
    fitMagazineBody(body, 1000);
    assert.equal(last.style.display, 'none', 'the entry that would sit under the scan box leaves the page');
});

test('Rule 15: a results page that runs short can carry a pull quote, and it is the first block to give way', () => {
    const src = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');
    const start = src.indexOf('function StandingsTableLayout');
    const end = src.indexOf('function HandOfTheMonthBox');
    assert.ok(start > 0 && end > start);
    assert.match(src.slice(start, end), /<Copy paragraphs=\{page\?\.paragraphs\} cols \/>[\s\S]*<PullQuote text=\{page\?\.pullQuote\} \/>/);
    assert.match(src, /<blockquote className="spm-pullquote" data-spm-optional="6">/);
});
