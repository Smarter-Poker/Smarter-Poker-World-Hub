import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { followSiteDisplay } from '../../lib/hub/siteDisplay.mjs';
import { OPEN_SEARCH, hubOwnsSearch } from '../../lib/hub/openSearch.mjs';

// Search reaches every page, and costs a page nothing until it is asked for.
const SearchOverlay = dynamic(() => import('../../world/components/GlobalSearch'), { ssr: false });

/** Mounted once in _app. The Hub shows its own copy of the same search. */
export default function SiteSearch() {
  const [query, setQuery] = useState(/** @type {string|null} */ (null));
  const close = useCallback(() => setQuery(null), []);
  // The player's text size, contrast and motion, on every page.
  useEffect(() => followSiteDisplay(), []);
  useEffect(() => {
    const open = (event) => {
      if (!hubOwnsSearch(window.location.pathname)) setQuery(event.detail?.query || '');
    };
    window.addEventListener(OPEN_SEARCH, open);
    return () => window.removeEventListener(OPEN_SEARCH, open);
  }, []);
  return query === null ? null : <SearchOverlay isOpen onClose={close} startQuery={query} />;
}
