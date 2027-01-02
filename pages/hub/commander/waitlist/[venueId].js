/**
 * Player Waitlist Join Page - Commander Desk Mirror
 * URL: /hub/commander/waitlist/[venueId]
 * Shows the SAME column-based layout as the Commander desk view
 * with per-game "Join List" buttons for online sign-up.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { gameKey as queueKey, playerBoard, submitPlayerGame } from '../../../../src/lib/commander/playerWaitlist.mjs';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { ArrowLeft, Users, MapPin, Loader2, ChevronDown, ChevronUp, X, Globe, CheckCircle, Navigation, Clock, Zap } from 'lucide-react';
import { useCommanderSync } from '../../../../src/lib/commander/useCommanderSync';
import { supabase } from '../../../../src/lib/supabase';
import { getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { captureInboundPnmReferral } from '../../../../src/lib/poker-near-me/attribution';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import GameStarterInterestPoolsCard from '../../../../src/components/commander/player/GameStarterInterestPoolsCard';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { resolveWaitlistGameEtaLabel, normalizeActiveVenueYield } from '../../../../src/lib/commander/activeYieldUtils';
import {
  acknowledgeWaitlistSeatCall,
  isWaitlistEntryAcked,
  markWaitlistEntryAcked,
} from '../../../../src/lib/commander/seatCallAck.mjs';

const WAIT_GAME_ALIASES = {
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

function sanitizeWaitHyphens(val) {
  return String(val ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-');
}

function canonicalWaitKey(gameType, stakes) {
  const rawGame = String(gameType || '').toLowerCase().trim();
  const normGame = WAIT_GAME_ALIASES[rawGame] || rawGame || 'nlh';
  const normStakes = sanitizeWaitHyphens(stakes)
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
      rangeLabel = sanitizeWaitHyphens(pred.range_label.trim())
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
      ? sanitizeWaitHyphens(pred.confidence_label.trim()).replace(/\b\w/g, (c) => c.toUpperCase())
      : (Number.isFinite(score) && score >= 0.75
        ? 'High Confidence'
        : Number.isFinite(score) && score >= 0.5
          ? 'Calibrated'
          : 'Estimated');
    byKey[canonicalWaitKey(pred.game_type, pred.stakes)] = {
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
  return byKey[canonicalWaitKey(gameType, stakes)] || null;
}

function PersonalStatus({ entry }) {
  if (!entry?.id) return null;
  const called = entry.status === 'called';
  const deadline = called ? entry.call_expires_at : !entry.checked_in_at && entry.hold_expires_at;
  const url = `/commander/waitlist/status/${encodeURIComponent(entry.id)}`;
  const time = Number.isFinite(Date.parse(deadline)) ? new Intl.DateTimeFormat('en-US', {
    timeZone: entry.venue_time_zone || 'UTC', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(deadline)) : null;
  return <div style={{ flexBasis: '100%', fontSize: 13 }}>
    {time && <div>{called ? 'Respond By' : 'Check In At The Desk By'} <time dateTime={deadline}>{time}</time></div>}
    <a referrerPolicy="no-referrer" style={{ color: '#86DAFF', textDecoration: 'underline' }}
      href={entry.status_token ? `${url}?k=${encodeURIComponent(entry.status_token)}` : url}>
      Open My Status
    </a>
  </div>;
}

// Capitalize first letter of every word
function titleCase(str) {
  if (!str) return '';
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

const GAME_LABELS = {
  nlh: 'NLH', plo: 'PLO', plo5: 'PLO5', mixed: 'MIX', limit: 'LHE',
  NLH: 'NLH', PLO: 'PLO', PLO5: 'PLO5', MIXED: 'MIX', LIMIT: 'LHE',
};

export default function PlayerWaitlistPage() {
  const router = useRouter();
  const { venueId, game: requestedGameParam } = router.query;
  const { t } = usePlayerLocale();

  const [venue, setVenue] = useState(null);
  const [etaPayload, setEtaPayload] = useState(null);
  const [activeYield, setActiveYield] = useState(null);
  const [liveGamesList, setLiveGamesList] = useState([]);
  const [waitlistColumns, setWaitlistColumns] = useState([]);
  const [waitPredictions, setWaitPredictions] = useState({});
  const [myEntries, setMyEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState('unavailable');
  const [missing, setMissing] = useState(false);
  const [results, setResults] = useState([]);
  const joiningRef = useRef(false);
  const pendingAction = useRef(null);
  const [actionBusy, setActionBusy] = useState(false);
  const requestId = useRef(0);
  const activeVenue = useRef(venueId);
  activeVenue.current = venueId;
  const [joiningAll, setJoiningAll] = useState(false);
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  useEffect(() => {
    if (!router.isReady || !venueId) return;
    captureInboundPnmReferral({ surface: 'commander_waitlist', venueId });
  }, [router.isReady, venueId]);
  const [arrived, setArrived] = useState(false);
  const [geofenceVerified, setGeofenceVerified] = useState(false);
  const [geofenceBusy, setGeofenceBusy] = useState(false);
  const [callActionBusy, setCallActionBusy] = useState(null);
  const callActionRef = useRef(false);
  const geofenceRef = useRef(false);
  const [ackedEntryMap, setAckedEntryMap] = useState({});
  const [holdNowMs, setHoldNowMs] = useState(() => Date.now());
  const debounceRef = useRef(null);
  const receiptOwner = useRef(null);

  
  // fetchData declared first - must precede useEffect/useCommanderSync that reference it
  const fetchData = useCallback(async (signal) => {
    const sequence = ++requestId.current;
    try {
      const fetchOpts = { cache: 'no-store', ...(signal instanceof AbortSignal ? { signal } : {}) };
      const [publicRes, waitlistRes, etaRes, yieldRes, waitTimeRes] = await Promise.all([
        fetch(`/api/public/venue/${venueId}`, fetchOpts).catch(() => null),
        fetch(`/api/commander/waitlist/venue/${venueId}?mobile_access=1`, fetchOpts).catch(() => null),
        fetch(`/api/commander/waitlist/eta?venue_id=${encodeURIComponent(venueId)}`, fetchOpts).catch(() => null),
        fetch(`/api/commander/venues/${encodeURIComponent(venueId)}/active-yield`, fetchOpts).catch(() => null),
        fetch(`/api/commander/ai/wait-time/${encodeURIComponent(venueId)}`, fetchOpts).catch(() => null),
      ]);

      const publicData = publicRes?.ok ? await publicRes.json().catch(() => ({})) : {};
      const waitlistData = waitlistRes?.ok ? await waitlistRes.json().catch(() => ({})) : {};
      const etaData = etaRes?.ok ? await etaRes.json().catch(() => null) : null;
      const yieldData = yieldRes?.ok ? await yieldRes.json().catch(() => null) : null;
      const waitTimeData = waitTimeRes?.ok ? await waitTimeRes.json().catch(() => null) : null;

      if (signal?.aborted || sequence !== requestId.current || activeVenue.current !== venueId) return;
      setWaitPredictions(waitTimeData ? normalizeWaitTimePredictions(waitTimeData) : {});
      const room = publicData.success ? publicData.data : null;
      const feed = waitlistData.success ? waitlistData.data : null;
      const board = playerBoard(room, feed, venueId);
      const accessible = room && String(room.venue?.id) === String(venueId) &&
        ![401, 403, 404].includes(waitlistRes?.status) && (feed?.venue_id == null || String(feed.venue_id) === String(venueId));
      setMissing([403, 404].includes(publicRes?.status) || [403, 404].includes(waitlistRes?.status) || (room && !accessible));
      setVenue(accessible ? room.venue : null);
      setEtaPayload(accessible && etaData ? etaData : null);
      setActiveYield(accessible && yieldData ? normalizeActiveVenueYield(yieldData) : null);
      setLiveGamesList(accessible && Array.isArray(room?.live_games) ? room.live_games : []);
      setReason(board.reason);
      setWaitlistColumns(board.columns.map(col => ({ ...col, label: `${GAME_LABELS[col.gameType] || col.gameType.toUpperCase()} ${col.stakes}` })));
      if (!accessible) { setMyEntries([]); setResults([]); return; }

      // Fetch my entries
      const token = await getAuthToken();
      if (sequence !== requestId.current || activeVenue.current !== venueId) return;
      if (receiptOwner.current !== token) {
        receiptOwner.current = token;
        setResults([]); setMyEntries([]);
      }
      if (token) {
        const myRes = await fetch('/api/commander/waitlist/my', {
          headers: { Authorization: `Bearer ${token}` },
          ...fetchOpts,
        });
        if ([401, 403].includes(myRes.status) && sequence === requestId.current) { setMyEntries([]); setArrived(false); setResults([]); }
        if (!myRes.ok) throw new Error(`Request failed (${myRes.status})`);
        const myData = await myRes.json();
        if (myData.success) {
          const flat = (myData.data.entries || []).map(e => ({
            ...e.waitlist_entry,
            venue: e.venue,
            game: e.game,
            position: e.position,
            estimated_wait: e.estimated_wait
          }));
          if (sequence !== requestId.current || activeVenue.current !== venueId) return;
          // Initialize arrived state from checked_in_at (persists across refresh)
          const venueEntries = flat.filter(e => String(e.venue_id) === String(venueId));
          setMyEntries(venueEntries);
          setResults(old => old.map(r => r.status === 'failed' && venueEntries.some(e =>
            ['waiting', 'called'].includes(e.status) && queueKey(e.game_type, e.stakes) === queueKey(r.gameType, r.stakes))
            ? { ...r, status: 'existing', message: 'Confirmed On List' } : r));
          setArrived(venueEntries.length > 0 && venueEntries.every(e => e.checked_in_at));
          setGeofenceVerified((prev) =>
            venueEntries.length > 0
            && (prev || venueEntries.some(e => Boolean(e.arrival_verified_at || e.web_checked_in_at || e.geofence_verified)))
          );
        }
      } else if (sequence === requestId.current) { setMyEntries([]); setArrived(false); setResults([]); }
    } catch (err) {
      if (err.name !== 'AbortError') console.warn('Failed to fetch data:', err);
    } finally {
      if (!signal?.aborted && sequence === requestId.current) setLoading(false);
    }
  }, [venueId]);

  useEffect(() => {
    if (!router.isReady) return;

    if (venueId) {
      setLoading(true); setResults([]); setWaitlistColumns([]); setWaitPredictions({}); setMyEntries([]); setVenue(null); setArrived(false);
      setEtaPayload(null); setActiveYield(null);
      setGeofenceVerified(false); setGeofenceBusy(false); setCallActionBusy(null);
      callActionRef.current = false; geofenceRef.current = false;
      setSuccess(null); setError(null); setJoiningAll(false); joiningRef.current = false;
      pendingAction.current = null; setActionBusy(false);
      const controller = new AbortController();
      fetchData(controller.signal);
      const interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        fetchData(controller.signal);
      }, 30000); // fallback - real-time sync handles instant updates
      const handleVisibilityChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'hidden' && !document.hidden) {
          fetchData(controller.signal);
        }
      };
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
      return () => {
        controller.abort();
        clearInterval(interval);
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
      };
    }
  }, [router.isReady, venueId, fetchData]);
  // Realtime listener - live updates for waitlist/[venueId].js
  useEffect(() => {
    if (!venueId) return;
    const ch = supabase
      .channel(`waitlist:${venueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist', filter: `venue_id=eq.${venueId}` }, () => {
        // Debounce: during Join All Games, multiple inserts fire rapidly
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => { fetchData(); }, 500);
      })
      .subscribe();
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(ch);
    };
  }, [venueId, fetchData]);

  // Commander Data Bus - instant sync when waitlist/games change
  useCommanderSync(venueId || '', fetchData, { entities: ['waitlist', 'games', 'tables'] });

  const hasCalledEntry = myEntries.some((e) => e.status === 'called');
  useEffect(() => {
    if (!hasCalledEntry) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setHoldNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasCalledEntry]);

  // P6-16: Auto-acknowledge active 'called' waitlist entries with single-flight deduplication
  // as soon as a signed-in player views their seat-called banner, suppressing redundant SMS failover.
  useEffect(() => {
    const calledList = myEntries.filter((e) => e && e.status === 'called' && e.id);
    if (calledList.length === 0) return undefined;
    if (typeof document !== 'undefined' && document.hidden) return undefined;

    let cancelled = false;
    (async () => {
      const token = await getAuthToken();
      if (cancelled || !token) return;
      for (const entry of calledList) {
        if (entry.webpush_ack_at) {
          markWaitlistEntryAcked(entry.id);
          if (!cancelled) {
            setAckedEntryMap((prev) => (prev[entry.id] ? prev : { ...prev, [entry.id]: entry.webpush_ack_at }));
          }
          continue;
        }
        if (isWaitlistEntryAcked(entry.id)) continue;
        const ackRes = await acknowledgeWaitlistSeatCall({
          waitlistId: entry.id,
          venueId: Number(venueId) || entry.venue_id || null,
          token,
        });
        if (!cancelled && ackRes?.ok) {
          setAckedEntryMap((prev) => ({
            ...prev,
            [entry.id]: ackRes.webpush_ack_at || new Date().toISOString(),
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [myEntries, venueId]);

  async function handleAcknowledgeSeatCallOnly(entry) {
    if (!entry?.id || callActionRef.current || callActionBusy) return;
    callActionRef.current = true;
    const key = `${entry.id}:ack`;
    setCallActionBusy(key);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
        return;
      }
      const ackRes = await acknowledgeWaitlistSeatCall({
        waitlistId: entry.id,
        venueId: Number(venueId) || entry.venue_id || null,
        token,
      });
      if (!ackRes?.ok) {
        throw new Error(ackRes?.error || 'Could Not Acknowledge Seat Call');
      }
      setAckedEntryMap((prev) => ({
        ...prev,
        [entry.id]: ackRes.webpush_ack_at || new Date().toISOString(),
      }));
      setSuccess('Seat Call Seen - Brush Desk Notified');
    } catch (err) {
      setError(err?.message || 'Could Not Acknowledge Seat Call');
    } finally {
      callActionRef.current = false;
      setCallActionBusy(null);
    }
  }

  function formatHoldRemaining(entry) {
    const rawDeadline = entry?.call_expires_at || entry?.hold_expires_at;
    const targetMs = rawDeadline ? Date.parse(rawDeadline) : NaN;
    if (!Number.isFinite(targetMs)) return null;
    const remainingSec = Math.max(0, Math.floor((targetMs - holdNowMs) / 1000));
    if (remainingSec <= 0) return '00:00 Hold Expired';
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} Hold Remaining`;
  }

  async function handleSeatCallAction(entry, action) {
    if (!entry?.id || callActionRef.current || callActionBusy || pendingAction.current) return;
    callActionRef.current = true;
    const key = `${entry.id}:${action}`;
    setCallActionBusy(key);
    setSuccess(null);
    setError(null);
    try {
      const token = await getAuthToken();
      if (activeVenue.current !== venueId) return;
      if (!token) {
        router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
        return;
      }
      // Ensure webpush_ack_at receipt is recorded idempotently alongside any called seat-call response
      void acknowledgeWaitlistSeatCall({
        waitlistId: entry.id,
        venueId: Number(venueId) || entry.venue_id || null,
        token,
      });
      const res = await fetch('/api/commander/waitlist/call-action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          waitlist_id: entry.id,
          entry_id: entry.id,
          venue_id: Number(venueId),
          action,
        }),
      });
      const result = await res.json().catch(() => null);
      if (activeVenue.current !== venueId) return;
      if (res.status === 401) {
        router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
        return;
      }
      if (!res.ok || result?.success === false) {
        throw new Error(
          result?.error?.message
          || (typeof result?.error === 'string' ? result.error : '')
          || 'Could Not Update Seat Call Response'
        );
      }
      const confirmations = {
        on_my_way: 'On My Way Confirmed - Seat Hold Extended 10 Minutes',
        slide_back: 'Moved Back 2 Spots On The Waitlist',
        pass: 'Seat Passed',
      };
      setSuccess(result?.data?.message || confirmations[action] || 'Seat Response Recorded');
      await fetchData();
    } catch (err) {
      if (activeVenue.current === venueId) {
        setError(err?.message || 'Could Not Send Seat Call Response');
      }
    } finally {
      callActionRef.current = false;
      if (activeVenue.current === venueId) {
        setCallActionBusy(null);
      }
    }
  }

  async function handleGeofenceArrival(targetEntry) {
    if (geofenceRef.current || geofenceBusy || actionBusy || pendingAction.current) return;
    geofenceRef.current = true;
    setGeofenceBusy(true);
    setSuccess(null);
    setError(null);
    try {
      const token = await getAuthToken();
      if (activeVenue.current !== venueId) return;
      if (!token) {
        router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
        return;
      }
      // Ensure webpush_ack_at receipt is recorded idempotently alongside any called seat-call response
      if (targetEntry?.id && targetEntry?.status === 'called') {
        void acknowledgeWaitlistSeatCall({
          waitlistId: targetEntry.id,
          venueId: Number(venueId) || targetEntry.venue_id || null,
          token,
        });
      }
      if (typeof navigator === 'undefined' || !navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
        setError('Location Services Unavailable On This Device - Check In At The Floor Desk');
        return;
      }

      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 15000,
        });
      }).catch((geoErr) => {
        if (geoErr?.code === 1) {
          throw new Error('Location Permission Denied - Allow Browser GPS Access Or Check In At The Floor Desk');
        }
        throw new Error('Could Not Read GPS Signal - Step Closer To The Entrance Or Check In At The Desk');
      });

      const lat = position?.coords?.latitude;
      const lng = position?.coords?.longitude;
      const accuracyMeters = position?.coords?.accuracy;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error('Invalid GPS Coordinates Returned - Check In At The Floor Desk');
      }

      const arrivalPayload = JSON.stringify({
        waitlist_id: targetEntry?.id || undefined,
        venue_id: Number(venueId),
        lat,
        lng,
        ...(Number.isFinite(accuracyMeters) ? { accuracy_meters: accuracyMeters } : {}),
      });
      const arrivalHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      let res = await fetch('/api/commander/waitlist/arrive', {
        method: 'POST',
        headers: arrivalHeaders,
        body: arrivalPayload,
      });
      if ([404, 502, 503].includes(res.status)) {
        res = await fetch('/api/commander-waitlist-arrive', {
          method: 'POST',
          headers: arrivalHeaders,
          body: arrivalPayload,
        });
      }
      const result = await res.json().catch(() => null);
      if (activeVenue.current !== venueId) return;
      if (res.status === 401) {
        router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
        return;
      }
      if (!res.ok || result?.success === false) {
        const dist = Number(result?.data?.distance_meters ?? result?.distance_meters);
        const radius = Number(result?.data?.radius_meters ?? result?.radius_meters ?? 300);
        if (result?.code === 'LOW_GPS_ACCURACY') {
          throw new Error(
            result?.error || 'GPS Accuracy Is Too Low - Enable Precise Location And Retry'
          );
        }
        if (Number.isFinite(dist) && dist > 0) {
          throw new Error(
            `You Are ${Math.round(dist)}m From Venue (${Math.round(radius)}m Geofence) - Step Inside The Poker Room And Retry`
          );
        }
        throw new Error(
          result?.error?.message
          || (typeof result?.error === 'string' ? result.error : '')
          || 'Could Not Verify Geofenced Venue Arrival - Check In At The Desk'
        );
      }

      setGeofenceVerified(true);
      setArrived(true);
      setSuccess('In-Room Arrival Confirmed');
      await fetchData();
    } catch (err) {
      if (activeVenue.current === venueId) {
        setError(err?.message || 'Could Not Verify Venue Arrival');
      }
    } finally {
      geofenceRef.current = false;
      if (activeVenue.current === venueId) {
        setGeofenceBusy(false);
      }
    }
  }

  async function getAuthToken() {
    // 1. Fresh SDK-managed access token (decodes JWT exp locally; refreshes under Web Lock near expiry)
    if (typeof getFreshAccessToken === 'function') {
      const fresh = await getFreshAccessToken().catch(() => null);
      if (fresh) return fresh;
    }

    // 2. Synchronous access token fallback
    const _authToken = typeof getAccessToken === 'function' ? getAccessToken() : null;
    if (_authToken) return _authToken;

    // 3. Storage fallback: smarter-poker-auth & legacy sb-*-auth-token keys
    try {
      const cached = localStorage.getItem('smarter-poker-auth');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.access_token) return parsed.access_token;
      }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    const sbKeys = Object.keys(localStorage || {}).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
    if (sbKeys.length > 0) {
      try {
        const parsed = JSON.parse(localStorage.getItem(sbKeys[0]) || '');
        return parsed.access_token || null;
      } catch { return null; }
    }
    return null;
  }

  const knownJoined = col => results.some(r => queueKey(r.gameType, r.stakes) === queueKey(col.gameType, col.stakes) && r.status !== 'failed');
  const available = waitlistColumns.filter(col => col.canJoin && !isMyEntry(col.gameType, col.stakes) && !knownJoined(col));
  const retryGames = available.filter(col => results.some(r => r.status === 'failed' && queueKey(r.gameType, r.stakes) === queueKey(col.gameType, col.stakes)));

  // Honor ?game= query preselection when matching an active live game or waitlist column (L-12)
  const preselectedColumn = (() => {
    const rawParam = Array.isArray(requestedGameParam) ? requestedGameParam[0] : requestedGameParam;
    const token = typeof rawParam === 'string' ? rawParam.trim() : '';
    if (!token || waitlistColumns.length === 0) return null;
    const lower = token.toLowerCase();
    const matchedLiveGame = liveGamesList.find((g) => String(g?.id || '').toLowerCase() === lower);
    const targetKey = matchedLiveGame ? queueKey(matchedLiveGame.game_type, matchedLiveGame.stakes) : null;
    return waitlistColumns.find((col) => {
      const colKey = queueKey(col.gameType, col.stakes);
      if (targetKey && colKey === targetKey) return true;
      if (String(col.gameId || col.id || '').toLowerCase() === lower) return true;
      if (colKey.toLowerCase() === lower) return true;
      if (String(col.label || '').toLowerCase() === lower) return true;
      if (`${col.gameType}-${col.stakes}`.toLowerCase() === lower) return true;
      if (String(col.gameType || '').toLowerCase() === lower) return true;
      return false;
    }) || null;
  })();

  const orderedColumns = preselectedColumn
    ? [preselectedColumn, ...waitlistColumns.filter((c) => c !== preselectedColumn)]
    : waitlistColumns;

  async function joinGames(selection) {
    const games = selection.filter(col => available.includes(col));
    if (!games.length || joiningRef.current) return;
    joiningRef.current = true;
    setJoiningAll(true); setError(null); setSuccess(null);
    try {
      const token = await getAuthToken();
      if (activeVenue.current !== venueId) return;
      if (!token) { router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`); return; }
      if (receiptOwner.current !== token) { receiptOwner.current = token; setResults([]); setMyEntries([]); }
      const updates = [];
      for (const col of games) {
        if (activeVenue.current !== venueId) return;
        updates.push(await submitPlayerGame(col, venueId, token, fetch));
      }
      if (activeVenue.current !== venueId || receiptOwner.current !== token) return;
      const keys = new Set(updates.map(col => queueKey(col.gameType, col.stakes)));
      setResults(old => [...old.filter(col => !keys.has(queueKey(col.gameType, col.stakes))), ...updates]);
      await fetchData();
    } finally {
      if (activeVenue.current === venueId) { joiningRef.current = false; setJoiningAll(false); }
    }
  }

  async function updateMyWaitlist(entry) {
    if (pendingAction.current) return;
    const operation = { venueId };
    pendingAction.current = operation;
    const current = () => activeVenue.current === venueId && pendingAction.current === operation;
    setActionBusy(true);
    setSuccess(null);
    setError(null);
    try {
      const token = await getAuthToken();
      if (!current()) return;
      const signIn = () => router.push(`/auth/login?redirect=/hub/commander/waitlist/${venueId}`);
      if (!token) { signIn(); return; }
      const headers = { Authorization: `Bearer ${token}` };
      const response = entry
        ? await fetch(`/api/commander/waitlist/${encodeURIComponent(entry.id)}`, { method: 'DELETE', headers })
        : await fetch('/api/commander/waitlist/arrive', {
          method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ venue_id: Number(venueId) }),
        });
      const result = await response.json().catch(() => null);
      const activeToken = await getAuthToken();
      if (!current() || token !== activeToken) return;
      if (response.status === 401) { signIn(); return; }
      const confirmed = entry ? result?.data?.removed === true
        : result?.data?.arrived === true && Number.isInteger(result.data.entries_updated) && result.data.entries_updated >= 0;
      if (!response.ok || result?.success !== true || !confirmed) {
        throw new Error(result?.error?.message || (entry ? 'Could Not Confirm Removal' : 'Could Not Confirm Arrival'));
      }
      if (entry) {
        setMyEntries(old => old.filter(item => item.id !== entry.id));
        setResults(old => old.filter(item => queueKey(item.gameType, item.stakes) !== queueKey(entry.game_type, entry.stakes)));
        setSuccess('Left The Waitlist');
      } else {
        setArrived(true);
        setSuccess(result.data.entries_updated > 0 ? 'Arrival Recorded' : 'Already Checked In');
      }
      await fetchData();
    } catch (err) {
      if (current()) {
        setError(err?.message || (entry ? 'Could Not Confirm Removal' : 'Could Not Confirm Arrival'));
        await fetchData();
      }
    } finally {
      if (current()) { pendingAction.current = null; setActionBusy(false); }
    }
  }

  function isMyEntry(gameType, stakes) {
    return myEntries.find(e =>
      queueKey(e.game_type, e.stakes) === queueKey(gameType, stakes) &&
      (e.status === 'waiting' || e.status === 'called')
    );
  }

  const totalWaiting = waitlistColumns.reduce((s, c) => s + c.count, 0);

  // ═══ LOADING ═══
  if (loading) {
    return (
      <div style={S.page}>
        <div style={S.loadingBox}>
          <Loader2 style={{ width: 32, height: 32, color: '#86DAFF', animation: 'spin 1s linear infinite' }} />
          <p style={{ color: '#9FB3C8', marginTop: 12 }}>Loading Waitlist...</p>
        </div>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!venue) {
    return (
      <div className="cmd-page" style={S.page}>
        <header className="cmd-header-full">
          <div style={S.headerTop}>
            <h1 style={S.headerTitle}>Poker Waiting List</h1>
          </div>
        </header>
        <main style={S.loadingBox}>
          <MapPin style={{ width: 32, height: 32, color: '#9FB3C8' }} />
          <p style={{ color: '#F2F7FF', fontSize: 20, marginTop: 12 }}>{missing ? 'Venue Not Found' : 'Waitlist Temporarily Unavailable'}</p>
          {!missing && <button type="button" style={S.joinBtn} onClick={() => fetchData()}>Retry</button>}
        </main>
      </div>
    );
  }

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title={`${venue.name} Waitlist`}
        description={`Join the waitlist at ${venue.name} - powered by Club Commander`}
        noindex={true}
      />

      <div className="cmd-page" style={S.page}>
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.push(`/hub/venues/${encodeURIComponent(venueId)}`)} aria-label={`Back To ${venue.name}`}>
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        {/* #SMARTERDESIGN page image header (scene + painted help from CommanderPageShell) */}
        <header className="cmd-header-full">
          <div style={S.headerTop}>
            <div style={S.headerLeft}>
              <span style={S.clubName}>{venue.name}</span>
            </div>
            <h1 style={S.headerTitle}>Poker Waiting List</h1>
            <div style={S.headerRight}>
              <span style={S.poweredBy}>Powered By</span>
              <span style={S.poweredBrand}>Club Commander</span>
            </div>
          </div>
          <div style={S.headerStats}>
            <span style={S.statText}>
              {totalWaiting} Waiting · {waitlistColumns.length} game{waitlistColumns.length !== 1 ? 's' : ''}
            </span>
            <span style={S.liveBadge}>
              <span style={S.liveDot} />
              {reason === 'unavailable' ? 'Unavailable' : 'Live'}
            </span>
          </div>
        </header>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '8px 16px 4px' }}>
          <PlayerLocaleSwitcher />
        </div>

        {activeYield && (
          <div style={{ padding: '4px 16px 8px' }}>
            <div
              role="status"
              data-testid="active-yield-happy-hour-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(12, 85, 192, 0.28), rgba(56, 189, 248, 0.18))',
                border: '1.5px solid #22D3EE',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Zap style={{ width: 16, height: 16, color: '#22D3EE', flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#F2F7FF' }}>
                    {activeYield.badge_label || t('happy_hour_active')}
                  </div>
                  {activeYield.description && (
                    <div style={{ fontSize: 11, color: '#BDD0E2', marginTop: 2 }}>
                      {activeYield.description}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {activeYield.comp_multiplier > 1 && (
                  <span
                    data-testid="active-yield-comp-multiplier-pill"
                    style={{
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: 'rgba(56, 189, 248, 0.2)',
                      border: '1px solid #38BDF8',
                      color: '#38BDF8',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {`${activeYield.comp_multiplier}x Comps Active Now`}
                  </span>
                )}
                {activeYield.seat_fee_discount_pct > 0 && (
                  <span
                    data-testid="active-yield-seat-discount-pill"
                    style={{
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: 'rgba(34, 211, 238, 0.18)',
                      border: '1px solid #86DAFF',
                      color: '#86DAFF',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {`${activeYield.seat_fee_discount_pct}% Seat Fee Discount`}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {reason !== 'open' && <div role="status" style={S.alertArea}>{({ closed: 'Room Closed', full: 'Waitlist Full', no_games: 'No Games Accepting Mobile Signups' })[reason] || 'Mobile Signup Unavailable'} · See The Desk</div>}
        {results.length > 0 && <section aria-label="Signup Results" aria-live="polite" style={S.alertArea}>
          {results.map(r => <div key={queueKey(r.gameType, r.stakes)}>
            {r.label} · {r.message}
            {r.entry && !myEntries.some(e => e.id === r.entry.id) && <>
              {Number.isInteger(r.entry.position) && r.entry.position > 0 && <span> · #{r.entry.position}</span>}
              <PersonalStatus entry={r.entry} />
            </>}
          </div>)}
          {retryGames.length > 0 && <button style={S.joinBtn} disabled={joiningAll} onClick={() => joinGames(retryGames)}>Retry Failed Games</button>}
        </section>}
        {/* ═══ ALERTS ═══ */}
        {(success || error) && (
          <div style={S.alertArea}>
            {success && (
              <div role="status" style={S.successAlert}>
                <CheckCircle style={{ width: 16, height: 16, color: '#38BDF8', flexShrink: 0 }} />
                <span style={{ color: '#38BDF8', fontSize: 14, fontWeight: 600 }}>{success}</span>
              </div>
            )}
            {error && (
              <div role="alert" style={S.errorAlert}>
                <span style={{ color: '#EF4444', fontSize: 14, fontWeight: 600 }}>{error}</span>
              </div>
            )}
          </div>
        )}

        {/* ═══ MY WAITLIST SUMMARY + ACTIONS ═══ */}
        {(() => {
          const activeEntries = myEntries.filter(e => e.status === 'waiting' || e.status === 'called');
          if (activeEntries.length === 0) return null;
          const calledEntries = activeEntries.filter(e => e.status === 'called');
          const unverifiedEntry = activeEntries.find(
            e => !e.arrival_verified_at && !e.web_checked_in_at && !e.geofence_verified && (e.is_call_ahead || e.call_ahead || e.signup_method === 'web' || !e.checked_in_at)
          ) || activeEntries.find(e => !e.arrival_verified_at && !e.web_checked_in_at && !e.geofence_verified);
          const isAllVerified = geofenceVerified || activeEntries.every(e => Boolean(e.arrival_verified_at || e.web_checked_in_at || e.geofence_verified));

          return (
            <div style={S.myEntriesArea}>
              <div style={S.myEntriesHeader}>
                <span style={S.myEntriesTitle}>Your Waitlists</span>
                <span style={S.myEntriesCount}>
                  {activeEntries.length} game{activeEntries.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div style={S.myEntriesList}>
                {activeEntries.map(entry => {
                  const entryPred = matchWaitTimePrediction(waitPredictions, entry.game_type, entry.stakes);
                  return (
                    <div key={entry.id} style={{
                      ...S.myEntryChip, flexWrap: 'wrap',
                      ...(entry.status === 'called' ? S.myEntryChipCalled : {})
                    }}>
                      <span style={{ fontWeight: 700, color: entry.status === 'called' ? '#86DAFF' : '#F2F7FF' }}>
                        {GAME_LABELS[entry.game_type] || entry.game_type} {entry.stakes}
                      </span>
                      <span style={{ fontSize: 11, color: entry.status === 'called' ? '#86DAFF' : '#9FB3C8' }}>
                        {entry.status === 'called' ? 'CALLED' : `#${entry.position || '?'}`}
                      </span>
                      {entry.status !== 'called' && entryPred?.range_label && (
                        <span
                          data-testid={`my-wait-range-${entry.id}`}
                          style={{ fontSize: 11, fontWeight: 700, color: '#22D3EE' }}
                        >
                          Est. {entryPred.range_label}
                        </span>
                      )}
                      <PersonalStatus entry={entry} />
                    </div>
                  );
                })}
              </div>

              {/* Actionable 1-Tap Seat-Call Response Panel */}
              {calledEntries.map((calledEntry) => {
                const holdLabel = formatHoldRemaining(calledEntry);
                const isSeen = Boolean(
                  calledEntry.webpush_ack_at
                  || ackedEntryMap[calledEntry.id]
                  || isWaitlistEntryAcked(calledEntry.id)
                );
                return (
                  <div
                    key={`call-panel-${calledEntry.id}`}
                    data-testid={`seat-called-action-panel-${calledEntry.id}`}
                    style={{
                      marginBottom: 10,
                      padding: '12px',
                      borderRadius: 8,
                      background: 'rgba(16, 84, 174, 0.24)',
                      border: '1.5px solid #1054AE',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 800, color: '#F2F7FF' }}>
                          Seat Ready: {GAME_LABELS[calledEntry.game_type] || calledEntry.game_type} {calledEntry.stakes}
                        </span>
                        {isSeen && (
                          <span
                            data-testid={`seat-call-seen-badge-${calledEntry.id}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'rgba(56, 189, 248, 0.18)',
                              border: '1px solid #38BDF8',
                              color: '#38BDF8',
                              fontSize: 11,
                              fontWeight: 800,
                            }}
                          >
                            <CheckCircle style={{ width: 12, height: 12 }} />
                            Seat Call Seen
                          </span>
                        )}
                      </div>
                      {holdLabel && (
                        <span
                          data-testid={`seat-call-hold-countdown-${calledEntry.id}`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 800, color: '#F2F7FF', fontVariantNumeric: 'tabular-nums' }}
                        >
                          <Clock style={{ width: 13, height: 13 }} />
                          {holdLabel}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}>
                      <button
                        type="button"
                        data-testid="seat-call-on-my-way-btn"
                        disabled={Boolean(callActionBusy)}
                        onClick={() => handleSeatCallAction(calledEntry, 'on_my_way')}
                        style={{
                          minHeight: 44,
                          padding: '9px 10px',
                          borderRadius: 6,
                          border: '1.5px solid #38BDF8',
                          background: 'rgba(56, 189, 248, 0.16)',
                          color: '#38BDF8',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        On My Way / Acknowledge Seat Call
                      </button>
                      {!isSeen && (
                        <button
                          type="button"
                          data-testid="seat-call-ack-only-btn"
                          disabled={Boolean(callActionBusy)}
                          onClick={() => handleAcknowledgeSeatCallOnly(calledEntry)}
                          style={{
                            minHeight: 44,
                            padding: '9px 10px',
                            borderRadius: 6,
                            border: '1.5px solid #1054AE',
                            background: 'rgba(16, 84, 174, 0.25)',
                            color: '#F2F7FF',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Acknowledge Seat Call
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="seat-call-slide-back-btn"
                        disabled={Boolean(callActionBusy)}
                        onClick={() => handleSeatCallAction(calledEntry, 'slide_back')}
                        style={{
                          minHeight: 44,
                          padding: '9px 10px',
                          borderRadius: 6,
                          border: '1.5px solid #445E77',
                          background: 'rgba(10, 25, 47, 0.9)',
                          color: '#F2F7FF',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Slide Back 2 Spots
                      </button>
                      <button
                        type="button"
                        data-testid="seat-call-pass-btn"
                        disabled={Boolean(callActionBusy)}
                        onClick={() => handleSeatCallAction(calledEntry, 'pass')}
                        style={{
                          minHeight: 44,
                          padding: '9px 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(239, 68, 68, 0.5)',
                          background: 'rgba(239, 68, 68, 0.12)',
                          color: '#EF4444',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Pass Seat
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Geofenced GPS Venue Arrival Check-In */}
              {isAllVerified ? (
                <div
                  data-testid="waitlist-geofence-verified-badge"
                  style={{ ...S.arrivedConfirm, marginBottom: arrived ? 0 : 8 }}
                >
                  <CheckCircle style={{ width: 15, height: 15 }} />
                  <span>In-Room Arrival Confirmed</span>
                </div>
              ) : unverifiedEntry ? (
                <button
                  type="button"
                  data-testid="waitlist-geofence-arrive-btn"
                  onClick={() => handleGeofenceArrival(unverifiedEntry)}
                  disabled={geofenceBusy || actionBusy}
                  style={{
                    ...S.arrivedBtn,
                    marginBottom: 8,
                    borderColor: '#22D3EE',
                    background: 'rgba(34, 211, 238, 0.12)',
                    color: '#86DAFF',
                  }}
                >
                  {geofenceBusy ? (
                    <Loader2 style={{ width: 15, height: 15, animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Navigation style={{ width: 15, height: 15 }} />
                  )}
                  <span>I&apos;M Here - Verify Arrival</span>
                </button>
              ) : null}

              {!arrived && (
                <button onClick={() => updateMyWaitlist(null)} disabled={actionBusy} style={S.arrivedBtn}>
                  I've Arrived
                </button>
              )}
              {arrived && !isAllVerified && (
                <div style={S.arrivedConfirm}>
                  <CheckCircle style={{ width: 14, height: 14 }} />
                  Checked In At The Room
                </div>
              )}
            </div>
          );
        })()}

        {/* ═══ PRESELECTED GAME CALLOUT (?game=) ═══ */}
        {preselectedColumn && (
          <div style={{ padding: '8px 16px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 14px', borderRadius: 8, border: '1px solid #86DAFF', background: 'rgba(12, 85, 192, 0.2)' }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#86DAFF', letterSpacing: '0.8px' }}>Selected Game</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#F2F7FF' }}>{preselectedColumn.label}</div>
              </div>
              {preselectedColumn.canJoin && !isMyEntry(preselectedColumn.gameType, preselectedColumn.stakes) && !knownJoined(preselectedColumn) && (
                <button
                  type="button"
                  onClick={() => joinGames([preselectedColumn])}
                  disabled={joiningAll}
                  style={{ ...S.joinBtn, width: 'auto', padding: '8px 16px', ...(joiningAll ? S.joinBtnDisabled : {}) }}
                >
                  Join Selected Game
                </button>
              )}
            </div>
          </div>
        )}

        {/* ═══ JOIN ALL BUTTON ═══ */}
        {available.length > 1 && !retryGames.length && (
          <div style={S.joinAllArea}>
            <button
              onClick={() => joinGames(available)}
              disabled={joiningAll}
              style={{
                ...S.joinAllBtn,
                ...(joiningAll ? S.joinBtnDisabled : {}),
              }}
            >
              {joiningAll ? (
                <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} />
              ) : (
                'Join All Games'
              )}
            </button>
          </div>
        )}

        {/* ═══ GAME COLUMNS - mirrors desk view ═══ */}
        {waitlistColumns.length === 0 ? (
          <div style={S.emptyState}>
            <Users style={{ width: 40, height: 40, color: '#2A4560', opacity: 0.5 }} />
            <p style={{ color: '#5A7590', fontSize: 16, marginTop: 12 }}>No Games Running</p>
          </div>
        ) : (
          <div style={S.columnsArea}>
            <div style={S.columnsGrid}>
              {orderedColumns.map((col) => {
                const myEntry = isMyEntry(col.gameType, col.stakes);
                const isJoining = joiningAll;
                const isPreselected = preselectedColumn === col;
                const colEtaLabel = resolveWaitlistGameEtaLabel(etaPayload, col.gameType, col.stakes, col.count);
                const colWaitPred = matchWaitTimePrediction(waitPredictions, col.gameType, col.stakes);

                return (
                  <div key={col.label} style={{ ...S.column, ...(isPreselected ? { borderColor: '#86DAFF', boxShadow: '0 0 18px rgba(134, 218, 255, 0.25)' } : {}) }}>
                    {/* Cobalt gradient header */}
                    <div style={S.columnHeader}>
                      <div>{col.label}</div>
                      {col.kind === 'interest' && <span style={{ display: 'block', fontSize: 13 }}>Interest List</span>}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4, fontSize: 11, fontWeight: 700, textTransform: 'none', letterSpacing: '0.3px' }}>
                        <span style={{ color: '#F2F7FF', opacity: 0.9 }}>{`${col.count} Waiting`}</span>
                        {colEtaLabel && (
                          <span
                            data-testid={`waitlist-eta-badge-${queueKey(col.gameType, col.stakes)}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 7px',
                              borderRadius: 999,
                              background: 'rgba(4, 13, 24, 0.55)',
                              border: '1px solid #86DAFF',
                              color: '#86DAFF',
                              fontWeight: 800,
                            }}
                          >
                            <Clock style={{ width: 11, height: 11 }} />
                            <span>{`${t('waitlist_eta_label')}: ${colEtaLabel}`}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {colWaitPred?.range_label && (col.players.length > 0 || (colWaitPred.p80_minutes ?? 0) > 0) && (
                      <div
                        data-testid={`column-wait-range-${queueKey(col.gameType, col.stakes)}`}
                        style={{
                          padding: '6px 8px',
                          background: '#071420',
                          borderBottom: '1px solid #1D3550',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#86DAFF' }}>
                          <Clock style={{ width: 12, height: 12, color: '#22D3EE' }} />
                          <span>Est. {colWaitPred.range_label}</span>
                        </span>
                        {colWaitPred.confidence_label && (
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#BDD0E2', padding: '1px 6px', borderRadius: 4, border: '1px solid rgba(34, 211, 238, 0.35)', background: 'rgba(10, 21, 37, 0.9)' }}>
                            {colWaitPred.confidence_label}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Player names - fills remaining height */}
                    <div style={S.columnBody}>
                      {col.players.length === 0 ? (
                        <div style={S.noPlayers}>No Players Waiting</div>
                      ) : (
                        col.players.map((player) => {
                          const isCalled = player.status === 'called';
                          const isWeb = player.signup_method === 'web';
                          const isMe = myEntries.find(m => m.id === player.id);
                          return (
                            <div
                              key={player.id}
                              style={{
                                ...S.playerRow,
                                ...(isCalled ? S.playerRowCalled : {}),
                                ...(isMe ? S.playerRowMe : {}),
                              }}
                            >
                              <span style={S.playerNameWrap}>
                                {isWeb && (
                                  <Globe style={{ width: 14, height: 14, color: '#3B82F6', flexShrink: 0 }} />
                                )}
                                <span style={{
                                  ...S.playerName,
                                  color: isCalled ? '#86DAFF' : isMe ? '#86DAFF' : '#F2F7FF',
                                }}>
                                  {player.alias || titleCase(player.player_name)}
                                </span>
                                {isMe && <span style={S.youBadge}>YOU</span>}
                              </span>
                              {isCalled && <span style={S.calledBadge}>CALLED</span>}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Join / Leave button at bottom */}
                    <div style={S.columnFooter}>
                      {myEntry ? (
                        <button
                          onClick={() => updateMyWaitlist(myEntry)}
                          disabled={actionBusy}
                          style={S.leaveBtn}
                        >
                          <X style={{ width: 14, height: 14 }} />
                          Leave List
                        </button>
                      ) : col.canJoin && !knownJoined(col) ? (
                        <button
                          onClick={() => joinGames([col])}
                          disabled={isJoining}
                          style={{
                            ...S.joinBtn,
                            ...(isJoining ? S.joinBtnDisabled : {}),
                          }}
                        >
                          {isJoining ? (
                            <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} />
                          ) : (
                            'Join List'
                          )}
                        </button>
                      ) : knownJoined(col) ? <span>On List</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ SMART GAME-STARTER PLAYER INTEREST POOLS ═══ */}
        <div style={{ padding: '4px 16px 12px' }}>
          <GameStarterInterestPoolsCard venueId={venueId} venueName={venue?.name || ''} />
        </div>

        {/* ═══ HOW IT WORKS ═══ */}
        <div style={S.bottomArea}>
          <button
            style={S.howItWorksToggle}
            onClick={() => setShowHowItWorks(!showHowItWorks)}
          >
            HOW IT WORKS
            {showHowItWorks
              ? <ChevronUp style={{ width: 16, height: 16 }} />
              : <ChevronDown style={{ width: 16, height: 16 }} />
            }
          </button>
          {showHowItWorks && (
            <div style={S.howItWorksContent}>
              {[
                'Find your game and tap "Join List"',
                'Your Name Appears On The Board Instantly',
                'You\'ll get a text when your seat is ready',
                'Check In At The Desk When You Arrive'
              ].map((step, idx) => (
                <div key={idx} style={S.howStep}>
                  <div style={S.stepNum}>{idx + 1}</div>
                  <p style={S.stepText}>{step}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ═══ TICKER - matches desk ═══ */}
        <div style={S.ticker}>
          <span style={S.tickerText}>
            - {totalWaiting} player{totalWaiting !== 1 ? 's' : ''} Currently Waiting
          </span>
          <span style={S.tickerText}>
            Download The Smarter Poker App
          </span>
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes live-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
      `}</style>
    </>
    </CommanderPageShell>
  );
}

// ═══════════════════════════════════════════════
// STYLES - Commander Desk Mirror
// ═══════════════════════════════════════════════
const S = {
  page: {
    minHeight: '100vh',
    background: '#040D18',
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
    display: 'flex',
    flexDirection: 'column',
  },
  loadingBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
  },

  // ── Header ──
  header: {
    background: '#071420',
    borderBottom: '2px solid #5A7590',
  },
  headerTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 16px',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    flex: '0 1 auto',
  },
  clubName: {
    color: '#86DAFF',
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '0.5px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  headerTitle: {
    color: '#F2F7FF',
    fontSize: 18,
    fontWeight: 800,
    textAlign: 'center',
    margin: 0,
    flex: 1,
    whiteSpace: 'nowrap',
  },
  headerRight: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    flex: '0 0 auto',
  },
  poweredBy: {
    fontSize: 8,
    color: '#9FB3C8',
    letterSpacing: '1px',
    fontWeight: 600,
  },
  poweredBrand: {
    fontSize: 10,
    color: '#86DAFF',
    fontWeight: 800,
    letterSpacing: '1px',
  },
  headerStats: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 16px',
    borderTop: '1px solid #1D3550',
  },
  statText: {
    fontSize: 12,
    color: '#9FB3C8',
    fontWeight: 600,
  },
  liveBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 11,
    fontWeight: 800,
    color: '#38BDF8',
    letterSpacing: '1.5px',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: '#38BDF8',
    animation: 'live-dot 1.5s ease-in-out infinite',
    boxShadow: '0 0 8px rgba(56, 189, 248, 0.6)',
  },

  // ── Alerts ──
  alertArea: {
    padding: '0 16px',
  },
  successAlert: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    margin: '8px 0',
    borderRadius: 8,
    background: 'rgba(56, 189, 248, 0.1)',
    border: '1px solid rgba(56, 189, 248, 0.3)',
  },
  errorAlert: {
    padding: '10px 16px',
    margin: '8px 0',
    borderRadius: 8,
    background: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
  },

  // ── Game Columns ──
  columnsArea: {
    flex: 1,
    display: 'flex',
    padding: '12px 16px',
    overflow: 'hidden',
  },
  columnsGrid: {
    display: 'flex',
    gap: 2,
    width: '100%',
    alignItems: 'stretch',
  },
  column: {
    flex: 1,
    minWidth: 0,
    border: '3px solid #5A7590',
    borderRadius: 4,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: '#0A1829',
  },
  columnHeader: {
    padding: '14px 10px',
    textAlign: 'center',
    fontWeight: 800,
    fontSize: 20,
    color: '#fff',
    textTransform: 'uppercase',
    letterSpacing: '1px',
    background: 'linear-gradient(180deg, #5AA9FF 0%, #3A8FC0 40%, #0C55C0 100%)',
    textShadow: '0 2px 4px rgba(0,0,0,0.5)',
    borderBottom: '2px solid #86DAFF',
    flexShrink: 0,
  },
  columnBody: {
    flex: 1,
    background: '#0A1829',
  },
  noPlayers: {
    padding: '16px 12px',
    textAlign: 'center',
    fontSize: 13,
    color: '#445E77',
    fontStyle: 'italic',
  },
  playerRow: {
    padding: '8px 12px',
    borderBottom: '1px solid #1D3550',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playerRowCalled: {
    backgroundColor: 'rgba(134, 218, 255, 0.1)',
  },
  playerRowMe: {
    backgroundColor: 'rgba(134, 218, 255, 0.06)',
  },
  playerNameWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  playerName: {
    fontSize: 16,
    fontWeight: 700,
    letterSpacing: '0.3px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  youBadge: {
    fontSize: 9,
    fontWeight: 800,
    color: '#000',
    background: '#86DAFF',
    padding: '1px 5px',
    borderRadius: 3,
    letterSpacing: '0.5px',
    flexShrink: 0,
  },
  calledBadge: {
    fontSize: 12,
    fontWeight: 800,
    color: '#000',
    background: '#86DAFF',
    padding: '2px 6px',
    borderRadius: 3,
    letterSpacing: '0.5px',
    flexShrink: 0,
  },


  // ── Column footer - Join button ──
  columnFooter: {
    padding: '8px',
    borderTop: '1px solid #2A4560',
    background: '#071420',
    flexShrink: 0,
  },
  joinBtn: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 6,
    border: '2px solid #86DAFF',
    background: 'linear-gradient(180deg, rgba(134, 218, 255,0.15), rgba(134, 218, 255,0.05))',
    color: '#86DAFF',
    fontSize: 14,
    fontWeight: 800,
    letterSpacing: '1px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    transition: 'all 0.15s ease',
  },
  joinBtnDisabled: {
    opacity: 0.5,
    cursor: 'default',
  },
  leaveBtn: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 6,
    border: '1px solid rgba(239, 68, 68, 0.4)',
    background: 'rgba(239, 68, 68, 0.08)',
    color: '#EF4444',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },

  // ── Empty state ──
  emptyState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '80px 20px',
  },

  // ── How It Works ──
  bottomArea: {
    padding: '0 16px 8px',
    flexShrink: 0,
  },
  howItWorksToggle: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    width: '100%',
    padding: '10px 0',
    background: 'none',
    border: 'none',
    color: '#5A7590',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '1.5px',
    textTransform: 'uppercase',
    cursor: 'pointer',
  },
  howItWorksContent: {
    borderRadius: 10,
    border: '1px solid #2A4560',
    background: '#071420',
    padding: '12px 16px',
    marginTop: 4,
  },
  howStep: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '8px 0',
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #0A1829, #132A42)',
    border: '1.5px solid #86DAFF',
    color: '#86DAFF',
    fontSize: 11,
    fontWeight: 800,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepText: {
    color: '#BDD0E2',
    fontSize: 13,
    margin: 0,
  },

  // ── Bottom ticker - matches desk ──
  ticker: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 16px',
    background: '#071420',
    borderTop: '2px solid #5A7590',
    flexShrink: 0,
  },
  tickerText: {
    color: '#86DAFF',
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: '0.5px',
  },

  // ── My Entries Summary ──
  myEntriesArea: {
    margin: '0 16px 8px',
    padding: '12px 14px',
    borderRadius: 8,
    background: 'rgba(134, 218, 255, 0.06)',
    border: '1px solid rgba(134, 218, 255, 0.2)',
  },
  myEntriesHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  myEntriesTitle: {
    fontSize: 13,
    fontWeight: 800,
    color: '#86DAFF',
    letterSpacing: '0.5px',
    textTransform: 'uppercase',
  },
  myEntriesCount: {
    fontSize: 11,
    fontWeight: 600,
    color: '#9FB3C8',
  },
  myEntriesList: {
    display: 'flex',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  myEntryChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 10px',
    borderRadius: 6,
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid #2A4560',
    fontSize: 13,
  },
  myEntryChipCalled: {
    background: 'rgba(134, 218, 255, 0.1)',
    border: '1px solid rgba(134, 218, 255, 0.4)',
  },
  arrivedBtn: {
    width: '100%',
    padding: '10px 16px',
    borderRadius: 6,
    border: '2px solid #38BDF8',
    background: 'rgba(56, 189, 248, 0.08)',
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: 800,
    letterSpacing: '0.5px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  arrivedConfirm: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '8px 16px',
    borderRadius: 6,
    background: 'rgba(56, 189, 248, 0.08)',
    border: '1px solid rgba(56, 189, 248, 0.2)',
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: 600,
  },

  // ── Join All ──
  joinAllArea: {
    padding: '0 16px 8px',
  },
  joinAllBtn: {
    width: '100%',
    padding: '12px 16px',
    borderRadius: 8,
    border: '2px solid #86DAFF',
    background: 'linear-gradient(180deg, rgba(134, 218, 255,0.2), rgba(134, 218, 255,0.08))',
    color: '#86DAFF',
    fontSize: 15,
    fontWeight: 800,
    letterSpacing: '1.5px',
    textTransform: 'uppercase',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    transition: 'all 0.15s ease',
    boxShadow: '0 2px 12px rgba(134, 218, 255, 0.15)',
  },
};

PlayerWaitlistPage.getLayout = commanderPageLayout;
