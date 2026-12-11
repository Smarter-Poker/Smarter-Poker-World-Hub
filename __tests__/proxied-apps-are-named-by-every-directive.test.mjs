// 2026-12-10 (W3-C): THE APPS THIS ORIGIN PROXIES ARE NAMED BY EVERY DIRECTIVE.
//
// smarter.poker serves two other apps on its own paths, and this site's
// Content-Security-Policy is THEIR policy there:
//
//   /commander/*      rewritten to Club Commander, whose production build pins
//                     /_next/* (scripts, styles, fonts) and raw /images/* to
//                     https://commander.smarter.poker (its assetPrefix). Every
//                     loading directive must name that host, or the proxied
//                     page loses its scripts (now enforced), fonts or images.
//                     Measured live 2026-12-10: font-src reported the woff2.
//   /hub/club-arena/* rewritten to https://ca-static.smarter.poker. The
//                     browser never sees that host: every asset is fetched
//                     from this origin's /hub/club-arena/ path, so 'self'
//                     covers it, as long as it stays a REWRITE (never a
//                     redirect) and the policy never needs the origin host.
//                     Its two inline scripts are listed by hash.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const COMMANDER = 'https://commander.smarter.poker';

async function loadConfig() {
  const mod = { exports: {} };
  runInNewContext(fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8'), {
    module: mod,
    require: (name) => name === '@ducanh2912/next-pwa'
      ? { default: () => (config) => config }
      : createRequire(path.join(ROOT, 'next.config.js'))(name),
    __dirname: ROOT,
    process, console,
  });
  return mod.exports;
}

function directives(policy) {
  const map = new Map();
  for (const part of String(policy).split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) map.set(name.toLowerCase(), values);
  }
  return map;
}

/** Every directive the browser applies to a path: enforced and report-only. */
async function policiesFor(pathname) {
  const config = await loadConfig();
  const rules = await config.headers();
  const out = [];
  for (const rule of rules) {
    const re = new RegExp(`^${rule.source.replace(/:path\*/g, '.*').replace(/\(\.\*\)/g, '.*')}$`);
    if (!re.test(pathname)) continue;
    for (const h of rule.headers) {
      if (/^content-security-policy(-report-only)?$/i.test(h.key)) out.push({ key: h.key, d: directives(h.value) });
    }
  }
  return out;
}

const allows = (values, host) => values.includes(host) || values.includes('https:')
  || values.includes('https://*.smarter.poker');

test('every loading directive names Club Commander on /commander pages', async () => {
  const policies = await policiesFor('/commander/login');
  assert.ok(policies.some((p) => p.key === 'Content-Security-Policy'), 'an enforced policy applies');
  const seen = new Set();
  for (const { d } of policies) {
    for (const name of ['script-src', 'style-src', 'font-src', 'img-src', 'connect-src']) {
      if (!d.has(name)) continue;
      seen.add(name);
      assert.ok(allows(d.get(name), COMMANDER), `${name} must allow ${COMMANDER} for the proxied Commander pages`);
    }
  }
  for (const name of ['script-src', 'style-src', 'font-src', 'img-src', 'connect-src']) {
    assert.ok(seen.has(name), `${name} is declared for /commander pages`);
  }
});

test('script-src names Commander by its exact host, never a wildcard over our subdomains', async () => {
  for (const { d } of await policiesFor('/commander/login')) {
    if (!d.has('script-src')) continue;
    assert.ok(d.get('script-src').includes(COMMANDER));
    assert.ok(!d.get('script-src').includes('https://*.smarter.poker'));
    assert.ok(!d.get('script-src').includes('https:'));
  }
});

test('Club Arena stays a same-origin rewrite, so self covers its assets', async () => {
  const config = await loadConfig();
  const rewrites = await config.rewrites();
  const all = Array.isArray(rewrites) ? rewrites
    : [...(rewrites.beforeFiles || []), ...(rewrites.afterFiles || []), ...(rewrites.fallback || [])];
  const ca = all.find((r) => r.source === '/hub/club-arena/:path*');
  assert.ok(ca, 'the /hub/club-arena rewrite exists');
  assert.match(ca.destination, /^https:\/\/ca-static\.smarter\.poker\/:path\*$/);
  const redirects = await config.redirects();
  assert.ok(!redirects.some((r) => /ca-static\.smarter\.poker/.test(r.destination || '')),
    'a redirect would put ca-static.smarter.poker in the address bar and outside self');
  for (const { d } of await policiesFor('/hub/club-arena/lobby')) {
    for (const name of ['script-src', 'style-src', 'font-src', 'img-src', 'connect-src']) {
      if (d.has(name)) assert.ok(d.get(name).includes("'self'"), `${name} keeps 'self' for Club Arena`);
    }
    if (d.has('script-src')) {
      assert.ok(d.get('script-src').includes("'sha256-CexrmmWx3oXJRvMLGAi14b+Cj4mQEr+J9hFhs98BOVk='"));
      assert.ok(d.get('script-src').includes("'sha256-boqdFadUASOoZjk1Gyl/98XrQuorAzWmCWbriClh6pw='"));
    }
  }
});
