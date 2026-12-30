import React from 'react';

const value = (count) => count ?? 'Unavailable';

// One card per area, so nothing scrolls sideways on a phone.
export default function GameDiscoveryCoverage({ rows }) {
  return <section aria-label="Coverage Board">
    <h3>Coverage By Search Area</h3>
    <p>All-Time Search History. Areas With The Most Unanswered Searches Come First. Player Requests Below Three People Are Not Counted Exactly.</p>
    <ul>{rows.map(({ id, city, state, search, searchKnown, active, emptySearches, requests }) => <li key={id}>
      <strong>{city}, {state}</strong>
      <span>{!searchKnown ? 'Search History Unavailable'
        : !search?.lastSearch ? (search ? 'No Successful Search Yet' : 'Unsearched')
          : 'Last Search ' + search.lastSearch.slice(0, 10) + ' · ' + search.lastResults + (search.lastResults === 1 ? ' Result' : ' Results')}</span>
      {search?.failures > 0 && <span>{search.failures} Of {search.searches} Searches Failed</span>}
      <span>Active Listings · {value(active)}</span>
      <span>Unanswered Player Searches · {value(emptySearches)}</span>
      <span>Players Asking For A Game · {value(requests)}</span>
    </li>)}</ul>
    <style jsx>{`
      ul { list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:8px }
      li { display:grid;gap:3px;border:1px solid #425674;border-radius:8px;padding:10px;font-size:.88rem }
      span { color:#bcd2ed }
    `}</style>
  </section>;
}
