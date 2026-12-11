/**
 * The free Course 1 lessons each have their own indexable page
 * (/hub/poker-academy/lessons/<topic>), with search copy that matches what
 * the page teaches, structured data, sitemap entries and internal links.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LESSON_SLOTS } from '../src/content/academy/lessonRegistry.mjs';
import { LESSON_SEO, PUBLIC_LESSON_TOPICS, publicLessonPath } from '../src/content/academy/lessonSeo.mjs';
import { buildPublicLessonPage, buildPublicLessonsIndexJsonLd, publicLessonDirectory } from '../src/lib/seo/academyLessonPages.mjs';
import { LEARN_PAGES } from '../src/lib/seo/sitemapBuilders.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('every Phase 1 lesson, and only those, has a public page in teaching order', () => {
  const phase1 = LESSON_SLOTS.filter((s) => s.phaseNumber === 1).map((s) => s.topic);
  assert.equal(phase1.length, 20);
  assert.deepEqual([...PUBLIC_LESSON_TOPICS], phase1);
  assert.deepEqual(Object.keys(LESSON_SEO).sort(), [...phase1].sort());
});

test('search copy is short enough for a result and free of stuffing and slot ids', () => {
  const titles = new Set();
  for (const topic of PUBLIC_LESSON_TOPICS) {
    const seo = LESSON_SEO[topic];
    assert.ok(seo.title.length >= 20 && seo.title.length <= 48, `${topic} title length ${seo.title.length}`);
    assert.ok(seo.description.length >= 90 && seo.description.length <= 165, `${topic} description length ${seo.description.length}`);
    assert.ok(!titles.has(seo.title), `${topic} title is unique`);
    titles.add(seo.title);
    assert.ok(seo.faqs.length >= 2 && seo.faqs.length <= 3, `${topic} has 2 or 3 questions`);
    const words = seo.description.toLowerCase().match(/[a-z’']+/g);
    const poker = words.filter((w) => w === 'poker').length;
    assert.ok(poker <= 2, `${topic} description repeats "poker" ${poker} times`);
    assert.doesNotMatch(JSON.stringify(seo), /lesson-\d-\d-\d|[—–]/, `${topic}: no slot id and no dashes`);
  }
});

test('every number an answer states appears in the lesson it describes', async () => {
  for (const topic of PUBLIC_LESSON_TOPICS) {
    const page = await buildPublicLessonPage(topic);
    const text = JSON.stringify([page.summary, page.workedExample, page.sections, page.keyTakeaways, page.myth, page.quickCheck]);
    for (const faq of LESSON_SEO[topic].faqs) {
      for (const n of faq.a.match(/\d[\d,]*/g) || []) {
        assert.ok(text.includes(n), `${topic}: "${n}" in the answer "${faq.a}" is not in the lesson`);
      }
    }
  }
});

test('each page model carries the full lesson text, a working reader link and structured data', async () => {
  for (const topic of PUBLIC_LESSON_TOPICS) {
    const page = await buildPublicLessonPage(topic);
    assert.ok(page, topic);
    assert.equal(page.path, publicLessonPath(topic));
    assert.ok(page.sections.length >= 1 && page.sections.every((s) => s.heading && s.paragraphs.length + s.bullets.length > 0), `${topic} sections`);
    assert.ok(page.summary && page.keyTakeaways.length >= 2, `${topic} summary and takeaways`);
    assert.match(page.interactiveHref, /^\/hub\/training\/academy\/phase-1\/course-1-[1-4]\?lesson=lesson-1-[1-4]-[1-5]$/);
    const types = page.jsonLd.map((n) => n['@type']);
    assert.deepEqual(types, ['LearningResource', 'FAQPage', 'BreadcrumbList']);
    assert.equal(page.jsonLd[0].isAccessibleForFree, true);
    assert.equal(page.jsonLd[1].mainEntity.length, page.faqs.length);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(page)), 'props are plain JSON');
  }
  const first = await buildPublicLessonPage(PUBLIC_LESSON_TOPICS[0]);
  const last = await buildPublicLessonPage(PUBLIC_LESSON_TOPICS.at(-1));
  assert.equal(first.prev, null);
  assert.equal(last.next, null);
  assert.equal(await buildPublicLessonPage('read-a-hand-name'), null, 'a Phase 2 topic has no public page');
});

test('the directory lists four courses of five lessons and its Course lists every lesson', () => {
  const groups = publicLessonDirectory();
  assert.deepEqual(groups.map((g) => g.lessons.length), [5, 5, 5, 5]);
  assert.equal(buildPublicLessonsIndexJsonLd()[0].hasPart.length, 20);
});

test('the pages are static, in the sitemap and linked from the Academy, Training and Learn pages', () => {
  const page = read('pages/hub/poker-academy/lessons/[topic].js');
  assert.match(page, /export async function getStaticProps/);
  assert.match(page, /fallback: false/);
  assert.match(page, /canonical=\{lesson\.path\}/);
  assert.match(read('pages/hub/poker-academy/lessons/index.js'), /export async function getStaticProps/);
  const paths = new Set(LEARN_PAGES.map((p) => p.path));
  assert.ok(paths.has('/hub/poker-academy/lessons'));
  for (const topic of PUBLIC_LESSON_TOPICS) assert.ok(paths.has(publicLessonPath(topic)), `${topic} in sitemap`);
  assert.match(read('src/components/training/academy/AcademyHubBanner.jsx'), /href="\/hub\/poker-academy\/lessons"/);
  assert.match(read('src/components/training/academy/AcademySeoGeoAeoSection.jsx'), /href="\/hub\/poker-academy\/lessons"/);
  assert.match(read('src/components/training/academy/CourseSeoGeoAeoSection.jsx'), /lesson\.publicPath/);
  assert.match(read('src/lib/seo/pokerAcademySeo.mjs'), /publicPath: isPublicLessonTopic/);
  assert.match(read('pages/learn/index.js'), /\/hub\/poker-academy\/lessons/);
  assert.match(read('pages/learn/poker-hand-rankings.js'), /\/hub\/poker-academy\/lessons\/stronger-hands/);
});

test('the lesson page stylesheet follows the Academy laws', () => {
  const css = read('src/components/training/academy/AcademyPublicLesson.module.css');
  for (const m of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 8, `radius ${m[1]}px`);
  for (const m of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 12, `font ${m[1]}px`);
  assert.doesNotMatch(css, /999px/);
});
