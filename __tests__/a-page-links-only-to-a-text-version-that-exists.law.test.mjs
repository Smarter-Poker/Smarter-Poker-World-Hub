/**
 * A PAGE LINKS ONLY TO A TEXT VERSION THAT EXISTS (2026-12-22).
 *
 * The four ranked player guides linked to /learn/<slug>.md, and every one of
 * them answered 404: the `/learn/:slug.md` rewrite matches any slug, so the
 * pre-merge link check was satisfied, but the route behind it knew only
 * lessons. The live SEO contract found it after release. This asks the route.
 *
 * The weekend pages had the same shape of bug: they linked every city to its
 * home games page, which exists only while a public home game does.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import handler from '../pages/api/learn-markdown.js';
import { PLAYER_GUIDES, renderPlayerGuideMarkdown } from '../src/content/learn/playerGuides.mjs';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ask = (query) => {
  const out = { status: 200, headers: {}, body: '' };
  const res = {
    setHeader: (key, value) => (out.headers[key.toLowerCase()] = value),
    status: (code) => ((out.status = code), res),
    send: (body) => ((out.body = body), res),
  };
  handler({ query }, res);
  return out;
};

test('every fixed Learn page that links to its text version gets one from the route', () => {
  const config = read('next.config.js');
  const asked = [];
  for (const file of fs.readdirSync(path.join(ROOT, 'pages/learn'))) {
    const slug = file.replace(/\.js$/, '');
    if (slug === file || slug === 'index' || slug.startsWith('[')) continue;
    if (!/markdownUrl=\{`\$\{PAGE_URL\}\.md`\}/.test(read(`pages/learn/${file}`))) continue;
    // A page with its own rewrite is served by another route.
    if (config.includes(`source: '/learn/${slug}.md'`)) continue;
    asked.push(slug);
    const answer = ask({ slug });
    assert.equal(answer.status, 200, `/learn/${slug}.md is linked and answers ${answer.status}`);
    assert.match(answer.headers['content-type'], /^text\/markdown/);
  }
  for (const slug of Object.keys(PLAYER_GUIDES)) assert.ok(asked.includes(slug), slug);
});

test('a guide says the same in both versions, and an unknown slug is still a 404', () => {
  for (const [slug, guide] of Object.entries(PLAYER_GUIDES)) {
    const page = read(`pages/learn/${slug}.js`);
    assert.ok(page.includes(`PLAYER_GUIDES['${slug}']`), `${slug} reads the shared rows`);
    assert.ok(page.includes(guide.title), `${slug} heading`);
    assert.ok(page.includes(guide.intro), `${slug} introduction`);
    const text = renderPlayerGuideMarkdown(slug);
    for (const row of guide.rows) assert.ok(text.includes(row.name), row.name);
    for (const faq of guide.faqs) assert.ok(text.includes(faq.a), faq.q);
    assert.doesNotMatch(text, /undefined|null|\u2014/);
  }
  assert.equal(renderPlayerGuideMarkdown('constructor'), null);
  assert.equal(ask({ slug: 'no-such-guide-zz' }).status, 404);
});

test('a weekend page links to the state home games page, which always exists', () => {
  const weekend = read('pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js');
  assert.doesNotMatch(weekend, /home-games\/in\/\$\{[^}]+\}\/\$\{/);
  assert.match(weekend, /href: `\/hub\/home-games\/in\/\$\{state\.code\.toLowerCase\(\)\}`/);
  // The one reason the state page may answer 404 is a state that is not one.
  const state = read('pages/hub/home-games/in/[state]/index.js');
  assert.equal(state.match(/notFound: true/g).length, 1);
  assert.match(state, /if \(!code\) return \{ notFound: true \}/);
});
