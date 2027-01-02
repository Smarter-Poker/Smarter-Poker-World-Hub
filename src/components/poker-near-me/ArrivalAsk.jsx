/** On the lobby, one line for a player who set off for a room: how many tables, and afterwards, how did it go? */
import { useEffect, useState } from 'react';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { forgetHeading, pickChecked, pickToCheck, roomToAskAbout, roomToLog } from '../../lib/poker-near-me/arrivalAsk.mjs';

export default function ArrivalAsk() {
  const [room, setRoom] = useState(null);
  const [played, setPlayed] = useState(null);
  const [check, setCheck] = useState(null);
  useEffect(() => {
    const look = () => { if (document.hidden) return; setCheck(pickToCheck()); setRoom(roomToAskAbout()); setPlayed(roomToLog()); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  const over = () => { forgetHeading(); setRoom(null); setPlayed(null); setCheck(null); };
  const answer = async (running) => {
    const { id } = check;
    trackPnmAttribution(running ? 'pick_right' : 'pick_wrong', { surface: 'lobby', venueId: id });
    // No game there: nothing to report and no session to log.
    if (running) { pickChecked(); setCheck(null); } else over();
    if (!getAuthUserId()) return;
    try {
      const token = await getFreshAccessToken();
      if (token) await fetch('/api/poker/pick-answer', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ venue_id: id, running }) });
    } catch { /* The count above still has it. */ }
  };
  if (check) return (
    <section className="pnm-ask" aria-label="Was The Game Running?" data-testid="pick-check">
      <strong>{`Was The Game Running At ${check.name}?`}</strong>
      <span>We Sent You There. Your Answer Makes The Next Pick Better.</span>
      <div>
        <button type="button" onClick={() => answer(true)}>Yes</button>
        <button type="button" onClick={() => answer(false)}>No Game</button>
        <button type="button" onClick={over}>I Did Not Go</button>
      </div>
    </section>
  );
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
