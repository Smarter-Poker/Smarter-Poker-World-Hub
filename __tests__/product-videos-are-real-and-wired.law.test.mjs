/**
 * LAW: a product demo video is a real file, on its page, described as it is.
 *
 * A VideoObject whose film, length, poster or captions differ from what the
 * page plays is markup for a video nobody can watch, and a demo that states a
 * price or a figure the product does not is a false claim that keeps playing.
 * One record (src/content/product/videos.mjs) feeds the player, the markup and
 * the sitemap; this file ties that record to the files, the pages and the
 * storyboards the films were drawn from.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as data from '../src/content/product/videos.mjs';
import * as schema from '../src/lib/seo/productVideoSchema.mjs';
import { PRODUCT_FACTS } from '../src/content/product/productFacts.mjs';
import { calculateEquity } from '../src/lib/poker/pokerOddsEngine.js';
import { parseOddsShareQuery } from '../src/lib/poker/oddsShareSpot.mjs';
import { titleCase } from '../src/lib/learn/titleCase.js';
import { STORYBOARDS, timeline, vtt } from '../scripts/product-video/storyboards.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const file = (url) => path.join(ROOT, 'public', url);
const { PRODUCT_VIDEOS, videoSeconds } = data;
const ORIGIN = 'https://smarter.poker';

/** The player as the page renders it, from its own source. */
function player(slug) {
  const code = ts.transpileModule(read('src/components/seo/ProductVideo.jsx'), {
    fileName: 'ProductVideo.jsx',
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const load = (name) => {
    if (name.endsWith('videos.mjs')) return data;
    if (name.endsWith('productVideoSchema.mjs')) return schema;
    if (name.endsWith('.module.css')) return { __esModule: true, default: {} };
    return require(name);
  };
  new Function('require', 'module', 'exports', 'React', code)(load, module, module.exports, React);
  return renderToStaticMarkup(React.createElement(module.exports.default, { slug }));
}

/** Top-level MP4 boxes, so CI without ffprobe still knows a film from a stub. */
function boxes(bytes) {
  const out = [];
  for (let at = 0; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32BE(at);
    out.push(bytes.toString('latin1', at + 4, at + 8));
    if (size < 8) break;
    at += size;
  }
  return out;
}

const cues = (item) => [...fs.readFileSync(file(item.captions), 'utf8').matchAll(/(\d\d):(\d\d):(\d\d\.\d{3}) --> (\d\d):(\d\d):(\d\d\.\d{3})[^\n]*\n([^\n]+)/g)]
  .map(([, h, m, s, H, M, S, text]) => ({ start: h * 3600 + m * 60 + Number(s), end: H * 3600 + M * 60 + Number(S), text }));

test('the three films, posters and captions exist and are what their names say', () => {
  assert.deepEqual(PRODUCT_VIDEOS.map((item) => item.slug).sort(), Object.keys(STORYBOARDS).sort());
  assert.equal(PRODUCT_VIDEOS.length, 3);
  for (const item of PRODUCT_VIDEOS) {
    const mp4 = fs.readFileSync(file(item.mp4));
    assert.ok(mp4.length > 200_000 && mp4.length < 8_500_000, `${item.slug} is ${mp4.length} bytes`);
    const order = boxes(mp4);
    assert.equal(order[0], 'ftyp', item.slug);
    assert.ok(order.indexOf('moov') > 0 && order.indexOf('moov') < order.indexOf('mdat'), `${item.slug} starts playing before it has all arrived`);
    const poster = fs.readFileSync(file(item.poster));
    assert.equal(poster.toString('latin1', 0, 4) + poster.toString('latin1', 8, 12), 'RIFFWEBP', item.slug);
    assert.match(fs.readFileSync(file(item.captions), 'utf8'), /^WEBVTT\n/);
  }
});

test('every film speaks', () => {
  // They shipped silent on 2026-12-23 because the voice could not be downloaded
  // that day. A new film gets its track (narrate.py, then render.mjs --sound).
  assert.deepEqual(PRODUCT_VIDEOS.filter((item) => !item.narrated).map((item) => item.slug), []);
});

test('each film runs as long as its record says', () => {
  for (const item of PRODUCT_VIDEOS) {
    const seconds = videoSeconds(item);
    assert.ok(seconds >= 30 && seconds <= 60, `${item.slug}: ${seconds}s`);
    assert.equal(timeline(item.slug).seconds, seconds, item.slug);
  }
});

const ffprobe = spawnSync('ffprobe', ['-version']).status === 0;
test('each film decodes, with one 1920x1080 H.264 picture', { skip: ffprobe ? false : 'ffprobe is not installed here' }, () => {
  for (const item of PRODUCT_VIDEOS) {
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file(item.mp4)], { encoding: 'utf8' });
    assert.equal(probe.status, 0, probe.stderr);
    const { streams, format } = JSON.parse(probe.stdout);
    const pictures = streams.filter((stream) => stream.codec_type === 'video');
    assert.equal(pictures.length, 1, item.slug);
    assert.deepEqual([pictures[0].codec_name, pictures[0].width, pictures[0].height, pictures[0].pix_fmt], ['h264', item.width, item.height, 'yuv420p']);
    assert.ok(Math.abs(Number(format.duration) - videoSeconds(item)) < 0.2, `${item.slug} runs ${format.duration}s`);
    // `narrated` puts "No Sound" under the player, so it must be the truth.
    assert.equal(streams.filter((stream) => stream.codec_type === 'audio').length, item.narrated ? 1 : 0, `${item.slug}: narrated is ${item.narrated}`);
  }
});

test('captions, transcript and the words drawn on the film are the same words', () => {
  for (const item of PRODUCT_VIDEOS) {
    const lines = cues(item);
    assert.deepEqual(lines.map((cue) => cue.text), [...item.transcript], item.slug);
    assert.deepEqual(STORYBOARDS[item.slug].scenes.map((scene) => scene.say), [...item.transcript], item.slug);
    assert.equal(fs.readFileSync(file(item.captions), 'utf8'), vtt(item.slug), item.slug);
    let last = 0;
    for (const cue of lines) {
      assert.ok(cue.start >= last && cue.end > cue.start && cue.end <= videoSeconds(item), `${item.slug}: ${cue.text}`);
      assert.ok(cue.text.length / (cue.end - cue.start) <= 17, `${item.slug}: too fast to read: ${cue.text}`);
      last = cue.end;
    }
  }
});

test('every video is on every page its record names, and on no other', () => {
  const pages = PRODUCT_VIDEOS.flatMap((item) => item.pages.map((page) => [page, item.slug]));
  for (const [page, slug] of pages) {
    const source = read(`pages${page}.js`);
    assert.match(source, /import ProductVideo from '..\/..\/src\/components\/seo\/ProductVideo';/, page);
    assert.equal(source.split(`<ProductVideo slug="${slug}" />`).length - 1, 1, page);
  }
  const listed = pages.map(([page]) => `pages${page}.js`).sort();
  const shown = fs.readdirSync(path.join(ROOT, 'pages'), { recursive: true })
    .filter((name) => /\.jsx?$/.test(name)).map((name) => `pages/${name}`).filter((name) => read(name).includes('<ProductVideo')).sort();
  assert.deepEqual(shown, listed);
  assert.match(read('src/components/features/FeatureLanderLayout.js'), /\{video\}/, 'the feature layout draws the video it is given');
});

test('the player loads nothing but the poster, has captions, and holds its space', () => {
  for (const item of PRODUCT_VIDEOS) {
    const html = player(item.slug);
    for (const part of ['controls=""', 'playsInline=""', 'preload="none"', 'width="1920"', 'height="1080"', '<details', `id="video-${item.slug}"`]) assert.ok(html.toLowerCase().includes(part.toLowerCase()), `${item.slug}: ${part}`);
    assert.match(html, /<track kind="captions" src="[^"]+\.vtt\?v=\d+" srclang="en"/i);
    assert.equal(html.includes('No Sound'), !item.narrated);
    assert.equal(html.includes('Sample Data'), item.sample);
    const plain = html.replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    for (const line of item.transcript) assert.ok(plain.includes(`<p>${line}</p>`), line);
  }
  assert.equal(player('no-such-video'), '');
  assert.match(read('src/components/seo/ProductVideo.module.css'), /aspect-ratio: 16 \/ 9/);
});

test('the markup describes the video in the player, at one watch page', () => {
  const ids = new Set();
  for (const item of PRODUCT_VIDEOS) {
    const html = player(item.slug);
    const node = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    assert.deepEqual(node, schema.buildProductVideoSchema(item));
    assert.equal(node['@type'], 'VideoObject');
    assert.equal(node.name, item.title);
    assert.equal(node.duration, item.duration);
    assert.match(node.uploadDate, new RegExp(`^${item.uploadDate}T[\\d:]+Z$`));
    assert.ok(html.includes(`src="${node.contentUrl.slice(ORIGIN.length)}"`));
    assert.ok(html.includes(`poster="${node.thumbnailUrl.slice(ORIGIN.length)}"`));
    assert.ok(html.includes(`src="${node.caption.contentUrl.slice(ORIGIN.length)}"`));
    assert.ok(node.url.startsWith(`${ORIGIN}${item.pages[0]}#`));
    ids.add(node['@id']);
  }
  assert.equal(ids.size, PRODUCT_VIDEOS.length);
});

test('a YouTube id is the only thing an upload needs filled in', () => {
  const item = { ...PRODUCT_VIDEOS[0], youtubeId: 'abcdefghijk' };
  const node = schema.buildProductVideoSchema(item);
  assert.equal(node.embedUrl, 'https://www.youtube.com/embed/abcdefghijk');
  assert.equal(node.sameAs, data.youtubeUrl(item));
  assert.equal(node.contentUrl, schema.buildProductVideoSchema(PRODUCT_VIDEOS[0]).contentUrl);
});

test('the video sitemap lists each video once', () => {
  const entries = schema.listProductVideoSitemapEntries();
  assert.deepEqual(entries.map((entry) => entry.loc), PRODUCT_VIDEOS.map((item) => `${ORIGIN}${item.pages[0]}`));
  assert.equal(new Set(entries.map((entry) => entry.loc)).size, entries.length);
  for (const [i, entry] of entries.entries()) assert.equal(entry.seconds, videoSeconds(PRODUCT_VIDEOS[i]));
  const sitemap = read('pages/sitemap-videos.xml.js');
  assert.match(sitemap, /listProductVideoSitemapEntries\(origin\)/);
  assert.match(sitemap, /\$\{buildProductVideoEntries\(\)\}/);
});

test('the words follow the product record and the copy rules', () => {
  for (const item of PRODUCT_VIDEOS) {
    const drawn = STORYBOARDS[item.slug].scenes.flatMap((scene) => [scene.headline, scene.link ? '' : scene.support]);
    const words = [item.title, item.description, ...item.transcript, ...drawn];
    for (const line of words) {
      assert.equal(line, titleCase(line), 'title case');
      assert.doesNotMatch(line, /[\u2013\u2014~]|\p{Extended_Pictographic}|FaceTime|100% Free|Unlimited|Free Forever|Real[- ]Time|\bBots?\b/iu, line);
      assert.doesNotMatch(line, /(during|while) (a|the|your) (live )?(hand|game|session)|at the table/i, `suggests live use: ${line}`);
    }
    assert.equal(STORYBOARDS[item.slug].sample, item.sample);
    if (item.sample) assert.match(item.transcript.join(' '), /Sample Data/);
  }
  assert.match(PRODUCT_VIDEOS[0].transcript[0], /One Of The Only PLO5 PLO6 Calculators On The Planet/);
  const free = Object.fromEntries(PRODUCT_VIDEOS.map((item) => [item.slug, item.transcript.at(-1)]));
  assert.equal(PRODUCT_FACTS['poker-equity-calculators'].price, 'Free, No Account Needed');
  assert.match(free['plo5-plo6-odds-calculator'], /Free, With No Account Needed/);
  assert.match(PRODUCT_FACTS['poker-dealer-toke-tracker'].answer, /Free With Diamonds Or VIP/);
  assert.match(free['poker-dealer-toke-tracker'], /Free With An Account/);
  assert.match(PRODUCT_FACTS['home-poker-games'].answer, /Hosts Pay \$1 A Month For 3 Months, Then \$29 A Month[^']*\. Smarter\.Poker Takes No Rake And Handles No Money\./);
  // The film says nothing about cost: it once said hosting was free, and a price in a film cannot be edited.
  assert.doesNotMatch(PRODUCT_VIDEOS.find((item) => item.slug === 'home-poker-games').transcript.join(' '), /Free|\$\d/);
});

test('the equity the film states is what the calculator answers', () => {
  const spot = parseOddsShareQuery({ game: 'plo5', h0: 'As,Ks,Qh,Jh,10d', h1: 'Ah,Ad,9c,8c,7d', board: 'Kh,Qs,4d' });
  const [hero] = calculateEquity({ ...spot, iterations: 10_000 });
  assert.deepEqual([hero.exact, hero.total, hero.equity.toFixed(1)], [true, 741, '82.7']);
  assert.match(PRODUCT_VIDEOS[0].transcript.join(' '), /All 741 Remaining Boards Are Counted, And This Hand Is Now 82\.7 Percent/);
});
