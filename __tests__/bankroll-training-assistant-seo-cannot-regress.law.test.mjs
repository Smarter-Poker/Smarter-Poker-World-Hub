/**
 * BANKROLL, TRAINING AND PERSONAL ASSISTANT SEO CANNOT REGRESS
 *
 * Production audit 2026-12-27:
 *   feature landers shipped 3 FAQs and no answer first intro
 *   lander titles overflowed a search result after the brand suffix
 *   /guides/how-to-run-a-poker-home-game-league was in the core sitemap
 *     builder and missing from pages/sitemap.xml.js
 *   study guides for bankroll, training and leak finder were absent
 *
 * Reads source files; runs in the Build Safety Gate with no install.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSISTANT_FAQS,
  BANKROLL_FAQS,
  STUDY_HUB_PATHS,
  STUDY_LANDER_PATHS,
  TRAINING_FAQS,
} from '../src/content/seo/studyFeatureCopy.mjs';
import { STUDY_GUIDE_LIST, STUDY_GUIDE_PATHS } from '../src/content/seo/studyGuides.mjs';
import { fitsInAResult } from '../src/lib/seo/titleFit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const BANNED = ['play chips', '18+', 'no real money', 'no real-money', 'real money'];

function pageFileFor(route) {
  const candidates = [`pages${route}.js`, `pages${route}/index.js`];
  return candidates.find((file) => fs.existsSync(path.join(ROOT, file))) || null;
}

test('each study lander keeps a title, intro, canonical, FAQ and schema', () => {
  const landers = [
    ['pages/features/bankroll-tax-tracker.js', '/features/bankroll-tax-tracker', 'BANKROLL_FAQS', 'BANKROLL_INTRO'],
    ['pages/features/poker-training-games.js', '/features/poker-training-games', 'TRAINING_FAQS', 'TRAINING_INTRO'],
    ['pages/features/poker-ai-coach.js', '/features/poker-ai-coach', 'ASSISTANT_FAQS', 'ASSISTANT_INTRO'],
  ];
  for (const [file, canonical, faqName, introName] of landers) {
    const src = read(file);
    assert.match(src, /metaTitle=/, `${file} has a title`);
    assert.match(src, /description=/, `${file} has a description`);
    assert.match(src, new RegExp(`canonical="${canonical}"`), `${file} canonical`);
    assert.match(src, new RegExp(`intro=\\{${introName}\\}`), `${file} has an answer first intro`);
    assert.match(src, new RegExp(faqName), `${file} uses the shared FAQ list`);
    assert.match(src, /FeatureLanderLayout/, `${file} uses the lander layout that emits schema`);
    assert.doesNotMatch(src, /noindex=\{true\}/, `${file} stays indexable`);
    const meta = src.match(/metaTitle="([^"]+)"/)?.[1];
    assert.ok(meta, `${file} metaTitle`);
    assert.ok(fitsInAResult(meta), `${file} title does not fit a result: ${meta}`);
  }
  const layout = read('src/components/features/FeatureLanderLayout.js');
  assert.match(layout, /<h1 /, 'the lander layout renders one H1');
  assert.match(layout, /'@type': 'SoftwareApplication'/);
  assert.match(layout, /'@type': 'FAQPage'/);
  assert.match(layout, /'@type': 'BreadcrumbList'/);
  assert.match(layout, /'@type': 'HowTo'/);
  assert.match(layout, /schemas\.organization/);
  assert.match(layout, /\{intro \? <p style=\{styles\.lead\}>\{intro\}<\/p> : null\}/);
});

test('each study FAQ list has 6 to 10 real questions', () => {
  for (const [name, faqs] of [
    ['Bankroll Manager', BANKROLL_FAQS],
    ['Training Games', TRAINING_FAQS],
    ['Personal Poker Assistant', ASSISTANT_FAQS],
  ]) {
    assert.ok(faqs.length >= 6 && faqs.length <= 10, `${name} FAQ count ${faqs.length}`);
    for (const faq of faqs) {
      assert.ok(faq.question && faq.answer, `${name} FAQ is complete`);
    }
  }
  assert.ok(BANKROLL_FAQS.some((faq) => /\$1\/\$2/.test(faq.question)));
  assert.ok(TRAINING_FAQS.some((faq) => /Training Games/.test(faq.question)));
  assert.ok(ASSISTANT_FAQS.some((faq) => /Leaks/.test(faq.question)));
});

test('hub study pages keep a title, canonical and one H1 path', () => {
  const pages = [
    ['pages/hub/bankroll-manager.js', '/hub/bankroll-manager', 'Poker Bankroll Manager Session Log'],
    ['pages/hub/training.js', '/hub/training', 'Free GTO Poker Training And Leak Detection'],
    ['pages/hub/personal-assistant/index.js', '/hub/personal-assistant', 'Personal Poker Assistant Home'],
    ['pages/hub/personal-assistant/leaks.js', '/hub/personal-assistant/leaks', 'Leak Finder For Poker Mistakes'],
  ];
  for (const [file, canonical, title] of pages) {
    const src = read(file);
    assert.match(src, /SEOHead/, `${file} uses SEOHead`);
    assert.ok(src.includes(title), `${file} carries title ${title}`);
    assert.match(src, new RegExp(`canonical="${canonical}"`), `${file} canonical`);
    assert.ok(fitsInAResult(title), `${file} title does not fit a result`);
    assert.doesNotMatch(src, /noindex=\{true\}/, `${file} stays indexable`);
  }
  assert.match(read('src/components/training/TrainingFinderHome.js'), /<h1>Training Games<\/h1>/);
  assert.match(read('pages/hub/personal-assistant/index.js'), /<h1[\s\S]*Personal Assistant/);
  assert.match(read('pages/hub/personal-assistant/leaks.js'), /<h1[\s\S]*Leak Finder/);
});

test('supporting guides exist, link the feature pages, and ship Article schema', () => {
  assert.equal(STUDY_GUIDE_LIST.length, 6);
  const article = read('src/components/seo/AiFanOutGuidePage.jsx');
  assert.match(article, /'@type': 'Article'/);
  for (const guide of STUDY_GUIDE_LIST) {
    assert.ok(guide.title.length <= 44, `${guide.slug} title is ${guide.title.length}c`);
    assert.ok(guide.quickAnswer.length >= 100, `${guide.slug} needs a quotable answer`);
    assert.ok(guide.faqs.length >= 6, `${guide.slug} needs at least 6 FAQs`);
    const file = `pages${guide.canonical}.js`;
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is missing`);
    const src = read(file);
    assert.match(src, /AiFanOutGuidePage/);
    assert.match(src, /getServerSideProps/);
    const related = JSON.stringify(guide.relatedLinks) + guide.parentHref;
    assert.ok(
      related.includes('/features/bankroll-tax-tracker')
        || related.includes('/features/poker-training-games')
        || related.includes('/features/poker-ai-coach')
        || related.includes('/hub/bankroll-manager')
        || related.includes('/hub/training')
        || related.includes('/hub/personal-assistant'),
      `${guide.slug} must link a feature page`,
    );
  }
  for (const parent of STUDY_LANDER_PATHS) {
    const count = STUDY_GUIDE_LIST.filter((guide) => guide.parentHref === parent).length;
    assert.ok(count >= 2, `${parent} needs at least 2 guides`);
  }
});

test('both sitemap builders and both llms files list the landers, hubs and guides', () => {
  const root = read('pages/sitemap.xml.js');
  const core = read('src/lib/seo/sitemapBuilders.mjs');
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  for (const route of [...STUDY_LANDER_PATHS, ...STUDY_HUB_PATHS, ...STUDY_GUIDE_PATHS]) {
    if (route.startsWith('/features/') || route.startsWith('/guides/')) {
      assert.ok(root.includes(`path: '${route}'`), `root sitemap lacks ${route}`);
      assert.ok(core.includes(`path: '${route}'`), `core sitemap lacks ${route}`);
    }
    if (route.startsWith('/hub/')) {
      assert.ok(root.includes('publicHubSitemapEntries'), 'root sitemap consumes the hub catalog');
    }
    assert.ok(llms.includes(`https://smarter.poker${route}`), `llms.txt lacks ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`), `llms-full.txt lacks ${route}`);
  }
  assert.match(root, /path: '\/guides\/how-to-run-a-poker-home-game-league'/);
  assert.match(core, /path: '\/guides\/how-to-run-a-poker-home-game-league'/);
  assert.match(llms, /Smarter\.Poker/);
  assert.match(full, /Smarter\.Poker/);
});

test('study public copy contains none of the banned phrases or em dashes', () => {
  const files = [
    'src/content/seo/studyFeatureCopy.mjs',
    'src/content/seo/studyGuides.mjs',
    'pages/features/bankroll-tax-tracker.js',
    'pages/features/poker-training-games.js',
    'pages/features/poker-ai-coach.js',
    'pages/hub/bankroll-manager.js',
    'pages/hub/personal-assistant/index.js',
    'pages/hub/personal-assistant/leaks.js',
  ];
  const offenders = [];
  for (const file of files) {
    const src = read(file)
      .split('\n')
      .filter((line) => {
        const t = line.trim();
        return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
      })
      .join('\n');
    const lower = src.toLowerCase();
    for (const phrase of BANNED) {
      if (lower.includes(phrase)) offenders.push(`${file}: ${phrase}`);
    }
    if (src.includes('\u2014') || src.includes('\u2013')) offenders.push(`${file}: dash`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('every study lander and guide path still has a page file', () => {
  for (const route of [...STUDY_LANDER_PATHS, ...STUDY_GUIDE_PATHS]) {
    assert.ok(pageFileFor(route), `${route} has no page`);
  }
});
