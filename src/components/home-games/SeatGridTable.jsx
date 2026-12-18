/**
 * ══════════════════════════════════════════════════════════════════════════
 *  SeatGridTable — one home-game table's seat grid (phase 41)
 * ══════════════════════════════════════════════════════════════════════════
 *
 *  The table itself is HomePokerTable, the same drawing the lineup shows.
 *  This file owns what a tap does:
 *
 *    EMPTY SEAT     : click → claim flow (self or guest)
 *    OWN RESERVATION: Release | Change-to-…
 *    OTHER'S CLAIM  : disabled, shows player_name on hover + inline
 *
 *  All writes go through /api/home-games/{seats/claim, seats/:id/release,
 *  seats/:id/change}. No direct Supabase writes from the client.
 */
import { useMemo, useState } from 'react';
import { User, X, Lock, ArrowLeftRight, UserPlus, Loader2 } from 'lucide-react';
import HomePokerTable from './HomePokerTable';

export default function SeatGridTable({
  offers = [],
  layout,                 // the host's saved { shape, rotation, dealer, accessible }
  table,                  // { id, table_number, name, game_type, stakes, max_seats, status, is_default, reservations: [] }
  currentUserId,          // UUID or null
  onClaim,                // async (tableId, seatNumber, isGuest) -> void
  onRelease,              // async (reservationId) -> void
  onChange,               // async (reservationId, newSeatNumber) -> void
  isHost,                 // boolean — host surfaces extra actions
  onHostSeatMember,       // async (tableId, seatNumber) -> void (opens roster picker)
  onStartTable,           // async (tableId) -> void — host only; open_for_rsvp -> running
  busy                    // reservationId or seatNumber string we're acting on
}) {
  const [pendingSeat, setPendingSeat] = useState(null); // seat number awaiting claim-confirm
  const [changeMode, setChangeMode]   = useState(null); // reservation id awaiting new-seat pick

  const maxSeats = table.max_seats || 9;

  // Build a map: seatNumber -> reservation (only active ones)
  const bySeat = useMemo(() => {
    const m = new Map();
    for (const r of (table.reservations || [])) {
      if (r.status === 'reserved' || r.status === 'seated') {
        m.set(r.seat_number, r);
      }
    }
    return m;
  }, [table.reservations]);

  // Own reservations on this table (at most 2: self + guest)
  const ownReservations = useMemo(() =>
    (table.reservations || []).filter(r =>
      (r.status === 'reserved' || r.status === 'seated') &&
      (r.is_self || r.user_id === currentUserId || r.claimed_by_user_id === currentUserId)
    ),
    [table.reservations, currentUserId]
  );
  const ownSelfRes  = ownReservations.find(r => !r.is_guest);
  const ownGuestRes = ownReservations.find(r => r.is_guest);

  const isClosed = table.status !== 'open_for_rsvp';

  function handleSeatClick(seatNumber) {
    if (isClosed || offers.includes(seatNumber)) return;
    const taken = bySeat.get(seatNumber);

    // Change-mode: clicking a new seat commits the move
    if (changeMode) {
      if (!taken) {
        onChange(changeMode, seatNumber);
        setChangeMode(null);
      }
      return;
    }

    // Occupied: if it's your own seat, offer release; otherwise no-op
    if (taken) {
      if (taken.is_self || taken.user_id === currentUserId ||
          taken.claimed_by_user_id === currentUserId) {
        // Own seat click — no modal, the action row below the grid handles it
        return;
      }
      return;
    }

    // Empty seat — if you already have self-reservation and no guest yet, offer guest option
    if (ownSelfRes && !ownGuestRes) {
      setPendingSeat({ seatNumber, offerGuest: true });
      return;
    }
    if (ownSelfRes && ownGuestRes) {
      // You already have both — unless host, can't claim more
      if (isHost) {
        onHostSeatMember?.(table.id, seatNumber);
      }
      return;
    }
    // Default: claim for self
    setPendingSeat({ seatNumber, offerGuest: false });
  }

  const canTakeMore = !(ownSelfRes && ownGuestRes) || Boolean(isHost && onHostSeatMember);
  const places = Array.from({ length: maxSeats }, (_, i) => {
    const n = i + 1;
    const res = bySeat.get(n);
    const held = offers.includes(n);
    const state = res ? (res.status === 'seated' ? 'Playing' : 'Reserved')
      : held ? 'Held' : isClosed ? 'Empty' : 'Open';
    const actionable = state === 'Open' && !busy && (Boolean(changeMode) || canTakeMore);
    return {
      n, state, actionable,
      name: res ? res.display_name || 'Reserved' : '',
      guest: Boolean(res?.is_guest),
      mine: Boolean(res && (res.is_self || res.user_id === currentUserId || res.claimed_by_user_id === currentUserId)),
      favorite: Boolean(changeMode) && actionable,
    };
  });

  function renderClaimConfirm() {
    if (!pendingSeat || offers.includes(pendingSeat.seatNumber) || bySeat.has(pendingSeat.seatNumber)) return null;
    return (
      <div className="absolute inset-0 z-10 bg-[#0B1324] flex items-center justify-center rounded-lg">
        <div className="bg-[#132240] border border-[#22D3EE]/40 rounded-lg p-5 max-w-sm w-full m-4 shadow-2xl">
          <div className="text-white font-semibold mb-3">
            {pendingSeat.offerGuest
              ? `Seat ${pendingSeat.seatNumber} - Bring A +1?`
              : `Lock Up Seat ${pendingSeat.seatNumber}?`}
          </div>
          <p className="text-sm text-[#94A3B8] mb-4">
            {pendingSeat.offerGuest
              ? 'You Already Have A Seat. Claim This One For Your +1?'
              : `${table.game_type?.toUpperCase() || 'NLH'} · ${table.stakes || 'Stakes TBD'}`}
          </p>
          <div className="flex gap-2">
            <button
              className="flex-1 h-11 rounded-lg bg-[#22D3EE] text-[#0B1324] font-semibold hover:bg-[#67E8F9] transition"
              disabled={busy === `seat:${pendingSeat.seatNumber}`}
              onClick={() => {
                onClaim(table.id, pendingSeat.seatNumber, pendingSeat.offerGuest);
                setPendingSeat(null);
              }}
            >
              {busy === `seat:${pendingSeat.seatNumber}`
                ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                : (pendingSeat.offerGuest ? 'Claim For Guest' : 'Lock It Up')}
            </button>
            <button
              className="flex-1 h-11 rounded-lg bg-[#1E2A47] text-white hover:bg-[#2A3852]"
              onClick={() => setPendingSeat(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative rounded-xl border border-[#1E2A47] bg-[#0F1B35] p-3 sm:p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-white font-semibold">
              {table.name || (table.is_default ? 'Main Table' : `Table ${table.table_number}`)}
            </span>
            {isClosed && (
              <span className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider
                               text-[#86daff] bg-[#86daff]/10 px-2 py-0.5 rounded-full">
                <Lock className="w-3 h-3" />
                {table.status === 'running' ? 'Running' :
                 table.status === 'ended'   ? 'Ended'   :
                 table.status === 'cancelled' ? 'Cancelled' : table.status}
              </span>
            )}
          </div>
          <div className="text-sm text-[#94A3B8] mt-1">
            {table.game_type?.toUpperCase() || 'NLH'}
            {table.stakes ? ` · ${table.stakes}` : ''}
            {table.buyin_min || table.buyin_max
              ? ` · $${table.buyin_min || '?'}-$${table.buyin_max || '?'}`
              : ''}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm text-[#94A3B8]">
            <User className="inline w-4 h-4 mr-1 -mt-0.5" />
            {bySeat.size}/{maxSeats}
          </div>
        </div>
      </div>

      <HomePokerTable number={table.table_number} gameType={table.game_type || 'NLH'}
        stakes={table.stakes || table.name || 'Table ' + table.table_number} layout={layout}
        places={places} onSelect={handleSeatClick} actionName={changeMode ? 'Select To Move Here' : undefined} />

      {/* Own-seat action row */}
      {(ownSelfRes || ownGuestRes) && !isClosed && (
        <div className="mt-4 flex flex-wrap gap-2">
          {ownSelfRes && (
            <div className="flex items-center gap-2 bg-[#132240] border border-[#22D3EE]/30
                            rounded-lg px-3 py-2 text-sm">
              <span className="text-white">
                You · Seat {ownSelfRes.seat_number}
              </span>
              <button
                onClick={() => setChangeMode(ownSelfRes.id)}
                disabled={!!busy}
                className="text-[#94A3B8] hover:text-[#22D3EE] flex items-center gap-1"
                title="Change Seat"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onRelease(ownSelfRes.id)}
                disabled={busy === ownSelfRes.id}
                className="text-[#94A3B8] hover:text-[#EF4444] flex items-center gap-1"
                title="Release Seat"
              >
                {busy === ownSelfRes.id
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <X className="w-4 h-4" />}
              </button>
            </div>
          )}
          {ownGuestRes && (
            <div className="flex items-center gap-2 bg-[#132240] border border-[#22D3EE]/30
                            rounded-lg px-3 py-2 text-sm">
              <span className="text-white">
                Your +1 · Seat {ownGuestRes.seat_number}
              </span>
              <button
                onClick={() => onRelease(ownGuestRes.id)}
                disabled={busy === ownGuestRes.id}
                className="text-[#94A3B8] hover:text-[#EF4444]"
                title="Release Guest Seat"
              >
                {busy === ownGuestRes.id
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <X className="w-4 h-4" />}
              </button>
            </div>
          )}
          {changeMode && (
            <div className="flex items-center gap-2 bg-[#132240] border border-[#86daff]/40
                            rounded-lg px-3 py-2 text-xs text-[#86daff]">
              Tap An Empty Seat To Move There
              <button
                onClick={() => setChangeMode(null)}
                className="text-[#86daff] hover:text-white"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Host "seat a member" affordance.
          audit F-29: this was gated on !ownSelfRes, so it vanished as soon as
          the host took their own seat — the common case — leaving no way to
          seat anyone else. */}
      {isHost && onHostSeatMember && !isClosed && (
        <div className="mt-4 pt-4 border-t border-[#1E2A47]">
          <button
            onClick={() => onHostSeatMember?.(table.id, null)}
            className="text-sm text-[#22D3EE] hover:text-[#67E8F9] flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            Seat A Member At This Table
          </button>
        </div>
      )}

      {/* Host "start table" control.
          audit F-08: POST /api/home-games/tables/[id]/start existed with ZERO
          callers, so open_for_rsvp -> running could never happen from the
          product and commander_home_seats was never materialised. The parent
          runs an unseated-confirmed pre-flight before calling this, because
          starting is irreversible and seats only players who hold a
          reservation. */}
      {isHost && onStartTable && table.status === 'open_for_rsvp' && (
        <div className="mt-3">
          <button
            onClick={() => onStartTable(table.id)}
            disabled={busy === `start:${table.id}`}
            className="w-full h-11 rounded-lg bg-[#22D3EE] text-[#06202B] font-semibold
                       hover:bg-[#67E8F9] disabled:opacity-50 transition
                       flex items-center justify-center gap-2"
          >
            {busy === `start:${table.id}` ? 'Starting…' : 'Start Table'}
          </button>
          <p className="mt-1 text-[11px] text-[#94A3B8] text-center">
            Seats Everyone Currently Reserved. This Cannot Be Undone.
          </p>
        </div>
      )}

      {renderClaimConfirm()}
    </div>
  );
}
