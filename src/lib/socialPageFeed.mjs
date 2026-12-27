import { createLatestRequestGuard } from './latestRequestGuard.mjs';

// A notification is only an invalidation. The API checks the parent page,
// moderation and visibility and supplies the current viewer's like state.
export function subscribePagePosts(client, pageId, invalidate) {
  let active = true;
  const refresh = () => { if (active) invalidate(); };
  const channel = client.channel(`social-page-posts:${pageId}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'social_page_posts', filter: `page_id=eq.${pageId}`,
    }, refresh)
    .subscribe(status => {
      // Close the gap between the original read and join, also on rejoin.
      if (status === 'SUBSCRIBED') refresh();
    });
  return () => {
    active = false;
    client.removeChannel(channel);
  };
}

export function mergePagePosts(previous, rows, append) {
  const known = new Map(previous.map(post => [post.id, post]));
  const merged = append ? new Map(known) : new Map();
  for (const row of rows) {
    const prior = merged.get(row.id) || known.get(row.id);
    merged.set(row.id, prior && Date.parse(prior.updated_at) > Date.parse(row.updated_at) ? prior : row);
  }
  return [...merged.values()];
}

// One session per page/viewer. Don't starve a slow connection by cancelling
// every read on a busy page. Fold concurrent invalidations into one follow-up.
export function createPageFeed({ pageId, read, publish, fail }) {
  const guard = createLatestRequestGuard();
  let disposed = false;
  let pending = false;
  let dirty = false;
  let loaded = 0;
  let tail;
  let extend = false;
  async function load(append = false) {
    if (disposed) return;
    if (pending) {
      if (append) extend = true;
      else dirty = true;
      return;
    }
    const request = guard.begin({ append });
    if (!request) return;
    pending = true;
    try {
      // Revalidate the loaded window, including older live reports. Keep
      // space for insertions ahead of a reader browsing paginated history.
      const start = append ? loaded : 0;
      let end = append ? loaded + 10 : Math.max(loaded, 30);
      const rows = [];
      let more = false;
      for (let offset = start; offset < end && offset <= 10000;) {
        const limit = Math.min(100, end - offset);
        const batch = await read({ page_id: pageId, offset, limit }, request.signal);
        if (!request.isCurrent()) return;
        if (!Array.isArray(batch) || batch.some(row => !row?.id || row.page_id !== pageId)) {
          throw new Error('Invalid page feed response');
        }
        rows.push(...batch);
        offset += batch.length;
        more = batch.length === limit && offset <= 10000;
        if (!more) break;
        if (!append && offset === loaded && tail && !rows.some(row => row.id === tail)) {
          end += 10;
        }
      }
      loaded = start + rows.length;
      if (!append || rows.length) tail = rows.at(-1)?.id;
      if (!more) extend = false;
      publish(rows, append, more);
    } catch (error) {
      if (request.isCurrent()) { extend = false; fail(error); }
    } finally {
      if (request.finish()) {
        pending = false;
        if (dirty) {
          dirty = false;
          void load();
        } else if (extend) {
          extend = false;
          void load(true);
        }
      }
    }
  }
  return { load, dispose() { disposed = true; guard.abort(); } };
}

// Record before committing a new snapshot. Never snap someone to the top
// or compensate twice when the browser has already anchored the article.
export function capturePageReader(doc, view) {
  if (!view.scrollY) return null;
  for (const node of doc.querySelectorAll('[data-page-post]')) {
    const { top, bottom } = node.getBoundingClientRect();
    if (top >= view.innerHeight) break;
    if (bottom <= 80) continue;
    return () => {
      if (!node.isConnected) return;
      const delta = node.getBoundingClientRect().top - top;
      if (delta) view.scrollBy({ top: delta, behavior: 'instant' });
    };
  }
  return null;
}
