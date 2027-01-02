/** On the lobby, one line for a player who set off for a room: how many tables, and afterwards, how did it go? */
import { useEffect, useState } from 'react';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import { forgetHeading, roomToAskAbout, roomToLog } from '../../lib/poker-near-me/arrivalAsk.mjs';

export default function ArrivalAsk() {
  const [room, setRoom] = useState(null);
  const [played, setPlayed] = useState(null);
  useEffect(() => {
    const look = () => { if (document.hidden) return; setRoom(roomToAskAbout()); setPlayed(roomToLog()); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  const over = () => { forgetHeading(); setRoom(null); setPlayed(null); };
  if (!room && played) return (
    <section className="pnm-ask" aria-label="Log Your Session" data-testid="session-ask">
      <strong>{`How Did It Go At ${played.name}?`}</strong>
      <span>Log It Now And See How You Do At Each Room.</span>
      <div>
        <a href={`/hub/bankroll-manager?view=log-session&category=cash&venue_id=${played.id}&venue_name=${encodeURIComponent(played.name)}`}
          onClick={() => { trackPnmAttribution('bankroll_prefill', { surface: 'lobby', venueId: played.id, target: 'cash' }); over(); }}>Log My Session</a>
        <button type="button" onClick={over}>I Did Not Play</button>
      </div>
    </section>
  );
  if (!room) return null;
  return (
    <section className="pnm-ask" aria-label="Report The Tables" data-testid="arrival-ask">
      <strong>{`At ${room.name}?`}</strong>
      <span>Tell Other Players How Many Tables Are Going. Two Taps.</span>
      <div>
        <a href={`/hub/venues/${room.id}?ask=tables`}>Report The Tables</a>
        <button type="button" onClick={over}>Not There</button>
      </div>
    </section>
  );
}
