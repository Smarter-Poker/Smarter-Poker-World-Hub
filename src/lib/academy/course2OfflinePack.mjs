/**
 * POKER ACADEMY COURSE 2 - OFFLINE UNIT PACK
 * ===========================================================================
 * Saves one Course 2 unit for offline study, the way a Course 1 chapter is
 * saved (offlineReaderPack.mjs), so the unit reopens cold with no network:
 *
 *   - public files, in 'sp-academy-reader-v2:course-2-<unit>:<build>': the
 *     unit page and its Next data, the reader chunks the build manifest lists
 *     (course2Unit and the Academy chunks), the header settings menu chunks,
 *     the Course 2 demonstrations (video, poster, both captions, transcript),
 *     the course-2 authored activity file and every card face the lessons draw;
 *   - the learner's own lessons, in 'sp-academy-c2-account-v1:<user id>': the
 *     graduates-only /api/training/academy/course2?unit= answer, exactly as
 *     the server sent it (no answer keys beyond what it already carries). It
 *     belongs to that account only. The worker serves it only to a request
 *     signed in as the same account, the page deletes every other account's
 *     copy, and sign-out or an account change deletes them all
 *     (src/lib/accountState.mjs).
 *
 * A receipt in localStorage records what was saved. verifyCourse2UnitPack
 * checks it the way verifyReaderFiles checks a chapter; a receipt that no
 * longer verifies (evicted file, older pack, another account) reads as not
 * saved and one tap saves the unit again.
 * ===========================================================================
 */

import { COURSE2_UNITS } from '../../content/academy/course2/course2Curriculum.mjs';
import { lessonMediaFiles } from './lessonMediaManifest.mjs';
import {
  chapterActivityFiles, chapterCardAssets, currentReaderWorker, fetchPublic, hasHeaderSettingsAssets,
  mimeFor, parallel, publicAsset, saveChapterVoice, verifyReaderFiles,
} from './offlineReaderPack.mjs';

export const COURSE2_ENDPOINT = '/api/training/academy/course2';
export const COURSE2_ACCOUNT_CACHE_PREFIX = 'sp-academy-c2-account-v1:';
export const COURSE2_RECEIPT_PREFIX = 'sp_academy_c2_unit_pack_v1:';
const readyKey = '/__academy_offline_ready__';

const unitOf = unitId => COURSE2_UNITS.find(unit => unit.id === unitId) || null;
const validUser = userId => typeof userId === 'string' && /^[\w-]{1,64}$/.test(userId);
export const course2UnitApiPath = unitId => COURSE2_ENDPOINT + '?unit=' + unitId;
export const course2UnitRoute = unitId => '/hub/training/academy/course-2/' + unitId;
export const course2AccountCacheName = userId => COURSE2_ACCOUNT_CACHE_PREFIX + userId;
export const course2PackCacheName = (unitId, buildId) => 'sp-academy-reader-v2:course-2-' + unitId + ':' + buildId;

/** The unit's five lessons, each with its pages and quick check. */
export function validCourse2UnitLessons(unitId, lessons) {
  const unit = unitOf(unitId);
  if (!unit || !lessons || typeof lessons !== 'object' || Object.keys(lessons).length !== unit.lessons.length) return false;
  return unit.lessons.every(({ id }) => lessons[id]?.id === id && lessons[id].sections?.length > 0 && Boolean(lessons[id].quickCheck));
}

/** A graduate's own unit answer from the Course 2 endpoint. */
export function validCourse2UnitAnswer(unitId, userId, body) {
  return Boolean(body?.success === true && validUser(userId) && body.userId === userId && body.locked === false &&
    body.unit?.id === unitId && validCourse2UnitLessons(unitId, body.unit.lessons));
}

/** The public files a unit needs beyond the build's reader chunks. */
export function course2UnitPackFiles(unitId, lessons) {
  return {
    route: course2UnitRoute(unitId),
    mediaFiles: lessonMediaFiles(lessons),
    activityFiles: chapterActivityFiles(lessons),
    cardAssets: chapterCardAssets(lessons),
  };
}

/** The manifest lists the Course 2 unit page chunks, and every one is a saved reader asset. */
export function hasCourse2UnitAssets(manifest) {
  const files = manifest?.course2Unit;
  if (!Array.isArray(files) || !files.some(path => typeof path === 'string' && path.endsWith('.js')) || !Array.isArray(manifest.assets)) return false;
  const assets = new Set(manifest.assets);
  return files.every(path => typeof path === 'string' && path.startsWith('/_next/static/') && assets.has(path));
}

async function cachedPaths(cache) {
  return new Set((await cache.keys()).map(request => new URL(request.url).pathname + new URL(request.url).search));
}

/** Delete every other account's saved Course 2 lessons (all of them when nobody is signed in). */
export async function clearOtherCourse2Accounts(userId = null) {
  const keep = validUser(userId) ? course2AccountCacheName(userId) : null;
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(COURSE2_RECEIPT_PREFIX)) continue;
      let owner = null;
      try { owner = JSON.parse(window.localStorage.getItem(key))?.userId; } catch {}
      if (!keep || owner !== userId) window.localStorage.removeItem(key);
    }
  } catch {}
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) {
    if (name.startsWith(COURSE2_ACCOUNT_CACHE_PREFIX) && name !== keep) await caches.delete(name);
  }
}

export async function downloadCourse2UnitPack({ unitId, userId, body }) {
  if (!validCourse2UnitAnswer(unitId, userId, body)) throw new Error('Unit Content Is Incomplete');
  if (!await currentReaderWorker()) throw new Error('Offline Reader Is Not Available On This Device Yet');
  const buildId = window.__NEXT_DATA__?.buildId;
  if (!buildId || !/^[\w-]+$/.test(buildId)) throw new Error('Unknown Academy Build');
  const manifest = await (await fetchPublic('/_next/static/' + buildId + '/academy-reader-manifest.json', /json/)).json();
  if (manifest.buildId !== buildId || !Array.isArray(manifest.assets) || !manifest.assets.length ||
      manifest.assets.some(path => !path.startsWith('/_next/static/'))) throw new Error('Academy Build Changed. Reload And Retry.');
  if (!hasHeaderSettingsAssets(manifest)) throw new Error('Academy Settings Menu Is Missing From This Build. Reload And Retry.');
  if (!hasCourse2UnitAssets(manifest)) throw new Error('Course 2 Reader Is Missing From This Build. Reload And Retry.');

  const lessons = body.unit.lessons;
  const { route, mediaFiles, activityFiles, cardAssets } = course2UnitPackFiles(unitId, lessons);
  const cacheName = course2PackCacheName(unitId, buildId);
  const cache = await caches.open(cacheName);
  const urls = new Set();
  const assets = new Set([...manifest.assets, ...cardAssets, ...mediaFiles, ...activityFiles, '/images/smarterdesign/chrome-readout.webp']);

  const page = await fetchPublic(route, /text\/html/);
  const doc = new DOMParser().parseFromString(await page.clone().text(), 'text/html');
  const nextData = JSON.parse(doc.getElementById('__NEXT_DATA__')?.textContent || 'null');
  if (!nextData?.props?.pageProps || nextData.buildId !== buildId) throw new Error('Unit And Page Build Do Not Match. Reload And Retry.');
  if (nextData.props.pageProps.unitId !== unitId) throw new Error('Unit Content Is Incomplete');
  for (const el of doc.querySelectorAll('script[src],link[rel="stylesheet"],link[rel="preload"],img[src]')) {
    const path = publicAsset(el.getAttribute('src') || el.getAttribute('href'), location.origin + route);
    if (path) assets.add(path);
  }
  await cache.put(route, page);
  urls.add(route);
  const dataPath = '/_next/data/' + buildId + route + '.json';
  await cache.put(dataPath, new Response(JSON.stringify(nextData.props), { headers: { 'Content-Type': 'application/json' } }));
  urls.add(dataPath);

  const saved = new Set();
  while (assets.size) {
    const batch = [...assets].filter(path => !saved.has(path));
    assets.clear();
    await parallel(batch, async path => {
      const response = await cache.match(path) || await fetchPublic(path, mimeFor(path));
      if (/\.css(?:\?|$)/.test(path)) {
        const css = await response.clone().text();
        for (const match of css.matchAll(/url\(\s*["']?([^)'"]+)["']?\s*\)/g)) {
          const asset = publicAsset(match[1], new URL(path, location.origin));
          if (asset) assets.add(asset);
        }
      }
      await cache.put(path, response);
      saved.add(path);
      urls.add(path);
    });
  }

  // The learner's own lessons, filed under their account only.
  await clearOtherCourse2Accounts(userId);
  const apiPath = course2UnitApiPath(unitId);
  const accountCacheName = course2AccountCacheName(userId);
  const account = await caches.open(accountCacheName);
  await account.put(apiPath, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } }));
  await account.put(readyKey, new Response(JSON.stringify({ savedAt: Date.now() })));

  // The unit's recorded page voice (English), from the voice CDN.
  const voice = await saveChapterVoice(cache, lessons, ['en']);

  const files = [...urls];
  const keys = await cachedPaths(cache);
  if (files.some(path => !keys.has(path))) throw new Error('One Or More Unit Files Were Evicted');
  const receipt = { version: 1, kind: 'course-2-unit', unitId, userId, buildId, cacheName, accountCacheName, apiPath,
    savedAt: Date.now(), lessonCount: Object.keys(lessons).length, files, mediaFiles,
    voiceFiles: [...voice.manifests, ...voice.files], headerSettingsFiles: [...manifest.headerSettings], course2UnitFiles: [...manifest.course2Unit] };
  await cache.put(readyKey, new Response(JSON.stringify({ savedAt: receipt.savedAt })));
  return receipt;
}

/** True only when every saved file is still there and the saved lessons belong to this learner. */
export async function verifyCourse2UnitPack(receipt, userId) {
  if (receipt?.version !== 1 || receipt.kind !== 'course-2-unit' || !validUser(userId) || receipt.userId !== userId ||
      !unitOf(receipt.unitId) || receipt.cacheName !== course2PackCacheName(receipt.unitId, receipt.buildId) ||
      receipt.accountCacheName !== course2AccountCacheName(userId) || receipt.apiPath !== course2UnitApiPath(receipt.unitId)) return false;
  const pageFiles = receipt.course2UnitFiles;
  if (!Array.isArray(pageFiles) || !pageFiles.length || pageFiles.some(path => !receipt.files?.includes(path)) ||
      !receipt.files.includes(course2UnitRoute(receipt.unitId))) return false;
  if (!await verifyReaderFiles({ ...receipt, version: 2 })) return false;
  if (!await caches.has(receipt.accountCacheName)) return false;
  const account = await caches.open(receipt.accountCacheName);
  if (!await account.match(readyKey)) return false;
  const saved = await account.match(receipt.apiPath);
  if (!saved) return false;
  try { return validCourse2UnitAnswer(receipt.unitId, userId, await saved.json()); } catch { return false; }
}

export function loadCourse2UnitReceipt(unitId, userId) {
  try {
    const receipt = JSON.parse(window.localStorage.getItem(COURSE2_RECEIPT_PREFIX + unitId) || 'null');
    return receipt && receipt.unitId === unitId && receipt.userId === userId ? receipt : null;
  } catch { return null; }
}

export async function verifiedCourse2Unit(unitId, userId) {
  const receipt = loadCourse2UnitReceipt(unitId, userId);
  try { return receipt && await verifyCourse2UnitPack(receipt, userId) ? receipt : null; } catch { return null; }
}

const savesInFlight = new Map();
/** Fetch the learner's unit answer now and save the whole unit for offline study. */
export function saveCourse2UnitOffline({ unitId, userId, fetchUnit }) {
  const key = userId + '/' + unitId;
  if (savesInFlight.has(key)) return savesInFlight.get(key);
  const job = (async () => {
    if (typeof caches === 'undefined' || !window.localStorage) throw new Error('This Browser Cannot Save An Offline Unit');
    const response = await fetchUnit(course2UnitApiPath(unitId));
    const body = response.ok ? await response.json().catch(() => null) : null;
    const receipt = await downloadCourse2UnitPack({ unitId, userId, body });
    window.localStorage.setItem(COURSE2_RECEIPT_PREFIX + unitId, JSON.stringify(receipt));
    return receipt;
  })().finally(() => savesInFlight.delete(key));
  savesInFlight.set(key, job);
  return job;
}
