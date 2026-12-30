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
import PlayerRating, { REVIEW_CATEGORIES } from '../../../../src/components/commander/home-games/PlayerRating';
import { supabase } from '../../../../src/lib/supabase';
import { ensureAuthReady, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { toast } from '../../../../src/stores/toastStore';
import { safeCopyToClipboard } from '../../../../src/lib/clipboard';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import useAccessibleDialog from '../../../../src/hooks/useAccessibleDialog';
import { homeGameJoinOutcome, createHomeGameJoinOperation } from '../../../../src/lib/home-games/joinOutcome.mjs';
import AgeConfirmation from '../../../../src/components/home-games/AgeConfirmation';
import ReportHomeGame from '../../../../src/components/home-games/ReportHomeGame';
import PaymentSafetyNotice from '../../../../src/components/home-games/PaymentSafetyNotice';
import { ensurePlayerAge } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';
import CasinoActionDialog from '../../../../src/components/poker-near-me/CasinoActionDialog';
import { gameClock, gameIsPast, myReply, splitGames } from '../../../../src/lib/home-games/playerSchedule.mjs';
import { MAY_HAVE_CHANGED, isNoAnswer, readFailure } from '../../../../src/lib/home-games/keepLastRead.mjs';
import dynamic from 'next/dynamic';

const HomeCommunity = dynamic(() => import('../../../../src/components/home-games/HomeCommunity'), { ssr: false });
const MembershipCheck = dynamic(() => import('../../../../src/components/home-games/MembershipCheck'), { ssr: false });
const HomeGameLineup = dynamic(() => import('../../../../src/components/home-games/HomeGameLineup'), {
  ssr: false,
  loading: () => <p role="status">Loading Game Lineup…</p>,
});

// Phase 41/bug-hunt-zero: idempotency-token generator. Used on every
// state-changing POST in this page so a timeout-then-retry doesn't
// double-create the row server-side once the API honors the header.
function makeIdemKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'idem_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function EventCard({ event, onRsvp, userRsvp }) {
  const eventDate = gameClock(event);
  const isPast = gameIsPast(event);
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
        <span>{event.stakes || 'Stakes Not Set'}</span>
        <span className="text-[#8FA6BE]">|</span>
        <span>{event.game_type?.toUpperCase() || 'NLHE'}</span>
      </div>

      {!isPast && (
        <div className="flex flex-wrap gap-2">
          {userRsvp === 'yes' || userRsvp === 'waitlist' ? (
            <>
              <button
                onClick={() => onRsvp?.(event, 'no')}
                className="cmd-btn cmd-btn-secondary flex-1 h-10"
              >
                Cancel
              </button>
              <div className="flex-1 h-10 bg-[#86DAFF]/10 text-[#86DAFF] font-medium rounded-lg flex items-center justify-center gap-2">
                <Check className="w-4 h-4" />
                {userRsvp === 'waitlist' ? 'Waitlisted' : 'Going'}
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
                className="cmd-btn cmd-btn-primary flex-1 min-h-11"
              >
                {isFull ? 'Join Waitlist' : "I'm In"}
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
  const localeApi = usePlayerLocale({});
  const tx = (key, fallback, vars = null) =>
    typeof localeApi?.t === 'function' ? localeApi.t(key, vars) : fallback;

  const [group, setGroup] = useState(null);
  const [events, setEvents] = useState([]);
  // Dan-fix/tournament-buildout: tournaments fetched separately via
  // rpc_hg_list_tournaments - independent of the commander events API
  // so we don't depend on it returning the new format/structure cols.
  const [tournaments, setTournaments] = useState([]);
  const [members, setMembers] = useState([]);
  const [userMembership, setUserMembership] = useState(null);
  const [openCard,setOpenCard] = useState('');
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
  const [reviewsSaved, setReviewsSaved] = useState([]); // Games reviewed on this visit.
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

  // Fetch group data. Realtime events, RSVPs and posts all call this again, so
  // only the newest read may write, and a refresh that got no answer keeps the
  // room it already showed (keepLastRead.mjs). A refusal still clears it.
  const reading = useRef(0);
  const verified = useRef(null); // The account and room now on the screen.
  const [stale, setStale] = useState(false);
  const [unanswered, setUnanswered] = useState(false);
  const fetchGroup = useCallback(async () => {
    if (!id) return;
    const seq = ++reading.current;
    const clear = () => {
      verified.current = null;
      setGroup(null);
      setEvents([]);
      setTournaments([]);
      setMembers([]);
      setUserMembership(null);
      setPosts([]);
      setRsvps({});
      setStale(false);
    };
    try {
      const user = await ensureAuthReady(supabase);
      if (seq !== reading.current) return;
      const key = `${id}:${user?.id || ''}`;
      if (verified.current && verified.current !== key) {
        clear();
        setLoading(true);
      }
      setCurrentUserId(user?.id ?? null);
      const token = user?.id ? await getFreshAccessToken() : null;
      if (user?.id && !token && (verified.current || !navigator.onLine)) throw readFailure({}, 'Session Not Refreshed');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const read = async (request) => {
        const res = await request;
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) throw Object.assign(new Error('Unreadable Answer'), { status: res.ok ? 502 : res.status });
        return body;
      };

      const [groupRead, eventsRead, membersRead, postsRead] = await Promise.allSettled([
        read(fetch(`/api/commander/home-games/groups/${id}`, { headers })),
        read(fetch(`/api/commander/home-games/events?group_id=${id}`, { headers })),
        read(fetch(`/api/commander/home-games/groups/${id}/members`, { headers })),
        read(fetch(`/api/commander/home-games/${id}/posts`, { headers }))
      ]);
      if (seq !== reading.current) return;

      if (groupRead.status === 'rejected') throw groupRead.reason;
      const groupData = groupRead.value;
      const room = groupData.group || groupData.data?.group;
      if (!room) throw Object.assign(new Error('Group Not Found'), { status: 404 });
      setGroup(room);
      verified.current = key;
      setUnanswered(false);

      // Each list keeps what it last showed when its own read got no answer,
      // and empties when it was refused.
      const lists = [
        [eventsRead, body => {
          const games = body.events || body.data?.events || [];
          setEvents(games);
          // The server now says what this player answered: stop overriding it.
          setRsvps(prev => Object.fromEntries(Object.entries(prev).filter(
            ([gameId]) => !games.some(game => String(game.id) === gameId && myReply(game)))));
        }, () => setEvents([])],
        [membersRead, body => setMembers(body.members || body.data?.members || []), () => setMembers([])],
        [postsRead, body => setPosts((body.data?.posts || body.posts || []).filter(post => post.is_hidden !== true)), () => setPosts([])],
      ];
      let missed = false;
      for (const [result, show, empty] of lists) {
        if (result.status === 'fulfilled') show(result.value);
        else if (isNoAnswer(result.reason)) missed = true;
        else empty();
      }
      setStale(missed);
      const roster = membersRead.status === 'fulfilled' ? (membersRead.value.members || membersRead.value.data?.members || []) : null;
      // The group read carries the caller's own membership, pending included.
      // The roster lists approved members only, so a player waiting for the
      // host was shown the join form again.
      if ('my_membership' in groupData) setUserMembership(groupData.my_membership || null);
      else if (roster) setUserMembership(user?.id ? roster.find(m => m.user_id === user.id) || null : null);

      // Dan-fix/tournament-buildout: parallel fetch of structured tournament
      // data via SECURITY DEFINER RPC. Non-fatal if it fails - the page still
      // renders with an empty tournaments list.
      try {
        const { data: trnData, error: trnErr } = await supabase
          .rpc('rpc_hg_list_tournaments', { p_group_id: id, p_include_past: false });
        if (seq !== reading.current) return;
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
            if (seq !== reading.current) return;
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
    } catch (error) {
      if (seq !== reading.current) return;
      console.warn('Failed to fetch group:', error?.message || error);
      if (!isNoAnswer(error)) {
        setUnanswered(false);
        clear();
      } else if (verified.current) setStale(true);
      else setUnanswered(true);
    } finally {
      if (seq === reading.current) setLoading(false);
    }
  }, [id]);

  // A read that got no answer is asked again until one arrives; resyncs on foreground return.
  useEffect(() => {
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !document.hidden) {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) fetchGroup();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (!stale && !unanswered) {
      return () => {
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', onVisibility);
        }
      };
    }
    const again = () => {
      if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || document.hidden)) return;
      if (navigator.onLine) fetchGroup();
    };
    const timer = setInterval(again, 10000);
    window.addEventListener('online', again);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', again);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [stale, unanswered, fetchGroup]);

  useEffect(() => {
    fetchGroup();
  }, [fetchGroup]);
  // This page opens a seat from ?lineupEvent=. Links shared before 2026-12-30
  // carried ?seatEvent=, which only the public page reads; send them on.
  const oldSeatLink = typeof router.query.seatEvent === 'string' ? router.query.seatEvent : '';
  useEffect(() => {
    if (!id || !oldSeatLink || router.query.lineupEvent) return;
    router.replace(`/hub/commander/home-games/${encodeURIComponent(id)}?lineupEvent=${encodeURIComponent(oldSeatLink)}#lineup`);
  }, [id, oldSeatLink]);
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

  // The old topic may still be leaving when the set of games changes, and a
  // leaving channel cannot be subscribed again: each one gets its own topic.
  const rsvpChannels = useRef(0);
  // Realtime listener - rsvps (v2 suffix forces reconnect for stale sessions)
  useEffect(() => {
    if (!gameIdsKey) return;
    const ch = supabase
      .channel(`hg-rsvps-v2:group-${id}:${++rsvpChannels.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_rsvps', filter: `game_id=in.(${gameIdsKey})` }, (payload) => { fetchGroup(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, gameIdsKey]);

  // What is next and what is over, by date in the room's own zone, whatever
  // order the server sent. The review is for the latest game this player said
  // yes to: the first past game of an ascending list was the oldest one ever
  // played, which most members never attended, so every review was refused.
  const { upcoming, past } = useMemo(() => splitGames(events), [events]);
  // Only a finished game that somebody else hosted can be reviewed. The review
  // reminder names its game (?review=), which wins over the latest one.
  const canReview = e => myReply(e)?.response === 'yes' && e.status === 'completed' && (!currentUserId || e.host_id !== currentUserId);
  const askedReview = typeof router.query?.review === 'string' ? router.query.review : '';
  const attended = past.find(e => e.id === askedReview && canReview(e)) || past.find(canReview) || null;
  const reviewKey = [...new Set([...past.slice(0, 5).map(e => e.id), attended?.id].filter(Boolean))].join(',');

  // Fetch reviews for past events
  useEffect(() => {
    if (!reviewKey) return;
    let active = true;

    async function loadReviews() {
      setReviewsLoading(true);
      const token = (await getFreshAccessToken()) || getAccessToken();
      const reviewHeaders = token ? { Authorization: `Bearer ${token}` } : {};
      // PERF 2026-08-24: these requests are independent of one another
      // and were awaited one at a time, so the reviews block cost the SUM of
      // five round-trips. In parallel it costs the slowest one. allSettled so
      // a single failing event no longer discards the other four's reviews.
      const settled = await Promise.allSettled(
        reviewKey.split(',').map(gameId =>
          fetch(`/api/commander/home-games/events/${encodeURIComponent(gameId)}/reviews`, {
            headers: reviewHeaders,
          })
            .then(res => {
              if (!res.ok) throw new Error(`Request Failed (${res.status})`);
              return res.json();
            })
            .then(body => ({ gameId, body }))
        )
      );
      if (!active) return;
      const allReviews = [];
      let totalRating = 0;
      let totalCount = 0;
      for (const outcome of settled) {
        if (outcome.status !== 'fulfilled') continue;
        const { gameId, body: data } = outcome.value;
        if (data.success && data.data?.reviews) {
          allReviews.push(...data.data.reviews.map(review => ({ ...review, game_id: gameId })));
          totalRating += data.data.average_rating * data.data.total_reviews;
          totalCount += data.data.total_reviews;
        }
      }
      setEventReviews(allReviews);
      setReviewsAvgRating(totalCount > 0 ? Math.round((totalRating / totalCount) * 10) / 10 : 0);
      setReviewsLoading(false);
    }
    loadReviews();
    return () => { active = false; };
    // Keyed on the games themselves, not the array identity, so an RSVP does
    // not re-run these fetches.
  }, [reviewKey, reviewsSaved]);

  const showReview = Boolean(userMembership?.status === 'approved' && attended && !reviewsSaved.includes(attended.id)
    && !eventReviews.some(r => r.game_id === attended.id && r.reviewer_id === currentUserId));
  // A player who came from the reminder came for this form, once.
  const reviewSection = useRef(null);
  const reviewAsked = useRef('');
  useEffect(() => {
    if (loading || reviewsLoading || !showReview || attended.id !== askedReview || reviewAsked.current === askedReview) return;
    if (!reviewSection.current) return; // Not on the page yet: the next render asks again.
    reviewAsked.current = askedReview;
    reviewSection.current.scrollIntoView({ block: 'start' });
  }, [loading, showReview, reviewsLoading, attended?.id, askedReview]);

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

      const data = await res.json();
      if (!res.ok || data?.success === false || data?.error) {
        const reason = data?.error?.message || data?.error;
        if (res.status < 500 && typeof reason === 'string') {
          toast.error(reason);
          return false;
        }
        throw new Error('RSVP Unconfirmed');
      }

      // Use the ACTUAL response returned by the server - the DB trigger
      // fn_hg_enforce_rsvp_capacity may silently downgrade 'yes' → 'waitlist'.
      // Never display the optimistic status; always reconcile with server value.
      const actualResponse = data.rsvp?.response || null;

      if (['yes', 'maybe', 'no', 'waitlist'].includes(actualResponse)) {
        setRsvps(prev => ({
          ...prev,
          [event.id]: data.rsvp || { response: actualResponse },
        }));
        if (actualResponse === 'waitlist' && status === 'yes') {
          // B14: game is full - player was auto-waitlisted
          const waitlistPos = data.rsvp?.waitlist_position || '';
          toast.info(waitlistPos
            ? `You're #${waitlistPos} On The Waitlist - The Game Is Full`
            : "You're On The Waitlist - The Game Is Full"
          );
        }
        fetchGroup();
        return true;
      }
      throw new Error('RSVP Unconfirmed');
    } catch {
      toast.error('RSVP Unconfirmed. Check Your Game Before Trying Again.');
      fetchGroup();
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
  const dmBusy = useRef(false);
  const [messaging, setMessaging] = useState(false);
  async function handleStartDm(targetUserId) {
    if (!targetUserId || targetUserId === currentUserId || dmBusy.current ||
        stale || group.id !== id || (!isHost && !isMember)) return;
    dmBusy.current = true;
    setMessaging(true);
    const origin = router.asPath;
    try {
      // The roster RPC accepts owners and admins only. Members use the
      // same personal conversation and request rules as the public room.
      const roster = isHost || (userMembership?.role === 'admin' && targetUserId !== group.owner_id);
      const token = await getFreshAccessToken();
      if (!token || (await ensureAuthReady(supabase))?.id !== currentUserId) {
        toast.error('Sign In Again To Send A Message');
        return;
      }
      if (router.asPath !== origin) return;
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Idempotency-Key': makeIdemKey(),
      };
      const res = roster
        ? await fetch(`/api/commander/home-games/groups/${id}/dm-player`, {
            method: 'POST', headers, body: JSON.stringify({ target_user_id: targetUserId }),
          })
        : await fetch('/api/messenger/start-conversation', {
            method: 'POST', headers, body: JSON.stringify({ otherUserId: targetUserId }),
          });
      const data = await res.json();
      if (router.asPath !== origin || (await ensureAuthReady(supabase))?.id !== currentUserId) return;
      const conversation = roster ? data?.conversation_id : data?.conversationId;
      if (!res.ok || data?.success !== true || data.error || typeof conversation !== 'string' ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(conversation)) {
        toast.error('Could Not Start Message. Check Your Access And Try Again.');
        return;
      }
      await router.push('/hub/messenger?conversation=' + conversation);
    } catch {
      toast.error('Failed To Start Message');
    } finally {
      dmBusy.current = false;
      setMessaging(false);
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
          <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_detail_loading', 'Loading Home Game')}</h1>
          <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto" aria-hidden="true" />
        </main>
      </div>
    );
  }

  if (!group && unanswered) {
    return (
      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3">
            <h1 className="text-lg font-bold text-white">{tx('hg_detail_title', 'Home Game Details')}</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12 text-center">
          <Home className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" aria-hidden="true" />
          <div role="alert">
            <h2 className="text-xl font-semibold text-white mb-2">{tx('hg_detail_load_failed', 'Could Not Load This Home Game')}</h2>
            <p className="text-[#9FB3C8]">Check Your Connection And Try Again.</p>
          </div>
          <button type="button" onClick={() => { setLoading(true); fetchGroup(); }} className="mt-4 cmd-btn cmd-btn-primary">
            {tx('hg_join_try_again', 'Try Again')}
          </button>
        </main>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3">
            <h1 className="text-lg font-bold text-white">{tx('hg_detail_title', 'Home Game Details')}</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12 text-center">
          <Home className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-xl font-semibold text-white mb-2">{tx('hg_detail_not_found', 'Group Not Found')}</h2>
          <p className="text-[#9FB3C8]">This Home Game Is No Longer Available, Or You Do Not Have Access To It.</p>
          <button
            type="button"
            onClick={() => router.push('/hub/commander/home-games')}
            className="mt-4 cmd-btn cmd-btn-primary"
          >
            {tx('hg_detail_back_to_games', 'Back To Home Games')}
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
  const isMember = userMembership?.status === 'approved' && !!currentUserId &&
    (!userMembership.user_id || userMembership.user_id === currentUserId);
  const card = isMember && !stale && group.id === id && members.find(m =>
    m.user_id === currentUserId && m.status === 'approved' && (!userMembership.id || userMembership.id === m.id));
  // A row that exists but is not approved still matters for the join button:
  const cardKey = card && JSON.stringify([group.id,currentUserId,card.id]);
  const isPendingMember = userMembership?.status === 'pending';
  // A co-host is an approved admin and runs the same desk as the owner.
  const isStaff = isHost || (isMember && ['admin','co_host','owner'].includes(userMembership?.role));

  const homeGameSeoTitle = group?.name ? `${group.name} - Commander Home Game` : 'Home Game Details';
  const homeGameSeoDescription = (() => {
    const place = [group?.city, group?.state].filter(Boolean).join(', ');
    const stakes = group?.default_stakes ? ` ${group.default_stakes}` : '';
    const gameType = group?.default_game_type ? ` ${String(group.default_game_type).toUpperCase()}` : '';
    const nextEv = upcoming[0];
    const seatsTxt = nextEv?.max_players
      ? ` Next Game: ${nextEv.rsvp_seats ?? nextEv.rsvp_yes ?? 0}/${nextEv.max_players} Seats.`
      : '';
    return `${group?.name || 'Poker Home Game'}${place ? ` In ${place}` : ''}.${gameType}${stakes}.${seatsTxt} Contact The Host Directly For The Address.`.slice(0, 300);
  })();
  const homeGameCanonical = id ? `/hub/commander/home-games/${encodeURIComponent(String(id))}` : undefined;
  const homeGameOgImage = group?.cover_photo_url || group?.profile_photo_url || undefined;

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title={homeGameSeoTitle}
        description={homeGameSeoDescription}
        ogImage={homeGameOgImage}
        canonical={homeGameCanonical}
        noindex={Boolean(group?.is_private)}
      />
      <CommanderDiscoverySeoHead
        omitTitle={true}
        schemaType="home_game"
        entity={{
          name: group?.name || 'Poker Home Game',
          city: group?.city || '',
          state: group?.state || '',
          next_game_date: upcoming[0]?.scheduled_date || null,
          status: upcoming[0]?.status || 'scheduled',
        }}
        title={homeGameSeoTitle}
        description={homeGameSeoDescription}
        ogImage={homeGameOgImage}
        canonical={homeGameCanonical}
        fallbackPath="/hub/commander/home-games"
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
        <header className="cmd-header-bar hg-group-header sticky top-0 z-40">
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
              {isStaff && (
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
                  disabled={messaging || stale || group.id !== id || !group.owner_id}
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
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>
          {stale && <p role="status" className="cmd-panel p-3 text-sm text-[#9FB3C8]">{MAY_HAVE_CHANGED}</p>}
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
                <span>{group.default_stakes || tx('hg_detail_stakes_vary', 'Stakes Vary')}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <Users className="w-4 h-4" />
                <span>{group.max_players} Max</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-[#9FB3C8]">
                <Clock className="w-4 h-4" />
                <span>{group.default_game_type?.toUpperCase() || 'NLHE'}</span>
              </div>
            </div>

            {!isStaff && <div className="mb-3"><PaymentSafetyNotice /></div>}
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

            {isPendingMember && (
              <div role="status" className="flex items-center gap-2 p-3 bg-[#86DAFF]/10 rounded-lg">
                <Clock className="w-5 h-5 text-[#86DAFF]" />
                <span className="text-[#86DAFF] font-medium">Request Sent. Waiting For Host Approval</span>
              </div>
            )}

            {card && !isHost && (
              <details key={cardKey} className="cmd-panel min-w-0 p-3 text-white"
                onToggle={e=>setOpenCard(e.currentTarget.open ? cardKey : '')}>
                <summary className="min-h-[44px] cursor-pointer py-3 font-bold">My Membership Card</summary>
                <div className="flex flex-wrap items-center gap-3">
                  <img alt="" src={card.profiles?.avatar_url || '/images/smarterdesign/pnm/tile-homegames.webp'}
                    width={56} height={56} className="h-14 w-14 rounded-full object-cover" referrerPolicy="no-referrer" />
                  <div className="min-w-0 break-words"><strong>{card.profiles?.display_name || 'Member'}</strong>
                    <p>{group.name}</p><p className="text-[#86DAFF]">Approved Member</p></div>
                  {group.profile_photo_url && <img alt="Group Logo" loading="lazy" referrerPolicy="no-referrer"
                    width={48} height={48} className="h-12 w-12 rounded-full object-cover" src={group.profile_photo_url}/>}
                </div>
                {typeof card.id === 'string' && /^[a-f0-9-]{36}$/i.test(card.id) &&
                  <p>Roster Reference · {card.id.slice(-8).toUpperCase()}</p>}
                {Number.isFinite(Date.parse(card.joined_at)) &&
                  <p>Member Since {new Date(card.joined_at).toLocaleDateString('en-US',{timeZone:'UTC'})}</p>}
                {Number.isInteger(card.games_attended) && card.games_attended>=0 && <p>Games Attended · {card.games_attended}</p>}
                {card.id && openCard===cardKey && <MembershipCheck key={cardKey} groupId={group.id} membershipId={card.id}/>}
                <p className="my-2 text-sm">Check The Current Roster With The Host. A Membership Card Does Not Reserve A Seat.</p>
                <button type="button" className="cmd-btn cmd-btn-secondary min-h-[44px]" onClick={()=>void fetchGroup()}>Refresh Membership</button>
              </details>
            )}
            {isMember && !isHost && !card && !stale && (
              <div className="flex items-center gap-2 p-3 bg-[#86DAFF]/10 rounded-lg">
                <Check className="w-5 h-5 text-[#86DAFF]" />
                <span className="text-[#86DAFF] font-medium">You Are A Member</span>
              </div>
            )}
            {currentUserId && !isHost && (
              <div className="mt-2"><ReportHomeGame groupId={group.id || id} target="host" /></div>
            )}
          </div>

          {/* The lineup reads the event and action together, including receipts for
              cancelled games missing from the upcoming list. Never auto-submit. */}
          {group.id === id && currentUserId && typeof router.query.lineupEvent === 'string' && router.query.lineupEvent && (
            <HomeGameLineup groupId={group.id} userId={currentUserId} area={[group.city, group.state].filter(Boolean).join(', ')} />
          )}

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
              const cashEvents = upcoming.filter(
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
                        || myReply(event)?.response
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
                  onMessage={!messaging && !stale && (isMember || isHost) && member.user_id && member.user_id !== currentUserId ? () => handleStartDm(member.user_id) : undefined}
                />
              ))}
            </div>
          </div>

          {(isMember || isHost) && !stale && currentUserId && group.id===id &&
            <HomeCommunity key={JSON.stringify([id,currentUserId])} exchangeOnly groupId={group.id} userId={currentUserId}/>}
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
                        <span className="font-medium text-white text-sm">{post.author?.display_name || post.author_name || 'Member'}</span>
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
          {showReview && (
            <div ref={reviewSection} style={{ scrollMarginTop: 96 }}>
              <h3 className="font-semibold text-white mb-3 flex items-center gap-2">
                <Star className="w-5 h-5 text-[#22D3EE]" />
                Leave A Review
              </h3>
              <PlayerRating
                key={attended.id}
                event={attended}
                isLoading={reviewSubmitting}
                onSubmit={async (reviewData) => {
                  setReviewSubmitting(true);
                  try {
                    const token = await getFreshAccessToken();
                    const res = await fetch(`/api/commander/home-games/events/${attended.id}/reviews`, {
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
                    if (!data.success) throw new Error('Failed To Submit Review');
                    toast.success('Review Submitted');
                    setReviewsSaved(prev => [...prev, attended.id]);
                  } catch (err) {
                    console.warn('Submit review error:', err);
                    toast.error(err && err.message ? err.message : 'Failed To Submit Review');
                    // The form keeps the stars and the words only when it is
                    // told that nothing was saved.
                    throw err;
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
                          {!review.is_anonymous && review.profiles?.avatar_url ? (
                            <img src={review.profiles.avatar_url} alt="" width={32} height={32} loading="lazy" decoding="async" className="w-8 h-8 rounded-full object-cover" />
                          ) : (
                            <Users className="w-4 h-4 text-[#22D3EE]" />
                          )}
                        </div>
                        <span className="font-medium text-white text-sm">
                          {review.is_anonymous ? 'Anonymous' : (review.reviewer_name || review.profiles?.display_name || 'Player')}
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
                    {REVIEW_CATEGORIES.some(({ key }) => review[key] > 0) && (
                      <p className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-xs text-[#BDD0E2]">
                        {REVIEW_CATEGORIES.filter(({ key }) => review[key] > 0).map(({ key, label }) => (
                          <span key={key} className="inline-flex items-center gap-1">
                            {label} {review[key]}<Star aria-hidden="true" className="w-3 h-3 text-[#22D3EE] fill-[#22D3EE]" />
                          </span>
                        ))}
                      </p>
                    )}
                    {(review.review_text ?? review.comment) && (
                      <p className="text-sm text-[#CBD5E1]">{review.review_text ?? review.comment}</p>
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
                return myReply(selectedRsvpEvent);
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
