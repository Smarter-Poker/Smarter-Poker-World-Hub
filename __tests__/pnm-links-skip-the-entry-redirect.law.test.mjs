// Poker Near Me's bare entry, /hub/poker-near-me, is a redirect-only route
// (pages/hub/poker-near-me/index.js answers 307 to the lobby). The live SEO
// contract refuses internal links that hop through a redirect, and it caught
// /learn pages linking to the entry through the shared link mesh. Earlier
// hardening pinned one page (the state detail page); this law covers every
// link source in the app, so a new card, CTA, notification or mesh entry that
// points at the entry fails here, before deploy, instead of on the live site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ENTRY = '/hub/poker-near-me';
const DESTINATION = '/hub/poker-near-me/lobby';
const ENTRY_PAGE = 'pages/hub/poker-near-me/index.js';

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(m?js|jsx|tsx?)$/.test(name)) out.push(p);
  }
  return out;
}

// A literal that is the bare entry (optionally with a query or fragment) used
// as a link value: href/ctaUrl/url/path/to fields, fallbacks after ||, and
// list members. Prefix checks such as startsWith('/hub/poker-near-me') and
// equality comparisons are not links and do not match.
const QUOTE = `['"\`]`;
const LITERAL = `${QUOTE}${ENTRY.replace(/\//g, '\\/')}(?:[?#][^'"\`]*)?${QUOTE}`;
const LINK_USES = [
  new RegExp(`\\b(?:href|Href|ctaUrl|url|Url|path|Path|to)\\s*[:=]\\s*\\{?\\s*(?:[\\w.]+\\s*\\|\\|\\s*)?${LITERAL}`),
  new RegExp(`\\|\\|\\s*${LITERAL}`),
  new RegExp(`href=${LITERAL}`),
  new RegExp(`\\?[^:]*:\\s*${LITERAL}\\s*[;,)]`),
];

test('the Poker Near Me entry is still a redirect to the lobby (this law is anchored to that)', () => {
  const src = readFileSync(ENTRY_PAGE, 'utf8');
  assert.match(src, /redirect:\s*\{/);
  assert.ok(src.includes(`'${DESTINATION}'`), 'the entry redirects to the lobby');
});

test('no link source in the app points at the redirect-only Poker Near Me entry', () => {
  const offenders = [];
  for (const file of [...walk('pages'), ...walk('src')]) {
    if (file === ENTRY_PAGE) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (LINK_USES.some((re) => re.test(line))) offenders.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], `link to ${DESTINATION} instead:\n${offenders.join('\n')}`);
});

test('the shared link mesh never hands out the redirecting entry', async () => {
  const mesh = await import('../src/lib/seo/internalLinkMesh.mjs');
  assert.ok(!mesh.VERIFIED_MESH_STATIC_ROUTES.includes(ENTRY));
  const meshSrc = readFileSync('src/lib/seo/internalLinkMesh.mjs', 'utf8');
  const clusterTypes = [...meshSrc.slice(meshSrc.indexOf('const LEARN_CLUSTER_PRESETS')).matchAll(/^  ([a-z0-9-]+): Object\.freeze\(\{/gm)].map((m) => m[1]);
  assert.ok(clusterTypes.length > 0, 'learn cluster presets found');
  const hrefs = [];
  for (const type of clusterTypes) {
    const bridge = mesh.resolveLearnClusterConversionBridge(type, '', '');
    hrefs.push(bridge.primaryTool.href, ...bridge.mesh.map((m) => m.href));
  }
  for (const slug of ['smarter-poker-vs-pokeratlas', 'smarter-poker-vs-bravo-poker-live', 'smarter-poker-vs-hendon-mob']) {
    hrefs.push(...mesh.resolveCompareLinkMesh(slug).map((l) => l.href));
  }
  const toEntry = hrefs.filter((h) => h === ENTRY || h.startsWith(`${ENTRY}?`) || h.startsWith(`${ENTRY}#`));
  assert.deepEqual(toEntry, [], 'no mesh href is the redirecting entry');
  assert.ok(hrefs.includes(DESTINATION), 'Poker Near Me links land on the lobby');
});
