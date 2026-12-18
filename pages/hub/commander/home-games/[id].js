/**
 * Home Game Group Detail Page
 * View group info, upcoming events, members, and RSVP
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { ArrowLeft, Home, Users, Calendar, MapPin, Clock, DollarSign, Share2, Settings, UserPlus, Check, X, Copy, Loader2, MessageSquare, Star } from 'lucide-react';
import RsvpForm from '../../../../src/components/commander/home-games/RsvpForm';
import TournamentList from '../../../../src/components/home-games/TournamentList';
import PlayerRating from '../../../../src/components/commander/home-games/PlayerRating';
import { supabase } from '../../../../src/lib/supabase';
import { getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { toast } from 'react-hot-toast';
import { safeCopyToClipboard } from '../../../../src/lib/clipboard';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import useAccessibleDialog from '../../../../src/hooks/useAccessibleDialog';
import { homeGameJoinOutcome, createHomeGameJoinOperation } from '../../../../src/lib/home-games/joinOutcome.mjs';
import AgeConfirmation from '../../../../src/components/home-games/AgeConfirmation';
import ReportHomeGame from '../../../../src/components/home-games/ReportHomeGame';
import { ensurePlayerAge } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';
import CasinoActionDialog from '../../../../src/components/poker-near-me/CasinoActionDialog';
import { readAlertRsvpIntent, decideAlertRsvp, withoutAlertRsvpParams } from '../../../../src/lib/home-games/alertRsvpIntent.mjs';

// Phase 41/bug-hunt-zero: idempotency-token generator. Used on every
// state-changing POST in this page so a timeout-then-retry doesn't
// double-create the row server-side once the API honors the header.
function makeIdemKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'idem_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function EventCard({ event, onRsvp, userRsvp }) {
  const eventDate = new Date(event.scheduled_date);
  const isPast = eventDate < new Date();
  // B2 fix: use server-authoritative rsvp_yes counter (was rsvp_count before audit)
  const occupiedSeats = event.rsvp_seats ?? event.rsvp_yes ?? event.rsvp_count ?? 0;
  const isFull = occupiedSeats >= event.max_players;

  return (
    <div className={`cmd-panel p-4 ${isPast ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="font-semibold text-white">
            {eventDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </p>
          <p className="text-sm text-[#9FB3C8]">
            {eventDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-sm text-[#9FB3C8]">
            <Users className="w-4 h-4" />
            {occupiedSeats}/{event.max_players}
          </span>
          {isFull && <span className="text-xs text-[#EF4444] font-medium">Full</span>}
        </div>
      </div>

      <div className="flex items-center gap-2 text-sm text-[#9FB3C8] mb-4">
        <DollarSign className="w-4 h-4" />
        <span>{event.stakes || '$1/$2'}</span>
        <span className="text-[#8FA6BE]">|</span>
        <span>{event.game_type?.toUpperCase() || 'NLHE'}</span>
      </div>

      {!isPast && (
        <div className="flex flex-wrap gap-2">
          {userRsvp === 'yes' ? (
            <>
              <button
                onClick={() => onRsvp?.(event, 'no')}
                className="cmd-btn cmd-btn-secondary flex-1 h-10"
              >
                Cancel
              </button>
              <div className="flex-1 h-10 bg-[#86DAFF]/10 text-[#86DAFF] font-medium rounded-lg flex items-center justify-center gap-2">
                <Check className="w-4 h-4" />
                Going
              </div>
            </>
          ) : userRsvp === 'maybe' ? (
            <>
              <button
                onClick={() => onRsvp?.(event, 'yes')}
                className="cmd-btn cmd-btn-primary flex-1 h-10"
              >
                Confirm
              </button>
              <button
                onClick={() => onRsvp?.(event, 'no')}
                className="cmd-btn cmd-btn-secondary flex-1 h-10"
              >
                Decline
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => onRsvp?.(event, 'yes')}
                disabled={isFull}
                className="cmd-btn cmd-btn-primary flex-1 h-10 disabled:opacity-50"
              >
                {isFull ? 'Full' : "I'm In"}
              </button>
              <button
                onClick={() => onRsvp?.(event, 'maybe')}
                className="cmd-btn cmd-btn-secondary flex-1 h-10"
              >
                Maybe
              </button>
            </>
          )}
          <button
            onClick={() => onRsvp?.(event)}
            className="cmd-btn cmd-btn-secondary basis-full h-10"
          >
            Guests / Note
          </button>
          <a
            href={`/api/social/calendar-ics?type=home_game&id=${encodeURIComponent(String(event.id || ''))}`}
            className="cmd-btn cmd-btn-secondary basis-full h-10 flex items-center justify-center gap-2"
            style={{ textDecoration: 'none' }}
          >
            <Calendar className="w-4 h-4" />
            Add To Calendar (.ICS)
          </a>
        </div>
      )}
    </div>
  );
}

function MemberCard({ member, isHost, onMessage }) {
  return (
    <div className="flex items-center gap-3 p-3">
      <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center overflow-hidden">
        {/* 2026-07-25 audit fix: members API returns nested profiles:user_id
            (display_name, avatar_url) - flat fields were always undefined. */}
        {member.profiles?.avatar_url ? (
          <img src={member.profiles.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" />
        ) : (
          <Users className="w-5 h-5 text-[#22D3EE]" />
        )}
      </div>
      <div className="flex-1">
        <p className="font-medium text-white">{member.profiles?.display_name || 'Member'}</p>
        <p className="text-sm text-[#9FB3C8]">{member.role || 'Player'}</p>
      </div>
      {isHost && (
        <span className="px-2 py-1 bg-[#22D3EE]/10 text-[#22D3EE] text-xs font-medium rounded mr-2">
          Host
        </span>
      )}
      {onMessage && (
        <button
          onClick={() => onMessage(member.user_id)}
          className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
          title="Message Player"
        >
          <MessageSquare className="w-4 h-4 text-[#22D3EE]" />
        </button>
      )}
    </div>
  );
}

export default function HomeGameDetailPage() {
  const router = useRouter();
  const { id } = router.query;

  const [group, setGroup] = useState(null);
  const [events, setEvents] = useState([]);
  // Dan-fix/tournament-buildout: tournaments fetched separately via
  // rpc_hg_list_tournaments - independent of the commander events API
  // so we don't depend on it returning the new format/structure cols.
  const [tournaments, setTournaments] = useState([]);
  const [members, setMembers] = useState([]);
  const [userMembership, setUserMembership] = useState(null);
  const [rsvps, setRsvps] = useState({});
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [selectedRsvpEvent, setSelectedRsvpEvent] = useState(null);
  const [eventReviews, setEventReviews] = useState([]);
  const [reviewsAvgRating, setReviewsAvgRating] = useState(0);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [userReview, setUserReview] = useState(null);
  // bug-hunt-zero: in-flight guards. rsvpingRef is keyed-by-event so two
  // different events can rsvp in parallel, but the same event cannot be
  // double-clicked into a race. postingRef + reviewIdemRef + dmIdemRef
  // hold stable idempotency tokens for each respective handler.
  const rsvpingRef = useRef({});
  const postingRef = useRef(false);
  const joinOperation = useRef(null);
  if (!joinOperation.current) joinOperation.current = createHomeGameJoinOperation(makeIdemKey);
  const reviewIdemRef = useRef(makeIdemKey());
  const [posts, setPosts] = useState([]);
  const [newPost, setNewPost] = useState('');
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState('other');
  const [reportText, setReportText] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const reportOperations = useRef(new Map());
  const reportInFlight = useRef(false);
  const rsvpDialog = useAccessibleDialog({
    open: Boolean(selectedRsvpEvent),
    onClose: () => setSelectedRsvpEvent(null),
  });
  const shareDialog = useAccessibleDialog({
    open: showShareModal,
    onClose: () => setShowShareModal(false),
  });

  // Get current user ID from token on mount
  useEffect(() => {
    (async () => {
    const token = getAccessToken();

    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setCurrentUserId(payload.sub);
      } catch (e) {
        console.warn('Failed to decode token:', e);
      }
    }
    })();
  }, []);

  // Fetch group data
  const fetchGroup = useCallback(async () => {
      const controller = new AbortController();
      const { signal } = controller;
    if (!id) return;

    try {
      const token = getAccessToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const [groupRes, eventsRes, membersRes, postsRes] = await Promise.all([
        fetch(`/api/commander/home-games/groups/${id}`, { headers }),
        fetch(`/api/commander/home-games/events?group_id=${id}`, { headers }),
        fetch(`/api/commander/home-games/groups/${id}/members`, { headers }),
        fetch(`/api/commander/home-games/${id}/posts`, { headers }).catch(() => ({ ok: false }))
      ]);

      const groupData = await groupRes.json();
      const eventsData = await eventsRes.json();
      const membersData = await membersRes.json();

      if (groupData.success || groupData.group) {
        setGroup(groupData.group || groupData.data?.group);
      }
      if (eventsData.success || eventsData.events) {
        setEvents(eventsData.events || eventsData.data?.events || []);
      }

      // Dan-fix/tournament-buildout: parallel fetch of structured tournament
      // data via SECURITY DEFINER RPC. Non-fatal if it fails - the page still
      // renders with an empty tournaments list.
      try {
        const { data: trnData, error: trnErr } = await supabase
          .rpc('rpc_hg_list_tournaments', { p_group_id: id, p_include_past: false });
        if (!trnErr && Array.isArray(trnData)) {
          setTournaments(trnData);
        } else if (trnErr) {
          // audit 2026-08-14: rpc_hg_list_tournaments is STAFF-ONLY - it
          // raises NOT_GROUP_STAFF for every plain member, and this branch
          // used to "just leave it empty", so ordinary members always saw an
          // empty tournaments tab on their own group. The member-safe read,
          // rpc_hg_list_public_tournaments(p_group_id), existed in the
          // database with ZERO callers - built for exactly this case and
          // never wired. Fall back to it instead of shrugging.
          const staffDenied = /NOT_GROUP_STAFF/.test(trnErr.message || '');
          if (staffDenied) {
            const { data: pubData, error: pubErr } = await supabase
              .rpc('rpc_hg_list_public_tournaments', { p_group_id: id });
            if (!pubErr && Array.isArray(pubData)) {
              setTournaments(pubData);
            } else if (pubErr) {
              console.warn('[home-games/[id]] public tournaments fetch:', pubErr.message);
            }
          } else {
            console.warn('[home-games/[id]] tournaments fetch:', trnErr.message);
          }
        }
      } catch (trnErr) {
        console.warn('[home-games/[id]] tournaments fetch threw:', trnErr);
      }
      if (membersData.success || membersData.members) {
        setMembers(membersData.members || membersData.data?.members || []);
        // Check if current user is a member (using decoded token ID)
        const token = getAccessToken();
        let userId = null;
        if (token) {
          try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            userId = payload.sub;
          } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        }
        const membership = (membersData.members || []).find(m => m.user_id === userId);
        setUserMembership(membership);
      }

      // Posts/announcements
      if (postsRes.ok) {
        const postsData = await postsRes.json();
        if (postsData.success) {
          setPosts((postsData.data?.posts || postsData.posts || []).filter(post => post.is_hidden !== true));
        }
      }
    } catch (error) {
      console.warn('Failed to fetch group:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchGroup();
  }, [fetchGroup]);
  // Realtime listener - live updates for home-games/[id].js
  // v2 suffix forces WebSocket reconnect for sessions that opened before the
  // 2026-04-26 publication migration (realtime didn't include these tables).
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`hg-detail-v2:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_games', filter: `group_id=eq.${id}` }, (payload) => { fetchGroup(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_posts', filter: `group_id=eq.${id}` }, (payload) => { fetchGroup(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_members', filter: `group_id=eq.${id}` }, (payload) => { fetchGroup(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  // PERF 2026-08-24: stable identity for the effects below.
  // Both the RSVP channel and the review loader used to depend on `events`
  // itself. setEvents() inside fetchGroup() produces a NEW ARRAY every time, and
  // the RSVP channel's own callback calls fetchGroup() - so each RSVP tore the
  // WebSocket channel down and re-subscribed it, which is self-sustaining churn
  // rather than a subscription. Keying on the sorted id string means the effects
  // re-run only when the set of games actually changes.
  const gameIdsKey = useMemo(
    () => events.map(e => e.id).sort().join(','),
    [events]
  );

  // Realtime listener - rsvps (v2 suffix forces reconnect for stale sessions)
  useEffect(() => {
    if (!gameIdsKey) return;
    const ch = supabase
      .channel(`hg-rsvps-v2:group-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_rsvps', filter: `game_id=in.(${gameIdsKey})` }, (payload) => { fetchGroup(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, gameIdsKey]);

  // Fetch reviews for past events
  useEffect(() => {
    if (events.length === 0) return;
    const pastEvents = events.filter(e => new Date(e.scheduled_date) < new Date());
    if (pastEvents.length === 0) return;

    async function loadReviews() {
      setReviewsLoading(true);
      try {
        const allReviews = [];
        let totalRating = 0;
        let totalCount = 0;
        // Fetch reviews for up to 5 most recent past events
        // PERF 2026-08-24: these five requests are independent of one another
        // and were awaited one at a time, so the reviews block cost the SUM of
        // five round-trips. In parallel it costs the slowest one. allSettled so
        // a single failing event no longer discards the other four's reviews.
        const recentPast = pastEvents.slice(0, 5);
        const settled = await Promise.allSettled(
          recentPast.map(event =>
            fetch(`/api/commander/home-games/events/${event.id}/reviews`)
              .then(res => {
                if (!res.ok) throw new Error(`Request Failed (${res.status})`);
                return res.json();
              })
          )
        );
        for (const outcome of settled) {
          if (outcome.status !== 'fulfilled') continue;
          const data = outcome.value;
          if (data.success && data.data?.reviews) {
            allReviews.push(...data.data.reviews);
            totalRating += data.data.average_rating * data.data.total_reviews;
            totalCount += data.data.total_reviews;
          }
        }
        setEventReviews(allReviews);
        setReviewsAvgRating(totalCount > 0 ? Math.round((totalRating / totalCount) * 10) / 10 : 0);
      } catch (err) {
        console.warn('Load reviews error:', err);
      } finally {
        setReviewsLoading(false);
      }
    }
    loadReviews();
    // Keyed on the game id set, not the array identity - see gameIdsKey above.
    // Without this the five review fetches re-ran on every single RSVP.
  }, [gameIdsKey]);

  // An alert for a group without a social page links here with
  // ?lineupEvent=<event>&rsvpAction=<action>. This page has no lineup board,
  // so the link used to land on a page that asked nothing. Once the group,
  // its games and the viewer's membership are known, open the RSVP dialog
  // for an approved member (never the host, a past or a cancelled game), then
  // drop the parameters without a reload so a refresh does not reopen it.
  const alertIntentHandled = useRef(false);
  useEffect(() => {
    if (alertIntentHandled.current || loading || !group || typeof window === 'undefined') return;
    const intent = readAlertRsvpIntent(window.location.search);
    if (!intent) return;
    if (currentUserId == null && getAccessToken()) return; // identity still decoding
    alertIntentHandled.current = true;
    const decision = decideAlertRsvp({
      intent,
      events,
      isHost: Boolean(currentUserId) && group.owner_id === currentUserId,
      membershipStatus: userMembership?.status,
    });
    if (decision.open) setSelectedRsvpEvent(decision.event);
    window.history.replaceState(window.history.state, '', withoutAlertRsvpParams(window.location.pathname + window.location.search + window.location.hash));
  }, [loading, group, events, userMembership, currentUserId]);

  // Join group
  async function handleJoin() {
    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/home-games/${id}`);
      return;
    }

    // The database refuses a join request without the player age confirmation.
    try {
      await ensurePlayerAge(supabase, ageConfirmed);
    } catch (ageError) {
      toast.error(trustErrorMessage(ageError) || 'Confirm Your Age Before Joining.');
      return;
    }

    setJoining(true);
    try {
      await joinOperation.current.run(String(id), async (idempotencyKey) => {
      const res = await fetch(`/api/commander/home-games/groups/${id}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          // bug-hunt-zero/B-ID-3: idempotency. Server may dedupe on
          // (group_id, user_id); the header lets it deterministically
          // collapse retries of the same logical join attempt.
          'X-Idempotency-Key': idempotencyKey,
        }
      });

      // bug-hunt-zero/B-ID-1: surface server-side errors to the user.
      // The previous catch swallowed everything into console.warn, so
      // a failed join produced zero UI feedback - clicking the button
      // looked indistinguishable from a successful join.
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const serverMsg = trustErrorMessage(data) || data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || data?.message || '';
        throw new Error(serverMsg || `Couldn't Join - Please Try Again (${res.status})`);
      }
      const outcome = homeGameJoinOutcome(data);
      if (outcome.state === 'joined' || outcome.state === 'pending') toast.success(outcome.message);
      else toast.error(outcome.message);
      await fetchGroup();
      return outcome;
      });
    } catch (error) {
      console.warn('Join failed:', error);
      toast.error(error?.message || 'Your Request Could Not Be Confirmed. Review Your Membership Before Retrying.');
    } finally {
      setJoining(false);
    }
  }

  // RSVP to event
  // bug-hunt-zero/B-ID-3+4: in-flight guard (rsvpingRef keyed by event id)
  // prevents spam-click races that could trip the rsvp-capacity trigger in
  // weird ways (e.g. simultaneous yes-then-no leaving stale waitlist).
  // X-Idempotency-Key lets the server collapse a timeout-then-retry.
  async function handleRsvp(event, status, details = null) {
    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/home-games/${id}`);
      return false;
    }

    const key = String(event.id);
    if (rsvpingRef.current[key]) return false; // already in flight for this event
    rsvpingRef.current[key] = true;

    try {
      // Quick-RSVP buttons still send only the response. The full RSVP modal
      // additionally carries the guest party and host note all the way to the
      // Commander API instead of silently discarding those fields.
      const rsvpPayload = { response: status };
      if (details && typeof details === 'object') {
        rsvpPayload.bringing_guests = details.bringing_guests;
        rsvpPayload.guest_names = details.guest_names;
        rsvpPayload.message = details.message;
      }

      const res = await fetch(`/api/commander/home-games/events/${event.id}/rsvp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': makeIdemKey(),
        },
        body: JSON.stringify(rsvpPayload)
      });

      if (!res.ok) throw new Error(`Request Failed (${res.status})`);
      const data = await res.json();

      // Use the ACTUAL response returned by the server - the DB trigger
      // fn_hg_enforce_rsvp_capacity may silently downgrade 'yes' → 'waitlist'.
      // Never display the optimistic status; always reconcile with server value.
      const actualResponse = data.rsvp?.response || null;

      if (actualResponse) {
        setRsvps(prev => ({
          ...prev,
          [event.id]: data.rsvp || { response: actualResponse },
        }));
        if (actualResponse === 'waitlist' && status === 'yes') {
          // B14: game is full - player was auto-waitlisted
          const waitlistPos = data.rsvp?.waitlist_position || '';
          toast(waitlistPos
            ? `You're #${waitlistPos} On The Waitlist - The Game Is Full`
            : "You're On The Waitlist - The Game Is Full",
            { icon: '⏳' }
          );
        }
        fetchGroup();
        return true;
      } else if (data.error) {
        const errCode = data.error?.code || data.error;
        if (errCode === 'GAME_STARTED') {
          toast.error('This Game Started Already - Messaging The Host');
          setTimeout(() => {
            if (data.dm_url) router.push(data.dm_url);
          }, 1500);
        } else {
          toast.error(data.error?.message || data.error || 'Failed To RSVP');
        }
        return false;
      } else {
        // Fallback for older API shape
        if (data.success !== false) {
          fetchGroup();
          return true;
        }
        return false;
      }
    } catch (error) {
      console.warn('RSVP failed:', error);
      toast.error(error.message || 'Failed To RSVP');
      return false;
    } finally {
      // bug-hunt-zero/B-ID-3: always clear the in-flight marker for this event
      // so subsequent RSVP changes (e.g. yes → no after a server error) work.
      delete rsvpingRef.current[String(event.id)];
    }
  }

  // Start a direct message with a user
  // bug-hunt-zero/B-ID-5: same idempotency-key pattern as the manage page
  // (PR #317). If the server doesn't already dedupe by (host, target),
  // the header lets a future fix collapse retries deterministically.
  async function handleStartDm(targetUserId) {
    if (targetUserId === currentUserId) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}/dm-player`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': makeIdemKey(),
        },
        body: JSON.stringify({ target_user_id: targetUserId })
      });
      const data = await res.json();
      if (data.success && data.dm_url) {
        router.push(data.dm_url);
      } else {
        toast.error(data.error?.message || data.error || 'Failed To Start Message');
      }
    } catch (err) {
      console.warn('DM start failed:', err);
      toast.error('Failed To Start Message');
    }
  }

  // Copy the share-safe club code. The secret invite_code is intentionally
  // staff/manage-only and is withheld from member/public group responses.
  // bug-hunt-zero/B-ID-8: was silently failing in non-HTTPS / iframe / no-permission
  // contexts. The async path checks success and falls back to execCommand; total
  // failure shows the code so the user can copy manually.
  async function copyInviteCode() {
    const code = group?.club_code;
    if (!code) return;
    const ok = await safeCopyToClipboard(code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(`Couldn't Copy. Code: ${code}`);
    }
  }

  function openPostReport(post) {
    if (!reportOperations.current.has(post.id)) {
      const reportId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
          const random = Math.floor(Math.random() * 16);
          return (character === 'x' ? random : (random & 3) | 8).toString(16);
        });
      reportOperations.current.set(post.id, { id: reportId, unknown: false });
    }
    setReportTarget(post);
    setReportText('');
    setReportReason('other');
    setReportError(reportOperations.current.get(post.id).unknown
      ? 'This Report Has An Unconfirmed Outcome. Review With The Host Before Sending Another Report.' : '');
  }

  async function submitPostReport() {
    if (!reportTarget || reportInFlight.current) return;
    const operation = reportOperations.current.get(reportTarget.id);
    if (!operation || operation.unknown) return;
    reportInFlight.current = true;
    setReportBusy(true);
    try {
      const token = await getFreshAccessToken();
      if (!token) { setReportError('Sign In Again Before Submitting A Report.'); return; }
      const response = await fetch('/api/home-games/reports', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ group_id: id, post_id: reportTarget.id, report_id: operation.id,
          reason_category: reportReason, reason_text: reportText }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 201 && data.success === true && data.report_id === operation.id) {
        toast.success('Report Submitted For Moderation.');
        setReportTarget(null);
      } else if (response.status >= 400 && response.status < 500) {
        setReportError(typeof data.error === 'string' ? data.error : 'This Report Was Not Accepted.');
      } else {
        operation.unknown = true;
        setReportError('Report Submission Could Not Be Confirmed. Review With The Host Before Sending Another Report.');
      }
    } catch (_error) {
      operation.unknown = true;
      setReportError('Report Submission Could Not Be Confirmed. Review With The Host Before Sending Another Report.');
    } finally {
      reportInFlight.current = false;
      setReportBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="cmd-page flex items-center justify-center" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <main className="text-center">
          <h1 className="text-xl font-semibold text-white mb-2">Loading Home Game</h1>
          <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto" aria-hidden="true" />
        </main>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3">
            <h1 className="text-lg font-bold text-white">Home Game Details</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12 text-center">
          <Home className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-xl font-semibold text-white mb-2">Group Not Found</h2>
          <p className="text-[#9FB3C8]">This Home Game Is No Longer Available, Or You Do Not Have Access To It.</p>
          <button
            type="button"
            onClick={() => router.push('/hub/commander/home-games')}
            className="mt-4 cmd-btn cmd-btn-primary"
          >
            Back To Home Games
          </button>
        </main>
      </div>
    );
  }

  // 2026-07-25 audit fix: commander_home_groups rows have owner_id, not
  // host_id - the old comparison made isHost always false for the owner.
  const isHost = group.owner_id === currentUserId;
  // audit 2026-08-14: was `!!userMembership` - ANY row counted, so pending,
  // declined and BANNED users unlocked every member-only block on this page.
  // manage.js, vouch.js and the DB helper all require status === 'approved'.
  const isMember = userMembership?.status === 'approved';
  // A row that exists but is not approved still matters for the join button:
  const isPendingMember = userMembership?.status === 'pending';

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title={group?.name ? `${group.name} - Commander Home Game` : 'Home Game Details'}
        description={(() => {
          const place = [group?.city, group?.state].filter(Boolean).join(', ');
          const stakes = group?.default_stakes ? ` ${group.default_stakes}` : '';
          const gameType = group?.default_game_type ? ` ${String(group.default_game_type).toUpperCase()}` : '';
          const nextEv = Array.isArray(events) && events.length > 0 ? events[0] : null;
          const seatsTxt = nextEv?.max_players
            ? ` Next Game: ${nextEv.rsvp_seats ?? nextEv.rsvp_yes ?? 0}/${nextEv.max_players} Seats.`
            : '';
          return `${group?.name || 'Poker Home Game'}${place ? ` In ${place}` : ''}.${gameType}${stakes}.${seatsTxt} Exact Address Revealed After Host Approval.`.slice(0, 300);
        })()}
        ogImage={group?.cover_photo_url || group?.profile_photo_url || undefined}
        canonical={id ? `/hub/commander/home-games/${encodeURIComponent(String(id))}` : undefined}
        noindex={Boolean(group?.is_private)}
      />

      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* Header */}
        <div className="cmd-back-row">
          <button className="cmd-back-link"
            type="button"
            onClick={() => router.push('/hub/commander/home-games')}
            aria-label="Back To Home Games"
            >
            <ArrowLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar sticky top-0 z-40">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="font-bold text-white">{group.name}</h1>
                <p className="text-sm text-[#9FB3C8]">{members.length} Members</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                aria-label="Share Home Game"
              >
                <Share2 className="w-5 h-5 text-[#9FB3C8]" />
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={() => router.push(`/hub/commander/home-games/${id}/manage`)}
                  className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                  aria-label="Manage Home Game"
                >
                  <Settings className="w-5 h-5 text-[#9FB3C8]" />
                </button>
              )}
              {!isHost && isMember && (
                <button
                  type="button"
                  onClick={() => handleStartDm(group.owner_id)} // 2026-07-25 audit fix: owner_id, not host_id
                  className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                  title="Message Host"
                  aria-label="Message Host"
                >
                  <MessageSquare className="w-5 h-5 text-[#22D3EE]" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
          {/* Group Info */}
          <div className="cmd-panel p-6">
            <div className="flex items-start gap-4 mb-4">
              <div className="w-16 h-16 rounded-xl bg-[#22D3EE]/10 flex items-center justify-center">
                <Home className="w-8 h-8 text-[#22D3EE]" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-bold text-white">{group.name}</h2>
                {group.description && (
                  <p className="text-[#9FB3C8] mt-1">{group.description}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <MapPin className="w-4 h-4" />
                <span>{group.city}, {group.state}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <DollarSign className="w-4 h-4" />
                <span>{group.stakes || '$1/$2'}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <Users className="w-4 h-4" />
                <span>{group.max_players} Max</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <Clock className="w-4 h-4" />
                <span>{group.game_type?.toUpperCase() || 'NLHE'}</span>
              </div>
            </div>

            {/* pending members must not see a second Join button */}
            {!isMember && !isPendingMember && (
              <div className="mb-2"><AgeConfirmation checked={ageConfirmed} onChange={setAgeConfirmed} /></div>
            )}
            {!isMember && !isPendingMember && (
              <button
                onClick={handleJoin}
                disabled={joining || !ageConfirmed}
                className="cmd-btn cmd-btn-primary w-full h-12 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {joining ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <UserPlus className="w-5 h-5" />
                    {group.requires_approval ? 'Request To Join' : 'Join Group'}
                  </>
                )}
              </button>
            )}

            {isMember && !isHost && (
              <div className="flex items-center gap-2 p-3 bg-[#86DAFF]/10 rounded-lg">
                <Check className="w-5 h-5 text-[#86DAFF]" />
                <span className="text-[#86DAFF] font-medium">You Are A Member</span>
              </div>
            )}
            {currentUserId && !isHost && (
              <div className="mt-2"><ReportHomeGame groupId={group.id || id} target="host" /></div>
            )}
          </div>

          {/* Tournaments (host mode = Edit + Cancel buttons).
              Edit navigates to the manage page; Cancel calls cancel_home_game
              directly. Tournament IDs that surface here ARE filtered out of
              the cash-games list below so they don't appear twice. */}
          <TournamentList
            tournaments={tournaments}
            // 2026-07-25 audit fix: host mode (Edit/Cancel controls) only for
            // the group owner - plain members get the read-only player view.
            mode={isHost ? 'host' : 'player'}
            title="Upcoming Tournaments"
            onEdit={() => router.push(`/hub/commander/home-games/${id}/manage?tab=tournaments`)}
            onCancel={async (t) => {
              try {
                const { error: cancelErr } = await supabase.rpc('cancel_home_game', {
                  p_game_id: t.id,
                  p_caller_user_id: currentUserId,
                  p_reason: 'Cancelled by host from group detail page',
                });
                if (cancelErr) throw cancelErr;
                toast.success(`"${t.name}" Cancelled`);
                fetchGroup();
              } catch (ex) {
                toast.error(ex?.message || 'Failed To Cancel Tournament');
              }
            }}
          />

          {/* Upcoming Events */}
          <div>
            <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#22D3EE]" />
              Upcoming Games
            </h3>

            {/* Filter out events that are already represented in the
                tournament list above (matched by id) to avoid double-render. */}
            {(() => {
              const tournamentIds = new Set((tournaments || []).map((t) => t.id));
              const cashEvents = (events || []).filter(
                (e) => e.format !== 'tournament' && !tournamentIds.has(e.id)
              );
              if (cashEvents.length === 0) {
                return (
                  <div className="cmd-panel p-8 text-center">
                    <Calendar className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
                    <p className="text-[#9FB3C8]">No Upcoming Games Scheduled</p>
                  </div>
                );
              }
              return (
                <div className="space-y-3">
                  {cashEvents.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      onRsvp={(evt, status) => {
                        if (status) {
                          handleRsvp(evt, status);
                        } else {
                          setSelectedRsvpEvent(evt);
                        }
                      }}
                      userRsvp={
                        (typeof rsvps[event.id] === 'object'
                          ? rsvps[event.id]?.response
                          : rsvps[event.id])
                        || (typeof event.user_rsvp === 'object'
                          ? event.user_rsvp?.response
                          : event.user_rsvp)
                      }
                    />
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Members */}
          <div>
            <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
              <Users className="w-5 h-5 text-[#22D3EE]" />
              Members ({members.length})
            </h3>

            <div className="cmd-panel divide-y divide-[#445E77]">
              {members.map((member) => (
                <MemberCard
                  key={member.id}
                  member={member}
                  // 2026-07-25 audit fix: owner_id, not host_id
                  isHost={member.user_id === group.owner_id}
                  onMessage={member.user_id !== currentUserId ? () => handleStartDm(member.user_id) : undefined}
                />
              ))}
            </div>
          </div>

          {/* Group Posts/Announcements */}
          {isMember && (
            <div>
              <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#22D3EE]" />
                Posts
              </h3>

              {/* New post form */}
              <div className="cmd-panel p-4 mb-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPost}
                    onChange={(e) => setNewPost(e.target.value)}
                    placeholder="Share An Update With The Group..."
                    className="flex-1 h-10 px-3 cmd-input"
                  />
                  <button
                    onClick={async () => {
                      // bug-hunt-zero/B-ID-2: post creation was silently failing.
                      // Previous code never checked res.ok, so a 4xx/5xx cleared
                      // the input box and called fetchGroup() - to the user it
                      // looked like a successful post that mysteriously vanished.
                      if (!newPost.trim()) return;
                      if (postingRef.current) return; // block double-tap
                      postingRef.current = true;
                      const content = newPost.trim();
                      try {
                        const token = getAccessToken();
                        const res = await fetch(`/api/commander/home-games/${id}/posts`, {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${token}`,
                            'X-Idempotency-Key': makeIdemKey(),
                          },
                          body: JSON.stringify({ content })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || data.error) {
                          const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Post (${res.status})`;
                          throw new Error(msg);
                        }
                        setNewPost('');
                        fetchGroup();
                      } catch (err) {
                        console.warn('Post failed:', err);
                        toast.error(err && err.message ? err.message : 'Failed To Post');
                      } finally {
                        postingRef.current = false;
                      }
                    }}
                    disabled={!newPost.trim()}
                    className="cmd-btn cmd-btn-primary px-4 disabled:opacity-50"
                  >
                    Post
                  </button>
                </div>
              </div>

              {/* Posts list */}
              {posts.length > 0 && (
                <div className="space-y-2">
                  {posts.slice(0, 5).map((post) => (
                    <div key={post.id} className="cmd-panel p-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-white text-sm">{post.author_name || 'Member'}</span>
                        <span className="text-xs text-[#9FB3C8]">
                          {new Date(post.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-[#C0CDE0]">{post.content}</p>
                      {post.author_id !== currentUserId && (
                        <button type="button" onClick={() => openPostReport(post)} className="cmd-btn cmd-btn-secondary min-h-[44px] mt-3 px-3" aria-label="Report This Home Game Post">
                          Report Post
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Leave a Review */}
          {isMember && events.some(e => new Date(e.scheduled_date) < new Date()) && !userReview && (
            <div>
              <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
                <Star className="w-5 h-5 text-[#22D3EE]" />
                Leave A Review
              </h3>
              <PlayerRating
                event={events.find(e => new Date(e.scheduled_date) < new Date())}
                isLoading={reviewSubmitting}
                existingReview={userReview}
                onSubmit={async (reviewData) => {
                  setReviewSubmitting(true);
                  try {
                    const pastEvent = events.find(e => new Date(e.scheduled_date) < new Date());
                    if (!pastEvent) return;
                    const token = getAccessToken();
                    const res = await fetch(`/api/commander/home-games/events/${pastEvent.id}/reviews`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                        // bug-hunt-zero/B-ID-6: idempotency for the review POST.
                        // Stable across retries until the server settles (2xx/4xx);
                        // network/5xx keep the token so the retry stays deduped.
                        'X-Idempotency-Key': reviewIdemRef.current,
                      },
                      body: JSON.stringify(reviewData)
                    });
                    if (res.ok || (res.status >= 400 && res.status < 500)) {
                      reviewIdemRef.current = makeIdemKey();
                    }
                    if (!res.ok) {
                      const errData = await res.json().catch(() => ({}));
                      const msg = errData?.error?.message || (typeof errData?.error === 'string' ? errData.error : '') || `Couldn't Submit Review (${res.status})`;
                      throw new Error(msg);
                    }
                    const data = await res.json();
                    if (data.success) {
                      setUserReview(reviewData);
                      toast.success('Review Submitted');
                    }
                  } catch (err) {
                    console.warn('Submit review error:', err);
                    toast.error(err && err.message ? err.message : 'Failed To Submit Review');
                  } finally {
                    setReviewSubmitting(false);
                  }
                }}
              />
            </div>
          )}

          {/* Event Reviews */}
          <div>
            <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
              <Star className="w-5 h-5 text-[#22D3EE]" />
              Reviews
              {reviewsAvgRating > 0 && (
                <span className="text-sm text-[#9FB3C8] ml-1">
                  ({reviewsAvgRating} Avg)
                </span>
              )}
            </h3>

            {reviewsLoading ? (
              <div className="cmd-panel p-6 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE] mx-auto" />
              </div>
            ) : eventReviews.length === 0 ? (
              <div className="cmd-panel p-8 text-center">
                <MessageSquare className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
                <p className="text-[#9FB3C8]">No Reviews Yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                {eventReviews.map((review) => (
                  <div key={review.id} className="cmd-panel p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#22D3EE]/10 flex items-center justify-center">
                          {review.profiles?.avatar_url ? (
                            <img src={review.profiles.avatar_url} alt="" width={32} height={32} loading="lazy" decoding="async" className="w-8 h-8 rounded-full object-cover" />
                          ) : (
                            <Users className="w-4 h-4 text-[#22D3EE]" />
                          )}
                        </div>
                        <span className="font-medium text-white text-sm">
                          {review.is_anonymous ? 'Anonymous' : (review.profiles?.display_name || 'Player')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-4 h-4 ${s <= review.rating ? 'text-[#22D3EE] fill-[#22D3EE]' : 'text-[#8FA6BE]'}`}
                          />
                        ))}
                      </div>
                    </div>
                    {review.comment && (
                      <p className="text-sm text-[#CBD5E1]">{review.comment}</p>
                    )}
                    <p className="text-xs text-[#9FB3C8] mt-2">
                      {new Date(review.created_at).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      <CasinoActionDialog open={Boolean(reportTarget)} title="Report Home Game Post"
        eyebrow="Player Safety" message="Reports Enter The Existing Moderation Queue. Reporting Does Not Automatically Remove A Post."
        confirmLabel="Submit Report" busy={reportBusy}
        confirmDisabled={reportText.trim().length < 5 || reportOperations.current.get(reportTarget?.id)?.unknown === true}
        onClose={() => setReportTarget(null)} onConfirm={submitPostReport}>
        <label htmlFor="home-game-report-category" className="block text-sm text-white mb-2">Concern</label>
        <select id="home-game-report-category" value={reportReason} onChange={event => setReportReason(event.target.value)}>
          <option value="other">Content Or Behavior Concern</option>
          <option value="illegal">Illegal Activity</option>
          <option value="self_harm">Self-Harm Concern</option>
          <option value="doxxing">Private Information Exposed</option>
        </select>
        <label htmlFor="home-game-report-details" className="block text-sm text-white mt-4 mb-2">Describe The Concern</label>
        <textarea id="home-game-report-details" value={reportText} onChange={event => setReportText(event.target.value)} maxLength={2000} />
        {reportError ? <p className="text-sm text-red-300 mt-3" role="alert">{reportError}</p> : null}
      </CasinoActionDialog>

      {/* RSVP Modal */}
      {selectedRsvpEvent && (
        <div
          ref={rsvpDialog.dialogRef}
          className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
          data-pnm-home-games="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-game-rsvp-title"
          tabIndex={-1}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedRsvpEvent(null);
          }}
        >
          <div className="cmd-panel cmd-corner-lights w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 id="home-game-rsvp-title" className="text-lg font-semibold text-white">RSVP To Game</h3>
              <button
                ref={rsvpDialog.initialFocusRef}
                type="button"
                onClick={() => setSelectedRsvpEvent(null)}
                className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                aria-label="Close RSVP Dialog"
              >
                <X className="w-5 h-5 text-[#9FB3C8]" />
              </button>
            </div>
            <RsvpForm
              event={{
                ...selectedRsvpEvent,
                rsvp_yes: selectedRsvpEvent.rsvp_yes ?? selectedRsvpEvent.rsvp_count ?? 0,
                allow_guests: selectedRsvpEvent.allow_guests === true,
                guest_limit: selectedRsvpEvent.guest_limit
              }}
              currentRsvp={(() => {
                const localRsvp = rsvps[selectedRsvpEvent.id];
                if (localRsvp && typeof localRsvp === 'object') return localRsvp;
                if (localRsvp) return { response: localRsvp };
                if (selectedRsvpEvent.user_rsvp && typeof selectedRsvpEvent.user_rsvp === 'object') {
                  return selectedRsvpEvent.user_rsvp;
                }
                return selectedRsvpEvent.user_rsvp
                  ? { response: selectedRsvpEvent.user_rsvp }
                  : null;
              })()}
              onSubmit={async (rsvpData) => {
                const saved = await handleRsvp(selectedRsvpEvent, rsvpData.response, rsvpData);
                if (saved) setSelectedRsvpEvent(null);
              }}
              onClose={() => setSelectedRsvpEvent(null)}
            />
          </div>
        </div>
      )}

      {/* Share Modal */}
      {showShareModal && (
        <div
          ref={shareDialog.dialogRef}
          className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
          data-pnm-home-games="true"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-game-share-title"
          aria-describedby="home-game-share-description"
          tabIndex={-1}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowShareModal(false);
          }}
        >
          <div className="cmd-panel cmd-corner-lights w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 id="home-game-share-title" className="text-lg font-semibold text-white">Share Home Game</h3>
              <button
                ref={shareDialog.initialFocusRef}
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                aria-label="Close Share Dialog"
              >
                <X className="w-5 h-5 text-[#9FB3C8]" />
              </button>
            </div>

            <p id="home-game-share-description" className="text-sm text-[#9FB3C8] mb-4">
              Share This Club Code With Players Who Want To Request Access
            </p>

            {/* club_code is safe for member/public sharing. Never fall back to
                the staff-only invite_code on this generally visible surface. */}
            {group.club_code ? (
              <div className="flex items-center gap-2 p-4 bg-[#0D192E] rounded-lg mb-4">
                <span className="flex-1 text-center text-2xl font-mono font-bold text-white tracking-wider">
                  {group.club_code}
                </span>
                <button
                  type="button"
                  onClick={copyInviteCode}
                  className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
                  aria-label={copied ? 'Club Code Copied' : 'Copy Club Code'}
                >
                  {copied ? (
                    <Check className="w-5 h-5 text-[#86DAFF]" />
                  ) : (
                    <Copy className="w-5 h-5 text-[#9FB3C8]" />
                  )}
                </button>
              </div>
            ) : (
              <div className="p-4 bg-[#0D192E] rounded-lg mb-4">
                <p className="text-sm text-[#9FB3C8] text-center">
                  This Group Does Not Have A Shareable Club Code Yet. Ask The Host For Access.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowShareModal(false)}
              className="cmd-btn cmd-btn-secondary w-full h-12"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
    </CommanderPageShell>
  );
}

HomeGameDetailPage.getLayout = commanderPageLayout;
