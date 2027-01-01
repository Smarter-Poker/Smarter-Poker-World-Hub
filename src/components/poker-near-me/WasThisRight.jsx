/** Asked once after a check-in: the player is standing in the room and can see. */
import { useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';
import { formatLastChecked } from '../../lib/poker-near-me/venueLastChecked.mjs';

const API = '/api/poker/room-confirmation';

export default function WasThisRight({ venueId, onWrong, onRate }) {
  const [state, setState] = useState('asking');
  const answer = async (right) => {
    setState('saving');
    try {
      const token = await getFreshAccessToken();
      const response = await fetch(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ venue_id: venueId, right }),
      });
      if (!response.ok) throw new Error();
      setState(right ? 'right' : 'wrong');
      if (!right) onWrong?.();
    } catch { setState('failed'); }
  };
  return (
    <div className="pnm-ask" role="group" aria-label="Was This Right?" data-testid="was-this-right">
      <strong role="status">{state === 'right' ? 'Thanks. Other Players Can See It Was Checked Today.'
        : state === 'wrong' ? 'Thanks. Tell Us What Changed.' : state === 'failed' ? 'Not Saved. Please Try Again.' : 'Was This Listing Right?'}</strong>
      <div>
        {['asking', 'saving', 'failed'].includes(state) && <>
          <button type="button" disabled={state === 'saving'} onClick={() => answer(true)}>Yes</button>
          <button type="button" disabled={state === 'saving'} onClick={() => answer(false)}>No</button>
        </>}
        {onRate && <button type="button" onClick={onRate}>Rate The Room</button>}
      </div>
    </div>
  );
}

/** "A Player Confirmed This Jan 1, 2027". Nothing at all when nobody has. */
export function RoomConfirmed({ venueId, timeZone }) {
  const [at, setAt] = useState(null);
  useEffect(() => {
    if (!/^\d+$/.test(String(venueId || ''))) return undefined;
    const controller = new AbortController();
    fetch(`${API}?venue_id=${venueId}`, { signal: controller.signal }).then((r) => (r.ok ? r.json() : null))
      .then((body) => setAt(body?.confirmed_at || null)).catch(() => {});
    return () => controller.abort();
  }, [venueId]);
  const when = at && formatLastChecked(at, { timeZone, withTime: false });
  return when ? <p className="pnm-confirmed" data-testid="room-confirmed">A Player Confirmed This Listing <time dateTime={at}>{when}</time></p> : null;
}
