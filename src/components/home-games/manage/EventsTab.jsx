import { Calendar, Clock, DollarSign, Trash2, Users } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { getAccessToken } from '../../../lib/authUtils';
import { gameClock } from '../../../lib/home-games/playerSchedule.mjs';
import { startDirectMessage } from './requests';
import { tabChunk } from './tabChunk';

// The seating board is the heaviest part of this tab and only an opened game
// needs it, so it stays its own download.
const RSVPManager = tabChunk(() => import('../../commander/home-games/RSVPManager'));
const HomeGameLineup = tabChunk(() => import('../HomeGameLineup'));

// Upcoming Games. Which game is open and its RSVPs live in the page, so they
// survive a switch to another tab and back.
export default function EventsTab({
  group, events, tournaments, currentUserId, isGroupStaff, router, fetchData, requestAction,
  expandedEventId, setExpandedEventId, eventRsvps, setEventRsvps, rsvpLoading, setRsvpLoading,
  seatRefreshKey, setRosterPickerState, setCreateTableState, setShowScheduleModal,
}) {
  async function loadEventRsvps(eventId) {
    setRsvpLoading(true);
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/events/${eventId}/rsvp`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Request Failed (${res.status})`);
      const data = await res.json();
      setEventRsvps(data.rsvps || data.data?.rsvps || []);
    } catch (err) {
      console.warn('Load RSVPs failed:', err);
      setEventRsvps([]);
      // bug-hunt-zero/B-MGR-5: an empty RSVP list could mean "no RSVPs yet"
      // OR "load failed". Without a toast the host can't tell which, so
      // they might think nobody's coming when really the request 500'd.
      toast.error(err && err.message ? `Couldn't Load RSVPs: ${err.message}` : 'Failed To Load RSVPs');
    } finally {
      setRsvpLoading(false);
    }
  }

  async function handleRsvpAction(rsvpId, action) {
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
      if (!res.ok || data.error) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Update RSVP (${res.status})`;
        throw new Error(msg);
      }
      if (expandedEventId) loadEventRsvps(expandedEventId);
    } catch (err) {
      setRsvpLoading(false);
      console.warn('RSVP action failed:', err);
      toast.error(err && err.message ? err.message : 'Failed To Update RSVP');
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
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Delete Event (${res.status})`;
        throw new Error(msg);
      }
      toast.success('Event Deleted');
      fetchData();
    } catch (error) {
      setRsvpLoading(false);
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
    (e) => e.format !== 'tournament' && !tournamentIds.has(e.id)
  );
  return (
    <div className="space-y-4">
      {cashEvents.length === 0 ? (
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
        cashEvents.map((event) => {
        const eventDate = gameClock(event);
        return (
          <div
            key={event.id}
            className="cmd-panel p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-white">
                  {eventDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                </p>
                <div className="flex items-center gap-4 mt-1 text-sm text-[#9FB3C8]">
                  <span className="flex items-center gap-1">
                    <Clock className="w-4 h-4" />
                    {eventDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="w-4 h-4" />
                    {/* B2: use server-authoritative rsvp_yes (not legacy rsvp_count) */}
                    {(event.rsvp_yes ?? event.rsvp_count) || 0}/{event.max_players}
                  </span>
                  <span className="flex items-center gap-1">
                    <DollarSign className="w-4 h-4" />
                    {event.stakes}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (expandedEventId === event.id) {
                      setExpandedEventId(null);
                    } else {
                      setExpandedEventId(event.id);
                      loadEventRsvps(event.id);
                    }
                  }}
                  className="cmd-btn cmd-btn-secondary text-xs px-3 py-1"
                >
                  {expandedEventId === event.id ? 'Hide RSVPs' : 'Manage RSVPs'}
                </button>
                <button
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
                </button>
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
                <RSVPManager
                  rsvps={eventRsvps}
                  event={event}
                  isHost={isGroupStaff}
                  isLoading={rsvpLoading}
                  onApprove={(rsvpId) => handleRsvpAction(rsvpId, 'yes')}
                  onDecline={(rsvpId) => handleRsvpAction(rsvpId, 'no')}
                  onWaitlist={(rsvpId) => handleRsvpAction(rsvpId, 'waitlist')}
                  onRemove={(rsvpId) => handleRsvpAction(rsvpId, 'removed')}
                  onSendMessage={(userId) => startDirectMessage(group.id, userId, router)}
                />
              </div>
            )}
          </div>
        );
      })
    )}
    </div>
  );
}
