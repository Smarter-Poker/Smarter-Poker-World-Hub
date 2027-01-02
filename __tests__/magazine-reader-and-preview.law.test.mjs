/**
 * PHASE 2 LAW SUITE - MAGAZINE READER VIEW, FLIPBOOK FIT AND DRAFT PREVIEW PRIVACY
 *
 * Locks the fixes from the live audit of /hub/magazine/2026-11 (2026-12-03):
 *
 *   LAW 1: A draft issue (`review` / `accumulating`) stays private until an
 *          administrator publishes it. `?preview=1` never unlocks a draft in a
 *          server render (the flipbook page or the print proof); drafts reach the
 *          browser only through the admin-gated `/api/news/magazine?includeReview=1`
 *          with the signed-in bearer token. `/api/news/magazine-pdf?preview=1`
 *          serves a draft only to a verified admin, operator or cron caller.
 *   LAW 2: Reader standings / money list / champions board rows never print NaN;
 *          the value shown is the one the flipbook table shows for that row.
 *   LAW 3: Reader category tags are Title Case ("News", "Tournament", "Industry").
 *   LAW 4: Reader articles follow page numbers, items keep the flipbook's printed
 *          order (lead item first), and the edition label reads "Reader Edition".
 *   LAW 5: The flipbook spread is capped by the viewport height so a whole spread
 *          and its prev/next controls fit on a 1440 x 992 window, and a turned
 *          spread scrolls into view.
 *   LAW 6: The next and previous spreads' pictures are preloaded, and the current
 *          spread's page pictures carry <link rel="preload" as="image">.
 *   LAW 7: On phones the toolbar is one horizontally scrollable row, with a
 *          one-line tip that switches to reader view.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    commissionedCoverPath,
    formatChipsOnly,
    isMagazineFallbackImageUrl,
    magazineIssueLabel,
    stripMagazineDashes,
} from '../src/lib/magazine/magazineSchema.mjs';
import { optimizedImageUrl } from '../src/lib/images/optimizedSrcSet.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const ISSUE_PAGE = 'pages/hub/magazine/[issue].js';
const PRINT_PAGE = 'pages/hub/magazine/print/[issue].js';
const PDF_API = 'pages/api/news/magazine-pdf.js';

const issueSrc = read(ISSUE_PAGE);
const printSrc = read(PRINT_PAGE);
const pdfSrc = read(PDF_API);

function functionBody(src, signature) {
    const start = src.indexOf(signature);
    assert.ok(start >= 0, `missing ${signature}`);
    let depth = 0;
    let opened = false;
    // Start at the body brace, after any destructured parameters.
    for (let i = src.indexOf(') {', start) + 2; i < src.length; i += 1) {
        const ch = src[i];
        if (ch === '{') {
            depth += 1;
            opened = true;
        } else if (ch === '}') {
            depth -= 1;
            if (opened && depth === 0) return src.slice(start, i + 1);
        }
    }
    throw new Error(`unterminated ${signature}`);
}

// The reader's pure helpers live between markers in the page and are JSX-free,
// so this suite runs the exact production code, not a copy of it.
function loadReaderHelpers() {
    const startMarker = '// READER_PURE_HELPERS_START';
    const endMarker = '// READER_PURE_HELPERS_END';
    const start = issueSrc.indexOf(startMarker);
    const end = issueSrc.indexOf(endMarker);
    assert.ok(start >= 0 && end > start, 'reader helper block markers must stay in [issue].js');
    const block = issueSrc.slice(start, end);
    assert.doesNotMatch(block, /^\s*import\s/m, 'the helper block must stay import-free');
    assert.doesNotMatch(block, /<[A-Za-z][^>]*>/, 'the helper block must stay JSX-free');
    const names = [
        'SPREAD_MIN_PAGE_WIDTH',
        'SPREAD_PAGE_ASPECT',
        'readerShowsSpreads',
        'spreadMaxWidth',
        'contentsEntriesFromPages',
        'readerFiniteNumber',
        'formatReaderStandingRank',
        'formatReaderStandingValue',
        'toTitleCaseCategory',
        'orderReaderItems',
        'sortReaderPages',
        'readerEditionLabel',
        'spreadMainImageUrls',
        'collectSpreadImageUrls',
        'adjacentSpreadImageUrls',
        'magazineThumbUrl',
    ];
    const factory = new Function(
        'stripMagazineDashes',
        'formatChipsOnly',
        'isMagazineFallbackImageUrl',
        'optimizedImageUrl',
        'commissionedCoverPath',
        'magazineIssueLabel',
        `${block}\nreturn { ${names.join(', ')} };`
    );
    return factory(stripMagazineDashes, formatChipsOnly, isMagazineFallbackImageUrl, optimizedImageUrl, commissionedCoverPath, magazineIssueLabel);
}

const H = loadReaderHelpers();

// ── LAW 1: draft preview requires a verified admin ──────────────────────────
test('LAW 1a: the flipbook and print proof server renders read published issues only, whatever ?preview says', () => {
    for (const [rel, src] of [
        [ISSUE_PAGE, issueSrc],
        [PRINT_PAGE, printSrc],
    ]) {
        const ssr = functionBody(src, 'export async function getServerSideProps');
        assert.doesNotMatch(ssr, /'review'|'accumulating'/, `${rel} SSR must never select draft statuses`);
        assert.doesNotMatch(ssr, /\.in\(\s*'status'/, `${rel} SSR must not widen the status filter`);
        const publishedFilters = ssr.match(/\.eq\('status', 'published'\)/g) || [];
        assert.ok(publishedFilters.length >= 2, `${rel} SSR must filter both issue queries to published`);
        assert.match(
            ssr,
            /filter\(\(r\) => r && r\.status === 'published'\)/,
            `${rel} SSR must drop any non-published row (defence in depth)`
        );
        assert.match(ssr, /private, no-store, max-age=0/, `${rel} keeps the private no-store header for preview`);
        // Non-admins get the published-only behaviour: a draft-only issue is not found.
        assert.match(ssr, /wantsPreview \? previewShell : \{ notFound: true \}/);
        assert.match(ssr, /manifest: null|issue: null/, `${rel} preview shell must carry no draft content`);
    }
    // The flipbook keeps its public cache only for non-preview requests.
    const issueSsr = functionBody(issueSrc, 'export async function getServerSideProps');
    assert.match(issueSsr, /if \(!wantsPreview\) \{\s*res\.setHeader\('Cache-Control', 'public, s-maxage=120/);
});

test('LAW 1b: drafts reach the browser only through the admin-gated API with the signed-in bearer token', () => {
    for (const [rel, src] of [
        [ISSUE_PAGE, issueSrc],
        [PRINT_PAGE, printSrc],
    ]) {
        const hook = functionBody(src, 'function useAdminMagazinePreview');
        assert.match(hook, /\/api\/news\/magazine\?issue=\$\{encodeURIComponent\(previewSelector\)\}&includeReview=1/, rel);
        assert.match(hook, /authedFetch\(/, `${rel} must send the bearer token`);
        assert.match(hook, /getAccessToken\(\)/, `${rel} skips the request when nobody is signed in`);
        assert.match(hook, /status: 'denied'/, `${rel} must fall back to published-only on refusal`);
        const download = functionBody(src, 'async function downloadAdminDraftPdf');
        assert.match(download, /authedFetch\(href/, `${rel} draft PDF download must carry the bearer token`);
    }
    // The magazine API itself refuses draft reads to anyone but an admin or cron caller.
    const apiSrc = read('pages/api/news/magazine.js');
    assert.match(apiSrc, /const auth = wantsReview \? await authorizeAdminOrCron\(req, sb\) : null;/);
    assert.match(apiSrc, /if \(wantsReview && !auth\) \{\s*return res\.status\(401\)/);
    assert.match(apiSrc, /!profile\.is_admin && !ADMIN_ROLES\.includes\(profile\.role\)/);
});

function makePdfMock(issueRow) {
    const calls = { statusFilters: [], uploads: 0, updates: 0 };
    const sb = {
        from(table) {
            const chain = {
                select: () => chain,
                in: (col, vals) => {
                    calls.statusFilters.push([col, vals]);
                    return chain;
                },
                eq: () => chain,
                order: () => chain,
                // The mock ignores the filters on purpose: the handler itself must still
                // refuse a draft row to a caller who is not an administrator.
                limit: async () => ({ data: table === 'magazine_issues' && issueRow ? [issueRow] : [], error: null }),
                update: () => {
                    calls.updates += 1;
                    return { eq: async () => ({ data: [], error: null }) };
                },
            };
            return chain;
        },
        storage: {
            from: () => ({
                upload: async () => {
                    calls.uploads += 1;
                    return { data: {}, error: null };
                },
                getPublicUrl: () => ({ data: { publicUrl: null } }),
            }),
        },
    };
    return { sb, calls };
}

async function callPdf(handler, { query, issueRow, headers = {} }) {
    const { sb, calls } = makePdfMock(issueRow);
    const out = { statusCode: 200, headers: {}, body: null };
    const req = {
        method: 'GET',
        headers: { ...headers },
        query,
        _rateLimitFn: () => true,
        _fetchImpl: async () => ({ ok: false }),
        _supabase: sb,
    };
    const res = {
        setHeader(k, v) {
            out.headers[String(k).toLowerCase()] = v;
        },
        status(c) {
            out.statusCode = c;
            return this;
        },
        redirect(c) {
            out.statusCode = c;
            return this;
        },
        send(b) {
            out.body = b;
            return this;
        },
        end(b) {
            if (b !== undefined) out.body = b;
            return this;
        },
        json(p) {
            out.body = p;
            return this;
        },
    };
    await handler(req, res);
    return { ...out, calls };
}

const tinyManifest = {
    slug: '2026-12',
    issuePeriod: '2026-12',
    issueNumber: 2,
    volumeNumber: 1,
    pages: [{ pageNumber: 1, kind: 'front_cover', headline: 'Draft Cover' }],
};

test('LAW 1c: /api/news/magazine-pdf?preview=1 serves a draft to a verified admin only', async () => {
    const { default: pdfHandler } = await import('../pages/api/news/magazine-pdf.js');
    const draftRow = {
        id: 'draft-1',
        issue_number: 2,
        volume_number: 1,
        issue_period: '2026-12',
        slug: '2026-12',
        status: 'review',
        manifest_json: tinyManifest,
        pdf_url: null,
    };

    const anonymous = await callPdf(pdfHandler, { query: { issue: '2026-12', preview: '1' }, issueRow: draftRow });
    assert.equal(anonymous.statusCode, 404, 'an anonymous preview of a draft must be not found');
    assert.notEqual(anonymous.headers['content-type'], 'application/pdf');
    assert.deepEqual(anonymous.calls.statusFilters.at(-1), ['status', ['published']], 'anonymous reads ask for published only');

    const priorKey = process.env.ADMIN_API_KEY;
    process.env.ADMIN_API_KEY = 'reader-law-operator-key';
    try {
        const wrongKey = await callPdf(pdfHandler, {
            query: { issue: '2026-12', preview: '1' },
            issueRow: draftRow,
            headers: { 'x-admin-key': 'not-the-key' },
        });
        assert.equal(wrongKey.statusCode, 404, 'a wrong operator key gets the published-only behaviour');

        const admin = await callPdf(pdfHandler, {
            query: { issue: '2026-12', preview: '1' },
            issueRow: draftRow,
            headers: { 'x-admin-key': 'reader-law-operator-key' },
        });
        assert.equal(admin.statusCode, 200, 'a verified operator can proof the draft PDF');
        assert.equal(admin.headers['content-type'], 'application/pdf');
        assert.equal(admin.headers['cache-control'], 'private, no-store');
        assert.equal(admin.calls.uploads, 0, 'a draft PDF is never uploaded');
        assert.equal(admin.calls.updates, 0, 'a draft PDF is never cached on the issue row');
    } finally {
        if (priorKey === undefined) delete process.env.ADMIN_API_KEY;
        else process.env.ADMIN_API_KEY = priorKey;
    }

    // A published issue still downloads for everyone; ?preview keeps it private to caches.
    const published = await callPdf(pdfHandler, {
        query: { issue: '2026-12', preview: '1' },
        issueRow: { ...draftRow, id: 'pub-1', status: 'published' },
    });
    assert.equal(published.statusCode, 200);
    assert.equal(published.headers['cache-control'], 'private, no-store');

    assert.match(pdfSrc, /const auth = wantsRefresh \|\| wantsPreview \? await authorizeAdminOrCron\(req, sb\) : null;/);
    assert.match(pdfSrc, /const includeDrafts = Boolean\(auth\);/);
    assert.doesNotMatch(pdfSrc, /Boolean\(auth \|\| wantsPreview\)/, 'preview alone must never unlock drafts');
});

// ── LAW 2: no NaN in reader rows ─────────────────────────────────────────────
test('LAW 2: reader standings rows show the flipbook value and never print NaN', () => {
    const { formatReaderStandingValue: value, formatReaderStandingRank: rank } = H;

    // Champions Board: the row's "points" carries the source text (column "Source").
    assert.equal(value({ rank: 1, playerName: 'Maxwell Guo Wins The Main Event', points: 'PokerNews' }, { valueLabel: 'Source' }), 'PokerNews');
    // Money list: a numeric prize in a prize column prints in Chips, never as points.
    assert.equal(value({ playerName: 'Maxwell Guo', points: '1,250,000' }, { valueLabel: 'Prize Money' }), '1,250,000 Chips');
    assert.equal(value({ playerName: 'Maxwell Guo', prizePoolChips: 98000 }, { valueLabel: 'Points' }), '98,000 Chips');
    // Real POY standings keep "Pts".
    assert.equal(value({ playerName: 'A', points: 1234.5 }, { valueLabel: 'Points' }), '1,234.5 Pts');
    assert.equal(value({ playerName: 'A', points: '2,040' }, {}), '2,040 Pts');
    // Kings Club rows print the prize pool in Chips.
    assert.equal(value({ name: 'Sunday Major', prizePoolChips: 15507.5 }, { isKings: true }), '15,507.50 Chips');
    assert.equal(value({ name: 'Sunday Major', prizePoolLabel: '$5,000' }, { isKings: true }), '5,000 Chips');

    // Anything that is not a finite number is omitted, never printed.
    const hostile = [
        { points: NaN },
        { points: 'NaN' },
        { points: Infinity },
        { points: '-Infinity' },
        { points: undefined, score: 'NaN' },
        { points: null },
        { points: {} },
        {},
        { prizePoolChips: NaN },
        { prizePoolChips: 'abc', prizeLabel: '' },
    ];
    for (const row of hostile) {
        for (const opts of [{}, { valueLabel: 'Prize' }, { valueLabel: 'Source' }, { isKings: true }]) {
            const out = value(row, opts);
            assert.doesNotMatch(out, /NaN|Infinity|undefined|null/, `row ${JSON.stringify(row)} printed "${out}"`);
        }
    }

    assert.equal(rank({ rank: 3 }, 0), '#3');
    assert.equal(rank({ place: '7' }, 0), '#7');
    assert.equal(rank({ rank: NaN }, 4), '#5');
    assert.equal(rank({ rank: 'NaN' }, 1), '#2');
    assert.equal(rank({}, 9), '#10');

    // The reader card uses the guarded helpers; the old NaN-prone formatter is gone.
    assert.doesNotMatch(issueSrc, /formatReaderPrizeMetric/);
    assert.doesNotMatch(issueSrc, /Number\(r\?\.points \|\| r\?\.poy_points/);
    assert.match(issueSrc, /formatReaderStandingValue\(r, \{ isKings, valueLabel: standingsValueLabel \}\)/);
    assert.match(issueSrc, /const rank = formatReaderStandingRank\(r, idx\);/);
});

// ── LAW 3: Title Case categories ─────────────────────────────────────────────
test('LAW 3: reader category tags render in Title Case', () => {
    const { toTitleCaseCategory: tc } = H;
    assert.equal(tc('news'), 'News');
    assert.equal(tc('tournament'), 'Tournament');
    assert.equal(tc('industry'), 'Industry');
    assert.equal(tc('tournament_result'), 'Tournament Result');
    assert.equal(tc('WSOP news'), 'WSOP News');
    assert.equal(tc(''), '');
    assert.equal(tc(null), '');

    const start = issueSrc.indexOf('const itemMetaLine =');
    assert.ok(start > 0);
    const metaBlock = issueSrc.slice(start, issueSrc.indexOf('const rawItemUrl', start));
    assert.match(metaBlock, /toTitleCaseCategory\(item\?\.category\)/);
    const metaStyle = issueSrc.slice(issueSrc.indexOf('{itemMetaLine && ('), issueSrc.indexOf('{itemMetaLine}'));
    assert.doesNotMatch(metaStyle, /textTransform:\s*'(uppercase|lowercase)'/, 'the tag text is shown as written');
});

// ── LAW 4: reader order and edition label ────────────────────────────────────
test('LAW 4: reader articles follow page numbers and items keep the flipbook order', () => {
    const pages = [
        { pageNumber: 1, kind: 'front_cover', tocGroup: 'features' },
        { pageNumber: 12, kind: 'cover_feature', tocGroup: 'features' },
        { pageNumber: 2, kind: 'house_promo_spread', tocGroup: 'departments' },
        { pageNumber: 4, kind: 'toc_left', tocGroup: 'departments' },
        { pageNumber: 30, kind: 'strategy_nlh', tocGroup: 'strategy' },
        { pageNumber: 3, kind: 'editor_first_hand', tocGroup: 'departments' },
        { pageNumber: 22, kind: 'final_table_live', tocGroup: 'departments' },
        { pageNumber: 10, kind: 'cover_feature', tocGroup: 'features' },
    ];
    assert.deepEqual(
        H.sortReaderPages(pages).map((p) => p.pageNumber),
        [2, 3, 10, 12, 22, 30],
        'sorted by page number, with the cover and contents pages left out'
    );

    const page22 = {
        kind: 'final_table_live',
        leadItemIndex: 1,
        items: [{ headline: 'Second Story' }, { headline: 'Lead Story' }, { title: 'Third Story' }, { summary: 'no headline' }],
    };
    assert.deepEqual(
        H.orderReaderItems(page22).map((it) => it.headline || it.title),
        ['Lead Story', 'Second Story', 'Third Story']
    );
    assert.deepEqual(
        H.orderReaderItems({ kind: 'news_rail', leadItemIndex: 9, items: [{ headline: 'A' }, { headline: 'B' }] }).map((i) => i.headline),
        ['A', 'B'],
        'an out of range lead falls back to the first item, as the flipbook does'
    );
    assert.deepEqual(
        H.orderReaderItems({ kind: 'live_series_radar', items: [{ name: 'X' }, { name: 'Y' }] }).map((i) => i.name),
        ['X', 'Y']
    );

    assert.equal(H.readerEditionLabel({ volumeNumber: 1, issueNumber: 2, issuePeriod: '2026-12' }), 'Reader Edition • Vol. 1, No. 1');
    assert.equal(H.readerEditionLabel({ volumeNumber: 2, issueNumber: 14, issuePeriod: '2027-12' }), 'Reader Edition • Vol. 2, No. 13');
    assert.doesNotMatch(issueSrc, /Clean Mobile Reader/);

    assert.match(issueSrc, /const readerPages = useMemo\(\(\) => sortReaderPages\(pages\), \[pages\]\);/);
    assert.match(issueSrc, /\{readerPages\.map\(\(page, idx\) => \{/);
    assert.doesNotMatch(issueSrc, /const sectionPages = pages\.filter/, 'reader must not regroup pages out of order');
    assert.match(issueSrc, /const readerItems = orderReaderItems\(page\);/);
    assert.match(issueSrc, /readerItems\.slice\(0, 8\)\.map/);
});

test('LAW 4b: reader pictures load reliably and never leave a broken box', () => {
    const card = functionBody(issueSrc, 'function ArticleReaderSectionCard');
    const img = card.match(/<img\b[\s\S]*?\/>/);
    assert.ok(img, 'reader hero image present');
    assert.match(img[0], /width=\{\d+\}/);
    assert.match(img[0], /height=\{\d+\}/);
    assert.match(img[0], /loading=\{heroImageEager \? 'eager' : 'lazy'\}/);
    assert.match(img[0], /dataset\.fb/);
    assert.match(img[0], /setHeroImageFailed\(true\)/);
    assert.match(card, /aspectRatio: '16 \/ 9'/);
    assert.match(card, /const heroImageEager = readerIndex < 3;/);
    assert.match(card, /!heroImageFailed &&/);
    assert.match(card, /isMagazineFallbackImageUrl\(readerPicture\)/);
    assert.doesNotMatch(card, /src=\{readerPicture \|\| FALLBACK_MAGAZINE_IMAGE\}/, 'never a placeholder plate in the reader');
});

// ── LAW 5: readable pages, spreads only when both pages are wide enough ─────
test('LAW 5: two pages sit side by side only when each is at least 600px wide; otherwise one readable page', () => {
    assert.equal(H.SPREAD_PAGE_ASPECT, 0.77, 'pages are 8.375 x 10.875');
    assert.equal(H.SPREAD_MIN_PAGE_WIDTH, 600);
    // Phones, tablets, portrait windows and small laptops get single pages.
    assert.equal(H.readerShowsSpreads({ width: 390, height: 844 }), false);
    assert.equal(H.readerShowsSpreads({ width: 1024, height: 768 }), false);
    assert.equal(H.readerShowsSpreads({ width: 1180, height: 820 }), false);
    assert.equal(H.readerShowsSpreads({ width: 1300, height: 1400 }), false, 'portrait never shows a spread');
    // Wide windows show the spread with each page 600px or more.
    assert.equal(H.readerShowsSpreads({ width: 1240, height: 800 }), true);
    assert.equal(H.readerShowsSpreads({ width: 1440, height: 900 }), true);
    // The width is set by the page cap, never squeezed by window height.
    assert.equal(H.spreadMaxWidth({ pageCount: 2, zoomed: false }), '1400px');
    assert.equal(H.spreadMaxWidth({ pageCount: 1, zoomed: false }), '760px');
    assert.ok(parseInt(H.spreadMaxWidth({ pageCount: 2, zoomed: true }), 10) > 1400, 'zoom still enlarges the spread');
    assert.doesNotMatch(issueSrc, /SPREAD_HEADROOM/, 'the height-squeezed spread is gone');
    assert.match(issueSrc, /const nextSingle = !readerShowsSpreads\(\{ width: window\.innerWidth, height: window\.innerHeight \}\);/);
    assert.match(issueSrc, /maxWidth: spreadMaxWidth\(\{ pageCount: currentSpread\.pages\.length, zoomed \}\)/);
    assert.doesNotMatch(issueSrc, /max-width: 570px !important/, 'a single page is no longer capped at 570px');

    // A turned spread scrolls into view (keys, buttons, scrubber and the thumbnail strip).
    assert.equal((issueSrc.match(/turnScrollPendingRef\.current = true;/g) || []).length, 4);
    assert.match(issueSrc, /el\.scrollIntoView\(\{ behavior: 'smooth', block: 'start' \}\)/);
    assert.match(issueSrc, /ref=\{spreadWrapRef\}/);
    assert.match(issueSrc, /e\.key === 'ArrowLeft'[\s\S]*?goPrevSpread\(\)/);
    assert.match(issueSrc, /e\.key === 'ArrowRight'[\s\S]*?goNextSpread\(\)/);
});

// ── LAW 6: adjacent spread preloading ────────────────────────────────────────
test('LAW 6: the next and previous spreads are preloaded and the current spread pictures carry preload links', () => {
    const fallback = '/api/news/email-image?fallback=1&w=960&h=540';
    const spreads = [
        { pages: [{ pageNumber: 1, imageUrl: 'https://cdn.example/cover.jpg' }] },
        {
            pages: [
                { pageNumber: 2, imageUrl: 'https://cdn.example/p2.jpg', items: [{ imageUrl: 'https://cdn.example/i2.jpg' }] },
                { pageNumber: 3, imageUrl: fallback, items: [{ imageUrl: fallback }, { imageUrl: '' }] },
            ],
        },
        {
            pages: [
                { pageNumber: 4, imageRole: 'none', imageUrl: 'https://cdn.example/hidden.jpg', items: [{ imageUrl: 'https://cdn.example/i4.jpg' }] },
                { pageNumber: 5, imageUrl: 'https://cdn.example/cover.jpg' },
            ],
        },
    ];
    assert.deepEqual(H.collectSpreadImageUrls(spreads[1]), ['https://cdn.example/p2.jpg', 'https://cdn.example/i2.jpg']);
    assert.deepEqual(H.spreadMainImageUrls(spreads[2]), ['https://cdn.example/cover.jpg'], 'imageRole none shows no page picture');
    assert.deepEqual(
        H.adjacentSpreadImageUrls(spreads, 1),
        ['https://cdn.example/cover.jpg', 'https://cdn.example/i4.jpg'],
        'next spread (page pictures, then item pictures) before the previous one; fallbacks and hidden pictures skipped'
    );
    assert.deepEqual(H.adjacentSpreadImageUrls(spreads, 0), ['https://cdn.example/p2.jpg', 'https://cdn.example/i2.jpg']);
    assert.deepEqual(H.adjacentSpreadImageUrls([], 0), []);

    assert.match(issueSrc, /adjacentSpreadImageUrls\(spreads, boundedSpreadIndex\)/);
    assert.match(issueSrc, /const img = new window\.Image\(\);/);
    assert.match(issueSrc, /preloadedImageUrlsRef\.current\.add\(url\)/);
    assert.match(issueSrc, /key=\{`mag-preload:\$\{href\}`\}\s+rel="preload"\s+as="image"\s+href=\{href\}\s+imageSrcSet=\{srcSet\}\s+imageSizes=\{srcSet \? MAGAZINE_SCREEN_IMAGE_SIZES : undefined\}\s+fetchPriority=\{i === 0 \? 'high' : undefined\}/);
    // Preloads warm the same optimized copies the pages show (same srcset), never the raw files.
    assert.match(issueSrc, /const url = magazineScreenImageUrl\(raw\);/);
    assert.match(issueSrc, /spreadMainImageUrls\(currentSpread\)\s*\.slice\(0, 4\)\s*\.map\(\(raw\) => \(\{ href: magazineScreenImageUrl\(raw\), srcSet: magazineScreenImageSrcSet\(raw\) \}\)\)/);
    assert.match(issueSrc, /spreadMainImageUrls\(currentSpread\)/);
});

// ── LAW 7: phone toolbar ─────────────────────────────────────────────────────
test('LAW 7: on phones the toolbar is one scrollable row and a tip offers reader view', () => {
    assert.match(issueSrc, /className="sp-mag-toolbar-actions"/);
    assert.match(
        issueSrc,
        /@media \(max-width: 600px\) \{ \.sp-mag-toolbar-actions \{ flex-wrap: nowrap !important; overflow-x: auto;/
    );
    assert.match(issueSrc, /\.sp-mag-toolbar-actions > \* \{ flex: 0 0 auto; white-space: nowrap; \}/);
    assert.match(issueSrc, /'\.sp-mag-phone-reader-tip \{ display: none; \}'/);
    assert.match(issueSrc, /\.sp-mag-phone-reader-tip \{ display: flex; \}/);
    assert.match(issueSrc, /<span>Tip: Reader View Is Easier To Read On A Phone<\/span>/);
    const tip = issueSrc.slice(issueSrc.indexOf('className="sp-mag-phone-reader-tip"'), issueSrc.indexOf('ref={spreadWrapRef}'));
    // Pass 5 (2026-12-10): the tip opens Reader View at the page being read.
    assert.match(tip, /onClick=\{openReaderAtCurrentPage\}/);
    assert.match(tip, /Open Reader View/);
    assert.doesNotMatch(tip, /display:/, 'the media query alone decides when the tip shows');
});

test('player-facing copy in the changed files has no em or en dashes', () => {
    for (const [rel, src] of [
        [ISSUE_PAGE, issueSrc],
        [PRINT_PAGE, printSrc],
        [PDF_API, pdfSrc],
    ]) {
        assert.doesNotMatch(src, /[–—]/, `${rel} must not contain em or en dashes`);
    }
});

// ── LAW 5b: the contents drawer mirrors the printed contents pages ──────────
test('LAW 5b: the contents drawer lists what pages 4 and 5 print, in page order', () => {
    const pages = [
        { kind: 'front_cover', pageNumber: 1 },
        { kind: 'toc_left', pageNumber: 4, items: [
            { headline: 'Taipei: Joris Ruijs Wins The APT Championship', pageNumber: 16 },
            { headline: 'First Hand: A Letter From The Editors', pageNumber: 3 },
        ] },
        { kind: 'toc_right', pageNumber: 5, items: [
            { headline: 'Live Series Radar', pageNumber: 38 },
            { headline: 'Duplicate Of Sixteen', pageNumber: 16 },
            { headline: '', pageNumber: 40 },
        ] },
    ];
    const out = H.contentsEntriesFromPages(pages);
    assert.deepEqual(out.map((e) => e.pageNumber), [3, 16, 38]);
    assert.equal(out[1].headline, 'Taipei: Joris Ruijs Wins The APT Championship');
    assert.deepEqual(H.contentsEntriesFromPages([{ kind: 'news_rail', items: [{ headline: 'x', pageNumber: 6 }] }]), []);
    assert.match(issueSrc, /const printed = contentsEntriesFromPages\(pages\);\s*if \(printed\.length > 0\) return printed;/);
});

// ── LAW 5c: the reader reopens on the last page read ────────────────────────
test('LAW 5c: the reader reopens on the last page read unless the link names a page', () => {
    const block = issueSrc.slice(issueSrc.indexOf('// Reopen on the last page read'));
    assert.match(block, /if \(router\.query\?\.page\) return;/);
    assert.match(block, /setActivePageNumber\(savedResumePage\);/);
    assert.match(block, /setSpreadIndex\(findSpreadIndexForPage\(spreads, savedResumePage\)\);/);
    assert.match(issueSrc, /Start At The Cover/);
});

// ── LAW 5d: reflowed reader text is at least 16px ───────────────────────────
test('LAW 5d: reader view body text and item summaries are 16px or larger', () => {
    const start = issueSrc.indexOf('function ArticleReaderSectionCard');
    const card = issueSrc.slice(start, issueSrc.indexOf('\nfunction ', start + 10));
    const paragraphSizes = [...card.matchAll(/<p style=\{\{[^}]*fontSize: '([\d.]+)px'[^}]*lineHeight/g)].map((m) => Number(m[1]));
    assert.ok(paragraphSizes.length >= 4, 'reader paragraphs found');
    for (const size of paragraphSizes) assert.ok(size >= 16, `reader body text is ${size}px`);
});

// ── Spread thumbnails only ask the image optimizer for sources it accepts ──
// 2026-12-10: PageSpeed on /hub/magazine/2026-11 logged four 400s from
// /_next/image and the strip painted those thumbnails blank. The optimizer
// refuses a local source with a query string (Next 16 localPatterns default)
// and a source that is already an /_next/image URL.
test('Spread thumbnails never send the optimizer a source it answers 400 to', () => {
    const supa = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11/a-web.jpg';
    assert.equal(H.magazineThumbUrl(supa), `/_next/image?url=${encodeURIComponent(supa)}&w=256&q=75`);

    const local = '/images/magazine/plate.webp';
    assert.equal(H.magazineThumbUrl(local), `/_next/image?url=${encodeURIComponent(local)}&w=256&q=75`);

    const coverPath = '/images/magazine/covers/2026-12-step-inside-web.jpg';
    assert.equal(
        H.magazineThumbUrl(`https://smarter.poker${coverPath}`),
        `/_next/image?url=${encodeURIComponent(coverPath)}&w=256&q=75`,
        'a picked cover saved with its full address still gets a thumbnail'
    );

    const signed = '/api/news/email-image?spot=btn-vs-bb-turn-overbet-brick-202611&s=abc';
    assert.equal(H.magazineThumbUrl(signed), signed, 'a local source with a query is shown as is');

    const yt = 'https://img.youtube.com/vi/_r2H_w5DB7E/hqdefault.jpg';
    const wrapped = `/_next/image?url=${encodeURIComponent(yt)}&w=640&q=75`;
    assert.equal(
        H.magazineThumbUrl(wrapped),
        `/_next/image?url=${encodeURIComponent(yt)}&w=256&q=75`,
        'an optimizer URL is unwrapped and re-sized, never wrapped twice'
    );

    for (const src of [supa, local, signed, wrapped, yt]) {
        const out = H.magazineThumbUrl(src);
        if (!out.startsWith('/_next/image?')) continue;
        const inner = new URLSearchParams(out.slice('/_next/image?'.length)).get('url');
        assert.ok(!inner.startsWith('/_next/'), `${src} must not be double-wrapped`);
        assert.ok(!(inner.startsWith('/') && inner.includes('?')), `${src} must not send a local query to the optimizer`);
    }

    assert.equal(H.magazineThumbUrl('//evil.example/x.jpg'), '');
    assert.equal(H.magazineThumbUrl('https://unknown.example/x.jpg'), '');
});
