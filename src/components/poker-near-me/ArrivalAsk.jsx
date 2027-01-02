/** On the lobby, one line for a player who set off for a room: are you there, and how many tables? */
import { useEffect, useState } from 'react';
import { forgetHeading, roomToAskAbout } from '../../lib/poker-near-me/arrivalAsk.mjs';

export default function ArrivalAsk() {
  const [room, setRoom] = useState(null);
  useEffect(() => {
    const look = () => { if (!document.hidden) setRoom(roomToAskAbout()); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  if (!room) return null;
  return (
    <section className="pnm-ask" aria-label="Report The Tables" data-testid="arrival-ask">
      <strong>{`At ${room.name}?`}</strong>
      <span>Tell Other Players How Many Tables Are Going. Two Taps.</span>
      <div>
        <a href={`/hub/venues/${room.id}?ask=tables`}>Report The Tables</a>
        <button type="button" onClick={() => { forgetHeading(); setRoom(null); }}>Not There</button>
      </div>
    </section>
  );
}
