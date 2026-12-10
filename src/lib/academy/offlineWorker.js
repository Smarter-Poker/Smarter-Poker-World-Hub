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
  const isDocument = /^\/hub\/(?:poker-academy|training\/academy(?:\/phase-[1-5]\/course-[1-5]-[1-4])?)\/?$/.test(url.pathname);
  const isData = /^\/_next\/data\/[^/]+\/hub\/(?:poker-academy|training\/academy(?:\/phase-[1-5]\/course-[1-5]-[1-4])?)\.json$/.test(url.pathname);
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
  if (newest && isDocument && chapterBookmark) {
    // Next hydrates its Pages Router query from the saved public server
    // document. Preserve a cold bookmark without storing or copying account data.
    const html = (await newest.text()).replace(/(<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>)([\s\S]*?)(<\/script>)/,
      (source, opening, json, closing) => {
        const nextData = JSON.parse(json);
        if (!nextData.props?.pageProps) return source;
        // The worker has actually lost its network. A live Wi-Fi connection
        // alone does not mean the browser can reach the progress service.
        nextData.props.pageProps.offlineReaderDocument = true;
        if (['1', '2', '3', '4', '5'].some(n => lesson === 'lesson-' + chapterBookmark[1] + '-' + chapterBookmark[2] + '-' + n)) {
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
