import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { OPEN_SEARCH, hubOwnsSearch } from '../../lib/hub/openSearch.mjs';

// Search reaches every page, and costs a page nothing until it is asked for.
const SearchOverlay = dynamic(() => import('../../world/components/GlobalSearch'), { ssr: false });

/** Mounted once in _app. The Hub shows its own copy of the same search. */
export default function SiteSearch() {
  const [query, setQuery] = useState(/** @type {string|null} */ (null));
  const close = useCallback(() => setQuery(null), []);
  useEffect(() => {
    const open = (event) => {
      if (!hubOwnsSearch(window.location.pathname)) setQuery(event.detail?.query || '');
    };
    window.addEventListener(OPEN_SEARCH, open);
    return () => window.removeEventListener(OPEN_SEARCH, open);
  }, []);
  return query === null ? null : <SearchOverlay isOpen onClose={close} startQuery={query} />;
}
