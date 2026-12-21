/**
 * LAW: every /tools image header shows its own page's subject, from files
 * that exist, and a picture cannot be swapped in without being checked.
 *
 * Until 2026-12-18, 39 of the 58 header-art entries were `fit: 'stand-in'`:
 * the page borrowed the nearest seal and scene from another page, because the
 * rollout that put every /tools page on the shell had no art to give them.
 * The map allowed it (fit could be 'specific' or 'stand-in'), so a new page
 * could ship on borrowed art forever and nothing would say so. Each of the 39
 * now has its own `tool-<slug>` pair (docs/changelog/2026-12-18-tool-header-art.md).
 *
 * What this pins, and the failure each line answers:
 *   - no entry is a stand-in, and no pair serves two pages (the borrowing);
 *   - every seal and scene is on disk, a WebP, opaque, the standard size and
 *     inside the weight of the existing art (a 404 header, a see-through
 *     frame, an oversized upload);
 *   - every `tool-*` picture's bytes match docs/design/tool-header-art.manifest.json,
 *     which scripts/design/tool-header-scenes.py writes together with a
 *     measurement of banned colours (green, yellow, baby blue), so replacing
 *     a file by hand fails here until it has gone back through the export;
 *   - every `tool-*` seal is one declared emblem and no two pages share one;
 *   - every slug a page hands to ToolPageShell has an entry, because the shell
 *     draws no header at all for a slug it does not know.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_HEADER_ART, TOOL_HEADER_ART_EXTRA, TOOL_HEADER_ART_DIR, toolHeaderArtFor } from '../src/content/tools/toolHeaderArt.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const artDir = path.join(root, 'public', TOOL_HEADER_ART_DIR);
const ALL = { ...TOOL_HEADER_ART, ...TOOL_HEADER_ART_EXTRA };
const OWN = Object.entries(ALL).filter(([, entry]) => entry.art.startsWith('tool-'));
const manifest = JSON.parse(read('docs/design/tool-header-art.manifest.json'));

// Limits. Sizes are the Training header standard; weights sit just above the
// heaviest existing pair (scene 110 KB, emblem seal 11 KB on 2026-12-18).
const SEAL_SIDE = 352;
const SCENE_SIZE = [1080, 500];
const SEAL_MAX_BYTES = 16_000;
const SCENE_MAX_BYTES = 130_000;
// Share of a picture's pixels allowed to read as a banned colour, as measured
// by the export (`palette` in tool-header-scenes.py). On 2026-12-18 clean
// black, chrome and cobalt art read 0 green or yellow, and older scenes with
// gold chip stacks read 0.0036 to 0.0064. Chrome glints under blue light read
// up to 0.01 baby blue; a baby blue surface is many times that.
const BANNED_COLOUR_MAX_SHARE = { green_yellow: 0.0015, baby_blue: 0.03 };

/** Width, height and alpha flag of a WebP, from its header. */
function webpInfo(bytes, name) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${name} is not a WebP`);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${name} is not a WebP`);
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8 ') {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff, alpha: false };
  }
  if (kind === 'VP8X') {
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1, alpha: (bytes[20] & 0x10) !== 0 };
  }
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, alpha: ((bits >> 28) & 1) === 1 };
  }
  assert.fail(`${name}: unknown WebP kind ${kind}`);
}

test('no header is a stand-in and no pair serves two pages', () => {
  assert.ok(Object.keys(ALL).length >= 58, 'header-art map lost entries');
  const standIns = Object.entries(ALL).filter(([, entry]) => entry.fit !== 'specific').map(([slug]) => slug);
  assert.deepEqual(standIns, [], 'give the page its own seal and scene (docs/design/tool-header-art.md); a borrowed pair is not allowed');
  const owner = new Map();
  for (const [slug, entry] of Object.entries(ALL)) {
    assert.ok(!owner.has(entry.art), `${entry.art} is the header of both ${owner.get(entry.art)} and ${slug}`);
    owner.set(entry.art, slug);
  }
  assert.ok(OWN.length >= 39, `expected the 39 own pairs, found ${OWN.length}`);
});

test('an own pair is named for its page', () => {
  for (const [slug, entry] of OWN) assert.equal(entry.art, `tool-${slug}`, `${slug}: its own pair is tool-${slug}`);
});

test('every seal and scene exists, is an opaque WebP, and own pairs are the standard size and weight', () => {
  for (const [slug, entry] of Object.entries(ALL)) {
    for (const part of ['seal', 'scene']) {
      const name = `${entry.art}-${part}.webp`;
      const file = path.join(artDir, name);
      assert.ok(existsSync(file), `${slug}: ${name} is missing, so the header would request a 404`);
      const bytes = readFileSync(file);
      const info = webpInfo(bytes, name);
      assert.equal(info.alpha, false, `${name} has transparency; header art is solid`);
      if (!entry.art.startsWith('tool-')) continue;
      if (part === 'seal') {
        assert.deepEqual([info.width, info.height], [SEAL_SIDE, SEAL_SIDE], `${name} size`);
        assert.ok(bytes.length <= SEAL_MAX_BYTES, `${name} is ${bytes.length} bytes, over ${SEAL_MAX_BYTES}`);
      } else {
        assert.deepEqual([info.width, info.height], SCENE_SIZE, `${name} size`);
        assert.ok(bytes.length <= SCENE_MAX_BYTES, `${name} is ${bytes.length} bytes, over ${SCENE_MAX_BYTES}`);
      }
    }
  }
});

test('every own picture is the one the export checked', () => {
  for (const [slug, entry] of OWN) {
    for (const part of ['seal', 'scene']) {
      const name = `${entry.art}-${part}.webp`;
      const record = manifest[`${part}s`]?.[slug];
      assert.ok(record, `${name} is not in docs/design/tool-header-art.manifest.json; run the export in scripts/design/tool-header-scenes.py`);
      assert.equal(record.file, name);
      const sha = createHash('sha256').update(readFileSync(path.join(artDir, name))).digest('hex');
      assert.equal(sha, record.sha256, `${name} changed without going through the export, so its colours were not measured`);
      for (const [colour, limit] of Object.entries(BANNED_COLOUR_MAX_SHARE)) {
        const share = record.palette?.[colour];
        assert.equal(typeof share, 'number', `${name}: no ${colour} measurement`);
        assert.ok(share <= limit, `${name}: ${(share * 100).toFixed(2)}% of the picture reads as ${colour.replace('_', ' or ')}, which the site does not use`);
      }
    }
    assert.ok(Number.isInteger(manifest.scenes[slug].seed), `${slug}: the scene records the seed it was painted from`);
    assert.match(manifest.scenes[slug].prompt_sha256, /^[0-9a-f]{64}$/);
  }
  // Nothing listed that no page uses, and no stray tool-* file on disk.
  const slugs = new Set(OWN.map(([slug]) => slug));
  for (const part of ['seals', 'scenes']) {
    for (const slug of Object.keys(manifest[part])) assert.ok(slugs.has(slug), `manifest ${part}.${slug} belongs to no page`);
  }
  const expected = new Set(OWN.flatMap(([, entry]) => [`${entry.art}-seal.webp`, `${entry.art}-scene.webp`]));
  const stray = readdirSync(artDir).filter((name) => name.startsWith('tool-') && !expected.has(name));
  assert.deepEqual(stray, [], 'a tool-* picture on disk that no header-art entry uses');
});

test('every own seal is one declared emblem and every own scene has a written subject', () => {
  const renderer = read('scripts/design/render-training-seals.mjs');
  const declared = [...renderer.matchAll(/^\s*'([a-z0-9-]+)': '([a-z0-9-]+)',$/gm)];
  const icons = declared.map((m) => m[2]);
  const dupes = icons.filter((icon, i) => icons.indexOf(icon) !== i);
  assert.deepEqual(dupes, [], `seal emblems are reused: ${dupes.join(', ')}`);
  const bySlug = Object.fromEntries(declared.map((m) => [m[1], m[2]]));
  const scenes = read('scripts/design/tool-header-scenes.py');
  for (const [slug, entry] of OWN) {
    const icon = bySlug[entry.art];
    assert.ok(icon, `${entry.art} has no emblem in scripts/design/render-training-seals.mjs`);
    const file = path.join(root, 'node_modules/lucide-react/dist/esm/icons', `${icon}.js`);
    if (existsSync(file)) assert.match(readFileSync(file, 'utf8'), /const __iconNode = \[/, `${slug}: ${icon} is an alias, name the real icon`);
    assert.ok(scenes.includes(`    '${slug}': "photograph `) || scenes.includes(`    '${slug}': "macro photograph `), `${slug} has no scene subject in scripts/design/tool-header-scenes.py`);
    assert.match(scenes, new RegExp(`^    '${slug}': \\d+,$`, 'm'), `${slug} has no chosen seed in PICKS`);
  }
});

test('the brief for the next page lists the rules the pictures follow', () => {
  const brief = read('docs/design/tool-header-art.md');
  for (const rule of ['No Green', 'No Yellow', 'No Baby Blue', 'No Lettering', 'Solid']) {
    assert.ok(brief.includes(rule), `docs/design/tool-header-art.md lost the rule: ${rule}`);
  }
});

test('every slug a page gives the shell has a header', () => {
  function walk(rel, out = []) {
    for (const name of readdirSync(path.join(root, rel))) {
      const child = `${rel}/${name}`;
      if (statSync(path.join(root, child)).isDirectory()) walk(child, out);
      else if (/\.jsx?$/.test(name)) out.push(child);
    }
    return out;
  }
  const files = [...walk('pages/tools'), 'src/components/seo/PreflopRangeMatrixHub.jsx'];
  let shells = 0;
  for (const rel of files) {
    const src = read(rel);
    for (const tag of src.matchAll(/<ToolPageShell\b[\s\S]*?>/g)) {
      shells += 1;
      const slug = tag[0].match(/\bslug=(?:"([^"]+)"|\{([^}]+)\})/);
      assert.ok(slug, `${rel}: ToolPageShell without a slug draws no image header`);
      // A literal slug, or an expression choosing between literal slugs.
      const names = slug[1] ? [slug[1]] : [...slug[2].matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
      assert.ok(names.length > 0, `${rel}: slug={${slug[2]}} names no literal slug this law can check`);
      for (const name of names) assert.ok(toolHeaderArtFor(name), `${rel}: no header art for "${name}", so the page would render without its image header`);
    }
  }
  assert.ok(shells >= 50, `found only ${shells} ToolPageShell uses`);
  const shell = read('src/components/tools/ToolPageShell.jsx');
  assert.match(shell, /const art = toolHeaderArtFor\(slug\);/);
  assert.match(shell, /art=\{art\.art\}/, 'the shell passes the entry art straight through, with no fallback pair');
});
