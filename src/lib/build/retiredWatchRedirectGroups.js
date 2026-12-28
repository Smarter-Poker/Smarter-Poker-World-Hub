// Vercel refuses a deployment with more than 2048 routes, and every redirect is
// one of them. Each retired video asked for up to three (its bare address, its
// one known slug, any slug), 158 for 74 videos, all to two or three pages. They
// are still written one per address in next.config.js, where a law checks each
// by name; this compiles them into one rule per destination.
const WATCH = '/hub/video-library/watch/';
const RETIRED = /^\/hub\/video-library\/watch\/([A-Za-z0-9_-]{11})(\/:slug\*|\/[a-z0-9-]+)?$/;

// Next and Vercel cap one source pattern at 4096 characters.
const MAX_IDS = 200;

function retiredVideo(rule) {
  const plain = Object.keys(rule).every((key) => ['source', 'destination', 'permanent'].includes(key));
  const match = plain && rule.permanent === true && RETIRED.exec(rule.source);
  return match ? { id: match[1], anySlug: match[2] === '/:slug*' } : null;
}

function compactRetiredWatchRedirects(rules) {
  // A video joins only when its own any-slug rule exists and every one of its
  // rules names the same page, so no address changes its answer.
  const videos = new Map();
  for (const rule of rules) {
    const video = retiredVideo(rule);
    if (!video) continue;
    const seen = videos.get(video.id) || { destination: rule.destination, anySlug: false, same: true };
    seen.anySlug ||= video.anySlug;
    seen.same &&= seen.destination === rule.destination;
    videos.set(video.id, seen);
  }
  const groups = new Map();
  const out = [];
  for (const rule of rules) {
    const video = retiredVideo(rule);
    const known = video && videos.get(video.id);
    if (!known?.anySlug || !known.same) {
      out.push(rule);
      continue;
    }
    let ids = groups.get(rule.destination);
    if (!ids || (!ids.has(video.id) && ids.size >= MAX_IDS)) {
      ids = new Set();
      groups.set(rule.destination, ids);
      out.push({ ids, destination: rule.destination });
    }
    ids.add(video.id);
  }
  return out.map((item) =>
    item.ids
      ? { source: `${WATCH}:retired(${[...item.ids].join('|')})/:slug*`, destination: item.destination, permanent: true }
      : item
  );
}

module.exports = { compactRetiredWatchRedirects };
