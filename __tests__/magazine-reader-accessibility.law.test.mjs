/**
 * MAGAZINE READER ACCESSIBILITY LAW (2026-12-10, magazine pass 5)
 *
 * The flipbook was readable by mouse and keyboard but quiet to a screen reader:
 * turning a spread announced nothing, the flipbook view had no <h1> at all,
 * focus rings were the browser default on a near-black page, every page read the
 * masthead logo aloud as content, and the reader ignored a request for less motion.
 *
 *   A1: A skip link jumps past the sticky toolbar to the pages, in both views.
 *   A2: The flipbook view has exactly one <h1> (visually hidden), the reader view
 *       keeps its own visible one.
 *   A3: The spread label is a polite live region, so a turn is announced, and the
 *       spread itself is a labelled group. The turn buttons name their arrow keys
 *       and the scrubber speaks the spread, not a bare number.
 *   A4: Every focusable control shows a teal focus ring, and prefers-reduced-motion
 *       turns off the reader's transitions.
 *   A5: The repeated running-head logo and a brief's thumbnail (which sits right
 *       above its own headline) are decorative, and brief titles are h3 under the
 *       page's h2, so no heading level is skipped.
 *   A6: twitter:description is a name meta, like the other twitter tags.
 *   A7: Switching to Reader View (toolbar or phone tip) opens on the article for
 *       the page being read, below the sticky header, not at the top of the issue.
 *   A8: The newsstand page talks to readers, not printers: no trim sizes,
 *       saddle-stitch specs or "export commercial print sheets" in its copy.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reader = fs.readFileSync(path.join(root, 'pages/hub/magazine/[issue].js'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'src/components/magazine/MagazineSpreadRenderer.js'), 'utf8');

test('A1: a skip link targets the pages in both views', () => {
    assert.match(reader, /className="sp-mag-skip-link" href="#sp-mag-pages"/);
    const targets = reader.match(/id="sp-mag-pages"\s+tabIndex=\{-1\}/g) || [];
    assert.equal(targets.length, 2, 'both the flipbook and the reader view <main> must be the skip target');
    assert.match(reader, /\.sp-mag-skip-link:focus \{ top: 8px; \}/);
});

test('A2: the flipbook view has a visually hidden h1', () => {
    assert.match(reader, /<h1 className="sp-mag-sr-only">/);
    assert.match(reader, /\.sp-mag-sr-only \{ position: absolute; width: 1px; height: 1px;/);
});

test('A3: spread turns are announced and the controls are labelled', () => {
    assert.match(reader, /role="status"\s+aria-live="polite"\s+aria-atomic="true"/);
    assert.match(reader, /aria-roledescription="spread"\s+aria-label=\{currentSpread\.label\}/);
    assert.match(reader, /aria-keyshortcuts="ArrowLeft"/);
    assert.match(reader, /aria-keyshortcuts="ArrowRight"/);
    assert.match(reader, /aria-valuetext=\{currentSpread\.label\}/);
});

test('A4: visible focus ring and reduced motion', () => {
    assert.match(reader, /className="sp-mag-reader"/);
    assert.match(reader, /\.sp-mag-reader button:focus-visible/);
    assert.match(reader, /outline: 2px solid #4fc1b3/);
    assert.match(reader, /@media \(prefers-reduced-motion: reduce\) \{ \.sp-mag-reader \*/);
});

test('A5: decorative images are silent and heading levels are not skipped', () => {
    assert.doesNotMatch(renderer, /alt=\{MAGAZINE_MASTHEAD\} className="spm-runhead__logo"/);
    assert.match(renderer, /<MagImg src=\{LOGO_LIGHT\} alt="" className="spm-runhead__logo"/);
    assert.match(renderer, /<MagImg src=\{thumb\} alt="" mode=\{mode\} \/>/);
    assert.doesNotMatch(renderer, /<h4\b/);
    assert.match(renderer, /<h3 className="spm-brief__title">/);
});

test('A6: twitter:description uses name', () => {
    assert.doesNotMatch(reader, /property="twitter:/);
    const index = fs.readFileSync(path.join(root, 'pages/hub/magazine/index.js'), 'utf8');
    assert.doesNotMatch(index, /property="twitter:/);
});

test('A7: Reader View opens at the page being read', () => {
    assert.match(reader, /const openReaderAtCurrentPage = useCallback\(/);
    const uses = reader.match(/onClick=\{openReaderAtCurrentPage\}/g) || [];
    assert.equal(uses.length, 2, 'the toolbar button and the phone tip both keep the place');
    assert.doesNotMatch(reader, /onClick=\{\(\) => setViewMode\('reader'\)\}/);
    assert.match(reader, /n <= target && \(!best \|\| n > best\.n\)/);
    assert.match(reader, /id=\{`reader-page-\$\{page\.pageNumber\}`\}\s+style=\{\{\s+scrollMarginTop:/);
});

test('A8: the newsstand page speaks to readers', () => {
    const index = fs.readFileSync(path.join(root, 'pages/hub/magazine/index.js'), 'utf8');
    assert.doesNotMatch(index, /Saddle-Stitch Print Spec/);
    assert.doesNotMatch(index, /Export Commercial/);
    assert.doesNotMatch(index, /Clean Mobile Reader|Print-Ready Sheet View|Open Two-Page Flipbook/);
    assert.match(index, /Read The Issue &rarr;/);
    assert.match(index, />\s*Reader View\s*</);
    assert.match(index, />\s*Print Edition\s*</);
});
