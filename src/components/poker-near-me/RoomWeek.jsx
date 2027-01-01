import { useEffect, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';

const ROWS = [['views', 'Page Opened'], ['saves', 'Saved By Players'], ['checkins', 'Check-Ins'], ['reports', 'Table Reports'], ['reviews', 'Reviews']];
const spoken = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The last seven days at a room, for the people who run it. Mounted only when they may see it. */
export default function RoomWeek({ venueId }) {
  const [week, setWeek] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let open = true;
    (async () => {
      try {
        const token = await getFreshAccessToken();
        const answer = await fetch(`/api/poker/venue-contributions?venue_id=${venueId}&report=week`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
        const body = await answer.json();
        if (!answer.ok || !body?.week) throw new Error('unread');
        if (open) setWeek(body.week);
      } catch { if (open) setFailed(true); }
    })();
    return () => { open = false; };
  }, [venueId]);
  if (failed) return <p role="status">Your Weekly Numbers Could Not Be Read Right Now.</p>;
  if (!week) return null;
  return (
    <section className="pnm-closed-room pnm-room-week" data-testid="room-week" aria-label="Your Room This Week">
      <strong>{`Your Room This Week \u00b7 ${spoken(week.from)} To ${spoken(week.to)}`}</strong>
      <ul>{ROWS.map(([key, label]) => (
        <li key={key}><span>{label}</span><b>{Number(week[key]?.[0] || 0).toLocaleString('en-US')}</b>
          <small>{`${Number(week[key]?.[1] || 0).toLocaleString('en-US')} The Week Before`}</small></li>))}</ul>
    </section>
  );
}
