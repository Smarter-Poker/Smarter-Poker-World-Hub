#!/usr/bin/env node
/**
 * After a release, uses the live news pages the way a reader does:
 *   - /hub/news and the newest archive page serve real headlines;
 *   - every news picture in their <img> tags loads as a picture;
 *   - a story from each publisher opens in the in-app reader IN A REAL BROWSER.
 *     Poker.org and WSOP once answered 200 with full text and then replaced
 *     it with an error screen, which only a browser can see.
 *   - a topic button shows that topic's stories and no others.
 *
 * The nightly check in the workers repo looks at pictures once a day. This
 * one runs on the deployment that could have broken them. It reads the
 * addresses the page really uses and builds none of its own. It never counts
 * a view, signs in or writes anything.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const SITE = (process.env.NEWS_CHECK_SITE || 'https://smarter.poker').replace(/\/$/, '');
const PAGES = ['/hub/news', '/hub/news/archive'];
const MIN_PICTURES = 10;

export function newsPictures(html) {
  const found = new Set();
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = tag.match(/\ssrc="([^"]+)"/i)?.[1]?.replaceAll('&amp;', '&');
    if (src && (src.startsWith('/api/news/image?') || (src.startsWith('/_next/image?') && src.includes('news-mirror')))) found.add(src);
  }
  return [...found];
}

/** One story per publisher: the newest of each. Video and retired pages are not articles. */
export function oneStoryEach(stories) {
  const picked = new Map();
  for (const s of stories) {
    const skip = !/^https?:\/\//.test(s?.source_url || '') || /\/video\/|smarter\.poker/.test(s.source_url) || s.source_name === 'PokerStars Blog';
    if (!skip && !picked.has(s.source_name)) picked.set(s.source_name, s);
  }
  return [...picked.values()];
}

/** What a reader would say is wrong with the text on screen, or null. */
export function storyProblem(text) {
  const shown = text.replace('via smarter.poker', '').replace(/\s+/g, ' ').trim();
  if (shown.length < 1500 && /couldn.t load|application error|error ?: ?\d{3}|article unavailable/i.test(shown)) return 'shows an error';
  return shown.length < 400 ? 'shows no story' : null;
}

/** What is wrong, or [] when nothing is. One publisher being down is not our fault; a refusal by our own site, or most failing, is. */
export function verdict({ pictures, stories, emptyPages, strays = [] }) {
  const problems = emptyPages.map((p) => `${p} served no headlines`);
  if (strays.length) problems.push(`the topic filter showed ${strays.length} stories from outside the topic, such as "${strays[0]}"`);
  const badPictures = pictures.filter((p) => !p.ok);
  const refusedPictures = badPictures.filter((p) => p.status === 403 || p.status === 429);
  if (pictures.length < MIN_PICTURES) problems.push(`only ${pictures.length} news pictures on the pages`);
  if (refusedPictures.length) problems.push(`our own site refused ${refusedPictures.length} news pictures`);
  else if (pictures.length && badPictures.length / pictures.length > 0.1) problems.push(`${badPictures.length} of ${pictures.length} news pictures did not load`);
  const badStories = stories.filter((s) => !s.ok);
  const refusedStories = badStories.filter((s) => s.status === 403 || s.status === 429);
  if (refusedStories.length) problems.push(`our own reader refused: ${refusedStories.map((s) => s.source).join(', ')}`);
  // The page came and then failed on screen: that is how we prepare it, not the publisher.
  badStories.filter((s) => s.status === 200 && s.problem).forEach((s) => problems.push(`${s.source} ${s.problem} in the reader`));
  if (stories.length === 0) problems.push('no story could be tried in the reader');
  else if (badStories.length * 2 > stories.length) problems.push(`${badStories.length} of ${stories.length} publishers did not open in the reader`);
  return problems;
}

const get = (path, headers = {}) => fetch(`${SITE}${path}`, { headers, signal: AbortSignal.timeout(25_000) });

async function inPool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

async function main() {
  const addresses = new Set();
  const emptyPages = [];
  for (const path of PAGES) {
    const html = await (await get(path)).text();
    newsPictures(html).forEach((a) => addresses.add(a));
    if (!/\/hub\/article\?id=|class="[^"]*(box-title|list-title-btn)/.test(html)) emptyPages.push(path);
  }
  const pictures = [];
  await inPool([...addresses], 6, async (address) => {
    try {
      const r = await get(address);
      pictures.push({ address, status: r.status, ok: r.ok && /^image\//i.test(r.headers.get('content-type') || '') });
      await r.body?.cancel();
    } catch (e) {
      pictures.push({ address, status: 0, ok: false, error: e.message });
    }
  });

  const feed = await (await get('/api/news/articles?limit=60&offset=0')).json();
  const stories = [];
  const strays = [];
  const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR || process.cwd()}/package.json`)('playwright');
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {});
  try {
    for (const story of oneStoryEach(feed.data || [])) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      let status = 0;
      let problem = 'did not open';
      try {
        const address = `${SITE}/api/proxy?url=${encodeURIComponent(story.source_url)}`;
        page.on('response', (r) => { if (r.url() === address) status = r.status(); });
        // The same frame ArticleReaderModal.jsx uses, on a page of its own so no view is counted.
        await page.route(`${SITE}/__news-check`, (route) => route.fulfill({
          contentType: 'text/html',
          body: `<iframe sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" width="380" height="800" src="${address}"></iframe>`,
        }));
        await page.goto(`${SITE}/__news-check`, { timeout: 30_000 });
        await page.waitForTimeout(8_000);
        problem = storyProblem(await page.frames()[1].evaluate(() => document.body.innerText));
      } catch (error) {
        problem = `did not open (${String(error.message).split('\n')[0].slice(0, 80)})`;
      }
      await page.close();
      stories.push({ source: story.source_name, url: story.source_url, status, problem, ok: status === 200 && !problem });
    }
    // Titles are compared on letters and digits: the page recases them.
    const plain = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '');
    const topic = await (await get('/api/news/articles?limit=24&offset=0&category=industry')).json();
    const allowed = new Set((topic.data || []).map((s) => plain(s.title)));
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${SITE}/hub/news?topic=industry`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(9_000);
    const shown = await page.locator('.news-card-wrap h3, .list-title-btn').allTextContents();
    strays.push(...shown.filter((t) => !allowed.has(plain(t))));
    await page.close();
  } finally {
    await browser.close();
  }

  const problems = verdict({ pictures, stories, emptyPages, strays });
  const report = { problems, pictures: pictures.length, badPictures: pictures.filter((p) => !p.ok).slice(0, 10), stories };
  if (process.env.NEWS_CHECK_REPORT) writeFileSync(process.env.NEWS_CHECK_REPORT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = problems.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
