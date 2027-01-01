import { useEffect, useState } from 'react';
import { usualNights } from '../../lib/poker-near-me/usualNights.mjs';

/** Shown only when the room has no dated tournament of its own. */
export default function UsualNights({ venueId }) {
  const [known, setKnown] = useState(null);
  useEffect(() => { setKnown(usualNights(venueId)); }, [venueId]);
  if (!known) return null;
  const when = new Date(`${known.read}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return (
    <section className="pnm-closed-room pnm-usual-nights" data-testid="usual-nights" aria-label="Usual Tournament Nights">
      <strong>Usual Tournament Nights</strong>
      <ul>{known.nights.map((night) => <li key={night.day + night.start + night.name}><b>{night.day} {night.start}</b>{night.name}</li>)}</ul>
      <p>{`The Room Posts No Dates. From ${known.host} On ${when}. Call Before You Go.`}</p>
    </section>
  );
}
