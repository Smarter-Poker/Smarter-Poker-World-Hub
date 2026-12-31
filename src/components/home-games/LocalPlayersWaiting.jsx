/**
 * LocalPlayersWaiting - beside the host setup form, how many players near the
 * host's city are looking for a game right now.
 *
 * The number is real or the card is not there: it comes from open requests of
 * the last 30 days, never fewer than three players, and nothing is shown while
 * it is unknown or when the read fails.
 */
import { useEffect, useState } from 'react';
import { cityLabel, cleanCity, fetchPlayerCount } from '../../lib/home-games/localInterest.mjs';
import { US_STATES_BY_CODE } from '../../lib/home-games/locationUtils';

export default function LocalPlayersWaiting({ city, state }) {
  const [found, setFound] = useState(null);
  const place = cityLabel(cleanCity(city));
  const area = place && US_STATES_BY_CODE[state] ? place + ', ' + state : '';
  useEffect(() => {
    if (!area) return undefined;
    const request = new AbortController();
    // Wait until the host stops typing, so no letter sends a request.
    const timer = setTimeout(() => {
      fetchPlayerCount({ city: place, state }, { signal: request.signal })
        .then(players => { if (!request.signal.aborted) setFound({ area, players }); }, () => {});
    }, 700);
    return () => { clearTimeout(timer); request.abort(); };
  }, [area, place, state]);
  if (!found?.players || found.area !== area) return null;
  return <p role="status" className="cmd-panel p-4 mb-4 font-semibold text-white break-words">
    {found.players} Players Near {place} Are Looking For A Game
  </p>;
}
