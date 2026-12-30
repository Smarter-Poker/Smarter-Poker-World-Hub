import React from 'react';

const labels = {
  discovered: 'Unique Imports', new_day: 'New In 24 Hours', published: 'Visible Now',
  claimed: 'Linked To Hosts', pending: 'Awaiting Review', stale: 'Last Seen Over 7 Days Ago',
  expired: 'Expired', suppressed: 'Suppressed',
};
export default function GameDiscoveryMetrics({ metrics }) {
  if (!metrics?.totals) return <p role="status">Discovery Totals Unavailable</p>;
  const { totals, areas, variants, sources, failed, open_claims, open_reports } = metrics;
  const ratio = totals.discovered ? (100 * totals.claimed / totals.discovered).toFixed(1) + '%' : 'No Imports Yet';
  return <section aria-label="Discovery Statistics">
    <h3>Discovery Across All Sources</h3>
    <p>{sources} Active Feeds · {failed} Failed · {open_claims} Open Claims · {open_reports} Open Reports</p>
    <dl>
      {Object.entries(labels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{totals[key] ?? 'Unavailable'}</dd></div>)}
      <div><dt>Share Claimed</dt><dd>{ratio}</dd></div>
    </dl>
    {areas?.length > 0 && <details>
      <summary>Coverage By Area · Top 30</summary>
      <ul>{areas.map(({country,state,city,visible,found})=>
        <li key={JSON.stringify([country,state,city])}>{city}, {state}, {country} · {visible} Visible / {found} Discovered</li>)}</ul>
    </details>}
    {variants?.length > 0 && <details>
      <summary>Published Games By Variant And Stakes · Top 30</summary>
      <ul>{variants.map(({game_type,stakes,games})=>
        <li key={JSON.stringify([game_type,stakes])}>{game_type || 'Unspecified Variant'} · {stakes || 'Unspecified Stakes'} · {games}</li>)}</ul>
    </details>}
    <style jsx>{`
      dl { display:grid;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));gap:8px }
      div { border:1px solid #425674;border-radius:8px;padding:10px }
      dt { font-size:.82rem;color:#bcd2ed }
      dd { font-size:1.2rem;font-weight:bold;margin:4px 0 0 }
      summary { cursor:pointer;padding:8px 0 }
    `}</style>
  </section>;
}
