/**
 * LAW (2026-12-22): a service worker rule never answers a request the page's
 * own connect-src refuses.
 *
 * The browser loads a picture under img-src. The moment a worker rule matches
 * it, the worker fetches it, and connect-src decides instead. The image rule
 * matched every https URL ending in an image extension, so YouTube posters and
 * GIFs were blocked and broken wherever the worker was installed: 919 enforced
 * refusals from /sw.js between 2026-12-12 and 2026-12-22.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { IMAGE_SOURCES } from '../src/lib/security/imageHosts.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const requireFromRoot = createRequire(`${ROOT}next.config.js`);
const ORIGIN = 'https://smarter.poker';

let pwa;
const mod = { exports: {} };
runInNewContext(readFileSync(`${ROOT}next.config.js`, 'utf8'), {
  module: mod,
  require: (name) => (name === '@ducanh2912/next-pwa'
    ? { default: (options) => { pwa = options; return (config) => config; } }
    : requireFromRoot(name)),
  __dirname: ROOT,
  process,
  console,
  URL,
});

const rules = pwa.workboxOptions.runtimeCaching;
const csp = (await mod.exports.headers())
  .flatMap((rule) => rule.headers)
  .filter((h) => h.key.toLowerCase() === 'content-security-policy')
  .map((h) => h.value.split(';').map((d) => d.trim().split(/\s+/)).find(([name]) => name === 'connect-src'))
  .find(Boolean)
  .slice(1);

/** Workbox's own matching: a RegExp matches another origin only from index 0. */
function ruleFor(href) {
  const url = new URL(href);
  const sameOrigin = url.origin === ORIGIN;
  const request = { destination: 'image', referrer: `${ORIGIN}/hub/reels`, method: 'GET', headers: new Headers() };
  return rules.find(({ urlPattern }) => {
    if (typeof urlPattern === 'function') return urlPattern({ url, sameOrigin, request });
    const hit = urlPattern.exec(url.href);
    return Boolean(hit) && (sameOrigin || hit.index === 0);
  });
}

function connectAllows(href) {
  const { hostname, origin } = new URL(href);
  return origin === ORIGIN || csp.some((source) => {
    if (!source.startsWith('https://')) return false;
    const host = source.slice('https://'.length).split('/')[0];
    return host.startsWith('*.') ? hostname.endsWith(host.slice(1)) : hostname === host;
  });
}

test('no worker rule takes a third-party picture connect-src would refuse', () => {
  const hosts = IMAGE_SOURCES
    .filter((source) => source.startsWith('https://'))
    .map((source) => source.slice('https://'.length).replace('*.', 'media0.'));
  assert.ok(hosts.includes('img.youtube.com') && hosts.includes('media0.giphy.com'), 'the hosts that broke are covered');
  for (const host of [...hosts, 'fonts.gstatic.com', 'supabase.co.evil.example']) {
    for (const file of ['a.jpg', 'a.gif', 'a.webp', 'a.woff2']) {
      const href = `https://${host}/${file}`;
      const rule = ruleFor(href);
      assert.ok(!rule || connectAllows(href), `${href} is answered by the worker, and connect-src refuses it`);
    }
  }
});

test('our own pictures and fonts keep their offline cache', () => {
  for (const href of [
    `${ORIGIN}/images/home/hero.webp`,
    `${ORIGIN}/_next/static/media/inter.woff2?dpl=1`,
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/a.png',
    'https://commander.smarter.poker/images/commander/a.png',
  ]) {
    assert.equal(ruleFor(href)?.options?.cacheName, 'static-assets', href);
  }
});
