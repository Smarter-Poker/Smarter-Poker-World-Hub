import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import { newsImageUrl, NEWS_IMAGE_WIDTHS } from '../src/lib/security/imageHosts.js';
import { newsImageFallback } from '../src/components/news/newsImageFallback.js';
import {
  isKnownNewsImageHost, loadNewsImage, parseNewsImageUrl, pickNewsImageWidth,
} from '../src/lib/news/newsImage.mjs';

/* /hub/news lost its pictures (Dan, 2026-12-18). Five causes, one test group
 * each: the article reader's 30-a-minute limit, its host list, its HTML-200
 * answer for a dead picture, errors that fired before React was listening, and
 * a site-wide phone rule that flattened every thumbnail. */
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const MIRROR = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/images/news-mirror/pnimg.net/abc';
const ok = async () => true;
const answer = (body, init) => async () => new Response(body, init);
const png = (width, height) => sharp({ create: { width, height, channels: 3, background: '#123456' } }).png().toBuffer();

test('no news picture is ever asked of the article reader', () => {
  for (const url of ['https://pnimg.net/w/a.png', '//pokerfuse.com/a.png', 'https://images.pexels.com/p.jpeg?w=600', MIRROR]) {
    assert.doesNotMatch(newsImageUrl(url), /\/api\/proxy/);
  }
  assert.equal(newsImageUrl('https://pnimg.net/w/a b.png?x=1&y=2', { width: 256 }),
    `/api/news/image?u=${encodeURIComponent('https://pnimg.net/w/a b.png?x=1&y=2')}&w=256`);
});

test('a list position is never read as a size', () => {
  const urls = ['https://pnimg.net/a.png', 'https://pnimg.net/b.png'];
  assert.deepEqual(urls.map(newsImageUrl), urls.map((url) => newsImageUrl(url)));
});

test('a stored copy is shrunk for the card, at widths Next accepts', () => {
  assert.equal(newsImageUrl(MIRROR, { width: 256 }), `/_next/image?url=${encodeURIComponent(MIRROR)}&w=256&q=75`);
  const config = read('next.config.js');
  const sizes = [...config.matchAll(/(?:deviceSizes|imageSizes): \[([^\]]+)\]/g)].flatMap((m) => m[1].split(',').map(Number));
  for (const width of NEWS_IMAGE_WIDTHS) assert.ok(sizes.includes(width), `${width} would be answered 400 by /_next/image`);
});

test('one reader can scroll the whole feed without being refused', () => {
  const max = Number(read('pages/api/news/image.js').match(/IMAGE_RATE = \{ max: (\d+)/)[1]);
  assert.ok(max >= 600, 'a long scroll asks for hundreds of pictures a minute');
});

test('every host published stories point at is served', () => {
  // Read from poker_news on 2026-12-18.
  for (const host of ['pnimg.net', 's.pnimg.net', 'media.poker.org', 'www.cardplayer.com', 'pokerfuse.com', 'msptpoker.com',
    'images.pexels.com', 'assets.wsopcdn.com', 'pokerstarslearn.com', 'wsop.gg-global-cdn.com', 'upswingpoker.com', 'www.poker.org']) {
    assert.ok(isKnownNewsImageHost(host), host);
  }
  for (const host of ['evil.example', 'notpexels.com', 'pexels.com.evil.example', '127.0.0.1']) assert.ok(!isKnownNewsImageHost(host), host);
});

test('a publisher that moves CDN keeps its pictures, and nothing else gets through', async () => {
  const body = await png(900, 600);
  const moved = parseNewsImageUrl('https://cdn.brand-new.example/a.png');
  const fetchImage = answer(body, { headers: { 'content-type': 'image/png' } });
  assert.ok((await loadNewsImage(moved, 256, { isPublishedPicture: ok, assertFetchable: ok, fetchImage })).length > 0);
  await assert.rejects(loadNewsImage(moved, 256, { assertFetchable: ok, fetchImage }), { status: 403 });
  // A private address is refused even when a story carries it.
  for (const raw of ['http://127.0.0.1/a.png', 'http://169.254.169.254/latest', 'http://[::1]/a.png']) {
    await assert.rejects(loadNewsImage(new URL(raw), 256, { isPublishedPicture: ok, fetchImage }), { status: 403 });
  }
  for (const raw of ['javascript:alert(1)', 'data:image/png;base64,AA', '', null, 'x'.repeat(3000)]) assert.equal(parseNewsImageUrl(raw), null);
});

test('the answer is a small picture, never upscaled', async () => {
  const url = new URL('https://pnimg.net/a.png');
  const load = async (w, h, width) => sharp(await loadNewsImage(url, width, { assertFetchable: ok, fetchImage: answer(await png(w, h)) })).metadata();
  const big = await load(3000, 2000, 256);
  assert.deepEqual([big.format, big.width, big.height], ['webp', 256, 171]);
  assert.equal((await load(200, 100, 640)).width, 200);
  assert.equal(pickNewsImageWidth('200'), 256);
  assert.equal(pickNewsImageWidth('99999'), NEWS_IMAGE_WIDTHS.at(-1));
  assert.equal(pickNewsImageWidth('junk'), 640);
});

test('a dead picture is an error the card can see, never a web page', async () => {
  const url = new URL('https://pnimg.net/a.png');
  const fails = (fetchImage, status) => assert.rejects(loadNewsImage(url, 256, { assertFetchable: ok, fetchImage }), { status });
  await fails(answer('gone', { status: 404 }), 404);
  await fails(answer('challenge', { status: 403 }), 502);
  await fails(answer('<html>blocked</html>', { headers: { 'content-type': 'text/html' } }), 404);
  await fails(answer('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>'), 404);
  await fails(async () => { throw new Error('timeout'); }, 502);
  assert.doesNotMatch(read('pages/api/news/image.js'), /text\/html/);
});

test('a publisher that refuses browsers is asked again as an image client', async () => {
  const body = await png(300, 200);
  const agents = [];
  const fetchImage = async (_url, { headers }) => {
    agents.push(headers['User-Agent']);
    return headers['User-Agent'].startsWith('Mozilla') ? new Response('no', { status: 403 }) : new Response(body);
  };
  assert.ok((await loadNewsImage(new URL('https://upswingpoker.com/a.png'), 256, { assertFetchable: ok, fetchImage })).length > 0);
  assert.equal(agents.length, 2);
});

test('a 15 MB original is served small, and an absurd one is refused', async () => {
  const url = new URL('https://pnimg.net/big.png');
  const padded = Buffer.concat([await png(900, 600), Buffer.alloc(15 * 1024 * 1024)]);
  const served = await loadNewsImage(url, 256, { assertFetchable: ok, fetchImage: answer(padded) });
  assert.ok(served.length < 100_000);
  const declared = answer('x', { headers: { 'content-length': String(40 * 1024 * 1024) } });
  await assert.rejects(loadNewsImage(url, 256, { assertFetchable: ok, fetchImage: declared }), { code: 'TOO_LARGE' });
});

const fakeImg = (over) => ({
  attrs: { src: '/photo' }, complete: true, naturalWidth: 0,
  getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; }, ...over,
});

test('a picture that failed before React attached still gets our art', () => {
  let exhausted = 0;
  const props = newsImageFallback('/fallback', () => { exhausted += 1; });
  const failed = fakeImg();
  props.ref(failed);
  assert.equal(failed.attrs.src, '/fallback');
  props.onError({ currentTarget: failed });
  assert.equal(exhausted, 1);

  const loaded = fakeImg({ naturalWidth: 640 });
  const waiting = fakeImg({ complete: false });
  props.ref(loaded); props.ref(waiting); props.ref(null);
  assert.equal(loaded.attrs.src, '/photo');
  assert.equal(waiting.attrs.src, '/photo');
});

test('every news picture on the feed, article and archive pages uses that fallback', () => {
  for (const [file, count] of [['pages/hub/news.js', 2], ['pages/hub/article.js', 2], ['src/components/news/NewsBox.js', 1], ['src/components/seo/NewsArchivePage.jsx', 1]]) {
    assert.equal(read(file).split('{...newsImageFallback(').length - 1, count, file);
  }
});

test('the site-wide phone image reset leaves the news feed alone', () => {
  // `.news-hub *` sits in the SAME :not() as `.spm-sheet *`. A separate :not()
  // would raise the rule's weight and flatten images on every other page.
  const rule = read('src/index.css').match(/\n\s*(img:not\(\.sp-avatar\)[^{]*)\{\s*max-width: 100%;\s*height: auto;/);
  assert.ok(rule, 'the phone image reset moved; keep the news exclusion with it');
  assert.match(rule[1], /:not\(\.spm-sheet \*, \.news-hub \*\)/);
  assert.match(read('pages/hub/news.js'), /className="news-hub live-wire smarterdesign"/);
  assert.match(read('src/components/news/LiveWireStyles.js'), /\.live-wire \.list-thumb \{\s*width: 76px;\s*height: 92px;/);
});

test('card pictures keep the shape publishers draw for', () => {
  const styles = read('src/components/news/LiveWireStyles.js');
  const boxes = [...styles.matchAll(/news-card-wrap:not\(:first-child\) \.box-image \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(boxes.length, 2);
  for (const box of boxes) {
    assert.match(box, /aspect-ratio: 16 \/ 9 !important;/);
    assert.match(box, /height: auto !important;/);
  }
});
