/**
 * LAW: every calculator states how its numbers are computed, offers a way to
 * report a wrong number, and every published correction stays on record.
 *
 * Why this exists: on 2026-12-17 an outside site owner found the satellite
 * calculator's seat percentages were a hand-tuned curve. An audit of every
 * other tool then found the same kind of defect across most of them: formulas
 * that were not what the page claimed, typed-in tables, and twin surfaces that
 * disagreed with the page. Nothing on the pages said how a number was
 * computed, and a reader had no way to tell us one was wrong.
 * See docs/changelog/2026-12-17-every-calculator-audited.md.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TOOL_METHODS, toolMethodFor } from '../src/content/tools/toolMethods.mjs';
import { CORRECTIONS, CORRECTIONS_AS_OF, correctionsFor, errorReportHref } from '../src/content/corrections.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// Pages under /tools that are not calculators: directories, quizzes, kits of
// printable material and the embed portal. Everything else must state a method.
const NOT_A_CALCULATOR = new Set([
  'index', 'embeds', 'format-quiz', 'poker-iq-test', 'mixed-game-placards', 'warmup-cooldown-routine',
  'hand-converter', 'preflop-ranges',
]);

const toolSlugs = readdirSync(path.join(root, 'pages/tools'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => f.replace(/\.js$/, ''))
  .filter((slug) => !NOT_A_CALCULATOR.has(slug));

test('every calculator page renders the box that carries the method note', () => {
  // 45 calculator pages were measured on 2026-12-17; a discovery that finds fewer is a moved folder, not a pass.
  assert.ok(toolSlugs.length >= 45, `found only ${toolSlugs.length} calculator pages under pages/tools`);
  for (const slug of toolSlugs) {
    const src = read(`pages/tools/${slug}.js`);
    // Thin pages delegate to a component; follow one hop.
    const delegated = /from '(\.\.\/\.\.\/src\/components\/[^']+)'/g;
    let found = /CitationBacklinkBox/.test(src);
    let m;
    while (!found && (m = delegated.exec(src)) !== null) {
      const candidate = path.join(root, 'pages/tools', m[1]);
      for (const ext of ['', '.js', '.jsx', '.tsx']) {
        if (existsSync(candidate + ext) && /CitationBacklinkBox/.test(readFileSync(candidate + ext, 'utf8'))) found = true;
      }
    }
    assert.ok(found, `pages/tools/${slug}.js must render CitationBacklinkBox (it carries the method note and the error-report link)`);
  }
});

test('the box shows the method, the error-report link and the corrections link on tool pages', () => {
  const src = read('src/components/seo/CitationBacklinkBox.js');
  assert.match(src, /toolMethods\.mjs/);
  assert.match(src, /content\/corrections\.mjs/);
  assert.match(src, /data-tool-method-note/);
  assert.match(src, /Report A Wrong Number/);
  assert.match(src, /href="\/corrections"/);
  assert.match(src, /How This Is Calculated/);
  assert.match(src, /Not Modelled/);
});

test('every calculator has a method entry, and every entry belongs to a real page', () => {
  const missing = toolSlugs.filter((slug) => !Object.prototype.hasOwnProperty.call(TOOL_METHODS, slug));
  assert.deepEqual(missing, [], `calculators with no entry in src/content/tools/methods/: ${missing.join(', ')}`);
  for (const [slug, entry] of Object.entries(TOOL_METHODS)) {
    assert.ok(existsSync(path.join(root, `pages/tools/${slug}.js`)), `method entry for a page that does not exist: ${slug}`);
    for (const key of ['method', 'notModelled']) {
      assert.equal(typeof entry[key], 'string', `${slug}.${key}`);
      assert.ok(entry[key].trim().length >= 20 && entry[key].length <= 320, `${slug}.${key} length ${entry[key].length}`);
      assert.doesNotMatch(entry[key], /\u2014/, `${slug}.${key} uses an em dash`);
    }
  }
  assert.equal(toolMethodFor('https://smarter.poker/tools/satellite-calculator?seats=5').slug, 'satellite-calculator');
  assert.equal(toolMethodFor('/hub/training'), null);
});

test('every correction is complete, dated, points at real pages and names a guard test that exists', () => {
  assert.ok(CORRECTIONS.length >= 1);
  const ids = new Set();
  for (const c of CORRECTIONS) {
    assert.ok(!ids.has(c.id), `duplicate correction id ${c.id}`);
    ids.add(c.id);
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/, c.id);
    for (const key of ['title', 'whatWasWrong', 'whatItSaysNow', 'guard']) {
      assert.ok(typeof c[key] === 'string' && c[key].trim().length > 10, `${c.id}.${key}`);
    }
    assert.ok(Array.isArray(c.affected) && c.affected.length >= 1, `${c.id}.affected`);
    for (const p of c.affected) {
      // Any real page of the site may be named (a lesson index as well as a tool), but the link must resolve.
      assert.match(p, /^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/, `${c.id} affected path ${p}`);
      assert.ok(
        existsSync(path.join(root, `pages${p}.js`)) ||
          existsSync(path.join(root, `pages${p}/index.js`)) ||
          existsSync(path.join(root, `pages${path.dirname(p)}/[slug].js`)),
        `${c.id} names a page that does not exist: ${p}`,
      );
    }
    assert.ok(existsSync(path.join(root, c.guard)), `${c.id} names a guard test that does not exist: ${c.guard}`);
  }
  // Newest first, and the as-of date is the newest entry.
  const dates = CORRECTIONS.map((c) => c.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.equal(CORRECTIONS_AS_OF, dates[0]);
  assert.equal(correctionsFor('/tools/satellite-calculator').length >= 1, true);
});

test('the error report is a prefilled email to the support mailbox carrying the page address', () => {
  const href = errorReportHref('Satellite Calculator', 'https://smarter.poker/tools/satellite-calculator?seats=5');
  assert.match(href, /^mailto:support@smarter\.poker\?subject=/);
  assert.ok(decodeURIComponent(href).includes('https://smarter.poker/tools/satellite-calculator?seats=5'));
});

test('the corrections page exists, renders the log and is in both sitemaps', () => {
  const page = read('pages/corrections.js');
  assert.match(page, /content\/corrections\.mjs/);
  assert.match(page, /CORRECTIONS\.map/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /path: '\/corrections'/);
  assert.match(read('pages/sitemap.xml.js'), /path: '\/corrections'/);
});
