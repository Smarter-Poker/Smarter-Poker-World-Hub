/**
 * FEATURES FILL THEIR PAGES WITH STORIES, NEVER HOUSE COPY (Dan, 2026-12-25).
 *
 * The December 2026 draft, which the 1st-of-month release would have printed
 * on January 1, ran the Clemen Deng cover story as one paragraph on page 12
 * and then three pages of house promotion under "Continued" ("Planning to make
 * the trip? Poker Near Me..."), and continued the Kabrhel story on page 17
 * with unrelated strategy filler. It also printed "42 Free Pro Poker Tools" on
 * three pages while the tools directory lists 52.
 *
 *   FR 1  a long story flows across its pages by whole sentences; nothing is lost
 *   FR 2  a short lead is followed by other real stories, related ones first
 *   FR 3  the Rail keeps its twelve best unrelated stories
 *   FR 4  house copy only when no story is left, and never twice in an issue
 *   FR 5  a compiled issue: the cover story's pages carry stories, not house copy
 *   FR 6  a page carrying another story says so, and its pull quote is its own
 *   FR 7  every printed tool count is the directory's count
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    FEATURE_MORE_KICKER,
    FEATURE_RAIL_RESERVE,
    FEATURE_RELATED_KICKER,
    buildMagazineManifestFromVault,
    featureRelatedness,
    flowStoryText,
    planFeatureRun,
} from '../src/lib/magazine/magazineCompiler.mjs';
import { MAGAZINE_FREE_TOOL_COUNT } from '../src/lib/magazine/magazineSchema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const sentence = (i) => `Sentence number ${i} of the story reports one more plain fact about the event.`;

test('FR 1: a long story flows across its pages by whole sentences and nothing is lost', () => {
    const body = [Array.from({ length: 12 }, (_, i) => sentence(i + 1)).join(' '), Array.from({ length: 12 }, (_, i) => sentence(i + 13)).join(' ')];
    const portions = flowStoryText(body, 400);
    assert.ok(portions.length >= 4, 'A story longer than a page continues on the next page');
    for (const portion of portions) {
        assert.ok(portion.join(' ').length <= 400, 'No portion is longer than its page');
        for (const p of portion) assert.match(p, /\.$/, 'Every portion ends on a whole sentence');
    }
    const printed = portions.flat().join(' ').replace(/\s+/g, ' ');
    assert.equal(printed, body.join(' ').replace(/\s+/g, ' '), 'Every sentence prints, in order, once');
    assert.deepEqual(flowStoryText([], 400), []);
});

test('FR 2: a short lead is followed by other real stories, related ones first', () => {
    const story = (headline, text) => ({ headline, body_text: text });
    const long = 'A real report with enough words to fill a feature page on its own and say something useful about what happened at the table. It names the players, the prize and the field.';
    const pool = [
        story('Ten Players Make The EPT Prague Final Table', long),
        story('Alex Foxen Wins The WSOP Paradise Super Main Event', long),
        story('Stake Partners With The WSOP For Paradise Streams', long),
        story('Too Short', 'Short.'),
    ];
    const taken = new Set();
    const run = planFeatureRun({
        leadParagraphs: ['Clemen Deng won a WSOP Paradise bracelet after twelve hours of play.'],
        leadHeadline: 'Clemen Deng Wins First WSOP Bracelet In Paradise',
        pageCount: 4,
        pageChars: 900,
        pool,
        taken,
        fallbackParagraphs: ['House line one about the site and its tools.', 'House line two about the site and its tools.'],
    });
    assert.equal(run.length, 4);
    assert.equal(run[0].item, null, 'The opener is the lead story');
    assert.equal(run[0].kicker, '');
    assert.equal(run[1].item.headline, 'Alex Foxen Wins The WSOP Paradise Super Main Event', 'The most related story comes first');
    assert.equal(run[2].item.headline, 'Stake Partners With The WSOP For Paradise Streams');
    assert.equal(run[1].kicker, FEATURE_RELATED_KICKER);
    assert.equal(run[3].item.headline, 'Ten Players Make The EPT Prague Final Table', 'Then the month\'s other stories');
    assert.equal(run[3].kicker, FEATURE_MORE_KICKER);
    assert.ok(run.every((pg) => !pg.paragraphs.some((p) => p.startsWith('House line'))), 'No house copy while stories remain');
    assert.equal(taken.size, 3, 'Every story a feature prints is marked as printed');
    assert.ok(featureRelatedness('Clemen Deng Wins First WSOP Bracelet In Paradise', 'Kabrhel Says Mercier Owes Him') === 0);
    assert.ok(featureRelatedness('Martin Kabrhel Says Mercier Owes Him $60,000', "Kabrhel Accuses Negreanu Of Seeking His Ban") >= 1);
});

test('FR 3: the Rail keeps its twelve best unrelated stories', () => {
    const long = 'A real report with enough words to fill a feature page on its own and say something useful about what happened at the table. It names the players, the prize and the field.';
    const pool = Array.from({ length: FEATURE_RAIL_RESERVE + 2 }, (_, i) => ({ headline: `Unrelated Story Number ${i + 1} From Elsewhere`, body_text: long }));
    const run = planFeatureRun({
        leadParagraphs: ['A short lead story.'],
        leadHeadline: 'Clemen Deng Wins Paradise Bracelet',
        pageCount: 4,
        pool,
        taken: new Set(),
        fallbackParagraphs: ['House line one about the tools.', 'House line two about the tools.'],
        reserveUnrelated: FEATURE_RAIL_RESERVE,
    });
    const printed = run.filter((pg) => pg.item).map((pg) => pg.item.headline);
    assert.deepEqual(printed, ['Unrelated Story Number 13 From Elsewhere', 'Unrelated Story Number 14 From Elsewhere'], 'Only stories past the Rail\'s twelve fill a feature');
});

test('FR 4: house copy only when no story is left, and never the same line twice', () => {
    const house = ['House line one about the tools.', 'House line two about the tools.', 'House line three about the tools.', 'House line four about the tools.', 'House line five about the tools.', 'House line six about the tools.', 'House line seven about the tools.', 'House line eight about the tools.'];
    const cover = planFeatureRun({ leadParagraphs: ['A short lead story.'], leadHeadline: 'Lead', pageCount: 4, pool: [], fallbackParagraphs: house });
    const coverLines = cover.flatMap((pg) => pg.paragraphs).filter((p) => house.includes(p));
    const secondary = planFeatureRun({
        leadParagraphs: ['A short second story.'],
        leadHeadline: 'Second',
        pageCount: 2,
        pool: [],
        fallbackParagraphs: house.filter((line) => !cover.some((pg) => pg.paragraphs.includes(line))),
    });
    const secondaryLines = secondary.flatMap((pg) => pg.paragraphs).filter((p) => house.includes(p));
    assert.ok(coverLines.length > 0 && secondaryLines.length > 0);
    assert.equal(new Set([...coverLines, ...secondaryLines]).size, coverLines.length + secondaryLines.length, 'No house line prints twice');
    const src = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(src, /fallbackParagraphs: featureHouseParagraphs\.filter\(\(line\) => !coverRun\.some/, 'The second feature never repeats a cover house line');
});

test('FR 5: a compiled issue prints stories on the cover story\'s pages, not house copy', () => {
    const web = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-12/fr5-web.jpg';
    const long = (who) => `${who} delivered a performance that the whole field noticed, and the result changes the shape of the season. The numbers from the final day tell the rest of the story in plain terms.`;
    const item = (id, section, headline, body, score) => ({
        id,
        issue_period: '2026-12',
        section,
        source_type: 'poker_news',
        headline,
        body_text: body,
        summary: '',
        vaulted_image_url: web.replace('fr5-web', `fr5-${id}`),
        vaulted_master_url: web.replace('fr5-web', `fr5-${id}-m`),
        editorial_score: score,
    });
    const vaultItems = [
        item('lead', 'cover_candidate', 'Clemen Deng Wins First WSOP Bracelet In Paradise', 'Clemen Deng captured Event 3 of WSOP Paradise after more than twelve hours of play and took the top prize.', 99),
        item('sec', 'cover_candidate', 'Martin Kabrhel Says Mercier Still Owes Him Money', 'Martin Kabrhel told reporters that a coaching fee was never paid in full, which Mercier disputes.', 98),
        item('rel1', 'news_brief', 'Alex Foxen Wins The WSOP Paradise Super Main Event', long('Alex Foxen'), 60),
        item('rel2', 'news_brief', 'Paradise Closer Goes To A Two-Time WSOP Champion', long('The closer champion'), 59),
        item('rel4', 'news_brief', 'Stake Signs On As The WSOP Paradise Streaming Partner', long('Stake'), 57),
        item('rel5', 'news_brief', 'WSOP Paradise Pro-Am Seats Pros And Amateurs Together', long('The Pro-Am'), 56),
        item('rel3', 'news_brief', 'Kabrhel Accuses Negreanu Of Seeking His WSOP Ban', long('Kabrhel'), 58),
        ...Array.from({ length: 24 }, (_, i) => item(`u${i}`, 'news_brief', `Regional Series Number ${i + 1} Posts A Record Field`, long(`Series ${i + 1}`), 90 - i)),
    ];
    const manifest = buildMagazineManifestFromVault({ issueNumber: 2, volumeNumber: 1, issuePeriod: '2026-12', vaultItems });
    const page = (n) => manifest.pages.find((p) => p.pageNumber === n);
    const houseRe = /Planning to make the trip|Live Series Radar beginning|Record-breaking regional flights|reshove zones/i;
    for (const n of [12, 13, 14, 15, 16, 17]) {
        assert.ok(!(page(n).paragraphs || []).some((p) => houseRe.test(p)), `Page ${n} prints no house copy while the month has stories`);
        assert.ok((page(n).paragraphs || []).length >= 1, `Page ${n} prints copy`);
    }
    assert.equal(page(12).headline, 'Clemen Deng Wins First WSOP Bracelet In Paradise');
    const coverHeads = [13, 14, 15].map((n) => page(n).headline);
    assert.ok(coverHeads.includes('Stake Signs On As The WSOP Paradise Streaming Partner'), 'A related story continues the cover package');
    assert.ok(!coverHeads.includes('Alex Foxen Wins The WSOP Paradise Super Main Event'), 'A result already in Final Table is not printed twice');
    assert.equal(page(13).kicker, FEATURE_RELATED_KICKER);
    assert.equal(page(17).headline, 'Kabrhel Accuses Negreanu Of Seeking His WSOP Ban', 'The second feature continues with its related story');
    const railHeads = manifest.pages
        .filter((p) => p.kind === 'news_rail')
        .flatMap((p) => p.items || [])
        .map((it) => it.headline);
    for (const h of [...coverHeads, page(17).headline]) assert.ok(!railHeads.includes(h), `"${h}" prints once, not also in The Rail`);
});

test('FR 6: a page carrying another story says so, and its pull quote comes from its own story', () => {
    const renderer = read('src/components/magazine/MagazineSpreadRenderer.js');
    assert.match(renderer, /cleanText\(page\?\.kicker\) \|\| 'Continued'/, 'The web page kicker names a page that carries another story');
    const pdf = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.match(pdf, /\(kind === 'cover_feature' \|\| kind === 'secondary_feature'\) && page\?\.kicker/, 'The PDF says so too');
    const art = read('src/lib/magazine/magazineArtDirection.mjs');
    assert.match(art, /const storyPages = p\.kicker \? \[p\] : pages\.slice\(start, end \+ 1\)\.filter\(\(page\) => !page\.kicker\)/, 'A pull quote never crosses from one story to another');
});

test('FR 7: every printed tool count is the tools directory\'s count', () => {
    const tools = read('pages/tools/index.js');
    const m = tools.match(/'All (\d+) Tools'/);
    assert.ok(m, 'The tools directory names its count');
    assert.equal(MAGAZINE_FREE_TOOL_COUNT, Number(m[1]), 'The magazine counts the same tools the directory lists');
    for (const rel of ['src/lib/magazine/magazineCompiler.mjs', 'src/lib/magazine/magazinePdfBuilder.mjs', 'src/lib/magazine/magazineEmailRenderer.mjs']) {
        const src = read(rel);
        const literal = src.match(/\b\d{2}\s+(?:Free\s+)?(?:Pro\s+)?(?:Poker\s+)?(?:Tools|Calculators|Utilities)\b/g) || [];
        const wrong = literal.filter((t) => Number(t.match(/\d+/)[0]) !== MAGAZINE_FREE_TOOL_COUNT);
        assert.deepEqual(wrong, [], `${rel} prints no other tool count`);
    }
});
