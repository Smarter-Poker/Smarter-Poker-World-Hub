/**
 * Magazine editorial gate (pass 5, 2026-12-10).
 *
 * The November copy desk found pull quotes that were fragments or cited a
 * prize pool the spread never printed, captions set in Title Case, a story
 * page that opened on a pronoun, and contents deks outside the 8 to 20 word
 * benchmark. These laws keep the autopilot gate catching the same faults in
 * every future issue:
 *
 *   E1. Pull quotes: a fragment or a figure the spread does not print is
 *       left out by repair and blocks the audit if it survives.
 *   E2. Cover lead of 10 words or fewer (before the colon), 3 to 5 cover lines.
 *   E3. Contents: every entry has a page; deks of 8 to 20 words.
 *   E4. Captions are sentences, and a video frame's caption names the video
 *       and its maker instead of repeating the bare title.
 *   E5. A story page that opens on a pronoun is flagged.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const gate = await import('../src/lib/magazine/magazineQualityGate.mjs');
const art = await import('../src/lib/magazine/magazineArtDirection.mjs');

function miniIssue() {
    const page = (n, extra = {}) => ({ pageNumber: n, kind: 'news_rail', headline: `Story On Page ${n}`, paragraphs: [], items: [], ...extra });
    const pages = Array.from({ length: 44 }, (_, i) => page(i + 1));
    pages[8].paragraphs = ['Ramin Hajiyev topped a 78-entry field in North Cyprus to claim the last of the four coins.'];
    pages[9].pullQuote = '78 entries, an $11.7 million prize pool and the last coin on the line.';
    pages[14].paragraphs = ['The $2,200 High Roller plays on the evening of December 6.'];
    pages[13].pullQuote = 'The second week shifts toward bigger buy-ins, up to $2,200.';
    pages[2].pullQuote = 'Great poker is built one decision at a time';
    return {
        coverHeadline: 'Cherokee Closes The Whole Long 2026 Circuit Season With Eighteen Rings: A $1.5M Main',
        coverLines: ['One', 'Two'],
        toc: [
            { headline: 'First Hand', subtitle: 'Why we started a poker magazine, and what is inside', pageNumber: 3 },
            { headline: 'Short Dek', subtitle: 'Too short', pageNumber: 5 },
            { headline: 'No Page', subtitle: 'A dek long enough to pass the eight word floor here', pageNumber: null },
        ],
        pages,
    };
}

test('E1: repair drops fragment and unsourced pull quotes; the audit blocks any that survive', () => {
    const issue = miniIssue();
    const audit = gate.auditMagazineManifest(issue);
    const codes = audit.blocking.map((b) => `${b.code}:${b.pageNumber}`);
    assert.ok(codes.includes('pull_quote_cut:3'), 'a fragment pull quote blocks');
    assert.ok(codes.includes('pull_quote_unsourced:10'), 'a prize pool the spread never prints blocks');
    assert.ok(!codes.includes('pull_quote_unsourced:14'), 'a figure printed on the facing page is fine');

    const { manifest, repairs } = gate.repairMagazineManifest(issue);
    assert.equal(manifest.pages[2].pullQuote, '');
    assert.equal(manifest.pages[9].pullQuote, '');
    assert.equal(manifest.pages[13].pullQuote, 'The second week shifts toward bigger buy-ins, up to $2,200.');
    assert.ok(repairs.some((r) => /pull quote left out/.test(r.what)));
    assert.equal(gate.facingPageNumber(14), 15);
    assert.equal(gate.facingPageNumber(13), 12);
    assert.equal(gate.facingPageNumber(1), 0, 'the cover stands alone');
});

test('E2 and E3: cover lead, cover lines and contents deks follow the benchmark', () => {
    const audit = gate.auditMagazineManifest(miniIssue());
    const warns = audit.warnings.map((w) => w.code);
    assert.ok(warns.includes('cover_lead_long'));
    assert.ok(warns.includes('cover_lines_count'));
    assert.ok(warns.includes('toc_dek_length'));
    assert.ok(audit.blocking.some((b) => b.code === 'toc_page_missing'), 'a contents entry with no page blocks');
    assert.equal(gate.coverLeadWords('Cherokee Closes The 2026 Circuit: 18 Rings And A $1.5M Main Event'), 5);
    assert.equal(gate.MAGAZINE_TOC_DEK_MIN_WORDS, 8);
    assert.equal(gate.MAGAZINE_TOC_DEK_MAX_WORDS, 20);
});

test('E4: captions are sentences, and video frames name the video and its maker', async () => {
    assert.equal(gate.isTitleCaseCaption("Harrah's Cherokee Hosts The Final WSOP Circuit Stop Of 2026"), true);
    assert.equal(gate.isTitleCaseCaption("Harrah's Cherokee hosts the final WSOP Circuit stop of 2026."), false);
    assert.equal(gate.isTitleCaseCaption('Joris Ruijs'), false, 'a short name-only caption is not judged');
    assert.equal(
        art.videoFrameCaption({ headline: 'How To Beat A Professional Poker Player', sourceName: 'Brantzen Poker' }),
        "A frame from Brantzen Poker's video, How To Beat A Professional Poker Player."
    );
    assert.equal(art.videoFrameCaption({ title: 'Reading Tells' }), 'A frame from the video Reading Tells.');
    assert.equal(gate.isTitleCaseCaption(art.videoFrameCaption({ headline: 'How To Beat A Professional Poker Player', sourceName: 'Brantzen Poker' })), false);

    const issue = miniIssue();
    issue.pages[11].imageUrl = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11/a-web.jpg';
    issue.pages[11].imageRole = 'photo';
    issue.pages[11].imageCaption = "Harrah's Cherokee Hosts The Final WSOP Circuit Stop Of 2026";
    assert.ok(gate.auditMagazineManifest(issue).warnings.some((w) => w.code === 'caption_title_case' && w.pageNumber === 12));

    const artSrc = (await import('node:fs')).readFileSync(new URL('../src/lib/magazine/magazineArtDirection.mjs', import.meta.url), 'utf8');
    assert.match(artSrc, /caption: videoFrameCaption\(it\)/, 'the video spotlight caption is a sentence, not the bare title');
});

test('E5: a story page that opens on a pronoun is flagged', () => {
    assert.equal(gate.opensOnPronoun("He fell in seventh for TWD 5,520,000."), true);
    assert.equal(gate.opensOnPronoun('Pavel Plesuv went out first, in ninth.'), false);
    const issue = miniIssue();
    issue.pages[16].paragraphs = ['He fell in seventh when his ace-five ran into pocket aces.'];
    assert.ok(gate.auditMagazineManifest(issue).warnings.some((w) => w.code === 'pronoun_open' && w.pageNumber === 17));
});

test('E6: a cover or circuit story page with no story text holds the release (December 2026 page 12)', async () => {
    const issue = miniIssue();
    issue.pages[11] = { ...issue.pages[11], kind: 'cover_feature', subheadline: 'The series opened today in Nassau with a mystery bounty tournament.', paragraphs: [] };
    assert.ok(gate.auditMagazineManifest(issue).blocking.some((b) => b.code === 'empty_story_page' && b.pageNumber === 12));
    issue.pages[11].paragraphs = ['Cards went in the air for Flight A of the Super Main Event at Baha Mar Resort.'];
    assert.ok(!gate.auditMagazineManifest(issue).blocking.some((b) => b.code === 'empty_story_page'), 'a page with its story passes');
    const { explainBlocking } = await import('../src/lib/magazine/releasePreflight.mjs');
    const [line] = explainBlocking([{ code: 'empty_story_page', pageNumber: 12, message: 'x' }]);
    assert.match(JSON.stringify(line), /story page with no story text/i, 'the release alert says it in plain words');
});
