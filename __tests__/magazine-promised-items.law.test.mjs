/**
 * PHASE 2 LAW SUITE - A PAGE PRINTS EVERY ITEM ITS HEADLINE PROMISES
 *
 * The 2026-11 print proof (audited 2026-12-10) printed one of the three tools
 * on "Three Ways To Train This Month" (page 18) and on "Three Calculators Worth
 * Keeping On Your Phone" (page 19), and two of the three videos on "Three
 * Quick Lessons From Brantzen Poker" (page 36). The copyfit marks every card
 * after the first as filler a crowded page may give up, and the opening art
 * kept its full 3:2 shape, so the cards the headline promised were the first
 * thing to go.
 *
 *   LAW 1: magazinePromisedItemCount reads the count a list page's headline
 *          promises, and nothing else (a hand, a page number, a deck).
 *   LAW 2: the renderer never marks a promised item as droppable, and a
 *          platform page's art takes only the room its cards leave.
 *   LAW 3: the quality gate blocks an issue whose page lists fewer items than
 *          its headline promises.
 *   LAW 4: the gate blocks the same tool or video featured on two pages
 *          (2026-11 ran the Mystery Bounty Tracker on pages 19 and 37).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { magazinePromisedItemCount } from '../src/lib/magazine/magazinePromisedCount.mjs';
import { auditMagazineManifest, featuredItemKey } from '../src/lib/magazine/magazineQualityGate.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const rendererSrc = fs.readFileSync(path.join(REPO, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');

test('LAW 1: a list page headline promises its count', () => {
    assert.equal(magazinePromisedItemCount({ kind: 'platform_feature', headline: 'Inside Smarter.Poker: Three Ways To Train This Month' }), 3);
    assert.equal(magazinePromisedItemCount({ kind: 'platform_feature', headline: 'Three Calculators Worth Keeping On Your Phone' }), 3);
    assert.equal(magazinePromisedItemCount({ kind: 'video_tool_spotlight', headline: 'Three Quick Lessons From Brantzen Poker' }), 3);
    assert.equal(magazinePromisedItemCount({ kind: 'video_tool_spotlight', headline: 'Four Calculators For Tournament Season' }), 4);
    assert.equal(magazinePromisedItemCount({ kind: 'video_tool_spotlight', headline: 'The 5 Videos Worth Your Lunch Break' }), 5);
});

test('LAW 1: a hand, a deck, a story or a numbered question is not a promise', () => {
    assert.equal(magazinePromisedItemCount({ kind: 'strategy_icm', headline: 'Eleven Players, Ten Equal Seats' }), 0);
    assert.equal(magazinePromisedItemCount({ kind: 'back_cover', headline: 'Hand Lab • 52 Free Poker Tools' }), 0);
    assert.equal(magazinePromisedItemCount({ kind: 'video_tool_spotlight', headline: 'Questions 3 And 4, Plus Answers' }), 0);
    assert.equal(magazinePromisedItemCount({ kind: 'platform_feature', headline: 'A Three-Way Pot On The Button' }), 0);
    assert.equal(
        magazinePromisedItemCount({ kind: 'platform_feature', headline: 'New On Smarter.Poker', subheadline: 'Hand Lab • 52 Free Poker Tools' }),
        0
    );
});

test('LAW 2: a promised item is never marked as droppable', () => {
    assert.match(rendererSrc, /data-spm-optional=\{i > 0 && i >= kept \? String\(10 \+ i\) : undefined\}/);
    assert.match(rendererSrc, /<Briefs items=\{cards\} mode=\{mode\} keep=\{keepCards\} \/>/);
    assert.match(rendererSrc, /fill keep=\{keepOthers\} \/>/);
    assert.match(rendererSrc, /const keepOthers = promised \? Math\.max\(0, promised - \(lead \? 1 : 0\)\) : 0;/);
});

test('LAW 2: a platform page art takes only the room its cards leave', () => {
    assert.match(rendererSrc, /fill=\{allNumbered \|\| keepCards > 0\}/);
    assert.match(rendererSrc, /kept && !fill \? 'spm-stack--keep' : ''/);
});

test('LAW 3: the quality gate blocks a page short of its promise', () => {
    const page = (n, kind, headline, items = []) => ({ pageNumber: n, kind, headline, items });
    const short = { pages: [page(1, 'platform_feature', 'Three Ways To Train', [{ title: 'Leak Finder' }, { title: 'Short Deck' }])] };
    const whole = { pages: [page(1, 'platform_feature', 'Three Ways To Train', [{ title: 'A' }, { title: 'B' }, { title: 'C' }])] };
    const codes = (m) => auditMagazineManifest(m).blocking.map((b) => b.code);
    assert.ok(codes(short).includes('promise_short'));
    assert.ok(!codes(whole).includes('promise_short'));
});

test('LAW 4: the same tool or video is featured once per issue', () => {
    const tool = (url, headline) => ({ url, headline });
    const issue = (a, b) => ({
        pages: [
            { pageNumber: 1, kind: 'platform_feature', headline: 'New Tools', items: [a] },
            { pageNumber: 2, kind: 'video_tool_spotlight', headline: 'More Tools', items: [b] },
        ],
    });
    const codes = (m) => auditMagazineManifest(m).blocking.map((x) => x.code);
    assert.ok(
        codes(issue(tool('https://smarter.poker/tools/mystery-bounty-tracker', 'Mystery Bounty Tracker'), tool('https://smarter.poker/tools/mystery-bounty-tracker?utm_content=p37', 'Mystery Bounty Tracker'))).includes('duplicate_item')
    );
    assert.ok(
        !codes(issue(tool('https://www.youtube.com/watch?v=aaa', 'One'), tool('https://www.youtube.com/watch?v=bbb', 'Two'))).includes('duplicate_item')
    );
    assert.equal(featuredItemKey('https://www.youtube.com/watch?v=aaa&utm_source=x'), 'youtube.com/watch?v=aaa');
});
