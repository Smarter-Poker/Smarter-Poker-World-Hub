/**
 * Venue Detail Page
 * View venue info, live games, waitlist, and promotions
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import { fetchVenue, venueTitle, venueDescription, venueEntityPath, isPublicVenue } from '../../../../src/lib/commander/venueSeo';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { ArrowLeft, MapPin, Clock, Users, Phone, Globe, Star, Gift, Loader2, MessageSquare, Zap, ExternalLink, QrCode, AlertCircle, CheckCircle } from 'lucide-react';
import { supabase } from '../../../../src/lib/supabase';
import { getAuthUser, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import VenueActiveLeagues from '../../../../src/components/poker-near-me/VenueActiveLeagues';
import { normalizePublicPromotion } from '../../../../src/lib/commanderPublicReads';
import { safeExternalHttpUrl } from '../../../../src/lib/commander/safeExternalHttpUrl.mjs';
import GameStarterInterestPoolsCard from '../../../../src/components/commander/player/GameStarterInterestPoolsCard';
import InSeatServiceAndTransferPanel from '../../../../src/components/commander/player/InSeatServiceAndTransferPanel.jsx';
import {
  ExpressPreRegisterModal,
  MysteryBountyRevealFeed,
} from '../../../../src/components/commander/player/TournamentExpressAndMysteryBounty.jsx';
import {
  resolvePrepaidTimeLowState,
  buildPrepaidTimeServicePayload,
} from '../../../../src/lib/commander/prepaidTimeTopUpHelpers';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import CalendarSubscribeButton from '../../../../src/components/commander/CalendarSubscribeButton';
import LeagueCareerHallOfFamePanel from '../../../../src/components/commander/LeagueCareerHallOfFamePanel';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { normalizeActiveVenueYield } from '../../../../src/lib/commander/activeYieldUtils';

const ExpressDoorPassModal = dynamic(
  () => import('../../../../src/components/commander/ExpressDoorPassModal'),
  { ssr: false }
);

const VENUE_WAIT_ALIASES = {
  nlhe: 'nlh',
  nlh: 'nlh',
  plo4: 'plo',
  plo: 'plo',
  plo5: 'plo5',
  plo8: 'plo8',
  mixed: 'mix',
  mix: 'mix',
  limit: 'lhe',
  lhe: 'lhe',
};

function sanitizeVenueWaitAscii(val) {
  return String(val ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-');
}

function canonicalVenueWaitKey(gameType, stakes) {
  const rawGame = String(gameType || '').toLowerCase().trim();
  const normGame = VENUE_WAIT_ALIASES[rawGame] || rawGame || 'nlh';
  const normStakes = sanitizeVenueWaitAscii(stakes)
    .toLowerCase()
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .trim();
  return `${normGame}|||${normStakes}`;
}

function normalizeWaitTimePredictions(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : (payload || {});
  const list = Array.isArray(root.predictions)
    ? root.predictions
    : Array.isArray(payload?.predictions)
      ? payload.predictions
      : [];
  const byKey = {};
  for (const pred of list) {
    if (!pred || typeof pred !== 'object') continue;
    const p50Raw = pred.p50_minutes ?? pred.p50 ?? null;
    const p80Raw = pred.p80_minutes ?? pred.p80 ?? null;
    const estRaw = pred.estimated_minutes ?? pred.estimated_wait ?? null;
    let p50 = p50Raw != null && Number.isFinite(Number(p50Raw)) ? Math.max(0, Math.round(Number(p50Raw))) : null;
    let p80 = p80Raw != null && Number.isFinite(Number(p80Raw)) ? Math.max(0, Math.round(Number(p80Raw))) : null;
    if ((p50 === null || p80 === null) && estRaw != null && Number.isFinite(Number(estRaw))) {
      const est = Math.max(0, Math.round(Number(estRaw)));
      if (est === 0) {
        p50 = 0;
        p80 = 0;
      } else {
        p50 = Math.max(1, Math.round(est * 0.85));
        p80 = Math.max(p50 + 5, Math.round(est * 1.35));
      }
    }
    let rangeLabel = '';
    if (typeof pred.range_label === 'string' && pred.range_label.trim()) {
      rangeLabel = sanitizeVenueWaitAscii(pred.range_label.trim())
        .replace(/\bmins?\b/gi, 'Min')
        .replace(/\s*-\s*/g, '-');
    } else if (p50 !== null && p80 !== null) {
      if (p50 === 0 && p80 === 0) {
        rangeLabel = Number(pred.current_waitlist) > 0 ? '0-5 Min' : 'Immediate Seating';
      } else if (p50 === p80) {
        rangeLabel = `${p50}-${p80 + 5} Min`;
      } else {
        rangeLabel = `${Math.min(p50, p80)}-${Math.max(p50, p80)} Min`;
      }
    }
    if (!rangeLabel) continue;
    const score = Number(pred.confidence);
    const confidenceLabel = typeof pred.confidence_label === 'string' && pred.confidence_label.trim()
      ? sanitizeVenueWaitAscii(pred.confidence_label.trim()).replace(/\b\w/g, (c) => c.toUpperCase())
      : (Number.isFinite(score) && score >= 0.75
        ? 'High Confidence'
        : Number.isFinite(score) && score >= 0.5
          ? 'Calibrated'
          : 'Estimated');
    byKey[canonicalVenueWaitKey(pred.game_type, pred.stakes)] = {
      p50_minutes: p50,
      p80_minutes: p80,
      range_label: rangeLabel,
      confidence_label: confidenceLabel,
    };
  }
  return byKey;
}

function matchWaitTimePrediction(byKey, gameType, stakes) {
  if (!byKey || typeof byKey !== 'object') return null;
  return byKey[canonicalVenueWaitKey(gameType, stakes)] || null;
}

function GameRow({ game, waitPrediction, onJoinWaitlist }) {
  const isFull = (game.player_count || 0) >= (game.max_players || 9);
  const waitlistCount = game.waitlist_count || 0;
  const showCalibratedWait = Boolean(
    waitPrediction?.range_label
    && (isFull || waitlistCount > 0 || (waitPrediction.p80_minutes ?? 0) > 0)
  );

  return (
    <div className="flex items-center justify-between gap-3 p-4 border-b border-[#445E77] last:border-b-0">
      <div className="space-y-1 min-w-0">
        <p className="font-medium text-white">
          {game.stakes} {game.game_type?.toUpperCase() || 'NLHE'}
        </p>
        <div className="flex items-center gap-3 flex-wrap text-sm text-[#9FB3C8]">
          <span>Table {game.table_number}</span>
          <span>{game.player_count || 0}/{game.max_players || 9} Players</span>
          {waitlistCount > 0 && (
            <span className="text-[#3B82F6]">{waitlistCount} Waiting</span>
          )}
        </div>
        {showCalibratedWait && (
          <div
            data-testid={`venue-calibrated-wait-${game.id}`}
            className="flex items-center gap-2 flex-wrap pt-0.5"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F8FAFC]">
              <Clock className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
              <span>Est. Wait {waitPrediction.range_label}</span>
            </span>
            {waitPrediction.confidence_label && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0A1525] border border-[#2563EB]/40 text-[#BDD0E2]">
                {waitPrediction.confidence_label}
              </span>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => onJoinWaitlist?.(game)}
        className={
          isFull
            ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] px-4 py-2 rounded-lg text-sm font-medium transition-colors shrink-0'
            : 'cmd-btn cmd-btn-primary px-4 py-2 text-sm transition-colors shrink-0'
        }
      >
        {isFull ? 'Join Waitlist' : 'Sit Now'}
      </button>
    </div>
  );
}

/**
 * The venue itself is rendered on the server (discoverability phase 4,
 * 2026-09-17): before this the server HTML was a spinner under a placeholder
 * "Venue Details" title marked noindex, so no crawler ever saw a venue. Live
 * games, waitlists, promotions and reviews are still fetched in the browser
 * exactly as before; only the venue's own words are in the HTML now.
 */
export async function getServerSideProps({ params, res }) {
  const { venue: seoVenue, status } = await fetchVenue(params.id);
  if (seoVenue?.canonical_venue_id != null && String(seoVenue.canonical_venue_id) !== String(params.id)) {
    return {
      redirect: {
        destination: `/hub/commander/venues/${encodeURIComponent(String(seoVenue.canonical_venue_id))}`,
        permanent: true,
      },
    };
  }
  if (status === 'unavailable') {
    // The API did not answer: the browser will fetch as before, but a
    // crawler is told to come back later rather than to index a spinner.
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '120');
  } else if (status === 'not-found') {
    // A 404 IS NOT CACHED THE WAY A PAGE IS (AEO phase 3, 2026-09-19).
    //
    // This used to fall through to the shared branch below, which sets
    // s-maxage=300 with stale-while-revalidate=600 and then the 404 status,
    // so a single bad lookup was published as "this page does not exist" for
    // five minutes and re-served stale for ten more. Measured on production,
    // four series pages were answering 404 from the edge with
    // x-vercel-cache: HIT and an age past four minutes, while the same URLs
    // with a cache busting parameter answered 200.
    //
    // A 404 still caches, because a genuinely missing id should not cost a
    // lookup on every bot that finds it, but for a minute and with no stale
    // window: a mistake clears itself instead of outliving its cause.
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'public, s-maxage=60');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  }
  return { props: { seoVenue } };
}

/**
 * One head for every branch of the page, so the title, description and
 * canonical are in the server HTML whether the live data has arrived or not.
 * The venue records are the poker-near-me venues table, and /hub/venues/[id]
 * is the indexed entity page for the same venue, so this live-games view
 * canonicalizes there instead of competing with it. A venue with no public
 * entity page (a home game, or one that does not exist) stays out of the
 * index.
 */
function VenueHead({ venue }) {
  if (!isPublicVenue(venue)) {
    return (
      <SEOHead
        title="Venue Not Found"
        description="This Club Commander venue is not available. Browse every live poker room and venue on Smarter.Poker instead."
        noindex={true}
      />
    );
  }
  return (
    <CommanderDiscoverySeoHead
      schemaType="venue"
      entity={venue}
      title={venueTitle(venue)}
      description={venueDescription(venue)}
      canonical={venueEntityPath(venue)}
      ogImage={venue.logo_url}
      extraSchemas={[commanderBreadcrumbs(venue.name, `/hub/commander/venues/${venue.id}`)]}
    />
  );
}

export default function VenueDetailPage({ seoVenue = null }) {
  const router = useRouter();
  const { id } = router.query;
  const { t: tLocale } = usePlayerLocale();

  const [venue, setVenue] = useState(seoVenue);
  const [games, setGames] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [loading, setLoading] = useState(!seoVenue);
  const [reviews, setReviews] = useState([]);
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [liveGames, setLiveGames] = useState([]);
  const [venueTournaments, setVenueTournaments] = useState([]); // today's tournaments (from enriched venue payload)
  const [socialPageSlug, setSocialPageSlug] = useState(null); // linked social page slug/id
  const [viewerUserId, setViewerUserId] = useState(null);
  const [waitPredictions, setWaitPredictions] = useState({});
  const [activeYield, setActiveYield] = useState(null);
  const [expressModalTournament, setExpressModalTournament] = useState(null);
  const [currentSeatedSession, setCurrentSeatedSession] = useState(null);
  const [memberCards, setMemberCards] = useState([]);
  const [timeActionBusy, setTimeActionBusy] = useState(null);
  const [timeActionBanner, setTimeActionBanner] = useState(null);

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  useEffect(() => {
    const authUser = getAuthUser();
    setViewerUserId(authUser?.id ? String(authUser.id) : null);
  }, []);

  useEffect(() => {
    if (!router.isReady || !id) return undefined;
    let active = true;
    (async () => {
      const token = await resolveBearerToken();
      if (!token || !active) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [sessRes, cardsRes] = await Promise.all([
        fetch('/api/commander/sessions/current', { headers, cache: 'no-store' }).catch(() => null),
        fetch('/api/user/commander-cards', { headers, cache: 'no-store' }).catch(() => null),
      ]);
      if (!active) return;
      if (sessRes && sessRes.ok) {
        const sessJson = await sessRes.json().catch(() => ({}));
        setCurrentSeatedSession(sessJson?.data?.session || sessJson?.session || null);
      }
      if (cardsRes && cardsRes.ok) {
        const cardsJson = await cardsRes.json().catch(() => ({}));
        setMemberCards(
          Array.isArray(cardsJson?.data?.memberships) ? cardsJson.data.memberships : []
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [router.isReady, id, resolveBearerToken]);

  const handlePrepaidTimeAction = async (mode, lowState) => {
    if (timeActionBusy || !venue?.id) return;
    setTimeActionBusy(mode);
    setTimeActionBanner(null);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        setTimeActionBanner({
          kind: 'error',
          text: 'Sign In Required To Request Prepaid Table Time Service.',
        });
        return;
      }
      const payload = buildPrepaidTimeServicePayload({
        mode,
        venueId: venue.id,
        session: currentSeatedSession,
        remainingMinutes: lowState.remainingMinutes,
        minutesRequested: 60,
      });
      const res = await fetch('/api/commander/services/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        setTimeActionBanner({
          kind: 'error',
          text:
            json?.error?.message
            || (typeof json?.error === 'string' ? json.error : '')
            || 'Could Not Send Prepaid Time Request To Floor Staff.',
        });
        return;
      }
      setTimeActionBanner({
        kind: 'success',
        text:
          mode === 'comp'
            ? 'Comp Balance Table-Time Application Sent To Floor Staff'
            : 'Prepaid Table-Time Top-Up Runner Dispatched To Your Seat',
      });
    } catch {
      setTimeActionBanner({
        kind: 'error',
        text: 'Network Error Sending Table-Time Request. Please Retry.',
      });
    } finally {
      setTimeActionBusy(null);
    }
  };

  const fetchData = useCallback(async () => {

  if (!router.isReady) return null;

    if (!id) return;

    try {
      const [publicRes, venueRes, promosRes, reviewsRes, yieldRes, waitTimeRes] = await Promise.all([
        // public-api: public venue room snapshot
        fetch(`/api/public/venue/${id}`, { cache: 'no-store' }).catch(() => ({ ok: false })),
        // public-api: public Commander venue metadata
        fetch(`/api/commander/venues/${id}`).catch(() => ({ ok: false })),
        // public-api: public active venue promotions
        fetch(`/api/commander/promotions/active?venue_id=${encodeURIComponent(id)}`).catch(() => ({ ok: false })),
        // public-api: public venue player reviews
        fetch(`/api/commander/venues/${id}/reviews?limit=10`).catch(() => ({ ok: false })),
        // public-api: public active venue off-peak yield status
        fetch(`/api/commander/venues/${encodeURIComponent(id)}/active-yield`, { cache: 'no-store' }).catch(() => ({ ok: false })),
        // public-api: public calibrated P50-P80 wait-time predictions
        fetch(`/api/commander/ai/wait-time/${encodeURIComponent(id)}`).catch(() => ({ ok: false })),
      ]);

      const publicData = publicRes.ok ? await publicRes.json() : null;
      const venueData = venueRes.ok ? await venueRes.json() : null;
      const promosData = promosRes.ok ? await promosRes.json() : null;
      const reviewsData = reviewsRes.ok ? await reviewsRes.json() : null;
      const yieldData = yieldRes.ok ? await yieldRes.json().catch(() => null) : null;
      const waitTimeData = waitTimeRes.ok ? await waitTimeRes.json().catch(() => null) : null;

      setActiveYield(yieldData ? normalizeActiveVenueYield(yieldData) : null);
      setWaitPredictions(waitTimeData ? normalizeWaitTimePredictions(waitTimeData) : {});

      if (venueData?.success || venueData?.venue) {
        setVenue(venueData.venue || venueData.data?.venue);
        setVenueTournaments(venueData.data?.todaysTournaments || publicData?.data?.upcoming_tournaments || []);
      } else if (publicData?.success && publicData.data?.venue) {
        setVenue(publicData.data.venue);
        setVenueTournaments(publicData.data.upcoming_tournaments || []);
      }
      if (publicData?.success && publicData.data) {
        const floorGames = publicData.data.live_games || [];
        setGames(floorGames);
        setLiveGames([]);
      }
      if (promosData?.success) {
        setPromotions((promosData.data?.promotions || []).map(normalizePublicPromotion).filter(Boolean));
      } else if (Array.isArray(venueData?.data?.activePromotions)) {
        setPromotions(venueData.data.activePromotions.map(normalizePublicPromotion).filter(Boolean));
      } else if (publicData?.success && publicData.data?.promotions) {
        setPromotions((publicData.data.promotions || []).map(normalizePublicPromotion).filter(Boolean));
      }
      if (reviewsData?.success && reviewsData.data) {
        setReviews(reviewsData.data.reviews || []);
        setReviewsTotal(reviewsData.data.total || 0);
      }
    } catch (err) {
      console.warn('Fetch failed:', err);
      // Keep the server-rendered venue on the page when the live data fails.
      if (!seoVenue) setVenue(null);
      setGames([]);
      setPromotions([]);
    } finally {
      setLoading(false);
    }

    // Fetch linked social page (best-effort, non-blocking)
    try {
      // public-api: public linked club social page lookup
      const spRes = await fetch(`/api/social/pages?linked_venue_id=${id}&limit=1`);
      if (spRes.ok) {
        const spJson = await spRes.json();
        const sp = spJson.data?.pages?.[0] || spJson.data?.[0];
        if (sp && !sp.restricted) setSocialPageSlug(sp.slug || sp.id);
      }
    } catch (_) { /* non-critical */ }
  }, [id, seoVenue, router.isReady]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  // Realtime listener - live floor updates for venues/[id].js
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`venue-detail:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tables', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_table_sessions', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${id}` }, () => { fetchData(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, fetchData]);

  function handleJoinWaitlist(game) {
    router.push(`/hub/commander/waitlist/${id}?game=${game.id}`);
  }

  function handleCheckIn() {
    router.push(`/hub/commander/check-in/${id}`);
  }

  if (loading) {
    return (
      <>
        <VenueHead venue={venue} />
        <div className="cmd-page flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#3B82F6]" />
        </div>
      </>
    );
  }

  if (!venue) {
    return (
      <>
        <VenueHead venue={null} />
        <div className="cmd-page">
          <header className="cmd-header-full text-white">
            <div className="max-w-lg mx-auto px-4 py-4">
              <h1 className="text-2xl font-bold">Venue Details</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-12 text-center">
            <MapPin className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
            <p className="text-[#9FB3C8]">Venue Not Found</p>
          </main>
        </div>
      </>
    );
  }

  const activeGames = games.filter(g => g.status !== 'closed');
  const prepaidTimeState = resolvePrepaidTimeLowState({
    session: currentSeatedSession,
    memberships: memberCards,
    venueId: venue?.id ?? id,
  });

  return (
    <CommanderPageShell>
    <>
      <VenueHead venue={venue} />

      <div className="cmd-page">
        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link"
            onClick={() => router.back()}
            >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            Back
          </button>
        </div>
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-4">

            <h1 className="text-2xl font-bold">{venue.name}</h1>
            <p className="text-white/80 flex items-center gap-1 mt-1">
              <MapPin className="w-4 h-4" />
              {[venue.city, venue.state].filter(Boolean).join(', ') || 'Live Poker Venue'}
            </p>

            {Number.isFinite(Number(venue.rating)) && Number(venue.rating) > 0 && (
              <div className="flex items-center gap-1 mt-2">
                <Star className="w-5 h-5 text-[#3B82F6] fill-[#3B82F6]" />
                <span className="font-medium">{Number(venue.rating).toFixed(1)}</span>
              </div>
            )}
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {activeYield && (
            <section
              role="status"
              data-testid="venue-active-yield-banner"
              className="cmd-panel p-4 border border-[#2563EB]"
              style={{
                background: 'linear-gradient(135deg, rgba(12, 85, 192, 0.25), rgba(158, 227, 255, 0.16))',
              }}
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#040D18] border border-[#2563EB]/50 flex items-center justify-center shrink-0">
                    <Zap className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-[#F2F7FF]">
                      {activeYield.badge_label}
                    </p>
                    <p className="text-xs text-[#BDD0E2] mt-0.5">
                      {activeYield.description || 'Live Off-Peak Yield Incentive Active At This Club'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeYield.comp_multiplier > 1 && (
                    <span
                      data-testid="venue-yield-comp-multiplier-pill"
                      className="px-2.5 py-1 rounded-full bg-[#9EE3FF]/20 border border-[#9EE3FF] text-[#9EE3FF] text-xs font-extrabold"
                    >
                      {`${activeYield.comp_multiplier}x Comps`}
                    </span>
                  )}
                  {activeYield.seat_fee_discount_pct > 0 && (
                    <span
                      data-testid="venue-yield-seat-discount-pill"
                      className="px-2.5 py-1 rounded-full bg-[#2563EB]/20 border border-[#3B82F6] text-[#F8FAFC] text-xs font-extrabold"
                    >
                      {`${activeYield.seat_fee_discount_pct}% Seat Fee Off`}
                    </span>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Prepaid Time Low Warning (<= 15m Left) & 1-Tap Top-Up / Comp Balance (P4-23) */}
          {prepaidTimeState.isLow && (
            <section
              role="alert"
              data-testid="prepaid-time-low-warning"
              className="rounded-2xl bg-[#0A1829] border-2 border-[#0C55C0] p-4 space-y-3 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#0C55C0] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-[#F2F7FF]">
                      {`Prepaid Time Low Warning (${prepaidTimeState.remainingMinutes}m Left)`}
                    </p>
                    <p className="text-xs text-[#BDD0E2] mt-0.5">
                      {prepaidTimeState.tableNumber
                        ? `Table ${prepaidTimeState.tableNumber}${prepaidTimeState.seatNumber ? `, Seat ${prepaidTimeState.seatNumber}` : ''} - Top Up Table Time Without Leaving Your Seat`
                        : '15 Minutes Or Less Remaining On Your Active Club Time Balance'}
                    </p>
                  </div>
                </div>
                <span
                  data-testid="prepaid-time-remaining-badge"
                  className="px-2.5 py-1 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/60 text-xs font-extrabold text-[#EF4444] tabular-nums"
                >
                  {`${prepaidTimeState.remainingMinutes}m Left`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="request-time-topup-btn"
                  disabled={timeActionBusy !== null}
                  onClick={() => handlePrepaidTimeAction('topup', prepaidTimeState)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0C55C0] hover:bg-[#1054AE] text-[#F2F7FF] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {timeActionBusy === 'topup' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Clock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Request Time Top-Up</span>
                </button>

                <button
                  type="button"
                  data-testid="apply-comp-balance-btn"
                  disabled={timeActionBusy !== null}
                  onClick={() => handlePrepaidTimeAction('comp', prepaidTimeState)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#132A42] hover:bg-[#0C55C0] border border-[#1E3A5F] text-[#F2F7FF] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {timeActionBusy === 'comp' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Gift className="w-4 h-4 text-[#9EE3FF]" aria-hidden="true" />
                  )}
                  <span>Apply Comp Balance</span>
                </button>
              </div>

              {timeActionBanner && (
                <div
                  role={timeActionBanner.kind === 'error' ? 'alert' : 'status'}
                  data-testid="prepaid-time-action-banner"
                  className={`rounded-xl p-2.5 text-xs font-bold flex items-center gap-2 border ${
                    timeActionBanner.kind === 'success'
                      ? 'bg-[#9EE3FF]/15 border-[#9EE3FF]/50 text-[#9EE3FF]'
                      : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                  }`}
                >
                  {timeActionBanner.kind === 'success' ? (
                    <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{timeActionBanner.text}</span>
                </div>
              )}
            </section>
          )}

          {/* Check-In Button */}
          <button
            onClick={handleCheckIn}
            className="cmd-btn cmd-btn-primary w-full h-14 text-lg flex items-center justify-center gap-2"
          >
            <Users className="w-6 h-6" />
            {tLocale('kiosk_check_in')}
          </button>

          {/* First-Visit Express Door Pre-Check & QR Pass */}
          <ExpressDoorPassModal venueId={venue.id || id} venueName={venue.name} />

          {/* 1-Tap Venue Calendar (.ics) Download & Subscription */}
          <CalendarSubscribeButton
            venueId={venue.id || id}
            label="Venue Tournament Calendar (.ICS)"
          />

          {/* In-Seat Mobile Table-Transfer Queue & Live Runner Order Tracker */}
          <InSeatServiceAndTransferPanel venueId={venue.id} venueName={venue.name} />

          {/* Today's Tournaments - taps into the public live clock + Express Pre-Register */}
          {venueTournaments.length > 0 && (
            <div className="cmd-panel overflow-hidden">
              <div className="p-4 border-b border-[#445E77] flex items-center gap-2">
                <Zap className="w-5 h-5 text-[#3B82F6]" />
                <h2 className="font-semibold text-white">Today's Tournaments</h2>
              </div>
              <div className="divide-y divide-[#445E77]">
                {venueTournaments.map((t) => {
                  const statusLower = String(t.status || '').trim().toLowerCase();
                  const isLive = ['running', 'paused', 'break', 'hand_for_hand', 'final_table'].includes(statusLower);
                  const canExpressRegister =
                    ['registration', 'scheduled', 'registering'].includes(statusLower)
                    || (['running', 'paused'].includes(statusLower) && t.late_reg_open !== false);
                  return (
                    <div key={t.id} className="p-4 space-y-2.5 hover:bg-[#132240] transition-colors">
                      <button
                        type="button"
                        onClick={() => router.push(`/hub/commander/tournament/${t.id}/clock`)}
                        className="w-full flex items-center justify-between text-left"
                      >
                        <div>
                          <p className="font-medium text-white">{t.name}</p>
                          <p className="text-sm text-[#9FB3C8]">
                            ${t.buyin_amount || 0}{t.buyin_fee ? ` + $${t.buyin_fee}` : ''} {t.tournament_type ? String(t.tournament_type).toUpperCase() : ''}
                          </p>
                        </div>
                        {isLive ? (
                          <span className="text-xs font-semibold text-[#9EE3FF] border border-[#9EE3FF] rounded px-2 py-1">LIVE</span>
                        ) : (
                          <span className="text-xs text-[#9FB3C8]">
                            {t.scheduled_start ? new Date(t.scheduled_start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}
                          </span>
                        )}
                      </button>
                      {canExpressRegister && (
                        <button
                          type="button"
                          aria-label="Express Cage Pre-Register"
                          data-testid={`venue-express-preregister-btn-${t.id}`}
                          onClick={() => setExpressModalTournament(t)}
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0C55C0] hover:bg-[#1054AE] text-xs font-extrabold text-[#F2F7FF] flex items-center justify-center gap-2 transition-colors"
                        >
                          <QrCode className="w-4 h-4" aria-hidden="true" />
                          <span>Express Pre-Register (Cage Fast-Lane QR)</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Mystery-Bounty Envelope Reveal Feed (P4-26) */}
          <MysteryBountyRevealFeed tournaments={venueTournaments} />

          {/* Club Social Page - public view link + owner-only manage link */}
          {socialPageSlug && (
            <div className="space-y-2">
              <button
                id="btn-view-social-page"
                onClick={() => router.push(`/hub/social-pages/${encodeURIComponent(socialPageSlug)}`)}
                className="w-full h-12 flex items-center justify-center gap-2 text-sm font-semibold rounded-xl border border-[#2563EB] text-[#F8FAFC] bg-transparent hover:bg-[#2563EB]/15 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                View Club Social Page
              </button>
              {(() => {
                const isVerifiedOwner = Boolean(viewerUserId && venue?.claimed_by && viewerUserId === String(venue.claimed_by));
                if (!isVerifiedOwner) return null;
                return (
                  <button
                    id="btn-manage-social-page"
                    onClick={() => router.push(`/hub/social-pages/${encodeURIComponent(socialPageSlug)}/manage`)}
                    className="w-full h-11 flex items-center justify-center gap-2 text-xs font-semibold rounded-xl border border-[#445E77] text-[#9FB3C8] bg-transparent hover:bg-[#132240] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Manage Club Social Page
                  </button>
                );
              })()}
            </div>
          )}

          {/* Venue Info */}
          <div className="cmd-panel overflow-hidden">
            <div className="p-4 border-b border-[#445E77]">
              <h2 className="font-semibold text-white">Info</h2>
            </div>
            <div className="divide-y divide-[#445E77]">
              {venue.address && (
                <div className="flex items-center gap-3 p-4">
                  <MapPin className="w-5 h-5 text-[#9FB3C8]" />
                  <span className="text-white">{venue.address}</span>
                </div>
              )}
              {venue.phone && (
                <a href={`tel:${venue.phone}`} className="flex items-center gap-3 p-4 hover:bg-[#132240]">
                  <Phone className="w-5 h-5 text-[#9FB3C8]" />
                  <span className="text-[#5AA9FF]">{venue.phone}</span>
                </a>
              )}
              {safeExternalHttpUrl(venue.website) && (
                <a
                  href={safeExternalHttpUrl(venue.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-4 hover:bg-[#132240]"
                >
                  <Globe className="w-5 h-5 text-[#9FB3C8]" />
                  <span className="text-[#5AA9FF]">Official Website</span>
                </a>
              )}
              {venue.hours && (
                <div className="flex items-center gap-3 p-4">
                  <Clock className="w-5 h-5 text-[#9FB3C8]" />
                  <span className="text-white">{venue.hours}</span>
                </div>
              )}
              {(venue.total_tables || venue.poker_tables) && (
                <div className="flex items-center gap-3 p-4">
                  <Users className="w-5 h-5 text-[#9FB3C8]" />
                  <span className="text-white">{venue.total_tables || venue.poker_tables} Tables</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Games */}
          <div className="cmd-panel overflow-hidden">
            <div className="p-4 border-b border-[#445E77] flex items-center justify-between">
              <h2 className="font-semibold text-white">Live Games</h2>
              <span className="text-sm text-[#9FB3C8]">{activeGames.length} Running</span>
            </div>
            {activeGames.length === 0 ? (
              <div className="p-8 text-center">
                <Users className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
                <p className="text-[#9FB3C8]">No Games Running</p>
              </div>
            ) : (
              <div>
                {activeGames.map((game) => (
                  <GameRow
                    key={game.id}
                    game={game}
                    waitPrediction={matchWaitTimePrediction(waitPredictions, game.game_type, game.stakes)}
                    onJoinWaitlist={handleJoinWaitlist}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Smart Game-Starter Player Interest Pools */}
          <GameStarterInterestPoolsCard venueId={venue.id} venueName={venue.name} />

          {/* Active Poker Leagues */}
          <VenueActiveLeagues venueId={venue.id} enabled={true} />

          {/* All-Time Career & Hall Of Fame */}
          <LeagueCareerHallOfFamePanel
            venueId={venue.id || id}
            venueName={venue.name}
            mounted={true}
            collapsible={true}
            defaultOpen={false}
          />

          {/* Promotions */}
          {promotions.length > 0 && (
            <div className="cmd-panel overflow-hidden">
              <div className="p-4 border-b border-[#445E77]">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Gift className="w-5 h-5 text-[#3B82F6]" />
                  Active Promotions
                </h2>
              </div>
              <div className="divide-y divide-[#445E77]">
                {promotions.map((promo) => {
                  const prizeNum = Number(promo.prize_amount ?? promo.prize_value);
                  const hasPrize = Number.isFinite(prizeNum) && prizeNum > 0;
                  return (
                    <div key={promo.id} className="p-4 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-white">{promo.name}</p>
                        <p className="text-sm text-[#9FB3C8]">{promo.frequency || promo.prize_description || ''}</p>
                      </div>
                      {hasPrize && (
                        <span className="text-lg font-bold text-[#9EE3FF]">
                          ${prizeNum.toLocaleString('en-US')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Games (from /api/commander/games/live) */}
          {liveGames.length > 0 && (
            <div className="cmd-panel overflow-hidden">
              <div className="p-4 border-b border-[#445E77] flex items-center justify-between">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Zap className="w-5 h-5 text-[#3B82F6]" />
                  Live Games Now
                </h2>
                <span className="cmd-badge cmd-badge-live text-xs">LIVE</span>
              </div>
              <div>
                {liveGames.map((game) => (
                  <div key={game.id} className="flex items-center justify-between p-4 border-b border-[#445E77] last:border-b-0">
                    <div>
                      <p className="font-medium text-white">
                        {game.stakes} {game.game_type?.toUpperCase() || 'NLHE'}
                      </p>
                      <div className="flex items-center gap-3 text-sm text-[#9FB3C8]">
                        {game.commander_tables?.table_number && (
                          <span>Table {game.commander_tables.table_number}</span>
                        )}
                        <span>{game.player_count || 0}/{game.max_players || 9} Players</span>
                        {game.waitlist_count > 0 && (
                          <span className="text-[#3B82F6]">{game.waitlist_count} Waiting</span>
                        )}
                        <span className={`text-xs font-medium ${game.status === 'running' ? 'text-[#F4F8FF]' : 'text-[#5AA9FF]'}`}>
                          {game.status === 'running' ? 'Running' : 'Starting'}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleJoinWaitlist(game)}
                      className="cmd-btn cmd-btn-primary px-4 py-2 text-sm"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reviews */}
          <div className="cmd-panel overflow-hidden">
            <div className="p-4 border-b border-[#445E77]">
              <h2 className="font-semibold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#3B82F6]" />
                Reviews
                {reviewsTotal > 0 && (
                  <span className="text-sm text-[#9FB3C8] font-normal">({reviewsTotal})</span>
                )}
              </h2>
            </div>
            {reviews.length === 0 ? (
              <div className="p-8 text-center">
                <MessageSquare className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
                <p className="text-[#9FB3C8]">No Reviews Yet</p>
              </div>
            ) : (
              <div className="divide-y divide-[#445E77]">
                {reviews.map((review) => (
                  <div key={review.id} className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#2563EB]/15 flex items-center justify-center overflow-hidden">
                          {review.reviewer?.avatar_url ? (
                            <img src={review.reviewer.avatar_url} alt="" width={32} height={32} loading="lazy" decoding="async" className="w-8 h-8 rounded-full object-cover" />
                          ) : (
                            <Users className="w-4 h-4 text-[#3B82F6]" />
                          )}
                        </div>
                        <span className="font-medium text-white text-sm">
                          {review.reviewer?.display_name || 'Anonymous'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-4 h-4 ${s <= review.overall_rating ? 'text-[#3B82F6] fill-[#3B82F6]' : 'text-[#8FA6BE]'}`}
                          />
                        ))}
                      </div>
                    </div>
                    {review.title && (
                      <p className="font-medium text-white text-sm mb-1">{review.title}</p>
                    )}
                    {review.content && (
                      <p className="text-sm text-[#CBD5E1]">{review.content}</p>
                    )}
                    <p className="text-xs text-[#9FB3C8] mt-2">
                      {new Date(review.created_at).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Description */}
          {venue.description && (
            <div className="cmd-panel p-4">
              <h2 className="font-semibold text-white mb-2">About</h2>
              <p className="text-[#9FB3C8]">{venue.description}</p>
            </div>
          )}
        </main>
      </div>

      {expressModalTournament && (
        <ExpressPreRegisterModal
          tournament={expressModalTournament}
          venueName={venue.name}
          onClose={() => setExpressModalTournament(null)}
        />
      )}
    </>
    </CommanderPageShell>
  );
}

VenueDetailPage.getLayout = commanderPageLayout;
