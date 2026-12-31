import React from 'react';
import { LISTING_AMENITIES, LISTING_STYLES } from '../../lib/home-games/listingOptions.mjs';
import { hostVerified } from '../../lib/home-games/hostVerification.mjs';
import { blindsLabel, moneyLabel } from '../../lib/home-games/searchFilters.mjs';
import { tripStakeKey } from '../../lib/home-games/travelSearch.mjs';
import { isoDateToLocalDate } from '../../lib/poker-near-me/pnmToday.mjs';

export const COMPARE_LIMIT = 3;
export const COMPARE_ANCHOR = 'compare-home-games';
const NOT_LISTED = 'Not Listed';

export function buyinLabel(row) {
  const { buyin_min: lo, buyin_max: hi } = row;
  if (lo != null && hi != null) return lo === hi ? moneyLabel(lo) : `${moneyLabel(lo)}-${moneyLabel(hi)}`;
  if (lo != null) return moneyLabel(lo) + '+';
  return hi != null ? 'Up To ' + moneyLabel(hi) : '';
}

function clock(time) {
  const [hour, minute] = String(time || '').split(':').map(Number);
  return Number.isInteger(hour) && Number.isInteger(minute)
    ? `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}` : '';
}
const titled = text => String(text || '').replace(/(^|[\s,/-])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase());

/** What the comparison says about one listing. An empty value is shown as Not Listed. */
export function compareFacts(row, distance = '') {
  const date = isoDateToLocalDate(row.next_game_date)?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const extras = (row.amenities || []).map(key => LISTING_AMENITIES[key] || LISTING_STYLES[key]).filter(Boolean);
  const pair = tripStakeKey(row.default_stakes);
  return [
    ['Area', [row.city, row.state].filter(Boolean).join(', ')],
    ['Distance', distance],
    ['Next Game', date && [date, clock(row.next_game_time)].filter(Boolean).join(', ')],
    ['Open Seats', row.next_game_seats_left == null ? '' : row.next_game_seats_left > 0 ? String(row.next_game_seats_left) : 'Full'],
    ['Games', (row.games_offered || []).join(', ')],
    ['Stakes', pair ? blindsLabel(pair) : titled(row.default_stakes)],
    ['Buy-In', buyinLabel(row)],
    ['Max Players', row.max_players ? String(row.max_players) : ''],
    ['Usual Schedule', titled([row.frequency, ...String(row.typical_day || '').split(',').map(day => day.trim())].filter(Boolean).join(', '))],
    ['Entry', row.requires_approval === true ? 'Host Approval' : row.requires_approval === false ? 'No Approval Required' : ''],
    ['Host Phone', hostVerified(row) ? 'Verified' : ''],
    ['Amenities', extras.join(', ')],
  ].map(([label, value]) => [label, value || NOT_LISTED]);
}

export default function HomeGameCompare({ rows, distanceOf, onOpen, onRemove, onClear }) {
  if (!rows.length) return null;
  // No distance to any of them means the player has not set an area, which is not
  // something the listings left out, so that line is not shown at all.
  const away = rows.map(row => distanceOf(row));
  const facts = rows.map((row, i) => compareFacts(row, away[i]).filter(([label]) => label !== 'Distance' || away.some(Boolean)));
  return <section id={COMPARE_ANCHOR} className="hgd-compare" aria-label="Compare Home Games">
    <header>
      <h2>Compare Games ({rows.length} Of {COMPARE_LIMIT})</h2>
      <button type="button" className="hgd-chip" onClick={onClear}>Clear Comparison</button>
    </header>
    {rows.length === 1 ? <p role="status">Add Another Game To Compare Side By Side.</p>
      : <div className="hgd-compare__scroll" role="region" aria-label="Side By Side Comparison" tabIndex={0}>
        <table>
          <thead><tr>
            <th scope="col">Game</th>
            {rows.map(row => <th scope="col" key={row.id}>{row.name}</th>)}
          </tr></thead>
          <tbody>{facts[0].map(([label], line) => <tr key={label}>
            <th scope="row">{label}</th>
            {facts.map((column, i) => <td key={rows[i].id}>{column[line][1]}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
    <div className="hgd-chips">
      {rows.map(row => <React.Fragment key={row.id}>
        <button type="button" className="hgd-chip" onClick={() => onOpen(row)}>Open {row.name}</button>
        <button type="button" className="hgd-chip" aria-label={'Remove ' + row.name + ' From Comparison'} onClick={() => onRemove(row)}>Remove</button>
      </React.Fragment>)}
    </div>
  </section>;
}
