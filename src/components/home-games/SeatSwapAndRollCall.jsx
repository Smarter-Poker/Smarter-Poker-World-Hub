/**
 * SeatSwapAndRollCall — Mounted inside HomeGameLineup for seated/confirmed players:
 *  - Player-to-Player Atomic Seat Swap (hg_seat_swap)
 *  - 1-Tap Pre-Game Roll Call (Still Coming / Release My Seat via hg_roll_call_reply)
 *  - Pass My Seat To A Friend referral handoff (host approval still required)
 */
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { safeCopyToClipboard } from '../../lib/clipboard';

const btn = 'min-h-[44px] px-3 py-2 rounded-lg border border-[#62829e] bg-[#0b2037] text-white text-sm font-semibold cursor-pointer';
const primary = 'min-h-[44px] px-3 py-2 rounded-lg border border-[#8fd3ff] bg-[#1554af] text-white text-sm font-bold cursor-pointer';
const selectCls = 'w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#62829e] bg-[#071526] text-white text-sm';

export default function SeatSwapAndRollCall({ game, own, groupId, refresh, offline }) {
  const [swaps, setSwaps] = useState([]);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const otherSeats = (game?.tables || [])
    .flatMap((t) => (t.seats || []).map((s) => ({ ...s, tableNumber: t.number })))
    .filter((s) => s.manage && !s.mine && !s.guest);

  async function loadSwaps() {
    if (!game?.id || offline || !own) return;
    try {
      const { data, error } = await supabase.rpc('hg_seat_swap', { p_game: game.id, p_action: 'list' });
      if (!error && data?.ok) setSwaps(Array.isArray(data.swaps) ? data.swaps : []);
    } catch { /* best effort */ }
  }

  useEffect(() => { void loadSwaps(); }, [game?.id, own?.mine, offline]);

  async function swapAction(action, payload = {}) {
    if (busy || offline) return;
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await supabase.rpc('hg_seat_swap', { p_game: game.id, p_action: action, p_data: payload });
      if (error || !data?.ok) throw new Error(error?.message || 'Swap Unavailable');
      setNote(
        action === 'request' ? 'Seat Swap Request Sent.'
          : action === 'accept' ? 'Seats Swapped.'
            : 'Seat Swap Closed.'
      );
      setTarget('');
      await loadSwaps();
      await refresh?.();
    } catch {
      setNote('Seat Swap Could Not Be Completed. Refresh The Lineup And Try Again.');
    } finally {
      setBusy(false);
    }
  }

  async function replyRollCall(decision) {
    if (busy || offline) return;
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await supabase.rpc('hg_roll_call_reply', { p_game: game.id, p_decision: decision });
      if (error || !data?.ok) throw new Error();
      setNote(decision === 'still_coming' ? 'Attendance Reconfirmed.' : 'Seat Released To The Waiting List.');
      await refresh?.();
    } catch {
      setNote('Could Not Record Your Roll Call Reply. Refresh To Check Your Seat.');
    } finally {
      setBusy(false);
    }
  }

  async function shareReplacementLink() {
    const url = typeof window !== 'undefined'
      ? `${window.location.origin}/hub/commander/home-games/${encodeURIComponent(groupId)}?lineupEvent=${encodeURIComponent(game.id)}&src=invite_link#lineup`
      : '';
    if (!url) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: game.title || 'Poker Home Game', text: 'Open Seat Available (Host Approval Required)', url });
        setNote('Replacement Seat Link Shared. Host Approval Still Applies.');
        return;
      }
      if (!await safeCopyToClipboard(url)) throw new Error('Not Copied');
      setNote('Replacement Seat Link Copied. Host Approval Still Applies.');
    } catch (error) {
      setNote(error?.name === 'AbortError' ? 'Link Not Shared.' : 'Could Not Share The Link On This Device.');
    }
  }

  if (!own || offline || game?.status === 'completed') return null;

  const incoming = swaps.filter((s) => s.incoming);
  const outgoing = swaps.filter((s) => !s.incoming);

  return (
    <div className="grid gap-2 mt-2">
      {incoming.map((s) => (
        <div key={s.id} role="status" className="p-3 rounded-lg border border-[#8fd3ff] bg-[#0e2a4a] grid gap-2">
          <strong>Seat Swap Offer · Seat {s.old_seat} For Your Seat {s.new_seat}</strong>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primary} onClick={() => swapAction('accept', { swap_id: s.id })}>Accept Swap</button>
            <button type="button" disabled={busy} className={btn} onClick={() => swapAction('decline', { swap_id: s.id })}>Decline Swap</button>
          </div>
        </div>
      ))}

      <details>
        <summary>Roll Call, Seat Swap And Pass My Seat</summary>
        <div className="grid gap-3 pt-2">
          {note && <p role="status">{note}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primary} onClick={() => replyRollCall('still_coming')}>Still Coming</button>
            <button type="button" disabled={busy} className={btn} onClick={() => replyRollCall('release_seat')}>Release My Seat</button>
            <button type="button" disabled={busy} className={btn} onClick={shareReplacementLink}>Suggest A Replacement Friend</button>
          </div>

          {otherSeats.length > 0 && (
            <div className="grid gap-2">
              <label>Offer Seat Swap With Another Player
                <select className={selectCls} value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
                  <option value="">Choose Seated Player</option>
                  {otherSeats.map((s) => (
                    <option key={s.manage} value={s.manage}>Table {s.tableNumber} · Seat {s.seat} · {s.name || 'Player'}</option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={busy || !target} className={btn} onClick={() => swapAction('request', { target_reservation: target })}>
                Request Seat Swap
              </button>
            </div>
          )}

          {outgoing.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2">
              <span>Pending Swap Offer For Seat {s.new_seat}</span>
              <button type="button" disabled={busy} className={btn} onClick={() => swapAction('cancel', { swap_id: s.id })}>Cancel Swap</button>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
