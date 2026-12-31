// LAW (2026-12-10): script-src names every inline script by its hash. It
// carries no 'unsafe-inline' and no 'unsafe-eval'.
//
// OWASP ZAP (2026-12-08 scan, .agent/audits/2026-12-08-zap-scan-dependency-fixes.md)
// reported the site's Content Security Policy as allowing inline script and
// eval: script-src was 'self' 'unsafe-inline' 'unsafe-eval' plus hosts, so the
// policy could never tell our inline scripts from an injected one. Now:
//
//   1. script-src has neither keyword. It lists the sha256 of every executable
//      inline script, taken from src/lib/security/inlineScripts.js, plus
//      Club Arena's one (its prerendered landing swap; Club Arena is served on
//      this origin through the rewrite), and 'wasm-unsafe-eval' for the
//      WebAssembly scanners. script-src-attr is 'none'.
//   2. pages/_document.js renders no executable inline script except those
//      module constants, so text and hash cannot drift; the magazine
//      stylesheet loader is a constant that reads its URLs from an attribute.
//   3. No other page or component server-renders an executable inline
//      script (JSON-LD and speculation rules aside).
//   4. The production build stays on webpack: Turbopack's Pages Router
//      document emits a per-page inline chunk bootstrap no header can hash.
//
// Since 2026-12-10 (W3-C) script-src and script-src-attr are ENFORCED: they
// sit in the Content-Security-Policy header, not the report-only one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const inline = require('../src/lib/security/inlineScripts.js');

async function loadConfig() {
  // The real header factory, without the PWA build plugin (it needs webpack).
  const mod = { exports: {} };
  runInNewContext(read('next.config.js'), {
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

test('1. every policy that carries script-src lists hashes, not unsafe-inline or unsafe-eval', async () => {
  const config = await loadConfig();
  const rules = await config.headers();
  const policies = rules.flatMap((r) => r.headers)
    // ENFORCED header only: script-src is enforced, not merely reported.
    .filter((h) => /^content-security-policy$/i.test(h.key))
    .map((h) => h.value)
    .filter((v) => /(^|;\s*)script-src\s/.test(v));
  assert.ok(policies.length >= 3, 'the site-wide, /tools and /embed policies carry script-src');
  const hashes = inline.inlineScriptHashes();
  assert.equal(hashes.length, 7, 'speculation rules, route restore, stale-chunk buster, magazine loader, theme bootstrap, organizer proof, session hint');
  for (const policy of policies) {
    const d = directives(policy);
    const scriptSrc = d.get('script-src');
    assert.ok(scriptSrc.includes("'self'"));
    assert.ok(!scriptSrc.includes("'unsafe-inline'"), 'script-src must not allow every inline script');
    assert.ok(!scriptSrc.includes("'unsafe-eval'"), 'script-src must not allow eval');
    assert.ok(scriptSrc.includes("'wasm-unsafe-eval'"));
    for (const h of hashes) assert.ok(scriptSrc.includes(h), `script-src lists ${h}`);
    assert.ok(
      scriptSrc.includes("'sha256-CexrmmWx3oXJRvMLGAi14b+Cj4mQEr+J9hFhs98BOVk='"),
      "Club Arena's prerendered landing script (pinned by the same hash in that repo)",
    );
    assert.ok(
      scriptSrc.includes("'sha256-boqdFadUASOoZjk1Gyl/98XrQuorAzWmCWbriClh6pw='"),
      "Club Arena's offline page script (pinned by the same hash in that repo)",
    );
    assert.deepEqual(d.get('script-src-attr'), ["'none'"]);
  }
});

test('2. _document renders only the shared inline scripts', () => {
  const doc = read('pages/_document.js');
  const htmls = [...doc.matchAll(/__html:\s*([^,}\n]+)/g)].map((m) => m[1].trim());
  for (const expr of htmls) {
    assert.ok(
      ['SPECULATION_RULES_SCRIPT', 'LAST_ROUTE_RESTORE_SCRIPT', 'STALE_CHUNK_BUSTER_SCRIPT',
        'MAGAZINE_FULL_CSS_LOADER_SCRIPT', 'THEME_BOOTSTRAP_SCRIPT', 'ORGANIZER_PROOF_SCRIPT', 'SESSION_HINT_SCRIPT', 'plan.css'].includes(expr) || expr === '`',
      `_document renders inline content it does not share with the policy: ${expr}`,
    );
  }
  // The one template literal left is the CSS failsafe, a <style>, not a script.
  assert.equal(htmls.filter((e) => e === '`').length, 1);
  assert.match(doc, /<style dangerouslySetInnerHTML=\{\{\s*__html: `/);
  for (const name of ['SPECULATION_RULES_SCRIPT', 'LAST_ROUTE_RESTORE_SCRIPT', 'STALE_CHUNK_BUSTER_SCRIPT', 'MAGAZINE_FULL_CSS_LOADER_SCRIPT', 'THEME_BOOTSTRAP_SCRIPT', 'ORGANIZER_PROOF_SCRIPT', 'SESSION_HINT_SCRIPT']) {
    assert.ok(doc.includes(`__html: ${name}`), `_document renders ${name}`);
    assert.equal(typeof inline[name], 'string');
    assert.doesNotThrow(() => name === 'SPECULATION_RULES_SCRIPT' ? JSON.parse(inline[name]) : new Function(inline[name]));
  }
  // The magazine loader's text no longer depends on the build's stylesheet list.
  assert.match(doc, /data-full-css=\{JSON\.stringify\(hrefs\)\}/);
  assert.match(inline.MAGAZINE_FULL_CSS_LOADER_SCRIPT, /JSON\.parse\(s\.getAttribute\('data-full-css'\)\|\|'\[\]'\)/);
});

test('3. no other page or component server-renders an executable inline script', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(path.join(ROOT, dir))) {
      const rel = path.join(dir, name);
      if (name === 'node_modules' || name.startsWith('.') || rel.startsWith(path.join('pages', 'api'))) continue;
      if (fs.statSync(path.join(ROOT, rel)).isDirectory()) { walk(rel); continue; }
      if (!/\.(jsx?|tsx?|mjs)$/.test(name) || /\.test\./.test(name) || rel === path.join('pages', '_document.js')) continue;
      const src = read(rel);
      if (!src.includes('<script') || !src.includes('dangerouslySetInnerHTML')) continue;
      const code = src.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
      for (const m of code.matchAll(/<script\b[\s\S]*?\/>/g)) {
        const tag = m[0];
        if (!tag.includes('dangerouslySetInnerHTML')) continue;
        if (/\bsrc=/.test(tag) || /type="application\/(ld\+)?json"|type="speculationrules"/.test(tag)) continue;
        offenders.push(`${rel}: ${tag.slice(0, 80)}`);
      }
    }
  };
  walk('pages');
  walk('src');
  assert.deepEqual(offenders, []);
});

test('4. the production build stays on webpack', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.scripts.build, /next build --webpack/);
});

test('5. the report-only policy judges scripts by the same script-src as the enforced one', async () => {
  // A fetch directive a policy omits falls back to that policy's default-src.
  // The report-only header carries default-src 'self'; when script-src moved
  // to the enforced header (2026-12-10) and left this one, every hashed
  // inline script and every listed host was judged by 'self' and REPORTED on
  // every page load. Four csp-report POSTs per /admin load failed
  // e2e/025-horses-console-phase9.spec.ts ("no automatic production
  // mutations", global-footer-e2e) on 2026-12-11. Nothing was refused; the
  // reports were noise that would also have buried a real refusal.
  const config = await loadConfig();
  const rules = await config.headers();
  const FETCH = ['child-src', 'connect-src', 'font-src', 'frame-src', 'img-src', 'manifest-src',
    'media-src', 'object-src', 'script-src', 'style-src', 'worker-src'];
  let pairs = 0;
  for (const rule of rules) {
    const enforced = rule.headers.find((h) => /^content-security-policy$/i.test(h.key));
    const reportOnly = rule.headers.find((h) => /^content-security-policy-report-only$/i.test(h.key));
    if (!enforced || !reportOnly) continue;
    pairs += 1;
    const e = directives(enforced.value);
    const r = directives(reportOnly.value);
    if (!r.has('default-src')) continue;
    for (const name of FETCH) {
      if (!e.has(name)) continue;
      assert.ok(r.has(name),
        `${rule.source}: ${name} is enforced but absent from the report-only policy, which then `
        + `judges it by default-src ${r.get('default-src').join(' ')} and reports every load`);
    }
    assert.deepEqual(r.get('script-src'), e.get('script-src'),
      `${rule.source}: the two policies disagree on script-src, so one of them reports what the other allows`);
  }
  assert.ok(pairs >= 3, 'the site-wide, /tools and /embed rules each carry both policies');
});
