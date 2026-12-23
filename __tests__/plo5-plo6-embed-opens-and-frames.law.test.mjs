/**
 * PLO5 and PLO6 calculator embeds (2026-12-23).
 *
 * What broke: the calculator's own "Embed Calculator" dialog handed out an
 * iframe of /hub/poker-tools, a route next.config.js refuses to let other sites
 * frame, so every pasted copy was a blank box. The code also always opened on
 * Hold'em, the framed page carried the signup panels under the calculator, and
 * no PLO5 or PLO6 embed was listed anywhere.
 *
 * Why: the dialog was written before framing was opened on /tools/* only, and
 * nothing compared the code we hand out with the headers we send.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { buildOembedPayload } from '../pages/api/seo/oembed.js';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** The frame-ancestors a browser would be sent for a path. Later rules win. */
async function frameAncestors(route) {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const mod = { exports: {} };
  const configRequire = createRequire(path.join(ROOT, 'next.config.js'));
  vm.runInNewContext(read('next.config.js'), {
    module: mod, __dirname: ROOT, process, console,
    require: (name) => (name === '@ducanh2912/next-pwa' ? { default: () => (config) => config } : configRequire(name)),
  });
  let policy = '';
  for (const rule of await mod.exports.headers()) {
    if (rule.has || rule.missing || !pathToRegexp(rule.source).test(route)) continue;
    const csp = rule.headers.find((h) => h.key.toLowerCase() === 'content-security-policy');
    if (csp) policy = csp.value;
  }
  return policy.match(/frame-ancestors ([^;]+)/)?.[1].trim();
}

test('the calculator page can be framed anywhere; the Hub page and the rest of the site cannot', async () => {
  assert.equal(await frameAncestors('/tools/poker-odds-calculator'), "'self' https: http:");
  for (const route of ['/hub/poker-tools', '/hub/diamond-store', '/auth/login', '/hub']) {
    assert.equal(await frameAncestors(route), "'self'", route);
  }
});

test('the calculator hands out code for the framable route, on the game on screen, with a credit link', () => {
  const src = read('pages/hub/poker-tools.js');
  assert.doesNotMatch(src, /src="https:\/\/smarter\.poker\/hub\//, 'never hand out an iframe of a /hub/ route');
  assert.match(src, /iframe src="https:\/\/smarter\.poker\/tools\/poker-odds-calculator\?embed=true&game=\$\{game\}"/);
  assert.match(src, /href=\{creditUrl\}/, 'the framed page itself credits smarter.poker');
  assert.match(src, /useState\(\(\) => \(Object\.hasOwn\(GAME_CONFIGS, String\(router\.query\?\.game\)\)/, 'the server render opens on the asked game');
});

test('a framed calculator is only the calculator', () => {
  assert.match(read('pages/tools/poker-odds-calculator.js'), /if \(isEmbedQuery\(query\?\.embed\)\) return <PokerToolsPage \/>;/);
});

test('oEmbed turns a pasted PLO5 or PLO6 link into that game, and a plain link into the default', () => {
  for (const game of ['plo5', 'plo6']) {
    const { status, body } = buildOembedPayload({ url: `https://smarter.poker/tools/poker-odds-calculator?game=${game}`, partner: 'example.com' });
    assert.equal(status, 200);
    assert.ok(body.html.includes(`embed=true&amp;game=${game}&amp;utm_source`), body.html);
    assert.ok(body.html.includes(`calculator?game=${game}&amp;utm_source`), 'credit link keeps one "?"');
    assert.ok(body.title.startsWith(game.toUpperCase()));
  }
  const plain = buildOembedPayload({ url: 'https://smarter.poker/tools/poker-odds-calculator' });
  assert.ok(!plain.body.html.includes('game='));
});

test('the embeds page and the one-line SDK both list PLO5 and PLO6', () => {
  const page = read('pages/tools/embeds.js');
  const nodes = ['plo5', 'plo6'].map((game) => {
    assert.ok(page.includes(`embedUrl: 'https://smarter.poker/tools/poker-odds-calculator?embed=true&game=${game}'`));
    const children = [];
    const attrs = { 'data-smarter-poker-widget': `${game}-odds-calculator` };
    return { children, getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, appendChild: (c) => children.push(c) };
  });
  const element = () => ({ style: {}, children: [], setAttribute() {}, appendChild(c) { this.children.push(c); } });
  vm.runInNewContext(read('public/embed-sdk.js'), {
    window: { location: { hostname: 'example.com' } }, navigator: { sendBeacon() {} }, console,
    document: {
      readyState: 'complete', createElement: element, createTextNode: (t) => t,
      querySelectorAll: (q) => (q.includes('widget') ? nodes : []),
    },
  });
  nodes.forEach((node, i) => {
    const game = ['plo5', 'plo6'][i];
    const [iframe, footer] = node.children;
    assert.equal(new URL(iframe.src).searchParams.get('game'), game);
    assert.equal(new URL(footer.children[1].href).searchParams.get('game'), game);
    assert.equal(new URL(footer.children[1].href).searchParams.get('utm_source'), 'example.com');
  });
});
