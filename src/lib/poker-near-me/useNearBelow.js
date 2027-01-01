import { useEffect, useState } from 'react';

/**
 * [mark, near]. Put `ref={mark}` on an empty element; `near` is false until the reader is
 * close to it, then true for good. One marker stands for everything under it, so a section
 * that grows when it loads can only move what is below the reader. `now` skips the wait, for
 * a link that goes straight to something down there.
 */
export function useNearBelow(now = false, margin = '900px 0px') {
  const [node, mark] = useState(null);
  const [near, setNear] = useState(Boolean(now));
  useEffect(() => { if (now) setNear(true); }, [now]);
  useEffect(() => {
    // No marker yet means the page is still loading, which is not being near it.
    if (near || !node) return undefined;
    if (typeof window.IntersectionObserver !== 'function') { setNear(true); return undefined; }
    const watch = new window.IntersectionObserver((entries) => {
      // Already past it counts: a restored scroll position starts below the marker.
      if (entries.some((entry) => entry.isIntersecting || entry.boundingClientRect.top < 0)) setNear(true);
    }, { rootMargin: margin });
    watch.observe(node);
    return () => watch.disconnect();
  }, [near, node, margin]);
  return [mark, near];
}
