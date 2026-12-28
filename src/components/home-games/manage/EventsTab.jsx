import layout from '../HomeGameManagement.module.css';
import { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, DollarSign, Trash2, Users } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { getAccessToken } from '../../../lib/authUtils';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { gameClock, getLocalDateKey } from '../../../lib/home-games/playerSchedule.mjs';
import { startDirectMessage } from './requests';
import { tabChunk } from './tabChunk';

// The seating board is the heaviest part of this tab and only an opened game
// needs it, so it stays its own download.
const RSVPManager = tabChunk(() => import('../../commander/home-games/RSVPManager'));
const HomeGameLineup = tabChunk(() => import('../HomeGameLineup'));
const ManageSeriesAndModeration = tabChunk(() => import('../ManageSeriesAndModeration'));

// Upcoming Games. Which game is open and its RSVPs live in the page, so they
// survive a switch to another tab and back.
export default function EventsTab({
  group, events, tournaments, currentUserId, isGroupStaff, router, fetchData, requestAction,
  expandedEventId, setExpandedEventId, eventRsvps, setEventRsvps, rsvpLoading, setRsvpLoading,
  seatRefreshKey, setRosterPickerState, setCreateTableState, setShowScheduleModal,
}) {
  const localeState = usePlayerLocale();
  const locale = localeState?.locale || 'en';
  const [readFailed, setReadFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [updating, setUpdating] = useState(false);

  const inRoom = (event) => !event.group_id || event.group_id === group?.id;
  const readable = isGroupStaff && events?.some(e => e.id === expandedEventId && inRoom(e));
  // Only the currently expanded game can publish a result, including errors
  // and the end of loading. Switching tabs also retires the previous read.
  useEffect(() => {
    if (!expandedEventId || !readable) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadEventRsvps(eventId) {
      setReadFailed(false);
      setRsvpLoading(true);
      try {
        const token = getAccessToken();
        const res = await fetch(`/api/commander/home-games/events/${eventId}/rsvp`, {
          headers: { Authorization: `Bearer ${token}` }, signal,
        });
        const data = await res.json();
        const rows = data.rsvps ?? data.data?.rsvps;
        if (!res.ok || data.error || data.success === false || !Array.isArray(rows)) {
          throw new Error('Failed To Load RSVPs');
        }
        if (!signal.aborted) setEventRsvps(rows);
      } catch (err) {
        if (signal.aborted) return;
        console.warn('Load RSVPs failed:', err);
        setReadFailed(true);
      } finally {
        if (!signal.aborted) setRsvpLoading(false);
      }
    }
    loadEventRsvps(expandedEventId);
    return () => controller.abort();
  }, [expandedEventId, readable, revision, setEventRsvps, setRsvpLoading]);

  async function handleRsvpAction(rsvpId, action) {
    if (updating) return;
    setUpdating(true);
    // bug-hunt-zero/B-MGR-3: was a silent-failure factory - host clicks
    // approve/decline, server 4xx's, list silently reloads showing no
    // change. Now we check res.ok and surface the error.
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/rsvps/${rsvpId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: action })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || data.success !== true) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Update RSVP (${res.status})`;
        throw new Error(msg);
      }
      refresh(value => value + 1);
    } catch (err) {
      console.warn('RSVP action failed:', err);
      toast.error(err && err.message ? err.message : 'Failed To Update RSVP');
    } finally {
      setUpdating(false);
    }
  }

  async function handleDeleteEvent(event) {
    // bug-hunt-zero/B-MGR-4: silent-failure fix. await fetch with no
    // res.ok check meant a 403/409/500 left the event in place, but
    // fetchData() reloaded the same list so the UI looked unchanged
    // with no indication of failure to the host.
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/events/${event.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true || data.error) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Delete Event (${res.status})`;
        throw new Error(msg);
      }
      setExpandedEventId(current => current === event.id ? null : current);
      toast.success('Event Deleted');
      fetchData();
    } catch (error) {
      console.warn('Delete failed:', error);
      toast.error(error.message || 'Delete Failed');
    }
  }

  // Dan-fix/tournament-dedup: filter tournaments OUT of the cash-games list
  // (they live on the Tournaments tab). Belt-and-braces: filter by
  // format='tournament' AND by id-set so even if the events API doesn't
  // return format, tournament rows are still excluded by id.
  const tournamentIds = new Set((tournaments || []).map((t) => t.id));
  const cashEvents = (events || []).filter(
    (e) => inRoom(e) && e.format !== 'tournament' && !tournamentIds.has(e.id)
  );
  // Finished, or its day has passed where the game is played and it never
  // started. A game waiting for a late start tonight is still tonight's game.
  const isPast = (event) => ['completed','cancelled'].includes(event.status) || (event.status !== 'in_progress'
    && String(event.scheduled_date || '').slice(0, 10) < getLocalDateKey(event.timezone || group?.timezone));
  const upcoming = cashEvents.filter((event) => !isPast(event));
  const past = cashEvents.filter(isPast);
  const liveDates = upcoming.filter(e => ['scheduled','confirmed','in_progress'].includes(e.status));
  // Resolve the link against this room's fetched schedule. Never use a query
  // parameter as an API path or reopen after the host closes the panel.
  const target = isGroupStaff && typeof router?.query?.eventId === 'string' ? router.query.eventId : '';
  const match = liveDates.find(event => event.id === target);
  const handled = useRef(null);
  useEffect(() => {
    if (!target) { handled.current = null; return; }
    const key = JSON.stringify([group.id,target]);
    if (!match || handled.current === key) return;
    handled.current = key;
    setExpandedEventId(match.id);
    setEventRsvps([]);
    setReadFailed(false);
    setRsvpLoading(true);
    if (typeof document !== 'undefined') document.getElementById('hg-rsvp-'+match.id)?.focus();
  },[group.id,target,match,setExpandedEventId,setEventRsvps,setRsvpLoading]);
  const yes = e => Number(e.rsvp_yes ?? e.rsvp_count ?? 0);
  const summary = [
    ['calendar','Active Dates',liveDates.length],
    ['social','Yes RSVPs',liveDates.reduce((n,e)=>n+yes(e),0)],
    ['alerts','Waitlisted',liveDates.reduce((n,e)=>n+Number(e.waitlist_count || 0),0)]
  ];

  const card = (event) => {
    const eventDate = gameClock(event);
    return (
      <div
        key={event.id}
        className={`cmd-panel p-4 ${layout.event}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold text-white">
              {eventDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-[#9FB3C8]">
              <span className="flex items-center gap-1">
                <Clock className="w-4 h-4" />
                {eventDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
              </span>
              <span className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {/* B2: use server-authoritative rsvp_yes (not legacy rsvp_count) */}
                {yes(event)} Yes RSVPs · Capacity {event.max_players}
              </span>
              <span className="flex items-center gap-1">
                <DollarSign className="w-4 h-4" />
                {event.stakes}
              </span>
              {(event.status === 'in_progress' || isPast(event)) && (
                <span>{event.status === 'in_progress' ? 'In Progress' : event.status === 'completed' ? 'Completed' : event.status === 'cancelled' ? 'Cancelled' : 'Not Started'}</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (expandedEventId === event.id) {
                  setExpandedEventId(null);
                } else {
                  setExpandedEventId(event.id);
                  setEventRsvps([]);
                  setReadFailed(false);
                  setRsvpLoading(true);
                }
              }}
              id={'hg-rsvp-'+event.id}
              aria-expanded={expandedEventId === event.id}
              className="cmd-btn cmd-btn-secondary text-xs px-3 py-1"
            >
              {expandedEventId === event.id ? 'Hide RSVPs' : 'Manage RSVPs'}
            </button>
            {/* A finished game is the group's record; the API refuses to delete it. */}
            {event.status !== 'completed' && <button
              type="button"
              onClick={() => requestAction({
                eyebrow: 'Schedule Control',
                title: 'Delete This Scheduled Game?',
                message: 'The Event And Its Current RSVP View Will Be Removed. This Action Cannot Be Undone.',
                confirmLabel: 'Delete Game',
                destructive: true,
                action: () => handleDeleteEvent(event),
              })}
              aria-label={`Delete Game Scheduled For ${eventDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
              className="p-2 text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg transition-colors"
            >
              <Trash2 className="w-5 h-5" />
            </button>}
          </div>
        </div>
        {expandedEventId === event.id && (
          <div className="mt-4 pt-4 border-t border-[#445E77] space-y-6">
            <HomeGameLineup embedded groupId={group.id}
              key={`seat-res-${event.id}-${seatRefreshKey}`}
              eventId={event.id}
              userId={currentUserId}
              pickerOptions={{ isHost: isGroupStaff,
              onOpenRosterPicker: ({ tableId, seatNumber, maxSeats, occupiedSeats }) => {
                // All four values are authoritative - resolved by
                // HomeGamesSeatReservation from the live tables state.
                // Previously this hardcoded maxSeats=9 + empty
                // occupiedSeats, which broke 6-max tables and
                // offered seats that were already taken.
                setRosterPickerState({
                  gameId: event.id,
                  tableId,
                  seatNumber: seatNumber || null,
                  maxSeats: maxSeats || 9,
                  occupiedSeats: occupiedSeats || new Set(),
                });
              },
              onCreateTable: () => {
                setCreateTableState({
                  gameId: event.id,
                  defaults: {
                    gameType: event.game_type || 'NLH',
                    stakes:   event.stakes || '',
                    format:   event.format || 'cash',
                    maxSeats: event.max_players || 9,
                    buyinMin: event.buyin_min,
                    buyinMax: event.buyin_max
                  }
                });
              } }}
            />
            {readFailed ? (
              <div role="alert" className="flex flex-wrap items-center gap-3">
                Could Not Load RSVPs
                <button type="button" className="cmd-btn" onClick={() => refresh(value => value + 1)}>Try Again</button>
              </div>
            ) : <div className={layout.rsvps} role="region" aria-label="Event RSVPs"><RSVPManager
              rsvps={eventRsvps}
              event={event}
              isHost={isGroupStaff}
              authToken={getAccessToken() || ''}
              locale={locale}
              isLoading={rsvpLoading || updating}
              onRsvpUpdated={() => { refresh(value => value + 1); fetchData?.(); }}
              onApprove={(rsvpId) => handleRsvpAction(rsvpId, 'yes')}
              onDecline={(rsvpId) => handleRsvpAction(rsvpId, 'no')}
              onWaitlist={(rsvpId) => handleRsvpAction(rsvpId, 'waitlist')}
              onRemove={(rsvpId) => handleRsvpAction(rsvpId, 'removed')}
              onSendMessage={(userId) => startDirectMessage(group.id, userId, router)}
            /></div>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {isGroupStaff && <section aria-label="Cash Game Overview" className="grid grid-cols-3 gap-2">
        {summary.map(([image,label,value]) => <div className={layout.summaryTile} key={label}>
          <img alt="" src={'/images/smarterdesign/pnm/tile-'+image+'.webp'}/>
          <strong>{value}</strong><span>{label}</span>
        </div>)}
      </section>}
      {isGroupStaff && group?.id && <ManageSeriesAndModeration groupId={group.id} group={group} onScheduled={fetchData} />}
      {target && !match && <p role="status">No Active Cash Game Matches This Link. Check The Schedule Or Tournaments.</p>}
      {upcoming.length === 0 ? (
        <div className="cmd-panel p-8 text-center">
          <Calendar className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
          <p className="text-[#9FB3C8]">No Games Scheduled</p>
          <button
            onClick={() => setShowScheduleModal(true)}
            className="mt-4 cmd-btn cmd-btn-primary"
          >
            Schedule A Game
          </button>
        </div>
      ) : (
        upcoming.map(card)
      )}
      {past.length > 0 && (
        <section aria-label="Past Games" className="space-y-4">
          <h2 className="text-lg font-bold text-white">Past Games</h2>
          {past.map(card)}
        </section>
      )}
    </div>
  );
}
