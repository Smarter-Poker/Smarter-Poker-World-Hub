import React from 'react';

const labels = {
  discovered: 'Unique Imports', new_day: 'New In 24 Hours', published: 'Visible Now',
  claimed: 'Linked To Hosts', pending: 'Awaiting Review', stale: 'Last Seen Over 7 Days Ago',
  expired: 'Expired', suppressed: 'Suppressed',
};
const USES = [['view', 'Opened'], ['call', 'Calls'], ['directions', 'Directions'], ['email', 'Emails'], ['page', 'Organizer Page'], ['share', 'Shares'], ['calendar', 'Calendar'],
  ['save', 'Saves'], ['alert', 'Town Alerts'], ['vote', 'Votes'], ['visit', 'I Went'], ['arena', 'Club Arena'], ['gap', 'Found Nothing']];
const day = (value) => new Date(value.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** Eight weeks of use, the towns behind it, each league's last good reading, and each night's changes with an undo. */
const FIELDS = { name: 'Name And Time', status: 'Shown', phone: 'Phone', email: 'Email', other_phone: 'Second Phone', address: 'Address' };
function NightChanges({ night }) {
  return <ul>{!night.changes.length && <li>Every Game Was Only Seen Again</li>}{night.changes.map((row) => <li key={row.id}>
    <a href={`/hub/home-games/imported/${row.id}`}>{row.name}</a>, {row.city}, {row.state} · {row.added ? 'Added' : Object.entries(row.changed).map(([key, [was, is]]) => `${FIELDS[key]}: ${was || 'None'} → ${is || 'None'}`).join(' · ')}{row.undone && ' · Undone'}</li>)}</ul>;
}
export function GameScorecard({ card, busy, night, onShow, onUndo }) {
  const failing = card.leagues.filter((row) => row.failing_since);
  return <section aria-label="Public Game Scorecard">
    <h3>How Players Use The Listings</h3>
    <div className="wide"><table>
      <thead><tr><th scope="col">Week Of</th>{USES.map(([key, label]) => <th key={key} scope="col">{label}</th>)}</tr></thead>
      <tbody>{card.weeks.map(({ week, used }) => <tr key={week}><th scope="row">{day(week)}</th>{USES.map(([key]) => <td key={key}>{used[key] || 0}</td>)}</tr>)}</tbody>
    </table></div>
    <h3>Busiest Towns, Last 28 Days</h3>
    {card.towns.length ? <ol>{card.towns.map((row) => <li key={row.state + row.city}>{row.city}, {row.state} · {row.views || 0} Opened · {row.reached || 0} Called, Wrote Or Got Directions</li>)}</ol> : <p>Nothing Counted Yet</p>}
    <h3>Towns Where Players Looked And Found Nothing</h3>
    {card.gaps.length ? <ol>{card.gaps.map((row) => <li key={row.state + row.city}>{row.city}, {row.state} · {row.searches}</li>)}</ol> : <p>None</p>}
    <h3>League Schedules ({card.leagues.length - failing.length} Of {card.leagues.length} Read)</h3>
    {failing.map((row) => <p key={row.organizer} role="alert">{row.organizer} · Not Readable Since {day(row.failing_since)}</p>)}
    <details><summary>Every League</summary><ul>{card.leagues.map((row) => <li key={row.organizer}>{row.organizer} · {row.nights} Nights · {row.read_at ? 'Read ' + day(row.read_at) : 'Never Read'}</li>)}</ul></details>
    <h3>What The Nightly Job Changed</h3>
    {!card.nightly.length && <p>No Night Recorded Yet</p>}
    {card.nightly.map((row) => <div key={row.day}><p>{day(row.day)} · {row.changed} Updated · {row.renamed} New Start Times · {row.added} Added{row.cut_off && ' · This Night Was Cut Off'}{' '}
      <button type="button" disabled={busy} onClick={() => onShow(row.day)}>Show {day(row.day)}</button>{' '}
      {row.undone_at ? 'Undone' : <button type="button" disabled={busy} onClick={() => onUndo(row.day)}>Undo {day(row.day)}</button>}</p>{night?.day === row.day && <NightChanges night={night} />}</div>)}
    <style jsx>{`
      .wide { overflow-x:auto }
      table { border-collapse:collapse;font-size:.85rem }
      th, td { padding:6px 10px;text-align:right;border-bottom:1px solid #425674;white-space:nowrap }
      th:first-child { text-align:left }
      summary { cursor:pointer;padding:8px 0 }
    `}</style>
  </section>;
}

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
