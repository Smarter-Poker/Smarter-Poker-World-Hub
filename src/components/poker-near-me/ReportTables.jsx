/**
 * Two taps from a player in the room: the game, then how many tables. The full form, with a
 * wait and a note, is still further down for anything this does not cover.
 */
import { useEffect, useRef, useState } from 'react';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { reportableGames } from '../../lib/poker-near-me/tableReport.mjs';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import { inLaunch, LAUNCH, REPORT_DIAMONDS } from '../../lib/poker-near-me/tableReportReward.mjs';
import { tablesTold } from '../../lib/poker-near-me/arrivalAsk.mjs';
import { openQuickSignup } from '../seo/SmarterQuickSignupSheet';

const COUNTS = [1, 2, 3, 4, 5, 6];

/** Asked for once, by the tap that sends the report. Kept nowhere. */
const whereIAm = () => new Promise((done) => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) { done(null); return; }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => done({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
    () => done(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
});

/** `ask` opens the question by itself, once: the player has just checked in or said they are there. */
export default function ReportTables({ venueId, room = null, games, onReported, onOther, ask = false }) {
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const choices = reportableGames(games);
  const earns = inLaunch(room) ? LAUNCH.diamonds : REPORT_DIAMONDS;

  const start = () => {
    if (!choices.length) { onOther(); return; }
    setNote(null);
    setOpen(true);
  };
  const box = useRef(null);
  const asked = useRef(false);
  const ready = choices.length > 0;
  useEffect(() => {
    if (!ask || !ready || asked.current) return;
    asked.current = true;
    start();
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once, when the games are in
  }, [ask, ready]);
  const send = async (tables) => {
    if (busy) return;
    // Asked at the end, once there is something to lose by not joining.
    if (!getAuthUserId()) { openQuickSignup({ source: 'venue_report_game', title: 'Join Free To Send It And Earn Diamonds', redirectPath: `/hub/venues/${venueId}?ask=tables` }); return; }
    setBusy(true);
    setNote(null);
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Please Sign In Again.');
      const here = await whereIAm();
      const answer = await fetch('/api/poker/live-games', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ venue_id: venueId, ...game.report, table_count: tables, here }),
      });
      const body = await answer.json().catch(() => null);
      if (!answer.ok || !body?.success) throw new Error('Not Sent. Please Try Again.');
      tablesTold();
      trackPnmAttribution('tables_reported', { surface: 'venue-page', venueId });
      setNote(body.diamonds > 0 ? `Another Player Agrees. You Both Earned Diamonds: ${body.diamonds} For You.` : body.at_room ? `Thanks. Players Can See It For The Next 4 Hours. If A Second Player At The Room Agrees Within An Hour, You Both Earn ${earns} Diamonds.`
          : 'Thanks. Players Can See It For The Next 4 Hours. To Earn Diamonds, Allow Your Location While You Are At The Room.');
      setGame(null);
      setOpen(false);
      onReported();
    } catch (error) { setNote(error.message); } finally { setBusy(false); }
  };

  return (
    <div className="pnm-report-tables" ref={box}>
      {!open && <button type="button" className="bravo-live-scroll-btn" data-testid="report-tables" onClick={start}>At The Room? Report The Tables</button>}
      {!open && !note && <p className="pnm-report-tables__earns">{`When A Second Player At The Room Agrees Within An Hour, You Both Earn ${earns} Diamonds. Your Location Is Checked Once And Never Saved.`}</p>}
      {open && !game && (
        <div role="group" aria-label="Which Game Are You Looking At?">
          <strong>Which Game Are You Looking At?</strong>
          {choices.map((choice) => <button type="button" key={choice.name} onClick={() => setGame(choice)}>{choice.name}</button>)}
          <button type="button" onClick={() => { setOpen(false); onOther(); }}>Another Game</button>
        </div>
      )}
      {open && game && (
        <div role="group" aria-label="How Many Tables Are Going?">
          <strong>{busy ? 'Sending\u2026' : `How Many ${game.name} Tables Are Going?`}</strong>
          {COUNTS.map((count) => <button type="button" key={count} disabled={busy} onClick={() => send(count)}>{count === 6 ? '6 Or More' : count}</button>)}
          <button type="button" disabled={busy} onClick={() => setGame(null)}>Back</button>
        </div>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
