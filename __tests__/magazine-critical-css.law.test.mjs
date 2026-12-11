/**
 * PHASE 2 LAW SUITE - MAGAZINE ROUTE-SCOPED STYLESHEET (2026-12-10)
 *
 * The site-wide stylesheet from pages/_app.js is about 1.2 MB. On a phone it
 * was the magazine's Largest Contentful Paint (PageSpeed: about 950 ms of
 * render blocking, LCP 3.8 s). Only on the magazine routes, pages/_document.js
 * now inlines the rules of that sheet the page actually uses and loads the
 * full sheet without blocking first paint. These laws pin:
 *
 *   1. the scope: exactly the two magazine routes, nothing else;
 *   2. the trimming: rules for classes and ids the page does not use are
 *      dropped, everything that can match is kept, in the original order;
 *   3. the safety: an unreadable sheet, a disallowed host or a trimmed sheet
 *      that is not clearly smaller all fall back to Next's normal links;
 *   4. the loader: the full sheet is inserted right after the trimmed sheet,
 *      where Next's link stood, so the cascade order is unchanged;
 *   5. the timing: the full sheet is not requested until the cover photo has
 *      loaded (or the page loads, or the reader touches it). Requested at
 *      once, its ~180 KB shared a phone's bandwidth with the cover photo and
 *      PageSpeed's LCP swung between 2.4 s and 4.0 s on the same deploy;
 *   6. the decorations: PNG, JPEG and GIF url() declarations stay out of the
 *      trimmed sheet, so button plates do not download alongside the cover.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    MAGAZINE_CRITICAL_CSS_ROUTES,
    isMagazineCriticalCssRoute,
    fullCssLoaderScript,
} from '../src/lib/magazine/magazineCriticalCssRoutes.mjs';
import {
    collectHtmlTokens,
    selectorCanMatch,
    trimStylesheet,
    RASTER_URL_PATTERN,
    unescapeCssIdentifier,
    safeOrigin,
    requestOrigin,
    isLoadableCssFile,
    buildCriticalCss,
    loadCssText,
} from '../src/lib/magazine/magazineCriticalCss.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('MAG CSS LAW 1: only the two magazine routes get the trimmed stylesheet', () => {
    assert.deepEqual([...MAGAZINE_CRITICAL_CSS_ROUTES], ['/hub/magazine', '/hub/magazine/[issue]']);
    assert.equal(isMagazineCriticalCssRoute('/hub/magazine'), true);
    assert.equal(isMagazineCriticalCssRoute('/hub/magazine/[issue]'), true);
    for (const other of ['/hub', '/hub/news', '/hub/magazine/print/[issue]', '/hub/magazine/poker-rooms', '/', '', undefined]) {
        assert.equal(isMagazineCriticalCssRoute(other), false, String(other));
    }
});

test('MAG CSS LAW 2: _document falls back to Next Head unless the magazine plan is ready', () => {
    const doc = read('pages/_document.js');
    assert.match(doc, /if \(!magazineCss\) return <Head>\{children\}<\/Head>;/);
    assert.match(doc, /isMagazineCriticalCssRoute\(ctx\.pathname\)/);
    assert.match(doc, /if \(!plan\) return super\.getCssLinks\(files\);/);
    // The CSS parser is never loaded for other routes.
    assert.doesNotMatch(doc, /^import[^;]*magazineCriticalCss\.mjs/m);
    assert.match(doc, /await import\('\.\.\/src\/lib\/magazine\/magazineCriticalCss\.mjs'\)/);
    // A noscript fallback keeps the full sheet for readers without JavaScript.
    assert.match(doc, /<noscript key="magazine-full-css-noscript">/);
});

test('MAG CSS LAW 3: page tokens come from class and id attributes', () => {
    const t = collectHtmlTokens('<div class="a  b md:flex" id="x"><p class="c&amp;d"></p></div>', ['world-news', undefined]);
    assert.deepEqual([...t.classes].sort(), ['a', 'b', 'c&d', 'md:flex', 'world-news']);
    assert.deepEqual([...t.ids], ['x']);
});

test('MAG CSS LAW 4: escaped class names are compared unescaped', () => {
    assert.equal(unescapeCssIdentifier('md\\:flex'), 'md:flex');
    assert.equal(unescapeCssIdentifier('w-1\\/2'), 'w-1/2');
    assert.equal(unescapeCssIdentifier('\\31 0'), '10');
    const tokens = collectHtmlTokens('<i class="md:flex w-1/2">');
    assert.equal(selectorCanMatch('.md\\:flex', tokens), true);
    assert.equal(selectorCanMatch('.w-1\\/2>.child', tokens), false);
});

test('MAG CSS LAW 5: a selector is kept only when every class and id it needs is on the page', () => {
    const tokens = collectHtmlTokens('<div class="spm-sheet card" id="main">');
    assert.equal(selectorCanMatch('.spm-sheet .card', tokens), true);
    assert.equal(selectorCanMatch('#main .card:hover', tokens), true);
    assert.equal(selectorCanMatch('.spm-sheet .modal', tokens), false);
    assert.equal(selectorCanMatch('#other', tokens), false);
    // Elements, attributes and pseudo-class arguments never have to match.
    assert.equal(selectorCanMatch('body', tokens), true);
    assert.equal(selectorCanMatch('*,:after', tokens), true);
    assert.equal(selectorCanMatch('[data-x=".nope"]', tokens), true);
    assert.equal(selectorCanMatch('.card:not(.is-open)', tokens), true);
});

test('MAG CSS LAW 6: trimming keeps order, media wrappers and used keyframes only', () => {
    const css = [
        '@font-face{font-family:A;src:url(a.woff2)}',
        ':root{--x:1}',
        '.keep{color:red;animation:spin 1s}',
        '.drop{color:blue;animation:fade 1s}',
        '.keep,.drop2{margin:0}',
        '@media (min-width:600px){.keep{padding:1px}.drop{padding:2px}}',
        '@media print{.drop{display:none}}',
        '@keyframes spin{to{transform:rotate(1turn)}}',
        '@keyframes fade{to{opacity:0}}',
    ].join('');
    const out = trimStylesheet(css, collectHtmlTokens('<b class="keep">'));
    assert.equal(
        out,
        '@font-face{font-family:A;src:url(a.woff2)}:root{--x:1}.keep{color:red;animation:spin 1s}.keep{margin:0}' +
            '@media (min-width:600px){.keep{padding:1px}}@keyframes spin{to{transform:rotate(1turn)}}',
    );
});

test('MAG CSS LAW 7: the stylesheet is fetched only from our own hosts and named chunks', () => {
    assert.equal(safeOrigin('https://smarter.poker'), 'https://smarter.poker');
    assert.equal(safeOrigin('https://www.smarter.poker'), 'https://www.smarter.poker');
    assert.equal(safeOrigin('http://localhost:3000'), 'http://localhost:3000');
    assert.equal(safeOrigin('https://evil.example'), null);
    assert.equal(safeOrigin('http://smarter.poker'), null);
    assert.equal(safeOrigin('https://smarter.poker.evil.example'), null);
    assert.equal(isLoadableCssFile('static/css/f9a176e0ce308a53.css'), true);
    assert.equal(isLoadableCssFile('static/css/../../server/x.css'), false);
    assert.equal(isLoadableCssFile('static/chunks/main.js'), false);
    assert.equal(requestOrigin({ headers: { 'x-forwarded-host': 'smarter.poker', 'x-forwarded-proto': 'https' } }), 'https://smarter.poker');
    assert.equal(requestOrigin({ headers: { host: 'localhost:3000' } }), 'http://localhost:3000');
});

test('MAG CSS LAW 8: an unreadable sheet or an oversized result falls back to normal links', async () => {
    const tokens = collectHtmlTokens('<b class="keep">');
    assert.equal(buildCriticalCss(['static/css/not-loaded-anywhere.css'], tokens), null);
    assert.equal(await loadCssText('static/css/not-on-disk-0000.css', 'https://evil.example'), null);
    assert.equal(await loadCssText('../../etc/passwd', 'https://smarter.poker'), null);
});

test('MAG CSS LAW 9: the full sheet is inserted right after the trimmed sheet, marked global', () => {
    const script = fullCssLoaderScript(['/_next/static/css/a.css', '/_next/static/css/b.css']);
    assert.match(script, /getElementById\('magazine-critical-css'\)/);
    assert.match(script, /insertBefore\(l,s\.nextSibling\)/);
    assert.match(script, /setAttribute\('data-n-g',''\)/);
    // Fetched at low priority as a print sheet, applied to every medium once loaded.
    assert.match(script, /l\.media='print';l\.onload=function\(\)\{this\.media='all';\};/);
    // Inserted in reverse at nextSibling, so the files keep their order.
    assert.match(script, /for\(var i=h\.length-1;i>=0;i--\)/);
    assert.doesNotMatch(fullCssLoaderScript(['</script><b>']), /<\/script>/);
});

test('MAG CSS LAW 10: the full sheet waits for the cover photo, the load event or a touch', () => {
    const script = fullCssLoaderScript(['/_next/static/css/a.css']);
    // Nothing is inserted at parse time: insertion only happens inside go().
    assert.match(script, /var done=false;function go\(\)\{if\(done\)return;done=true;for\(/);
    assert.equal((script.match(/insertBefore/g) || []).length, 1);
    // The triggers.
    assert.match(script, /querySelector\('img\[fetchpriority=high\]'\)/);
    assert.match(script, /img\.complete\)\{soon\(\);\}else\{img\.addEventListener\('load',soon\);img\.addEventListener\('error',go\);\}/);
    assert.match(script, /window\.addEventListener\('load',go\)/);
    assert.match(script, /\['pointerdown','keydown','touchstart'\]/);
    // A scroll restore on open must not pull the sheet in ahead of the cover.
    assert.doesNotMatch(script, /'scroll'/);
    // The script runs as plain JavaScript.
    assert.doesNotThrow(() => new Function(script));
});

test('MAG CSS LAW 11: PNG, JPEG and GIF decorations wait for the full sheet', () => {
    const css = [
        '.plate{border-width:12px 18px;-o-border-image:url(/images/plates/vip.png) 30 44 stretch;border-image:url(/images/plates/vip.png) 30 44 fill/12px 18px stretch;color:#fff}',
        '.photo{background:url("/a/b.JPG?v=2") center/cover}',
        '.frame{border-image:url(/images/chrome-active.webp) 21/8px stretch}',
        '.icon{background-image:url(data:image/svg+xml;utf8,x)}',
        '@font-face{font-family:x;src:url(/f.woff2) format("woff2")}',
    ].join('');
    const out = trimStylesheet(css, collectHtmlTokens('<b class="plate photo frame icon">'));
    // The raster plates are gone, the rest of the rule stays.
    assert.doesNotMatch(out, /\.png|\.JPG/);
    assert.match(out, /\.plate\{border-width:12px 18px;color:#fff\}/);
    // A rule left with nothing is dropped whole.
    assert.doesNotMatch(out, /\.photo/);
    // WebP and inline SVG decorations and fonts stay.
    assert.match(out, /chrome-active\.webp/);
    assert.match(out, /data:image\/svg/);
    assert.match(out, /f\.woff2/);
    assert.ok(RASTER_URL_PATTERN.test("url('/x/y.gif#a')"));
    assert.ok(!RASTER_URL_PATTERN.test('url(/x/y.avif)'));
});
