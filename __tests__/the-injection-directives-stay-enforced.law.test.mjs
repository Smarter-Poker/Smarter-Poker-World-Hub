/**
 * THE INJECTION DIRECTIVES STAY ENFORCED.
 *
 * next.config.js has carried `Content-Security-Policy-Report-Only` since Phase
 * 6.1.14 with a comment saying it graduates to enforcing "once violations have
 * been monitored and confirmed zero". Nothing ever monitored it: the policy has
 * no reporting directive at all (a `report-uri` was added 2026-09-30), so a violation writes one line to one
 * browser console and is forgotten. The file says so itself, about the retired error provider
 * allowance that was missing for ten days.
 *
 * On 2026-09-11 four directives graduated - the ones that govern INJECTION
 * rather than resource loading. None of them names a resource this site
 * fetches, so none can break a page by being slightly incomplete, and each was
 * checked against the source before it moved. This file keeps those checks
 * true, because every one of them is an assumption about code somebody will
 * edit later:
 *
 *   object-src 'none'       assumes no <object> or <embed> is ever added.
 *   base-uri 'self'         assumes the only <base> tag on the platform is the
 *                           one pages/api/proxy.js injects into proxied HTML -
 *                           and that the proxy keeps setting its OWN enforced
 *                           policy, which REPLACES this header rather than
 *                           adding to it. Measured live on 2026-09-11:
 *                           /api/proxy returns the proxy's policy only. Delete
 *                           that res.setHeader and the reader breaks.
 *   form-action 'self'      assumes no form posts off-origin, and that the
 *                           proxy keeps rewriting proxied form actions back
 *                           through /api/proxy, which is same-origin.
 *   frame-ancestors 'self'  already true via X-Frame-Options: SAMEORIGIN.
 *
 * script-src and script-src-attr graduated on 2026-12-10 (W3-C): they are
 * the directives that stop injected script, script-src carries only hashes
 * and listed hosts (no 'unsafe-inline', no 'unsafe-eval'), and
 * __tests__/no-inline-event-handler-attributes.law.test.mjs plus
 * __tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs keep the
 * source true to them. They are asserted ENFORCED below.
 *
 * On 2026-12-12 (Wave 3), after overnight live production `csp_violation_shapes`
 * telemetry and completion of all signed-in `img-src` guards
 * (`lh3.googleusercontent.com`, `ArticleCard` `newsImageUrl`, self-hosted
 * Leaflet), `connect-src`, `img-src`, `frame-src`, `media-src`, and `font-src`
 * graduated into the ENFORCED `Content-Security-Policy` alongside the injection
 * and script directives. `style-src` remains Report-Only while `'unsafe-inline'`
 * is still needed. `form-action` stays locked to `'self'` plus Meta Pixel's
 * path-scoped `/tr` beacon endpoint (`https://www.facebook.com/tr` and `/tr/`).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CONFIG = readFileSync('next.config.js', 'utf8');
const PROXY = readFileSync('pages/api/proxy.js', 'utf8');
const READER_HTML = readFileSync('src/lib/news/readerHtml.mjs', 'utf8');

/** The `enforcedCsp` array literal, as written. */
const ENFORCED = (() => {
  const start = CONFIG.indexOf('const enforcedCsp = [');
  assert.notEqual(start, -1, 'next.config.js no longer defines enforcedCsp');
  const end = CONFIG.indexOf('].join(', start);
  return CONFIG.slice(start, end);
})();

const ROOTS = ['src', 'pages', 'public', 'app'];

/**
 * grep -rlE over SOURCE files only, returning [] rather than throwing when
 * nothing matches.
 *
 * -I (skip binaries) is not decoration. The first run of this file reported
 * four .mp3 files under public/audio as forms posting off-origin: compressed
 * audio contains every byte sequence eventually, `action="http` included. A
 * guard that cries wolf about an MP3 gets deleted.
 *
 * The --include list is what keeps this under a second instead of nineteen.
 */
const SOURCE = [
  '--include=*.js',
  '--include=*.jsx',
  '--include=*.ts',
  '--include=*.tsx',
  '--include=*.html',
];

function filesMatching(pattern, roots = ROOTS) {
  try {
    return execFileSync(
      'grep',
      [
        '-rlIE',
        ...SOURCE,
        '--exclude-dir=node_modules',
        '--exclude-dir=.next',
        '--',
        pattern,
        ...roots,
      ],
      { encoding: 'utf8' },
    )
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

test('the four injection directives are in the ENFORCED policy', () => {
  for (const directive of [
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ]) {
    assert.ok(
      ENFORCED.includes(directive),
      `${directive} left the enforced policy. It is enforced on purpose - see the ` +
        'comment above enforcedCsp in next.config.js for what was checked.',
    );
  }
  assert.match(ENFORCED, /^\s*formActionDirective,$/m, 'formActionDirective left the enforced policy');
  assert.match(
    CONFIG,
    /const formActionDirective =\s*\n?\s*"form-action 'self' https:\/\/www\.facebook\.com\/tr https:\/\/www\.facebook\.com\/tr\/";/,
    'form-action must stay locked to self plus Meta Pixel path-scoped /tr beacon endpoint only',
  );
});

test('script-src and script-src-attr are ENFORCED (2026-12-10)', () => {
  assert.match(ENFORCED, /^\s*scriptSrcDirective,$/m,
    'scriptSrcDirective left the enforced policy: injected script would run again');
  assert.ok(ENFORCED.includes(`"script-src-attr 'none'"`),
    "script-src-attr 'none' left the enforced policy: injected onerror= would run again");
  // The report-only policy keeps the SAME script-src (2026-12-11). It carries
  // default-src 'self', so without its own script-src it judged every hashed
  // inline script and listed host by 'self' and reported each one on every
  // load: four csp-report POSTs per /horses visit, which failed
  // e2e/025-horses-console-phase9.spec.ts. The header-level check is in
  // __tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs.
  const reportOnly = CONFIG.slice(CONFIG.indexOf('const csp = ['), CONFIG.indexOf('const enforcedCsp = ['));
  assert.match(reportOnly, /^\s*scriptSrcDirective,$/m,
    'the report-only policy lost script-src: it falls back to default-src and reports every script');
  // A worker falls back to script-src when worker-src is absent; the enforced
  // script-src has no blob:, so the enforced policy names workers itself.
  assert.match(ENFORCED, /^\s*workerSrcDirective,$/m);
  assert.match(CONFIG, /const workerSrcDirective = "worker-src 'self' blob:";/);
});

test('the enforced header is served everywhere, not only on Vercel', () => {
  // It used to sit inside `...(process.env.VERCEL ? [...] : [])`, which left
  // localhost and any non-Vercel deployment with no enforced policy at all.
  // Only upgrade-insecure-requests is still conditional, and it is conditional
  // INSIDE the list, for the WebKit-on-HTTP reason the file gives.
  const block = CONFIG.slice(CONFIG.indexOf("key: 'Content-Security-Policy-Report-Only'"));
  const enforcedKey = block.indexOf("key: 'Content-Security-Policy',");
  assert.notEqual(enforcedKey, -1, 'the enforced Content-Security-Policy header is gone');
  assert.ok(
    !/\.\.\.\(process\.env\.VERCEL\s*$/m.test(block.slice(0, enforcedKey).trimEnd()),
    'the enforced header went back behind a VERCEL-only spread',
  );
  assert.ok(
    ENFORCED.includes("process.env.VERCEL ? ['upgrade-insecure-requests']"),
    'upgrade-insecure-requests must stay Vercel-only: next start serves HTTP and ' +
      'WebKit upgrades every same-origin chunk, leaving the page blank.',
  );
});

test('reconciled resource-loading directives are ENFORCED (2026-12-12, Wave 3), while style-src stays report-only', () => {
  for (const symbol of [
    'connectSrcDirective',
    'imgSrcPolicyDirective',
    'frameSrcDirective',
    'mediaSrcDirective',
    'fontSrcDirective',
  ]) {
    assert.match(
      ENFORCED,
      new RegExp(`^\\s*${symbol},$`, 'm'),
      `${symbol} left the enforced policy after Wave 3 promotion.`,
    );
  }
  // style-src still carries 'unsafe-inline' and remains Report-Only until
  // inline styles are migrated or hashed deliberately.
  assert.ok(!ENFORCED.includes('style-src') && !ENFORCED.includes('styleSrcDirective'),
    'style-src was enforced without deliberate review.');
});

test('no unrecognised directive builder is called directly inside enforcedCsp', () => {
  const unknown = [...ENFORCED.matchAll(/([A-Za-z]+(?:Src|Source)[A-Za-z]*Directive)\s*\(/g)]
    .map((m) => m[1]);
  assert.deepEqual(unknown, [],
    'an unrecognised directive builder is being called inside enforcedCsp: '
    + `${unknown.join(', ')}. Compose it into a shared constant checked by both policies.`);
});

test('the proxy still sets its own enforced policy, which is what makes base-uri safe', () => {
  assert.ok(
    /res\.setHeader\(\s*['"]Content-Security-Policy['"]/.test(PROXY),
    'pages/api/proxy.js stopped setting its own Content-Security-Policy. It injects ' +
      "a cross-origin <base> tag into proxied HTML, and base-uri 'self' in the global " +
      'enforced policy would now block it, breaking every proxied article.',
  );
  assert.ok(
    /["']base-uri https:["']/.test(PROXY),
    "the proxy's own policy no longer allows a cross-origin base-uri, so the <base> " +
      'tag it injects cannot work.',
  );
  assert.ok(
    /<base href="\$\{origin\}\/">/.test(READER_HTML) && /readerHtml\(html, \{/.test(PROXY),
    'the proxy no longer injects a <base> tag - if that is deliberate, the assertions ' +
      "above can go and base-uri 'self' becomes unconditionally safe.",
  );
});

test("nothing uses <object> or <embed>, which is what makes object-src 'none' safe", () => {
  // The leading (^|[^A-Za-z]) is load-bearing. Without it this matched
  // `@returns {Promise<object>}` in three JSDoc blocks and reported the OCR
  // library as a Flash embed.
  const hits = filesMatching('(^|[^A-Za-z])<(object|embed)[ />]');
  assert.deepEqual(
    hits,
    [],
    "these files use <object> or <embed>, which the enforced object-src 'none' now blocks",
  );
});

test('no form posts off-origin, which is what makes form-action safe', () => {
  const hits = filesMatching('<form[^>]*action=["\']https?://');
  assert.deepEqual(
    hits,
    [],
    "these files submit a form to an absolute URL, which the enforced form-action 'self' " +
      'now blocks. Either the destination is same-origin and should be written as a path, ' +
      'or form-action has to leave the enforced policy.',
  );
});

test('X-Frame-Options is still there, because frame-ancestors is only its modern spelling', () => {
  assert.ok(
    /key: 'X-Frame-Options'/.test(CONFIG),
    'X-Frame-Options was removed. frame-ancestors covers modern browsers, but legacy ' +
      'browsers and some embedded webviews only honour XFO, and this platform is opened ' +
      'inside a native app webview.',
  );
});
