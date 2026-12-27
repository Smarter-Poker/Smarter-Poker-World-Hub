/**
 * HomeGameHostRsvpShieldPanel - Privacy-Shielded Host RSVP Quick Approval (P5-20)
 *
 * Allows a signed-in home-game host on `/hub/home-games` to review pending
 * seat requests for their hosted events and execute 1-tap Approve / Decline via
 * `submitHomeGameRsvpDecision` (`POST /api/commander/home-games/approve-rsvp`)
 * under the Exact-Address Privacy Shield.
 *
 * UI: #SMARTERDESIGN Cobalt/Satin (#0B1426 / #1054AE / #F2F7FF), >=44px touch targets,
 * 5-locale (`EN`/`ES`/`VI`/`ZH`/`KO`) support, zero emojis, zero em/en-dashes.
 */
import { useState, useCallback } from 'react';
import { Shield, Users, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import RSVPManager, {
  submitHomeGameRsvpDecision,
} from '@smarter-poker/commander-shared/components/commander/home-games/RSVPManager';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

export default function HomeGameHostRsvpShieldPanel({
  initialEvent = null,
  initialRsvps = null,
  defaultExpanded = false,
  onDecision = submitHomeGameRsvpDecision,
  className = '',
}) {
  const { locale, t } = usePlayerLocale();
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded || initialRsvps));
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(Boolean(initialRsvps));
  const [hostEvent, setHostEvent] = useState(initialEvent);
  const [rsvps, setRsvps] = useState(() => (Array.isArray(initialRsvps) ? initialRsvps : []));
  const [authToken, setAuthToken] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
      if (fresh) return fresh;
    } catch {
      /* fallback to synchronous token */
    }
    try {
      return typeof getAccessToken === 'function' ? getAccessToken() : null;
    } catch {
      return null;
    }
  }, []);

  const loadHostSeatRequests = useCallback(async () => {
    const token = await resolveBearerToken();
    if (!token) {
      setStatusNote('Sign In As A Home-Game Host To Review Seat Requests.');
      setLoaded(true);
      return;
    }
    setAuthToken(token);
    setLoading(true);
    setStatusNote('');

    try {
      const headers = { Authorization: `Bearer ${token}` };
      const groupsRes = await fetch('/api/commander/home-games/groups?my_groups=true', { headers });
      const groupsJson = await groupsRes.json().catch(() => ({}));
      const groups = Array.isArray(groupsJson?.groups) ? groupsJson.groups : [];
      if (!groupsRes.ok || groups.length === 0 || !groups[0]?.id) {
        setRsvps([]);
        setHostEvent(null);
        setStatusNote('No Hosted Upcoming Events With Pending Seat Requests.');
        setLoaded(true);
        return;
      }

      const primaryGroup = groups[0];
      const eventsRes = await fetch(
        `/api/commander/home-games/events?group_id=${encodeURIComponent(primaryGroup.id)}&limit=5`,
        { headers }
      );
      const eventsJson = await eventsRes.json().catch(() => ({}));
      const events = Array.isArray(eventsJson?.events) ? eventsJson.events : [];
      const activeEvent = events.find(
        (ev) => ev?.id && ev.status !== 'completed' && ev.status !== 'cancelled' && Number(ev.rsvp_yes ?? 0) >= 0
      );
      if (!eventsRes.ok || !activeEvent || typeof eventsJson?.total === 'undefined' && events.length === 0) {
        setRsvps([]);
        setHostEvent(null);
        setStatusNote('Schedule An Upcoming Game To Manage Guest Seat Requests.');
        setLoaded(true);
        return;
      }

      setHostEvent({
        ...activeEvent,
        scheduled_date: activeEvent.scheduled_date || null,
      });

      const rsvpRes = await fetch(
        `/api/commander/home-games/events/${encodeURIComponent(activeEvent.id)}/rsvp`,
        { headers }
      );
      const rsvpJson = await rsvpRes.json().catch(() => ({}));
      const rows = Array.isArray(rsvpJson?.rsvps) ? rsvpJson.rsvps : [];
      const normalizedRows = rows.map((row) => ({
        ...row,
        id: row.id,
        game_id: row.game_id,
        status: row.status || (row.is_confirmed === false && row.response === 'yes' ? 'pending' : row.response),
        response: row.response,
        is_confirmed: row.is_confirmed,
        bringing_guests: row.bringing_guests ?? 0,
        player_name: row.player_name || row.profiles?.display_name || 'Guest Player',
      }));
      setRsvps(normalizedRows);
      setLoaded(true);
    } catch {
      setStatusNote('Could Not Load Host Seat Requests. Try Again Shortly.');
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }, [resolveBearerToken]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !loaded && !loading) {
      loadHostSeatRequests();
    }
  };

  const handleDecision = async (rsvpId, action) => {
    const token = authToken || (await resolveBearerToken()) || '';
    const outcome = await onDecision({
      rsvpId,
      action,
      authToken: token,
    });
    if (outcome?.ok) {
      setRsvps((prev) =>
        prev.map((row) =>
          row.id === rsvpId
            ? {
                ...row,
                status: action === 'approve' ? 'yes' : 'no',
                response: action === 'approve' ? 'yes' : 'no',
                is_confirmed: action === 'approve',
              }
            : row
        )
      );
      setStatusNote(outcome.message || '');
    } else if (outcome?.message) {
      setStatusNote(outcome.message);
    }
    return outcome;
  };

  return (
    <section
      data-testid="home-game-host-rsvp-shield-panel"
      aria-label="Host Seat Request Approvals"
      className={`rounded-xl bg-[#0B1426] border border-[#1054AE]/60 overflow-hidden text-[#F2F7FF] ${className}`.trim()}
    >
      <button
        type="button"
        data-testid="host-rsvp-shield-toggle"
        aria-expanded={expanded}
        onClick={handleToggle}
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#0A1829] transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0A1829] border border-[#1054AE] flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#F2F7FF]">
              Host RSVP Seat Approvals (Exact-Address Privacy Shield)
            </p>
            <p className="text-xs text-[#9FB3C8]">{t('hg_privacy_shield_notice')}</p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="p-4 border-t border-[#2A4560] space-y-3">
          {loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#BDD0E2]">
              <Loader2 className="w-4 h-4 animate-spin text-[#86DAFF]" aria-hidden="true" />
              <span>Loading Hosted Game Seat Requests...</span>
            </div>
          ) : rsvps.length > 0 ? (
            <>
              {statusNote && (
                <div
                  role="status"
                  data-testid="host-rsvp-shield-status"
                  className="rounded-lg bg-[#0C2A4A] border border-[#1054AE] px-3 py-2 text-xs font-semibold text-[#F2F7FF]"
                >
                  {statusNote}
                </div>
              )}
              <RSVPManager
                rsvps={rsvps}
                event={hostEvent}
                isHost={true}
                authToken={authToken}
                locale={locale}
                onApprove={(id) => handleDecision(id, 'approve')}
                onDecline={(id) => handleDecision(id, 'decline')}
              />
            </>
          ) : (
            <div className="py-4 text-center space-y-2">
              <Users className="w-7 h-7 text-[#86DAFF] mx-auto" aria-hidden="true" />
              <p className="text-xs text-[#BDD0E2]">
                {statusNote || 'No Pending Guest Seat Requests Right Now.'}
              </p>
              <button
                type="button"
                onClick={loadHostSeatRequests}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#0A1829] hover:bg-[#1054AE] border border-[#445E77] hover:border-[#86DAFF] text-xs font-bold text-[#F2F7FF] transition-colors"
              >
                Check Hosted Events
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
