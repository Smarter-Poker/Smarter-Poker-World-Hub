/**
 * MAGAZINE GROWTH ON THE WEB (Dan, 2026-12-22)
 *
 * Two of Dan's magazine growth items, pinned so they cannot quietly regress:
 *
 *  1. A subscribe control on every issue page and on the Live Edition. The
 *     November issue page had no subscribe control of its own; the only way
 *     onto the list from an issue was the global floating bar. Each page now
 *     mounts its own inline Weekly Wire bar with a distinct source
 *     (capture:magazine_issue, capture:magazine_live), and the issue header
 *     has a Subscribe Free button that brings it into view.
 *
 *  2. Counting who tries a feature from the magazine on the web. The Live
 *     Edition's "Try It On Smarter.Poker" buttons and the newsstand box's
 *     feature link carry utm_source=magazine_web (never mag_qr, which belongs
 *     to the printed QR codes) and fire a magazine_feature_click event, so a
 *     click counts even when the reader is already on the site.
 *
 * WHY IT BROKE BEFORE, AND THE HARDENING
 *  - The floating bar decided where to step aside from a hand-kept list of
 *    exact paths (/hub/article, /hub/wire, /hub/magazine). Any page that added
 *    an inline bar and was not added to the list showed two bars. The list is
 *    now one pure rule (routeMountsInlineCaptureBar) covering the whole
 *    magazine tree, and inline bars register at runtime, so the floating bar
 *    and any second inline bar yield to the first inline bar on any route.
 *    GROWTH 3 walks every page file that mounts an inline bar and fails if
 *    its route would let the floating bar show too.
 *  - Feature links were raw note.path hrefs, invisible to attribution. They
 *    now go through one tagging helper that strips any utm_* already present,
 *    so a stray print tag can never reach the web.
 *
 * Pure: no packages, runs under plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ISSUE_PAGE = 'pages/hub/magazine/[issue].js';
const LIVE_PAGE = 'pages/hub/magazine/live.js';
const STRIP = 'src/components/magazine/MagazineLiveEditionStrip.js';
const BAR = 'src/components/news/NewsletterCaptureBar.js';
const ATTRIBUTION = 'src/lib/magazine/magazineWebAttribution.mjs';
const SUBSCRIBE_API = 'pages/api/news/subscribe.js';

function loadCaptureBarPureHelpers() {
    const src = read(BAR);
    const start = src.indexOf('export function normalizeCapturePath');
    const end = src.indexOf('export default function NewsletterCaptureBar');
    assert.ok(start >= 0 && end > start, 'the pure helper slice sits above the default export');
    const snippet = src.slice(start, end).replace(/^export\s+function\s+/gm, 'function ');
    const sb = { exports: {} };
    vm.runInNewContext(
        `${snippet}
exports.isNewsletterCaptureRoute = isNewsletterCaptureRoute;
exports.routeMountsInlineCaptureBar = routeMountsInlineCaptureBar;
exports.shouldCaptureBarYield = shouldCaptureBarYield;`,
        sb,
    );
    return sb.exports;
}

function inlineBarMounts(src) {
    return [...src.matchAll(/<NewsletterCaptureBar\b([^>]*)\/>/g)].map((m) => m[1]);
}

test('GROWTH 1: every issue page mounts its own subscribe bar (capture:magazine_issue) with a Subscribe Free header button', () => {
    const src = read(ISSUE_PAGE);
    assert.match(src, /import NewsletterCaptureBar from '\.\.\/\.\.\/\.\.\/src\/components\/news\/NewsletterCaptureBar\.js';/);
    const mounts = inlineBarMounts(src);
    assert.equal(mounts.length, 1, 'exactly one subscribe bar on the issue page');
    assert.match(mounts[0], /variant="inline"/);
    assert.match(mounts[0], /alwaysVisible/);
    assert.match(mounts[0], /source="capture:magazine_issue"/);
    assert.match(src, /const MAGAZINE_ISSUE_SUBSCRIBE_ID = 'magazine-issue-subscribe';/);
    assert.match(src, /id=\{MAGAZINE_ISSUE_SUBSCRIBE_ID\}\s+data-magazine-subscribe="capture:magazine_issue"/, 'the bar sits in the anchored bay');
    const barAt = src.indexOf('source="capture:magazine_issue"');
    const gateAt = src.indexOf('<SmarterAccountUnlockGate');
    assert.ok(barAt > 0 && gateAt > barAt, 'the subscribe bar sits above the unlock gate');

    const toolbarAt = src.indexOf('className="sp-mag-toolbar-actions"');
    const headerEnd = src.indexOf('</header>', toolbarAt);
    const toolbar = src.slice(toolbarAt, headerEnd);
    assert.match(toolbar, /className="sd-button sd-primary"\s+onClick=\{scrollToIssueSubscribe\}/, 'the header button is a cobalt #SmarterDesign button');
    assert.match(toolbar, />\s*Subscribe Free\s*</, 'Title Case label');
    assert.doesNotMatch(toolbar.slice(toolbar.indexOf('Subscribe Free') - 400, toolbar.indexOf('Subscribe Free')), /minHeight/, 'the 44px toolbar tap target is not overridden');
    assert.match(src, /function scrollToIssueSubscribe\(\) \{[\s\S]*?getElementById\(MAGAZINE_ISSUE_SUBSCRIBE_ID\)[\s\S]*?input\[type="email"\][\s\S]*?\.focus\(/);
});

test('GROWTH 2: the Live Edition mounts one subscribe bar (capture:magazine_live), and every source is one the subscribe API keeps', () => {
    const live = read(LIVE_PAGE);
    assert.match(live, /import NewsletterCaptureBar from '\.\.\/\.\.\/\.\.\/src\/components\/news\/NewsletterCaptureBar\.js';/);
    const mounts = inlineBarMounts(live);
    assert.equal(mounts.length, 1, 'exactly one subscribe bar on the Live Edition');
    assert.match(mounts[0], /variant="inline"/);
    assert.match(mounts[0], /alwaysVisible/);
    assert.match(mounts[0], /pathname="\/hub\/magazine\/live"/);
    assert.match(mounts[0], /source="capture:magazine_live"/);

    const api = read(SUBSCRIBE_API);
    const m = api.match(/typeof source === 'string' && \/(\^\[a-z0-9:_-\]\{1,64\}\$)\/i\.test\(source\)/);
    assert.ok(m, 'the subscribe API still validates source with its allow pattern');
    const allow = new RegExp(m[1], 'i');
    for (const source of ['capture:magazine_issue', 'capture:magazine_live', 'capture:magazine']) {
        assert.ok(allow.test(source), `${source} is stored as given, not rewritten to news_hub`);
    }
    assert.notEqual('capture:magazine_issue', 'capture:magazine_live', 'distinct sources so the two pages can be counted apart');
});

test('GROWTH 3: no page ever shows two subscribe bars: the floating bar yields on every route that mounts an inline bar, and a second inline bar yields to the first', () => {
    const { isNewsletterCaptureRoute, routeMountsInlineCaptureBar, shouldCaptureBarYield } = loadCaptureBarPureHelpers();

    for (const route of ['/hub/magazine', '/hub/magazine/', '/hub/magazine/live', '/hub/magazine/2026-11', '/hub/magazine/2026-12?page=4']) {
        assert.equal(isNewsletterCaptureRoute(route), true, `${route} takes a bar`);
        assert.equal(routeMountsInlineCaptureBar(route), true, `${route} carries its own inline bar`);
        assert.equal(shouldCaptureBarYield({ isInline: false, pathname: route }), true, `floating bar yields on ${route}`);
    }
    for (const route of ['/hub/article', '/hub/article/some-story', '/hub/wire']) {
        assert.equal(shouldCaptureBarYield({ isInline: false, pathname: route }), true, `floating bar yields on ${route}`);
    }
    // A route with no inline bar keeps the floating bar, unless an inline bar has registered at runtime.
    assert.equal(shouldCaptureBarYield({ isInline: false, pathname: '/hub/news' }), false);
    assert.equal(shouldCaptureBarYield({ isInline: false, pathname: '/hub/news', inlineCount: 1 }), true);
    // Inline bars: the first registered owns the slot; a later one yields; a lone one renders.
    const first = {};
    const second = {};
    assert.equal(shouldCaptureBarYield({ isInline: true, inlineOwner: first, self: first }), false);
    assert.equal(shouldCaptureBarYield({ isInline: true, inlineOwner: first, self: second }), true);
    assert.equal(shouldCaptureBarYield({ isInline: true, inlineOwner: null, self: first }), false);

    // Walk every page: a page that mounts an inline bar mounts exactly one, and its route makes the floating bar yield.
    const pagesDir = path.join(ROOT, 'pages');
    const files = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== 'api') walk(full);
            } else if (/\.(js|jsx|tsx)$/.test(entry.name)) files.push(full);
        }
    };
    walk(pagesDir);
    const mounting = files.filter((f) => /<NewsletterCaptureBar\b[^>]*variant="inline"/.test(fs.readFileSync(f, 'utf8')));
    assert.ok(mounting.length >= 5, 'the newsstand, Live Edition, issue, article and Weekly Wire pages mount inline bars');
    for (const file of mounting) {
        const rel = path.relative(pagesDir, file).replace(/\\/g, '/');
        const src = fs.readFileSync(file, 'utf8');
        assert.equal(inlineBarMounts(src).length, 1, `${rel} mounts exactly one subscribe bar`);
        const route = `/${rel}`
            .replace(/\.(js|jsx|tsx)$/, '')
            .replace(/\/index$/, '')
            .replace(/\[\[?\.{0,3}[^\]]+\]\]?/g, '2026-11');
        assert.equal(
            shouldCaptureBarYield({ isInline: false, pathname: route }),
            true,
            `${rel}: the floating bar must yield on ${route} from the first paint`,
        );
    }

    // The component wires the rule: one decision, runtime registration for inline bars, the floating bar mounted once.
    const bar = read(BAR);
    assert.match(bar, /const suppressedForInlineArticle = shouldCaptureBarYield\(\{\s*isInline,\s*pathname: cleanPath,\s*inlineCount: inlineSlot\.count,\s*inlineOwner: inlineSlot\.owner,\s*self: slotTokenRef\.current,\s*\}\);/);
    assert.match(bar, /const release = isInline \? registerInlineCaptureBar\(slotTokenRef\.current\) : null;/);
    assert.match(bar, /window\.addEventListener\(WIRE_INLINE_BAR_CHANGED_EVENT, syncSlot\)/);
    assert.match(bar, /window\.removeEventListener\(WIRE_INLINE_BAR_CHANGED_EVENT, syncSlot\)/);
    assert.match(bar, /if \(release\) release\(\);/, 'an unmounted inline bar gives the slot back');
    assert.match(bar, /if \(!ready \|\| !routeEligible \|\| suppressedForInlineArticle/);
    const app = read('pages/_app.js');
    assert.equal((app.match(/<NewsletterCaptureBar\b/g) || []).length, 1, 'the global floating bar is mounted once');
    assert.match(app, /<NewsletterCaptureBar \/>/, 'the global bar is the floating variant');
});

test('GROWTH 4: feature links carry utm_source=magazine_web, never mag_qr, through one tagging helper', async () => {
    const {
        MAGAZINE_WEB_UTM_SOURCE,
        MAGAZINE_FEATURE_CLICK_EVENT,
        MAGAZINE_WEB_MEDIUMS,
        magazineWebCampaign,
        tagMagazineFeatureUrl,
        magazineFeatureClickProperties,
    } = await import('../src/lib/magazine/magazineWebAttribution.mjs');

    assert.equal(MAGAZINE_WEB_UTM_SOURCE, 'magazine_web');
    assert.notEqual(MAGAZINE_WEB_UTM_SOURCE, 'mag_qr');
    assert.equal(MAGAZINE_FEATURE_CLICK_EVENT, 'magazine_feature_click');
    assert.deepEqual({ ...MAGAZINE_WEB_MEDIUMS }, { liveEdition: 'live_edition', newsstandStrip: 'newsstand_strip', issueEdition: 'issue_edition' });
    assert.equal(magazineWebCampaign('2026-12'), 'mag_2026-12');
    assert.equal(magazineWebCampaign('December 2026'), 'mag_live');
    assert.equal(magazineWebCampaign(''), 'mag_live');

    const tagged = new URL(
        tagMagazineFeatureUrl('/hub/club-arena?join=25450#seat', { medium: 'live_edition', period: '2026-12', featureId: 'rn-2026-12-20-hud' }),
        'https://smarter.poker',
    );
    assert.equal(tagged.pathname, '/hub/club-arena');
    assert.equal(tagged.searchParams.get('join'), '25450', 'existing query kept');
    assert.equal(tagged.hash, '#seat', 'hash kept');
    assert.equal(tagged.searchParams.get('utm_source'), 'magazine_web');
    assert.equal(tagged.searchParams.get('utm_medium'), 'live_edition');
    assert.equal(tagged.searchParams.get('utm_campaign'), 'mag_2026-12');
    assert.equal(tagged.searchParams.get('utm_content'), 'rn-2026-12-20-hud');
    assert.ok(tagMagazineFeatureUrl('/hub', { medium: 'live_edition' }).startsWith('/hub?'), 'relative stays relative');

    // A print tag already on the link is replaced, never carried to the web.
    const scrubbed = tagMagazineFeatureUrl('/hub/tools?utm_source=mag_qr&utm_medium=qr&utm_content=p02', {
        medium: 'newsstand_strip',
        period: '2026-12',
        featureId: 'x',
    });
    assert.doesNotMatch(scrubbed, /mag_qr|utm_medium=qr\b|p02/);
    assert.match(scrubbed, /utm_source=magazine_web/);
    assert.match(scrubbed, /utm_medium=newsstand_strip/);

    // Unknown medium falls back, empty or unsafe paths fall back to /hub, outside sites stay untouched.
    assert.match(tagMagazineFeatureUrl('/hub', { medium: 'mag_qr' }), /utm_medium=live_edition/);
    assert.ok(tagMagazineFeatureUrl('', {}).startsWith('/hub?utm_source=magazine_web'));
    assert.ok(tagMagazineFeatureUrl('javascript:alert(1)', {}).startsWith('/hub?'));
    assert.ok(tagMagazineFeatureUrl('//evil.example/x', {}).startsWith('/hub?'));
    assert.equal(tagMagazineFeatureUrl('https://example.com/a', { medium: 'live_edition' }), 'https://example.com/a');
    assert.match(tagMagazineFeatureUrl('https://smarter.poker/hub/a', { medium: 'live_edition' }), /^https:\/\/smarter\.poker\/hub\/a\?utm_source=magazine_web/);

    // The click event names the feature and the place, nothing about the reader.
    const props = magazineFeatureClickProperties({
        medium: 'newsstand_strip',
        period: '2026-12',
        featureId: 'rn-1',
        area: 'Club Arena',
        path: '/hub/club-arena?join=1',
    });
    assert.deepEqual(props, {
        utm_source: 'magazine_web',
        medium: 'newsstand_strip',
        campaign: 'mag_2026-12',
        feature_id: 'rn-1',
        area: 'Club Arena',
        target_path: '/hub/club-arena',
    });
});

test('GROWTH 5: the Live Edition Try It buttons and the newsstand feature link are tagged and fire the click event', () => {
    const live = read(LIVE_PAGE);
    const strip = read(STRIP);
    for (const [name, src, medium] of [
        ['live.js', live, 'MAGAZINE_WEB_MEDIUMS.liveEdition'],
        ['strip', strip, 'MAGAZINE_WEB_MEDIUMS.newsstandStrip'],
    ]) {
        assert.match(src, /from '(?:\.\.\/)+(?:src\/)?lib\/magazine\/magazineWebAttribution\.mjs'/, `${name} imports the one tagging helper`);
        assert.match(src, /import \{ sendMagazineEvent \} from '(?:\.\.\/)+(?:src\/)?lib\/magazine\/magazineReaderMetrics\.mjs'/);
        assert.ok(src.includes(`medium: ${medium}`), `${name} tags with its own medium`);
        assert.match(src, /tagMagazineFeatureUrl\(/);
        assert.match(src, /sendMagazineEvent\(MAGAZINE_FEATURE_CLICK_EVENT, magazineFeatureClickProperties\(/);
        assert.doesNotMatch(src, /mag_qr/, `${name}: the print QR source never appears on the web`);
    }
    const row = live.slice(live.indexOf('function FeatureRow'), live.indexOf('function SeriesRow'));
    assert.match(row, /<Link href=\{href\} className="sd-button sd-primary" onClick=\{onTry\}/);
    assert.match(row, /Try It On Smarter\.Poker &rarr;/);
    assert.doesNotMatch(row, /href=\{note\.path/, 'no untagged feature link');
    assert.match(live, /<FeatureRow key=\{n\.id\} note=\{n\} period=\{board\?\.issue\?\.period \|\| ''\} \/>/, 'the campaign names the issue being built');
    assert.match(strip, /href=\{featureHref\}[\s\S]{0,120}onClick=\{onFeatureClick\}/);
    assert.match(strip, /period: board\.issue\?\.period \|\| ''/);
    const featureBlock = strip.slice(strip.indexOf('New On Smarter.Poker'), strip.indexOf('</div>', strip.indexOf('New On Smarter.Poker')));
    assert.doesNotMatch(featureBlock, /href="\/hub\/magazine\/live"/, 'the feature goes to the feature, tagged');
});

// Hue test shared with AUTO 7: yellow, gold, amber, purple, violet, pink and magenta are banned.
function hueOf(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 0.12) return null;
    let hue;
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    return (hue * 60 + 360) % 360;
}

test('GROWTH 6: no yellow, gold, amber, purple or pink in any file this work touches', () => {
    for (const rel of [ISSUE_PAGE, LIVE_PAGE, STRIP, BAR, 'src/components/news/NewsletterCaptureBar.module.css', ATTRIBUTION]) {
        const src = read(rel);
        const banned = [...src.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)]
            .map((m) => m[0])
            .filter((hex) => {
                const hue = hueOf(hex);
                return hue !== null && ((hue >= 20 && hue <= 70) || (hue >= 260 && hue <= 345));
            });
        assert.deepEqual(banned, [], `${rel}: banned hue`);
        assert.doesNotMatch(src, /\b(?:yellow|gold|amber|purple|violet|pink|magenta)\b/i, `${rel}: banned color keyword`);
    }
});
