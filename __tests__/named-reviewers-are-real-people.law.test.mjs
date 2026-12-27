/**
 * LAW: "Reviewed By" names a real person who read the page (2026-12-23).
 *
 * What was wrong: SEOHead stamped reviewedBy with a Smarter.Poker desk on every
 * public page, so every page told search engines it had been reviewed when
 * nobody outside the desk that wrote it had. The text version of /authors, the
 * one AI assistants read, came from a second, older list: four desks that do not
 * exist, at addresses that returned nothing, one of them described as certified
 * rulebook analysts, which nothing on file supports.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAMED_REVIEWERS, checkReviewer, reviewerForPath, reviewerPerson } from '../src/content/reviewers.mjs';
import * as authors from '../src/content/authors.js';
import * as twins from '../src/lib/seo/markdownIngestion.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sample = {
  slug: 'jane-doe', name: 'Jane Doe', title: 'Tournament Director', bio: 'Jane has run card room tournaments. She checks our rules pages.',
  photo: '/authors/jane-doe.webp', profileUrl: 'https://example.com/jane', consentOn: '2026-12-01', reviewed: [{ path: '/tools/icm-calculator', on: '2026-12-02' }],
};

test('every listed reviewer is complete, has a photo on disk and is listed once', () => {
  for (const r of NAMED_REVIEWERS) {
    assert.deepEqual(checkReviewer(r), [], r.slug);
    assert.ok(fs.existsSync(path.join(ROOT, 'public', r.photo)), r.photo);
  }
  const pages = NAMED_REVIEWERS.flatMap((r) => r.reviewed.map((i) => i.path));
  assert.equal(new Set(pages).size, pages.length, 'one reviewer per page');
});

test('a team, a missing consent or a future date cannot be listed', () => {
  assert.deepEqual(checkReviewer(sample, '2026-12-23'), []);
  const bad = [{ name: 'Smarter.Poker Solver Desk' }, { name: 'Jane' }, { consentOn: undefined }, { consentOn: '2027-01-01' }, { profileUrl: 'https://smarter.poker/authors' }, { photo: '' }, { reviewed: [] }, { reviewed: [{ path: '/x', on: '2027-01-01' }] }, { bio: 'Hi' }];
  for (const change of bad) assert.notDeepEqual(checkReviewer({ ...sample, ...change }, '2026-12-23'), [], JSON.stringify(change));
});

test('a page is reviewed only when its own address is on a person\'s list', () => {
  for (const p of ['/tools/icm-calculator', 'https://smarter.poker/tools/icm-calculator/', '/tools/icm-calculator?x=1']) {
    assert.equal(reviewerForPath(p, [sample])?.on, '2026-12-02', p);
  }
  for (const p of ['/tools', '/tools/icm-calculator-2', '/', '', undefined]) assert.equal(reviewerForPath(p, [sample]), null, String(p));
  assert.equal(reviewerPerson(sample)['@type'], 'Person');
});

test('structured data never calls a desk a reviewer', () => {
  const head = read('src/components/seo/SEOHead.js');
  assert.equal((head.match(/reviewedBy\s*=/g) || []).length, 1);
  assert.match(head, /if \(reviewed\) next\.reviewedBy = reviewerPerson\(reviewed\.reviewer\)/);
  const box = read('src/components/seo/CitationBacklinkBox.js');
  assert.doesNotMatch(box, /Audited By/);
  assert.match(box, /\{reviewed && \(/);
});

test('the four author addresses that never existed now lead to a real page', () => {
  assert.equal(Object.keys(authors.RETIRED_AUTHOR_SLUGS).length, 4);
  for (const [old, to] of Object.entries(authors.RETIRED_AUTHOR_SLUGS)) {
    assert.equal(authors.findAuthorBySlug(old), null);
    assert.ok(authors.findAuthorBySlug(to), to);
    assert.equal(authors.renderAuthorDetailMarkdown(old), authors.renderAuthorDetailMarkdown(to));
  }
  assert.match(read('pages/authors/[slug].js'), /Object\.hasOwn\(RETIRED_AUTHOR_SLUGS, rawSlug\)/);
});

test('the author pages and their text versions come from one list', () => {
  assert.equal(twins.renderAuthorsIndexMarkdown, authors.renderAuthorsIndexMarkdown);
  assert.equal(twins.renderAuthorDetailMarkdown, authors.renderAuthorDetailMarkdown);
  const text = authors.renderAuthorsIndexMarkdown();
  const linked = [...text.matchAll(/smarter\.poker\/authors\/([a-z-]+)/g)].map((m) => m[1]);
  assert.ok(linked.length >= 4);
  for (const slug of linked) assert.ok(authors.findAuthorBySlug(slug), `${slug} has a page`);
  for (const a of authors.EDITORIAL_AUTHORS) assert.doesNotMatch(authors.renderAuthorDetailMarkdown(a.slug), /certified/i, a.slug);
  if (NAMED_REVIEWERS.length === 0) assert.ok(text.includes(authors.REVIEWERS_NONE_YET));
});
