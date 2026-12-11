/**
 * PHASE 2 LAW SUITE - MAGAZINE HOUSE SECTIONS (PASS 6)
 *
 * Every issue now carries three house sections, built by the template and the
 * monthly autopilot alike:
 *
 *   pp. 18-19  Feature Spotlight: one Smarter.Poker feature per issue, with a
 *              real app screenshot, what it does and four steps to use it. The
 *              rotation never repeats a feature until every feature has run.
 *   pp. 38-39  Hand Of The Month: one made-up situational hand, labelled
 *              Hypothetical Hand, with the spot and question on the left page
 *              and the answer revealed on the right.
 *   pp. 40-41  New On Smarter.Poker: what shipped that month, each entry traced
 *              to the merged pull requests behind it.
 *
 * The issue grew from 44 to 48 pages to make room, and the editorial gate
 * blocks a draft that is missing any of the three.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    FEATURE_SPOTLIGHTS,
    HYPOTHETICAL_HAND_LABEL,
    NEW_ON_MAX_PER_AREA,
    NEW_ON_MIN_ENTRIES,
    auditHouseSections,
    chooseFeatureSpotlight,
    chooseSituationalHand,
    pickRotationSlug,
    readHouseSectionSlugs,
    selectReleaseNotesForPeriod,
} from '../src/lib/magazine/magazineHouseSections.mjs';
import { SITUATIONAL_HANDS } from '../src/lib/magazine/situationalHandsCatalog.mjs';
import { RELEASE_NOTES } from '../src/lib/magazine/releaseNotesRegistry.mjs';
import { buildMagazineManifestFromVault } from '../src/lib/magazine/magazineCompiler.mjs';
import { runMagazineQualityGate, MAGAZINE_ISSUE_PAGE_COUNT } from '../src/lib/magazine/magazineQualityGate.mjs';
import { MAGAZINE_PAGE_KINDS, MAGAZINE_TRIM } from '../src/lib/magazine/magazineSchema.mjs';
import {
    isAllowedSpotlightScreenshotUrl,
    pdfSpotlightScreenshotUrl,
} from '../src/lib/magazine/magazinePdfBuilder.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

function compile(period = '2026-12', overrides = {}) {
    return buildMagazineManifestFromVault({
        issueNumber: 2,
        volumeNumber: 1,
        issuePeriod: period,
        vaultItems: [],
        overrides,
    });
}

const kindsAt = (manifest, numbers) => numbers.map((n) => manifest.pages.find((p) => p.pageNumber === n)?.kind);

test('HOUSE LAW 1: every issue is 48 pages with the three house sections at fixed pages', () => {
    assert.equal(MAGAZINE_TRIM.defaultPageCount, 48);
    assert.equal(MAGAZINE_ISSUE_PAGE_COUNT, 48);
    for (const kind of ['feature_spotlight', 'hand_of_the_month', 'new_on_smarter_poker']) {
        assert.ok(MAGAZINE_PAGE_KINDS.includes(kind), `${kind} is a page kind`);
    }
    assert.equal(MAGAZINE_PAGE_KINDS.includes('platform_feature'), false, 'the old platform list is retired');

    const manifest = compile();
    assert.equal(manifest.pages.length, 48);
    assert.deepEqual(kindsAt(manifest, [18, 19]), ['feature_spotlight', 'feature_spotlight']);
    assert.deepEqual(kindsAt(manifest, [38, 39]), ['hand_of_the_month', 'hand_of_the_month']);
    assert.deepEqual(kindsAt(manifest, [40, 41]), ['new_on_smarter_poker', 'new_on_smarter_poker']);
    assert.deepEqual(kindsAt(manifest, [42, 43]), ['live_series_radar', 'live_series_radar']);
    assert.deepEqual(kindsAt(manifest, [44, 45]), ['poker_rooms_directory', 'poker_rooms_directory']);
    assert.equal(kindsAt(manifest, [48])[0], 'back_cover');

    const tocPages = manifest.toc.map((t) => Number(t.pageNumber));
    for (const n of [18, 38, 40]) assert.ok(tocPages.includes(n), `the contents list page ${n}`);
    assert.match(manifest.toc.find((t) => Number(t.pageNumber) === 38).title, /^Hand Of The Month: /);
    assert.equal(manifest.toc.find((t) => Number(t.pageNumber) === 40).title, 'New On Smarter.Poker');
});

test('HOUSE LAW 2: the spotlight rotation never repeats a feature until every feature has run', () => {
    const slugs = FEATURE_SPOTLIGHTS.map((s) => s.slug);
    assert.ok(slugs.length >= 6, 'a real catalog of features');
    assert.equal(new Set(slugs).size, slugs.length);

    const used = [];
    for (let i = 0; i < slugs.length; i += 1) used.push(pickRotationSlug(slugs, used));
    assert.deepEqual([...used].sort(), [...slugs].sort(), 'one full cycle runs every feature once');
    const next = pickRotationSlug(slugs, used);
    assert.equal(next, slugs[0], 'a finished cycle starts again from the top');
    assert.notEqual(pickRotationSlug(slugs, [...used, next]), next, 'the new cycle still never repeats');

    const dec = compile('2026-12', { previousSpotlightSlugs: ['poker-academy'] });
    const decSlug = readHouseSectionSlugs(dec).spotlightSlug;
    assert.ok(decSlug && decSlug !== 'poker-academy', 'December picks a feature November did not run');

    const recompiled = compile('2026-12', { spotlightSlug: decSlug, previousSpotlightSlugs: ['poker-academy', decSlug] });
    assert.equal(readHouseSectionSlugs(recompiled).spotlightSlug, decSlug, 'a recompile keeps the feature it printed');

    const src = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(src, /readPreviousHouseSectionSlugs\(client, period\)/, 'the autopilot reads earlier issues for the rotation');
});

test('HOUSE LAW 3: every spotlight is a verified feature with a real screenshot, steps and a link', () => {
    for (const s of FEATURE_SPOTLIGHTS) {
        assert.match(s.route, /^\/(hub|tools)\//, `${s.slug} links into the app`);
        assert.match(s.screenshotUrl, /^\/images\/magazine\/spotlight\/[a-z0-9-]+\.webp$/);
        const webp = path.join(REPO, 'public', s.screenshotUrl);
        assert.ok(fs.existsSync(webp), `${s.screenshotUrl} is committed`);
        assert.ok(fs.existsSync(webp.replace(/\.webp$/, '.jpg')), `${s.slug} has a JPEG twin for print`);
        assert.ok(Array.isArray(s.steps) && s.steps.length >= 3, `${s.slug} has steps`);
        assert.equal(s.facts.length, 3, `${s.slug} has three facts`);
        assert.ok(s.whatItDoes.length >= 1);
    }

    const manifest = compile('2026-12', { spotlightSlug: 'preflop-range-lab' });
    const [intro, howto] = manifest.pages.filter((p) => p.kind === 'feature_spotlight');
    assert.equal(intro.kicker, 'Feature Spotlight');
    assert.equal(intro.imageUrl, '/images/magazine/spotlight/preflop-charts.webp');
    assert.equal(intro.imageRole, 'art', 'the screenshot is site art, never a generated plate');
    assert.ok(howto.items.length >= 3);
    assert.equal(howto.ctaUrl, '/hub/preflop-charts');
    assert.equal(auditHouseSections(manifest.pages).length, 0);
});

test('HOUSE LAW 4: the Hand Of The Month is a labelled hypothetical hand with a consistent answer', () => {
    assert.ok(SITUATIONAL_HANDS.length >= 12, 'a year of hands');
    assert.equal(new Set(SITUATIONAL_HANDS.map((h) => h.slug)).size, SITUATIONAL_HANDS.length);
    for (const h of SITUATIONAL_HANDS) {
        const keys = h.options.map((o) => o.key);
        assert.ok(keys.includes(h.answer), `${h.slug} answers one of its own options`);
        assert.equal(h.reasoning.length, 3, `${h.slug} explains its answer`);
        assert.equal(h.keyNumbers.length, 3);
        assert.ok(h.streets.length >= 1 && h.question && h.setup);
    }

    const used = [];
    for (let i = 0; i < SITUATIONAL_HANDS.length; i += 1) {
        used.push(chooseSituationalHand({ previousSlugs: used }).slug);
    }
    assert.equal(new Set(used).size, SITUATIONAL_HANDS.length, 'no hand repeats inside a cycle');
    assert.equal(chooseFeatureSpotlight({ slug: 'trivia-not-a-slug' }).slug, FEATURE_SPOTLIGHTS[0].slug);

    const manifest = compile();
    const [spot, answer] = manifest.pages.filter((p) => p.kind === 'hand_of_the_month');
    for (const p of [spot, answer]) {
        assert.equal(p.kicker, HYPOTHETICAL_HAND_LABEL);
        assert.equal(p.meta.hypothetical, true);
    }
    assert.match(spot.headline, /^Hand Of The Month: /);
    assert.match(answer.headline, /^The Answer: /);
    assert.doesNotMatch(JSON.stringify(manifest.pages), /\bbots?\b/i, 'AI players are horses, never bots');

    const renderer = read('src/components/magazine/MagazineSpreadRenderer.js');
    assert.match(renderer, /Reveal The Answer/);
    assert.match(renderer, /const showAnswer = !interactive \|\| revealed \|\| Boolean\(pick\)/, 'print always shows the answer');
    const pdf = read('src/lib/magazine/magazinePdfBuilder.mjs');
    assert.match(pdf, /kind === 'hand_of_the_month'[\s\S]{0,80}renderHandOfTheMonthPdfPage/);
    assert.match(pdf, /turn to page \$\{answerPage\} for the answer/);
});

test('HOUSE LAW 5: New On Smarter.Poker lists only shipped work, each traced to merged pull requests', () => {
    for (const note of RELEASE_NOTES) {
        assert.match(note.shippedOn, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(note.prs.length >= 1 && note.prs.every((pr) => Number(pr.number) > 0), `${note.id} has a PR`);
        assert.match(note.path, /^\//);
    }
    for (const period of ['2026-11', '2026-12']) {
        const picked = selectReleaseNotesForPeriod(period);
        assert.ok(picked.length >= NEW_ON_MIN_ENTRIES, `${period} has enough news`);
        assert.ok(picked.every((n) => n.shippedOn.startsWith(period)));
        const perArea = new Map();
        for (const n of picked) perArea.set(n.area, (perArea.get(n.area) || 0) + 1);
        assert.ok([...perArea.values()].every((c) => c <= NEW_ON_MAX_PER_AREA), 'no area crowds the page');
        const dates = picked.map((n) => n.shippedOn);
        assert.deepEqual(dates, [...dates].sort().reverse(), 'newest first');
    }

    const manifest = compile();
    const rows = manifest.pages.filter((p) => p.kind === 'new_on_smarter_poker').flatMap((p) => p.items);
    assert.ok(rows.length >= NEW_ON_MIN_ENTRIES);
    for (const row of rows) {
        assert.match(row.qrUrl, /utm_source=mag_qr/, 'every entry link is tagged for the issue');
        assert.ok(row.prs.length >= 1);
    }
});

test('HOUSE LAW 6: the editorial gate blocks a draft missing any house section', () => {
    const base = compile();
    const codes = (pages) => auditHouseSections(pages).map((p) => p.code);
    assert.deepEqual(codes(base.pages), []);

    assert.ok(codes(base.pages.filter((p) => p.kind !== 'feature_spotlight')).includes('spotlight_missing'));
    assert.ok(codes(base.pages.filter((p) => p.kind !== 'hand_of_the_month')).includes('hand_missing'));
    assert.ok(codes(base.pages.filter((p) => p.kind !== 'new_on_smarter_poker')).includes('new_on_missing'));

    const unlabelled = base.pages.map((p) => (p.kind === 'hand_of_the_month' ? { ...p, kicker: 'Hand Of The Month' } : p));
    assert.ok(codes(unlabelled).includes('hand_label'), 'a made-up hand is always labelled as one');

    const thin = base.pages.map((p) => (p.kind === 'new_on_smarter_poker' ? { ...p, items: p.items.slice(0, 1) } : p));
    assert.ok(codes(thin).includes('new_on_entries'));

    const { report } = runMagazineQualityGate(
        { ...base, pages: base.pages.map((p) => (p.kind === 'feature_spotlight' ? { ...p, imageUrl: '' } : p)) },
        { vaultItems: [], now: new Date('2026-12-10') }
    );
    assert.ok(report.blocking.some((b) => b.code === 'spotlight_screenshot'));
});

test('HOUSE LAW 7: the PDF prints the spotlight screenshot from the site itself and nowhere else', () => {
    const ok = 'https://smarter.poker/images/magazine/spotlight/poker-academy.jpg';
    assert.equal(isAllowedSpotlightScreenshotUrl(ok), true);
    for (const bad of [
        'http://smarter.poker/images/magazine/spotlight/poker-academy.jpg',
        'https://evil.example/images/magazine/spotlight/poker-academy.jpg',
        'https://smarter.poker.evil.example/images/magazine/spotlight/poker-academy.jpg',
        'https://smarter.poker/images/magazine/spotlight/poker-academy.jpg?x=1',
        'https://smarter.poker/images/magazine/spotlight/../../api/secret.jpg',
        'https://smarter.poker/images/other/poker-academy.jpg',
        'https://smarter.poker/images/magazine/spotlight/poker-academy.webp',
    ]) {
        assert.equal(isAllowedSpotlightScreenshotUrl(bad), false, bad);
    }
    assert.equal(
        pdfSpotlightScreenshotUrl({ kind: 'feature_spotlight', imageUrl: '/images/magazine/spotlight/poker-academy.webp' }),
        ok
    );
    assert.equal(pdfSpotlightScreenshotUrl({ kind: 'cover_feature', imageUrl: '/images/magazine/spotlight/poker-academy.webp' }), '');
    assert.equal(pdfSpotlightScreenshotUrl({ kind: 'feature_spotlight', imageUrl: 'https://evil.example/x.webp' }), '');
});

test('HOUSE LAW 8: articles show a read time and page views count only after a real stop', async () => {
    const metrics = await import('../src/lib/magazine/magazineReaderMetrics.mjs');
    const long = { paragraphs: [Array.from({ length: 460 }, () => 'word').join(' ')] };
    assert.equal(metrics.estimateReadMinutes(long), 2);
    assert.equal(metrics.formatReadTime(2), '2 Min Read');
    assert.equal(metrics.estimateReadMinutes({ paragraphs: ['A short caption.'] }), 0, 'short pages carry no label');
    assert.ok(metrics.MAGAZINE_PAGE_VIEW_DWELL_MS >= 1500, 'flicking past a page is not a view');

    const props = metrics.magazinePageViewProperties({
        issueSlug: '2026-11',
        page: { pageNumber: 18, kind: 'feature_spotlight', department: 'Features', headline: 'x' },
        view: 'flipbook',
    });
    assert.deepEqual(Object.keys(props).sort(), ['department', 'issue', 'kind', 'page_number', 'view']);

    const reader = read('pages/hub/magazine/[issue].js');
    assert.match(reader, /countMagazinePageView\(manifest\.slug, page, 'flipbook'\)/);
    assert.match(reader, /countMagazinePageView\(issueSlug, page, 'reader'\)/);
    assert.match(reader, /formatReadTime\(estimateReadMinutes\(page\)\)/);
    assert.match(reader, /Reveal The Answer/, 'the reader view covers the hand answer too');
    assert.doesNotMatch(read('src/lib/magazine/magazineReaderMetrics.mjs'), /^import .*analytics/m, 'analytics load on demand, never on first paint');
});
