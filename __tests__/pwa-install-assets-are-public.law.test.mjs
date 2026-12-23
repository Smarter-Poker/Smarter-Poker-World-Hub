/**
 * PWA INSTALL ASSETS STAY PUBLIC (2026-12-23).
 *
 * An app directory rejected the Smarter.Poker listing because
 * /screenshots/hub-desktop.png and /screenshots/hub-mobile.png returned 404
 * HTML. The files were named in public/manifest.json and never added under
 * public/screenshots/. Even after the files exist, a middleware geo-block,
 * auth gate or rewrite would still fail the same verification: the crawler
 * is logged out and may not be in an allowed jurisdiction.
 *
 * This pins the files, their declared pixels, and that /manifest.json,
 * /icons/* and /screenshots/* skip the edge middleware.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const read = (file) => readFileSync(resolve(ROOT, file), 'utf8');

function pngSize(file) {
  const buf = readFileSync(resolve(ROOT, file));
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${file} is not a PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function nonApiMatcher() {
  const MW = read('middleware.ts');
  const matcherBlock = MW.slice(MW.indexOf('matcher: ['));
  const found = matcherBlock.match(/'(\/\(\(\?!api\|[^']+)'/);
  assert.ok(found, 'the non-API matcher is missing from middleware.ts');
  const source = found[1].replace(/\\\\/g, '\\');
  assert.ok(source.startsWith('/(') && source.endsWith(')'), 'unexpected matcher shape');
  return new RegExp(`^/(${source.slice(2, -1)})$`);
}

const matcher = nonApiMatcher();
const manifest = JSON.parse(read('public/manifest.json'));

test('every manifest icon and screenshot exists at the declared pixel size', () => {
  for (const icon of manifest.icons || []) {
    const rel = `public${icon.src}`;
    assert.equal(existsSync(resolve(ROOT, rel)), true, `${icon.src} is missing`);
    for (const size of String(icon.sizes || '').split(/\s+/).filter(Boolean)) {
      const [w, h] = size.split('x').map(Number);
      assert.deepEqual(pngSize(rel), { width: w, height: h }, `${icon.src} is not ${size}`);
    }
  }

  assert.ok(Array.isArray(manifest.screenshots) && manifest.screenshots.length >= 2);
  for (const shot of manifest.screenshots) {
    const rel = `public${shot.src}`;
    assert.equal(existsSync(resolve(ROOT, rel)), true, `${shot.src} is missing`);
    const [w, h] = String(shot.sizes).split('x').map(Number);
    assert.deepEqual(pngSize(rel), { width: w, height: h }, `${shot.src} is not ${shot.sizes}`);
    assert.equal(shot.type, 'image/png');
  }

  assert.equal(manifest.screenshots[0].src, '/screenshots/hub-desktop.png');
  assert.equal(manifest.screenshots[0].sizes, '1280x720');
  assert.equal(manifest.screenshots[0].form_factor, 'wide');
  assert.equal(manifest.screenshots[1].src, '/screenshots/hub-mobile.png');
  assert.equal(manifest.screenshots[1].sizes, '390x844');
  assert.equal(manifest.screenshots[1].form_factor, 'narrow');
});

test('PWA install assets skip the edge middleware', () => {
  for (const path of [
    '/manifest.json',
    '/icons/smarter-crest-192.png',
    '/icons/smarter-crest-512.png',
    '/icons/smarter-crest-maskable-512.png',
    '/screenshots/hub-desktop.png',
    '/screenshots/hub-mobile.png',
  ]) {
    assert.equal(matcher.test(path), false, `${path} still invokes middleware`);
  }

  for (const path of ['/hub', '/manifest.json.bak', '/icons', '/screenshots', '/images/logo.png']) {
    assert.equal(matcher.test(path), true, `${path} stopped running the middleware`);
  }
});

test('geo allowlists keep PWA install assets reachable from a restricted region', () => {
  const geo = JSON.parse(read('config/geo-blocks.json'));
  const mw = read('middleware.ts');
  for (const required of ['/manifest.json', '/icons/', '/screenshots/']) {
    assert.equal(geo.allow_paths.includes(required), true, `geo-blocks.json missing ${required}`);
    assert.equal(mw.includes(`'${required}'`), true, `middleware.ts AUTH_ALWAYS_ALLOW missing ${required}`);
  }
});

test('no rewrite claims the PWA install asset paths', () => {
  const nextConfig = read('next.config.js');
  const vercel = read('vercel.json');
  for (const needle of ['/screenshots', '/icons/', '/manifest.json']) {
    assert.equal(
      new RegExp(`destination: ['"\`][^'"\`]*${needle.replace('/', '\\/')}`).test(nextConfig),
      false,
      `next.config.js rewrites onto ${needle}`
    );
  }
  assert.match(nextConfig, /source: '\/screenshots\/:path\*'/, 'screenshots need CORP headers like icons');
  assert.match(vercel, /"source": "\/screenshots\/\(\.\*\)"/, 'screenshots need the same cache headers as icons');
});
