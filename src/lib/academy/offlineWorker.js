// Workbox serializes this callback into the root worker. It must be
// self-contained. Only explicitly downloaded public reader assets may match.
async function academyReaderOfflineFallback({ request }) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return undefined;
  // The recorded page voice: the group manifests on this origin and the
  // audio files on the Academy voice CDN, both only from a completely saved
  // chapter. Kept inline: this function is serialized into the worker.
  const isVoiceFile = url.origin === 'https://kuklfnapbkmacvwxktbh.supabase.co' && !url.search &&
    /^\/storage\/v1\/object\/public\/academy-voice\/(?:en|es)\/[0-9a-f]{8,128}\.m4a$/.test(url.pathname);
  const isVoiceManifest = url.origin === self.location.origin && /^\/academy\/voice\/(?:phase-[1-5]|course-2)\.json$/.test(url.pathname);
  if (url.origin !== self.location.origin && !isVoiceFile) return undefined;
  if (url.origin === self.location.origin && url.pathname === '/api/training/academy/course2') {
    // A saved Course 2 unit's lessons, for the account that saved them only.
    // The answer is filed under the signed-in learner's id, read from the
    // request's own sign-in, and is returned only when the stored answer was
    // made for that same learner. No sign-in, another account, a snapshot
    // without a unit or an assessment request gets nothing.
    const unitId = url.searchParams.get('unit');
    if ([...url.searchParams.keys()].some(key => key !== 'unit') || !/^unit-[a-d]$/.test(unitId || '')) return undefined;
    const bearer = /^Bearer\s+([\w-]+)\.([\w-]+)\.[\w-]*$/i.exec(request.headers.get('Authorization') || '');
    if (!bearer) return undefined;
    let accountId = '';
    try {
      const payload = bearer[2].replace(/-/g, '+').replace(/_/g, '/');
      accountId = String(JSON.parse(atob(payload + '='.repeat((4 - payload.length % 4) % 4))).sub || '');
    } catch { return undefined; }
    if (!/^[\w-]{1,64}$/.test(accountId)) return undefined;
    const accountCacheName = 'sp-academy-c2-account-v1:' + accountId;
    if (!await caches.has(accountCacheName)) return undefined;
    const account = await caches.open(accountCacheName);
    if (!await account.match('/__academy_offline_ready__')) return undefined;
    const saved = await account.match('/api/training/academy/course2?unit=' + unitId);
    if (!saved) return undefined;
    const body = await saved.text();
    let answer = null;
    try { answer = JSON.parse(body); } catch { return undefined; }
    if (answer?.userId !== accountId || answer?.unit?.id !== unitId) return undefined;
    return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'X-SP-Academy-Offline': '1' } });
  }
  const course2Unit = /^\/hub\/training\/academy\/course-2\/(unit-[a-d])\/?$/.exec(url.pathname);
  const isDocument = Boolean(course2Unit) || /^\/hub\/(?:poker-academy|training\/academy(?:\/phase-[1-5]\/course-[1-5]-[1-4])?)\/?$/.test(url.pathname);
  const isData = /^\/_next\/data\/[^/]+\/hub\/(?:poker-academy|training\/academy(?:\/phase-[1-5]\/course-[1-5]-[1-4]|\/course-2\/unit-[a-d])?)\.json$/.test(url.pathname);
  const isMedia = isVoiceFile || isVoiceManifest || /^\/academy\/(?:clips|foundations|course2|activities)\//.test(url.pathname);
  if (!isDocument && !isData && !isMedia && !/^\/(?:_next\/(?:static\/|image$)|images\/|cards\/|fonts\/|hub\/club-arena\/cards\/)/.test(url.pathname)) return undefined;
  if (isMedia) {
    // Lesson videos, posters, captions and transcripts: the phase video cache,
    // then any completely saved chapter. A video seek asks for a byte range;
    // answer it from the saved file with 206 Partial Content.
    let cached = isVoiceFile ? undefined : await (await caches.open('sp-academy-videos-v1')).match(url.href);
    if (!cached) {
      for (const name of await caches.keys()) {
        if (!name.startsWith('sp-academy-reader-v2:')) continue;
        const pack = await caches.open(name);
        if (!await pack.match('/__academy_offline_ready__')) continue;
        cached = await pack.match(url.href);
        if (cached) break;
      }
    }
    const range = request.headers.get('Range');
    if (!cached || !range) return cached;
    const limits = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!limits || (!limits[1] && !limits[2])) return undefined;
    const data = await cached.blob();
    const type = data.type || cached.headers.get('Content-Type') || 'application/octet-stream';
    const start = limits[1] ? Number(limits[1]) : Math.max(0, data.size - Number(limits[2]));
    const end = limits[1] && limits[2] ? Math.min(data.size - 1, Number(limits[2])) : data.size - 1;
    if (end < start || start >= data.size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + data.size } });
    return new Response(data.slice(start, end + 1), { status: 206, headers: {
      'Accept-Ranges': 'bytes', 'Content-Type': type, 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.size,
      'Content-Length': String(end - start + 1),
    } });
  }
  const bookmark = url.searchParams;
  const chapterBookmark = /\/phase-([1-5])\/course-\1-([1-4])\/?$/.exec(url.pathname);
  const lesson = bookmark.get('lesson');
  const step = bookmark.get('step');
  if (isDocument || isData) url.search = '';
  else url.searchParams.delete('dpl');
  const packs = (await caches.keys()).filter(name => name.startsWith('sp-academy-reader-v2:'));
  // Explicitly reopening a saved chapter on a newer deployment must start
  // from its own page and matching hashed assets. An incomplete save has no marker.
  let newest = null;
  let savedAt = 0;
  for (const name of packs) {
    const cache = await caches.open(name);
    const marker = await cache.match('/__academy_offline_ready__');
    if (!marker) continue;
    const response = await cache.match(url.href);
    if (!response) continue;
    const record = await marker.json();
    if (!newest || record.savedAt > savedAt) { newest = response; savedAt = record.savedAt; }
  }
  if (newest && isDocument && (chapterBookmark || course2Unit)) {
    // Next hydrates its Pages Router query from the saved public server
    // document. Preserve a cold bookmark without storing or copying account data.
    const html = (await newest.text()).replace(/(<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>)([\s\S]*?)(<\/script>)/,
      (source, opening, json, closing) => {
        const nextData = JSON.parse(json);
        if (!nextData.props?.pageProps) return source;
        // The worker has actually lost its network. A live Wi-Fi connection
        // alone does not mean the browser can reach the progress service.
        nextData.props.pageProps.offlineReaderDocument = true;
        if (course2Unit) {
          if (['1', '2', '3', '4', '5'].some(n => lesson === 'lesson-c2-' + course2Unit[1].slice(-1) + '-' + n)) {
            if (!nextData.query) nextData.query = {};
            nextData.query.lesson = lesson;
          }
        } else if (['1', '2', '3', '4', '5'].some(n => lesson === 'lesson-' + chapterBookmark[1] + '-' + chapterBookmark[2] + '-' + n)) {
          if (!nextData.query) nextData.query = {};
          nextData.query.lesson = lesson;
          if (step === 'last' || /^[1-9]\d{0,2}$/.test(step)) nextData.query.step = step;
        }
        const safeJson = JSON.stringify(nextData).replace(/[<>&\u2028\u2029]/g, char =>
          '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
        return opening + safeJson + closing;
      });
    const headers = new Headers(newest.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(html, { headers });
  }
  return newest || undefined;
}
module.exports = { academyReaderOfflineFallback };
