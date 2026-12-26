/**
 * A VIDEO LINK REACHES A LIVE VIDEO (live SEO contract, 2026-12-26).
 *
 * Two halves, and each needs the other:
 *   1. every server read that turns catalog rows into watch links asks the
 *      same "is this video in the library" rule the watch page asks before it
 *      redirects, so a freshly rendered page never links to a missing video;
 *   2. because of (1), the live check may settle a video that left the library
 *      mid-run by reading the page again, and may excuse nothing else.
 * Why: docs/changelog/2026-12-26-a-video-link-reaches-a-live-video.md
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { judgeLinks } from '../scripts/ci/check-live-seo-contract.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const WATCH_PAGE = 'pages/hub/video-library/watch/[videoId]/[[...slug]].js';

function sourceFiles(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name) ? [file] : [];
  });
}

// API reads that must also answer with a player's own saved videos, so they do
// not apply the whole curation rule to every row. No crawler reads them.
const PERSONAL_READS = new Map([
  ['pages/api/video-library/catalog.js', 'an ids lookup returns exactly what the player saved; browsing applies the curation rules itself'],
  ['pages/api/video-library/study-list.js', 'returns ids from the player\'s own study lists'],
]);

test('the watch page decides with both halves of the rule, and its lists ask the same two', () => {
  const page = read(WATCH_PAGE);
  assert.match(page, /if \(!video \|\| !isVideoLibraryVideoAllowed\(video\) \|\| !isCuratedFeedVideo\(video\)\) \{/);
  assert.match(page, /\.filter\(item => isVideoLibraryVideoAllowed\(item\) && isCuratedFeedVideo\(item\)\)\s*\.slice\(0, limit\)\s*\.map\(pickCard\)/);
  assert.match(page, /channelVideos: usable\(channelResult, CHANNEL_LIMIT\)/);
  assert.match(page, /relatedVideos: usable\(relatedResult, RELATED_LIMIT\)/);
});

test('every file that reads the public catalog asks both halves of the rule', () => {
  const readers = ['src', 'pages'].flatMap(sourceFiles)
    .filter((file) => /from\(\s*['"]video_library_public_catalog['"]\s*\)/.test(read(file)));
  assert.ok(readers.includes(WATCH_PAGE) && readers.length >= 8, `the readers were found: ${readers.join(', ')}`);
  for (const file of readers) {
    if (PERSONAL_READS.has(file)) continue;
    // Imports do not count: the name must be used after them.
    const code = read(file).replace(/^import[\s\S]*?;$/gm, '');
    for (const rule of ['isVideoLibraryVideoAllowed', 'isCuratedFeedVideo']) {
      assert.match(code, new RegExp(`${rule}\\(|filter\\(${rule}\\)`),
        `${file} reads the catalog without ${rule}; the watch page would redirect videos it lists`);
    }
  }
});

const BASE = 'https://smarter.poker';
const watch = (id) => `${BASE}/hub/video-library/watch/${id}/a-title`;
const SOURCE = watch('SourceVid01');
const GONE = watch('GoneVideo01');
const STAYS = watch('StaysVideo1');
const page = (...links) => ({ status: 200, text: links.map((href) => `<a href="${href}">x</a>`).join('') });
const redirect = (location, status = 308) => ({ status, location, text: '' });

async function judge(site, targets = [[GONE, SOURCE]]) {
  const read = async (url) => {
    const answer = site[url];
    assert.ok(answer, `unexpected read of ${url}`);
    return { ...answer, headers: new Headers(answer.location ? { location: answer.location } : {}) };
  };
  return judgeLinks(new Map(targets), { base: BASE, disallow: new Set(), read });
}

test('a video that left during the run is not a broken link once its page has dropped it', async () => {
  const result = await judge({ [GONE]: redirect('/hub/video-library'), [SOURCE]: page(SOURCE, STAYS) });
  assert.deepEqual(result.broken, []);
  assert.equal(result.left.length, 1);
  assert.match(result.left[0], /GoneVideo01/);
});

test('a page that still links to a video outside the library is broken', async () => {
  const same = await judge({ [GONE]: redirect('/hub/video-library'), [SOURCE]: page(SOURCE, STAYS, GONE) });
  assert.equal(same.broken.length, 1);
  assert.match(same.broken[0], /GoneVideo01.*redirects \(308\) to \/hub\/video-library/);
  const renamed = await judge({
    [GONE]: redirect('/hub/video-library'),
    [SOURCE]: page(STAYS, GONE.replace('a-title', 'a-new-title')),
  });
  assert.equal(renamed.broken.length, 1, 'the same video under another title is the same link');
});

test('nothing short of proof excuses a link', async () => {
  const gone = redirect('/hub/video-library');
  const cases = {
    'the page did not load again': { [GONE]: gone, [SOURCE]: { status: 503, text: '' } },
    'the page came back with no videos listed': { [GONE]: gone, [SOURCE]: page(SOURCE, `${BASE}/hub`) },
    'the watch address is a 404': { [GONE]: { status: 404, text: '' }, [SOURCE]: page(STAYS) },
    'the watch address is a server error': { [GONE]: { status: 503, text: '' }, [SOURCE]: page(STAYS) },
    'it redirects somewhere else': { [GONE]: redirect('/hub'), [SOURCE]: page(STAYS) },
    'it redirects to another site': { [GONE]: redirect('https://example.com/hub/video-library'), [SOURCE]: page(STAYS) },
  };
  for (const [name, site] of Object.entries(cases)) {
    const result = await judge(site);
    assert.equal(result.broken.length, 1, name);
    assert.equal(result.left.length, 0, name);
  }
  // Any other kind of link gets no second look: the St. Petersburg fault.
  const city = `${BASE}/hub/poker-near-me/in/fl/st.-petersburg`;
  const result = await judge({ [city]: redirect('/hub/poker-near-me/in/fl/st-petersburg') }, [[city, `${BASE}/hub/venues/1943`]]);
  assert.equal(result.broken.length, 1);
});

test('the live run judges its links this way and prints a video that left', () => {
  const src = read('scripts/ci/check-live-seo-contract.mjs');
  assert.match(src, /await judgeLinks\(targets, \{ base: BASE, disallow: robots\.disallow \}\)/);
  assert.match(src, /for \(const problem of links\.broken\) fail\(problem\)/);
  assert.match(src, /for \(const note of links\.left\) notes\.push\(note\)/);
});
