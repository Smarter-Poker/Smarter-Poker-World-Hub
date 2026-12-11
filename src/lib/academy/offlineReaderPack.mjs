import { buildLessonReaderPages } from '../../components/training/academy/lessonReaderPages.mjs';
import { lessonActivityCardCodes } from '../../components/training/academy/teachingPageActivities.mjs';
import { resolveArenaCardUrl } from '../clubArenaCardUrl.js';
import { lessonMediaFiles, mediaTypeFor } from './lessonMediaManifest.mjs';
import { authoredActivityUrl, authoredKeyFor } from '../../content/academy/activities/authoredKey.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../../content/academy/activities/authoredActivityCards.mjs';
import { VOICE_LANGS, VOICE_MANIFEST_PATH, validVoiceManifest, voiceFilesFromManifest, voiceGroupForLesson } from './lessonVoice.mjs';

/** The authored activity files of a chapter's lessons, saved with the chapter so its activities work offline. */
export function chapterActivityFiles(lessons) {
  const files = new Set();
  for (const lesson of Object.values(lessons || {})) {
    const key = authoredKeyFor(lesson?.id);
    const group = key ? AUTHORED_ACTIVITY_INDEX[key]?.group : null;
    if (group) files.add(authoredActivityUrl(group));
  }
  return [...files].sort();
}

/** The voice manifests of a chapter's lessons (public/academy/voice/<group>.json). */
export function chapterVoiceManifests(lessons) {
  const files = new Set();
  for (const lesson of Object.values(lessons || {})) {
    const group = voiceGroupForLesson(lesson?.id);
    if (group) files.add(VOICE_MANIFEST_PATH + group + '.json');
  }
  return [...files].sort();
}

/**
 * Save the chapter's voice: each group manifest, then every recorded page of
 * the chapter's lessons in the languages the chapter is read in (Course 1 is
 * English and Spanish, Course 2 English), fetched with CORS from the CDN.
 * Returns the saved manifest paths and the absolute audio URLs.
 */
export async function saveChapterVoice(cache, lessons, langs = VOICE_LANGS) {
  const manifests = chapterVoiceManifests(lessons);
  const keys = Object.values(lessons || {}).map(lesson => authoredKeyFor(lesson?.id)).filter(Boolean);
  const audio = new Set();
  for (const path of manifests) {
    const response = await cache.match(path) || await fetchPublic(path, /json/);
    const group = /\/([^/]+)\.json$/.exec(path)[1];
    const manifest = validVoiceManifest(await response.clone().json().catch(() => null), group);
    if (!manifest) throw new Error('Could Not Save ' + path);
    await cache.put(path, response);
    for (const url of voiceFilesFromManifest(manifest, keys, langs)) audio.add(url);
  }
  const files = [...audio].sort();
  await parallel(files, async url => {
    if (await cache.match(url)) return;
    await cache.put(url, await fetchPublic(url, /audio\/|video\/mp4|application\/octet-stream/, 'cors'));
  });
  return { manifests, files };
}

const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const readyKey = '/__academy_offline_ready__';

export function validPackLessons(phaseId, lessons) {
  if (!/^phase-[1-5]$/.test(phaseId) || !lessons || Object.keys(lessons).length !== 20) return false;
  for (let course = 1; course <= 4; course++) for (let number = 1; number <= 5; number++) {
    const id = 'lesson-' + phaseId.at(-1) + '-' + course + '-' + number;
    if (lessons[id]?.id !== id || !lessons[id]?.sections?.length || !lessons[id].quickCheck || !lessons[id].transferExample?.retryExample) return false;
  }
  return true;
}

// Every card face the chapter's reader pages and page activities draw, in
// both deck styles that use artwork. lessonActivityCardCodes covers the
// generated activities and the hand-authored English and Spanish ones
// (scenario tables and option cards included), so the Spanish reader is
// covered too.
export function chapterCardAssets(lessons) {
  const codes = new Set();
  for (const lesson of Object.values(lessons)) {
    const pages = buildLessonReaderPages(lesson);
    for (const page of pages) {
      for (const example of page.examples || []) for (const card of example.cards) codes.add(card);
      const groups = Array.isArray(page.cards) ? [page.cards] : [page.cards?.hero, page.cards?.villain, page.cards?.board];
      for (const group of groups) for (const code of group || []) codes.add(code);
    }
    for (const code of lessonActivityCardCodes(pages, lesson.id)) codes.add(code);
  }
  return [...new Set([...codes].flatMap(code => {
    const suit = suits[code.slice(-1)];
    const rank = code.slice(0, -1).toLowerCase().replace(/^t$/, '10');
    return ['4color','2color'].map(deck => resolveArenaCardUrl(suit, rank, deck));
  }))];
}

export async function currentReaderWorker() {
  if (!navigator.serviceWorker) return false;
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let finished = false;
    let contactedWorker = false;
    const finish = value => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    };
    // Blocked workers never resolve ready. Give the app time to register the
    // root worker, then extend the wait only for a real installation.
    let timer = setTimeout(async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration('/');
        if (finished || contactedWorker) return;
        if (!registration?.installing && !registration?.waiting && !registration?.active) {
          finish(false);
          return;
        }
        timer = setTimeout(() => finish(false), 5 * 60 * 1000);
      } catch {
        if (!contactedWorker) finish(false);
      }
    }, 5000);
    channel.port1.onmessage = event => finish(event.data?.version === 2);
    navigator.serviceWorker.ready.then(registration => {
      if (finished) return;
      const worker = navigator.serviceWorker.controller || registration.active;
      if (!worker) return finish(false);
      contactedWorker = true;
      clearTimeout(timer);
      timer = setTimeout(() => finish(false), 5000);
      worker.postMessage({ type: 'SP_ACADEMY_OFFLINE_READER' }, [channel.port2]);
    }).catch(() => finish(false));
  });
}

export function publicAsset(raw, base) {
  if (!raw || raw.startsWith('data:') || raw.startsWith('#')) return null;
  const url = new URL(raw, base);
  if (url.origin !== location.origin || !/^\/(?:_next\/(?:static\/|image$)|images\/|cards\/|fonts\/|hub\/club-arena\/cards\/)/.test(url.pathname)) return null;
  url.hash = '';
  url.searchParams.delete('dpl');
  return url.pathname + url.search;
}

export async function fetchPublic(url, type, mode) {
  const response = await fetch(url, { credentials: 'omit', cache: 'reload', redirect: 'error', ...(mode ? { mode } : {}) });
  const mime = response.headers.get('content-type') || '';
  if (!response.ok || response.type === 'opaque' || (type && !type.test(mime))) throw new Error('Could Not Save ' + url);
  if (!(await response.clone().arrayBuffer()).byteLength) throw new Error('Empty Chapter File ' + url);
  return response;
}

export async function parallel(items, fn) {
  const queue = [...items];
  if (!queue.length) return;
  const workers = Array.from({length: Math.min(queue.length, 8)}, async () => {
    while (queue.length) await fn(queue.shift());
  });
  const results = await Promise.allSettled(workers);
  const failed = results.find(item => item.status === 'rejected');
  if (failed) throw failed.reason;
}

export function mimeFor(path) {
  if (/^\/academy\/(?:foundations|clips|course2|activities)\//.test(path)) return mediaTypeFor(path);
  if (/\.js(?:\?|$)/i.test(path)) return /javascript/;
  if (/\.css(?:\?|$)/i.test(path)) return /text\/css/;
  if (/\.(?:woff2?|ttf)(?:\?|$)/i.test(path)) return /font|octet-stream/;
  return /image\//;
}

/** The manifest names the header settings menu chunks, and every one of them is saved with the chapter. */
export function hasHeaderSettingsAssets(manifest) {
  const settings = manifest?.headerSettings;
  if (!Array.isArray(settings) || !settings.length || !Array.isArray(manifest.assets)) return false;
  const assets = new Set(manifest.assets);
  return settings.every(path => typeof path === 'string' && path.startsWith('/_next/static/') && assets.has(path));
}

/**
 * The voice languages a chapter saves: only the learner's own course language
 * when it is known (about half the download; an English chapter's voice is
 * about 19 MB against 42 MB for both), otherwise every language.
 */
export function chapterVoiceLangs(lang) {
  return VOICE_LANGS.includes(lang) ? [lang] : [...VOICE_LANGS];
}

export async function downloadReaderPack(phaseId, lessons, { lang } = {}) {
  if (!validPackLessons(phaseId, lessons)) throw new Error('Chapter Content Is Incomplete');
  if (!await currentReaderWorker()) throw new Error('Offline Reader Is Not Available On This Device Yet');
  const buildId = window.__NEXT_DATA__?.buildId;
  if (!buildId || !/^[\w-]+$/.test(buildId)) throw new Error('Unknown Academy Build');
  const cacheName = 'sp-academy-reader-v2:' + phaseId + ':' + buildId;
  const cache = await caches.open(cacheName);
  const manifestUrl = '/_next/static/' + buildId + '/academy-reader-manifest.json';
  const manifest = await (await fetchPublic(manifestUrl, /json/)).json();
  if (manifest.buildId !== buildId || !Array.isArray(manifest.assets) || !manifest.assets.length ||
      manifest.assets.some(path => !path.startsWith('/_next/static/'))) throw new Error('Academy Build Changed. Reload And Retry.');
  // The shared header menu carries the Academy language and course settings.
  // Its deferred chunks are saved with every chapter so the settings still
  // open after a cold offline reopen; a build without them is not offline-ready.
  if (!hasHeaderSettingsAssets(manifest)) throw new Error('Academy Settings Menu Is Missing From This Build. Reload And Retry.');

  const urls = new Set();
  // Lesson videos, posters, captions and transcripts are saved with the pages,
  // so the reader plays them offline; the worker answers seeks with ranges.
  const mediaFiles = [...lessonMediaFiles(lessons), ...chapterActivityFiles(lessons)];
  const assets = new Set([...manifest.assets, ...chapterCardAssets(lessons), ...mediaFiles, '/images/smarterdesign/chrome-readout.webp']);
  const courses = [1,2,3,4].map(n => '/hub/training/academy/' + phaseId + '/course-' + phaseId.at(-1) + '-' + n);
  const routes = ['/hub/poker-academy', '/hub/training/academy', ...courses];
  for (const route of routes) {
    const response = await cache.match(route) || await fetchPublic(route, /text\/html/);
    const doc = new DOMParser().parseFromString(await response.clone().text(), 'text/html');
    const nextData = JSON.parse(doc.getElementById('__NEXT_DATA__')?.textContent || 'null');
    if (!nextData?.props?.pageProps || nextData.buildId !== buildId) throw new Error('Chapter And Page Build Do Not Match. Reload And Retry.');
    if (courses.includes(route)) {
      const courseId = route.split('/').at(-1);
      if (nextData.props.pageProps.initialCourseId !== courseId ||
          Object.keys(nextData.props.pageProps.ssrLessons || {}).length !== 5) throw new Error('Course Content Is Incomplete');
    }
    for (const el of doc.querySelectorAll('script[src],link[rel="stylesheet"],link[rel="preload"],img[src]')) {
      const path = publicAsset(el.getAttribute('src') || el.getAttribute('href'), location.origin + route);
      if (path) assets.add(path);
    }
    await cache.put(route, response);
    urls.add(route);
    const dataPath = '/_next/data/' + buildId + route + '.json';
    await cache.put(dataPath, new Response(JSON.stringify(nextData.props), { headers: { 'Content-Type': 'application/json' } }));
    urls.add(dataPath);
  }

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
  // The page voice and its manifests, so every page still reads aloud offline.
  const voice = await saveChapterVoice(cache, lessons, chapterVoiceLangs(lang));
  for (const path of voice.manifests) urls.add(path);
  const files = [...urls];
  const cached = await cache.keys();
  const keys = new Set(cached.map(request => new URL(request.url).pathname + new URL(request.url).search));
  const hrefs = new Set(cached.map(request => request.url));
  if (files.some(path => !keys.has(path)) || voice.files.some(url => !hrefs.has(url))) throw new Error('One Or More Chapter Files Were Evicted');
  const receipt = { version: 2, cacheName, buildId, phaseId, savedAt: Date.now(), lessonCount: 20, files, mediaFiles,
    voiceFiles: [...voice.manifests, ...voice.files], headerSettingsFiles: [...manifest.headerSettings] };
  await cache.put(readyKey, new Response(JSON.stringify({ savedAt: receipt.savedAt })));
  return receipt;
}

export async function verifyReaderFiles(receipt) {
  if (receipt?.version !== 2 || !receipt.files?.length || !await caches.has(receipt.cacheName)) return false;
  // A chapter saved before the header settings menu was part of the pack
  // cannot open the Academy settings offline: it reads as not downloaded and
  // one tap saves it again with the menu.
  const settings = receipt.headerSettingsFiles;
  if (!Array.isArray(settings) || !settings.length || settings.some(path => !receipt.files.includes(path))) return false;
  // A chapter saved before the page voice was part of the pack has no voice
  // list: it also reads as not downloaded, and one tap saves the voice too.
  const voice = receipt.voiceFiles;
  if (!Array.isArray(voice) || voice.some(file => typeof file !== 'string')) return false;
  const cache = await caches.open(receipt.cacheName);
  const cached = await cache.keys();
  const keys = new Set(cached.map(request => new URL(request.url).pathname + new URL(request.url).search));
  const hrefs = new Set(cached.map(request => request.url));
  return keys.has(readyKey) && receipt.files.every(path => keys.has(path)) &&
    voice.every(file => (file.startsWith('/') ? keys.has(file) : hrefs.has(file)));
}
