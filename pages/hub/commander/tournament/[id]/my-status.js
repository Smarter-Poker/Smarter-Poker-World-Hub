/**
 * Player Tournament Status / My Chips
 * /hub/commander/tournament/[id]/my-status
 * 
 * Allows authenticated players to:
 * - View their tournament status (chips, position, table/seat)
 * - Self-report their chip count (WSOP+ feature)
 * - See tournament info (current level, blinds, players remaining)
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../../../../src/lib/supabase';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import TournamentStoryCard from '../../../../../src/components/social/TournamentStoryCard';
import { Trophy, Users, Loader2, CheckCircle2, ChevronLeft, Coins, TrendingUp, Hash, Bell, Share2, Camera, ShieldCheck, Star, Send, AlertCircle } from 'lucide-react';
import useTournamentRealtime from '../../../../../src/hooks/useTournamentRealtime';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../../src/lib/authUtils';
import useTrainingBus from '../../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import TournamentCheckInCard from '../../../../../src/components/commander/tournaments/TournamentCheckInCard';
import TournamentLiveMediaCard from '../../../../../src/components/commander/player/TournamentLiveMediaCard';
import PlayerLocaleSwitcher from '../../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../../src/lib/commander/usePlayerLocale';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

export function normalizeStakingSplitsPayload(sJson) {
  const root = sJson?.data && typeof sJson.data === 'object' ? sJson.data : sJson;
  const rawSplits = Array.isArray(root?.splits)
    ? root.splits
    : Array.isArray(root?.backers)
      ? root.backers
      : Array.isArray(root?.shares)
        ? root.shares
        : Array.isArray(root?.staking_splits)
          ? root.staking_splits
          : [];
  if (rawSplits.length === 0) return null;

  const normalized = rawSplits.map((item, idx) => {
    const resolvedPct = item?.share_pct
      ?? (Number.isFinite(Number(item?.share_bps)) ? Number(item.share_bps) / 100 : item?.percentage);
    const resolvedPayout = item?.payout_amount
      ?? (item?.payout_share_cents != null && Number.isFinite(Number(item.payout_share_cents))
        ? Number(item.payout_share_cents) / 100
        : item?.estimated_payout);
    return {
      id: item?.id || `split-${idx}`,
      backer_name: String(item?.backer_name || item?.investor_name || item?.display_name || 'Verified Backer').replace(/[\u2012\u2013\u2014\u2015]/g, '-'),
      share_pct: Number(resolvedPct ?? 0) || 0,
      markup: Number(item?.markup ?? 1) || 1,
      payout_amount: resolvedPayout ?? null,
      status: String(item?.status || 'verified').toLowerCase(),
    };
  });

  const rawSoldPct = root?.total_sold_pct
    ?? (Number.isFinite(Number(root?.total_sold_bps)) ? Number(root.total_sold_bps) / 100 : root?.sold_pct);
  const soldPct = Number(rawSoldPct)
    || normalized.reduce((acc, s) => acc + s.share_pct, 0);

  const rawRetainedPct = root?.player_retained_pct
    ?? (Number.isFinite(Number(root?.player_retained_bps)) ? Number(root.player_retained_bps) / 100 : root?.retained_pct);
  const retainedPct = Number.isFinite(Number(rawRetainedPct)) && rawRetainedPct != null
    ? Number(rawRetainedPct)
    : Math.max(0, Number((100 - soldPct).toFixed(2)));

  return {
    splits: normalized,
    total_sold_pct: Number(soldPct.toFixed(2)),
    player_retained_pct: Number(retainedPct.toFixed(2)),
    escrow_verified: root?.escrow_verified !== false,
  };
}

const parseBlinds = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.length > 0) { try { const p = JSON.parse(raw); if (Array.isArray(p)) return p; } catch (e) { console.warn('[App] Handled exception:', e); } }
  return [];
};

const PULSE_RATING_STEPS = [1, 2, 3, 4, 5];

function sanitizePulseText(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export function TournamentSatisfactionPulseSection({ tournamentId, className = '' }) {
  const { t } = usePlayerLocale();
  const tr = useCallback(
    (key, fallback) => {
      const val = typeof t === 'function' ? t(key) : '';
      return val && val !== key ? val : fallback;
    },
    [t]
  );

  const [rating, setRating] = useState(5);
  const [structureRating, setStructureRating] = useState(5);
  const [dealersRating, setDealersRating] = useState(5);
  const [roomRating, setRoomRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const submittingRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    setSubmittedOk(false);
    setErrorMessage('');
    return () => abortRef.current?.abort();
  }, [tournamentId]);

  if (!tournamentId) return null;

  const handleSelectOverallRating = (value) => {
    setRating(value);
    setStructureRating(value);
    setDealersRating(value);
    setRoomRating(value);
    setSubmittedOk(false);
    setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    abortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = controller;

    setSubmitting(true);
    setSubmittedOk(false);
    setErrorMessage('');

    try {
      const token = await resolveToken();
      if (controller?.signal?.aborted) return;

      const cleanComment = sanitizePulseText(comment).slice(0, 300);
      const payload = {
        rating: Number(rating),
        structure_rating: Number(structureRating),
        dealers_rating: Number(dealersRating),
        room_rating: Number(roomRating),
        ...(cleanComment ? { comment: cleanComment } : {}),
      };

      const res = await fetch(
        `/api/commander/tournaments/${encodeURIComponent(String(tournamentId))}/satisfaction-pulse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {}),
        }
      );
      if (controller?.signal?.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Could Not Submit Tournament Rating (${res.status})`;
        setErrorMessage(sanitizePulseText(msg));
        return;
      }

      setSubmittedOk(true);
      setComment('');
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller?.signal?.aborted) {
        setErrorMessage('Could Not Submit Tournament Rating');
      }
    } finally {
      submittingRef.current = false;
      if (!controller?.signal?.aborted) setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="tournament-satisfaction-pulse-card"
      aria-labelledby="tournament-satisfaction-pulse-heading"
      className={`rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4 ${className}`.trim()}
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0">
          <Star className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id="tournament-satisfaction-pulse-heading" className="text-base font-extrabold text-[#F2F7FF]">
            {tr('pulse_card_title', 'Rate This Tournament')}
          </h2>
          <p className="text-xs text-[#BDD0E2] mt-0.5">
            {tr('pulse_card_subtitle', 'Share Feedback On Blind Structure, Dealers, And Floor Execution')}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} data-testid="tournament-pulse-form" className="space-y-4">
        <div
          role="radiogroup"
          aria-label={tr('pulse_card_title', 'Rate This Tournament')}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(min(100%, 48px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {PULSE_RATING_STEPS.map((score) => {
            const selected = rating === score;
            const filled = score <= rating;
            return (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Rate ${score} Out Of 5`}
                data-testid={`pulse-rating-btn-${score}`}
                onClick={() => handleSelectOverallRating(score)}
                className={`min-h-[44px] rounded-xl border text-sm font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                  filled
                    ? 'bg-[#1054AE] border-[#1054AE] text-[#F2F7FF]'
                    : 'bg-[#132240] border-[#445E77] text-[#9FB3C8] hover:border-[#1054AE]'
                }`}
              >
                <Star className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{score}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {[
            { id: 'structure', label: 'Blind Structure', value: structureRating, setter: setStructureRating },
            { id: 'dealers', label: 'Dealers', value: dealersRating, setter: setDealersRating },
            { id: 'room', label: 'Floor Execution', value: roomRating, setter: setRoomRating },
          ].map((cat) => (
            <label
              key={cat.id}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#F2F7FF]"
            >
              <span>{cat.label}</span>
              <select
                aria-label={`${cat.label} Rating`}
                data-testid={`pulse-subrating-${cat.id}`}
                value={cat.value}
                onChange={(e) => cat.setter(Number(e.target.value) || 5)}
                className="min-h-[44px] px-2.5 rounded-lg bg-[#0B1426] border border-[#445E77] text-xs font-extrabold text-[#F2F7FF]"
              >
                {PULSE_RATING_STEPS.map((n) => (
                  <option key={n} value={n}>
                    {`${n} / 5`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <textarea
          rows={2}
          maxLength={300}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Optional Notes For The Tournament Director"
          aria-label="Optional Notes For The Tournament Director"
          data-testid="pulse-comment-input"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF] placeholder-[#9FB3C8] resize-none"
        />

        {submittedOk && (
          <div
            role="status"
            data-testid="pulse-submitted-status"
            className="rounded-xl p-3 bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-xs font-bold text-[#38BDF8] flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{tr('pulse_submitted_ok', 'Thank You For Rating This Tournament')}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="pulse-error-alert"
            className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          data-testid="pulse-submit-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#1054AE] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('pulse_submit_btn', 'Submit Tournament Rating')}</span>
        </button>
      </form>
    </section>
  );
}

export default function MyTournamentStatus() {
    const router = useRouter();
    const { id } = router.query;
    const { t: tLocale } = usePlayerLocale();
    const { user: authUser, checking: authChecking } = useRequireAuth(`/hub/commander/tournament/${id}/my-status`);
    const authUserId = authUser?.id || null;
    useTrainingBus('tournament-my-status');
    const [tournament, setTournament] = useState(null);
    const [myEntry, setMyEntry] = useState(null);
    // Alternates queue placement. RLS hides other players' entries, so the
    // 1-based queue position can only come from the server
    // (GET /api/commander/tournaments/[id]/my-chips).
    const [queueInfo, setQueueInfo] = useState({ position: null, ahead: null });
    const [clock, setClock] = useState(null);
    const [loading, setLoading] = useState(true);
    const [chipValue, setChipValue] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState(null);
    const [pushEnabled, setPushEnabled] = useState(false);
    const [pushRequesting, setPushRequesting] = useState(false);
    const [sharingStory, setSharingStory] = useState(false);
    const [storyShared, setStoryShared] = useState(false);
    const [showStoryPreview, setShowStoryPreview] = useState(false);
    const [stakingSplits, setStakingSplits] = useState(null);
    const sharingStoryRef = useRef(false);
    const updatingChipsRef = useRef(false);

    const fetchData = useCallback(async () => {
        if (!id || !authUserId) return;
        try {

            // Fetch all data directly from Supabase (tournament APIs require staff auth)
            // RLS on commander_tournaments and commander_tournament_entries allows SELECT for all users
            const [tResult, entryResult] = await Promise.all([
                supabase
                    .from('commander_tournaments')
                    .select('*')
                    .eq('id', id)
                    .maybeSingle(),
                // A cancelled entry can coexist with a live re-registration, so
                // exclude cancelled rows and take one - otherwise .maybeSingle()
                // errors on multiple rows and the page shows "not registered".
                supabase
                    .from('commander_tournament_entries')
                    .select('*')
                    .eq('tournament_id', id)
                    .eq('player_id', authUserId)
                    .neq('status', 'cancelled')
                    .order('registered_at', { ascending: false, nullsFirst: false })
                    .limit(1)
                    .maybeSingle()
            ]);

            // Parse tournament
            if (tResult.data) {
                setTournament(tResult.data);

                // Build clock from tournament data
                const t = tResult.data;
                const blindStructure = parseBlinds(t.blind_structure);
                const currentLevel = t.current_level || 0;
                const currentBlind = blindStructure[currentLevel] || null;
                const settings = t.settings || {};
                const clockState = settings.clock_state || null;

                if (currentBlind) {
                    // Break-aware level number: breaks occupy structure slots but do
                    // not consume a level number (matches the clock API's
                    // currentBlind.level numbering).
                    let displayLevel = 0;
                    for (let i = 0; i <= currentLevel && i < blindStructure.length; i++) {
                        if (!blindStructure[i]?.is_break) displayLevel++;
                    }
                    let timeRemaining = 0;
                    if (clockState) {
                        const levelDuration = (currentBlind.duration ?? currentBlind.duration_minutes ?? 0) * 60 * 1000;
                        const elapsed = clockState.isRunning
                            ? Date.now() - new Date(clockState.levelStartedAt).getTime() - (clockState.pausedDuration || 0)
                            : clockState.pausedAt
                                ? new Date(clockState.pausedAt).getTime() - new Date(clockState.levelStartedAt).getTime() - (clockState.pausedDuration || 0)
                                : 0;
                        timeRemaining = Math.max(0, Math.floor((levelDuration - elapsed) / 1000));
                    }
                    setClock({
                        current_level: displayLevel || 1,
                        is_break: !!currentBlind.is_break,
                        time_remaining: timeRemaining,
                        is_running: clockState?.isRunning || false,
                        small_blind: currentBlind.small_blind,
                        big_blind: currentBlind.big_blind,
                        ante: currentBlind.ante || 0,
                        players_remaining: t.players_remaining,
                        average_stack: t.average_stack
                    });
                }
            }

            // Server-side view of my own entry. This is the only source for the
            // alternates queue position (RLS hides other players' rows), and it
            // is authoritative for status/seat, so it wins on conflict.
            let serverEntry = null;
            let position = null;
            let ahead = null;
            try {
                const token = await resolveToken();
                if (token) {
                    const [res, stakingRes] = await Promise.all([
                        fetch(`/api/commander/tournaments/${id}/my-chips`, {
                            headers: { Authorization: `Bearer ${token}` }
                        }).catch(() => ({ ok: false })),
                        fetch(`/api/commander/tournaments/${encodeURIComponent(id)}/staking-splits`, {
                            headers: { Authorization: `Bearer ${token}` }
                        }).catch(() => ({ ok: false })),
                    ]);
                    if (res.ok) {
                        const json = await res.json();
                        if (json?.success) {
                            serverEntry = json.data?.entry || null;
                            position = json.data?.queue_position ?? null;
                            ahead = json.data?.alternates_ahead ?? null;
                        }
                    }
                    if (stakingRes.ok) {
                        const sJson = await stakingRes.json().catch(() => null);
                        setStakingSplits(normalizeStakingSplitsPayload(sJson));
                    } else {
                        setStakingSplits(null);
                    }
                }
            } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }

            setQueueInfo({ position, ahead });

            // Parse my entry (local row supplies fields the server subset omits,
            // e.g. entry_number; the server subset overrides where they overlap)
            const mergedEntry = (entryResult.data || serverEntry)
                ? { ...(entryResult.data || {}), ...(serverEntry || {}) }
                : null;
            if (mergedEntry) {
                setMyEntry(mergedEntry);
                // Seed the input once. The 30s poll must not overwrite a count
                // the player is part way through typing.
                setChipValue(prev => (prev !== '' ? prev : String(mergedEntry.current_chips || '')));
            }
        } catch (err) { console.warn(err); setError('Failed To Load Tournament Data'); }
        finally { setLoading(false); }
    }, [id, authUserId]);

    useEffect(() => { if (authChecking) return; let active = true; fetchData(); return () => { active = false; }; }, [fetchData, authChecking]);
    // PERF 2026-08-24: a raw channel used to live here subscribing to
    // commander_tournaments (UPDATE, id=eq.<id>) and commander_tournament_entries
    // (*, tournament_id=eq.<id>) - the EXACT two tables useTournamentRealtime
    // below already subscribes to. Every entry change therefore ran fetchData()
    // TWICE for every player watching, and the raw channel had no debounce, so a
    // table break or a chip-count pass fired one full refetch per player per row
    // changed. useTournamentRealtime is the better implementation of the same
    // thing (it also covers commander_tables, debounces bursts, keeps the
    // callback in a ref so it never resubscribes, and cleans up properly), so
    // the duplicate is deleted rather than debounced.
    //
    // Supabase Realtime - instant sync when tournament/player data changes
    useTournamentRealtime(id, fetchData);

    // Fallback polling (paused while tab is hidden; catches up on foreground resume)
    useEffect(() => {
        if (!id) return;
        const _c = new AbortController();
        const interval = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            fetchData();
        }, 30000);
        const handleVisibility = () => {
            if (typeof document !== 'undefined' && !document.hidden) fetchData();
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibility);
        }
        return () => {
            _c.abort();
            clearInterval(interval);
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibility);
            }
        };
    }, [id, fetchData]);

    // Check push notification status
    useEffect(() => {
        if (typeof window !== 'undefined' && 'Notification' in window) {
            setPushEnabled(Notification.permission === 'granted');
        }
    }, []);

    const handleEnablePush = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        setPushRequesting(true);
        try {
            const result = await Notification.requestPermission();
            setPushEnabled(result === 'granted');
        } catch (err) {
            console.warn('Push permission error:', err);
        } finally {
            setPushRequesting(false);
        }
    };

    const handleShareStory = async (storyType = 'chip_update') => {
        if (sharingStoryRef.current || sharingStory) return;
        sharingStoryRef.current = true;
        setSharingStory(true);
        setStoryShared(false);
        try {
            const token = await resolveToken();
            if (!token) return;

            const res = await fetch(`/api/commander/tournaments/${id}/story`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    story_type: storyType,
                    chip_count: myEntry?.current_chips,
                    finish_position: myEntry?.finish_position,
                    payout_amount: myEntry?.payout_amount
                })
            });
            if (!res.ok) throw new Error(`Request failed (${res.status})`);
            const json = await res.json();
            if (json.success) {
                busEmit.dataMutated('tournaments');
                setStoryShared(true);
                setShowStoryPreview(false);
                setTimeout(() => setStoryShared(false), 3000);
            }
        } catch (err) {
            console.warn('Share story error:', err);
        } finally {
            sharingStoryRef.current = false;
            setSharingStory(false);
        }
    };

    const handleUpdateChips = async () => {
        if (!chipValue || updatingChipsRef.current || saving) return;
        updatingChipsRef.current = true;
        setSaving(true);
        setSaved(false);
        setError(null);

        try {
            const token = await resolveToken();
            const res = await fetch(`/api/commander/tournaments/${id}/my-chips`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ chips: parseInt(chipValue) || 0 })
            });
            if (!res.ok) throw new Error(`Request failed (${res.status})`);
            const json = await res.json();
            if (json.success) {
                busEmit.dataMutated('tournaments');
                setSaved(true);
                setMyEntry(prev => ({ ...prev, current_chips: json.data?.current_chips ?? prev?.current_chips }));
                setTimeout(() => setSaved(false), 3000);
            } else {
                const errText = typeof json.error === 'string' ? json.error : json.error?.message;
                setError(errText || 'Failed To Update');
            }
        } catch (err) { setError('Network Error'); }
        finally {
            updatingChipsRef.current = false;
            setSaving(false);
        }
    };

    const formatChips = (n) => {
        if (!n) return '0';
        if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
        if (n >= 1000) return `${(n / 1000).toFixed(0)}K`;
        return n.toLocaleString();
    };

    const formatTime = (s) => {
        if (!s && s !== 0) return '--:--';
        const m = Math.floor(s / 60);
        const sec = s % 60;
        return `${m}:${sec.toString().padStart(2, '0')}`;
    };

    if (loading) return (
        <div className="min-h-screen bg-[#040D18] pb-20">
            <style>{`@keyframes ms-shim{0%{background-position:-500px 0}100%{background-position:500px 0}}.ms-sk{background-image:linear-gradient(90deg,rgba(255,255,255,0.04) 0%,rgba(255,255,255,0.11) 50%,rgba(255,255,255,0.04) 100%);background-size:500px 100%;animation:ms-shim 1.4s ease-in-out infinite;border-radius:6px}`}</style>
            {/* Header skeleton */}
            <div style={{ background: '#0A1829', borderBottom: '1px solid #2A4560', padding: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div className="ms-sk" style={{ width: 20, height: 20 }} />
                    <div style={{ flex: 1 }}>
                        <div className="ms-sk" style={{ width: '60%', height: 18, marginBottom: 6 }} />
                        <div className="ms-sk" style={{ width: '30%', height: 12 }} />
                    </div>
                </div>
            </div>
            {/* Clock card skeleton */}
            <div style={{ margin: '16px', background: '#0A1829', border: '1px solid #2A4560', borderRadius: 16, padding: 16 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, textAlign: 'center' }}>
                    {[1,2,3].map(i => (
                        <div key={i}>
                            <div className="ms-sk" style={{ width: 36, height: 10, margin: '0 auto 8px' }} />
                            <div className="ms-sk" style={{ width: 50, height: 22, margin: '0 auto' }} />
                        </div>
                    ))}
                </div>
            </div>
            {/* Player info card skeleton */}
            <div style={{ margin: '0 16px 12px', background: '#0A1829', border: '1px solid #2A4560', borderRadius: 16, padding: 16 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, textAlign: 'center' }}>
                    {[1,2,3].map(i => (
                        <div key={i}>
                            <div className="ms-sk" style={{ width: 20, height: 20, margin: '0 auto 8px', borderRadius: '50%' }} />
                            <div className="ms-sk" style={{ width: 44, height: 20, margin: '0 auto 4px' }} />
                            <div className="ms-sk" style={{ width: 36, height: 8, margin: '0 auto' }} />
                        </div>
                    ))}
                </div>
            </div>
            {/* Chip count panel skeleton */}
            <div style={{ margin: '0 16px', background: '#0A1829', border: '1px solid #2A4560', borderRadius: 16, padding: 16 }}>
                <div className="ms-sk" style={{ width: 160, height: 14, marginBottom: 12 }} />
                <div className="ms-sk" style={{ width: '100%', height: 56, borderRadius: 12, marginBottom: 12 }} />
                <div className="ms-sk" style={{ width: '100%', height: 44, borderRadius: 12 }} />
            </div>
        </div>
    );

    if (!tournament) return (
        <div className="cmd-page">
            <header className="cmd-header-bar">
                <div className="max-w-lg mx-auto px-4 py-3">
                    <h1 className="text-lg font-bold text-white">Tournament Status</h1>
                </div>
            </header>
            <main className="max-w-lg mx-auto px-4 py-12 text-center">
                <p className="text-[#BDD0E2] text-lg">Tournament Not Found</p>
            </main>
        </div>
    );

    const t = tournament;
    const isLive = ['running', 'break', 'final_table'].includes(t.status);
    const isEliminated = myEntry?.status === 'eliminated';
    // Field was full at registration time: the player holds a place in the
    // alternates queue and has no stack until a seat opens.
    const isAlternate = myEntry?.status === 'alternate';

    return (
        <CommanderPageShell>
        <>
            <SEOHead title={`${t.name} - My Status`} description="Your Tournament Status" noindex={true} />
            <div className="cmd-page min-h-screen bg-[#040D18] text-[#F2F7FF] font-['Inter'] pb-20">
                {/* #SMARTERDESIGN page image header (scene + painted help from CommanderPageShell) */}
                <div className="cmd-back-row">
                  <button className="cmd-back-link" type="button" onClick={() => router.back()} aria-label="Back">
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                </div>
                <header className="cmd-header-full px-4 py-4 sm:px-6 sm:py-5">
                    <div className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                            <h1 className="truncate">{t.name}</h1>
                            <p className="text-xs text-[#BDD0E2]">
                                {isLive ? (
                                    <span className="inline-flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#1D9BF0] animate-pulse" />
                                        Live
                                    </span>
                                ) : t.status}
                            </p>
                        </div>
                    </div>
                </header>

                <div className="mx-4 mt-3 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-[#86DAFF]">{tLocale('kiosk_tournaments')}</span>
                    <PlayerLocaleSwitcher compact={true} />
                </div>

                {/* Push Notification Opt-In */}
                {!pushEnabled && (
                    <div className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-[#0C55C0]/10 flex items-center justify-center flex-shrink-0">
                                <Bell className="w-5 h-5 text-[#86DAFF]" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-white">Enable Notifications</p>
                                <p className="text-xs text-[#BDD0E2]">Get Alerts For Blinds, Breaks, And Seat Assignments</p>
                            </div>
                            <button
                                onClick={handleEnablePush}
                                disabled={pushRequesting}
                                className="px-4 py-2 bg-[#0C55C0] text-white rounded-lg text-xs font-semibold active:bg-[#0A4AA8] disabled:opacity-50 flex-shrink-0"
                            >
                                {pushRequesting ? 'Enabling...' : 'Enable'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Clock Info (if live) */}
                {isLive && clock && (
                    <div className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-4">
                        <div className="grid grid-cols-3 gap-3 text-center">
                            <div>
                                <p className="text-xs text-[#BDD0E2] uppercase">Level</p>
                                <p className="text-xl font-bold text-white">{clock.is_break ? 'Break' : (clock.current_level || '?')}</p>
                            </div>
                            <div>
                                <p className="text-xs text-[#BDD0E2] uppercase">Time</p>
                                <p className="text-xl font-mono font-bold text-white">{formatTime(clock.time_remaining)}</p>
                            </div>
                            <div>
                                <p className="text-xs text-[#BDD0E2] uppercase">Players</p>
                                <p className="text-xl font-bold text-white">{clock.players_remaining || '?'}</p>
                            </div>
                        </div>
                        {clock.small_blind && (
                            <div className="mt-3 pt-3 border-t border-[#445E77] text-center">
                                <p className="text-sm text-[#BDD0E2]">
                                    Blinds: <span className="font-bold text-white">{clock.small_blind?.toLocaleString()}/{clock.big_blind?.toLocaleString()}</span>
                                    {clock.ante > 0 && <span className="text-[#22D3EE]"> Ante {clock.ante.toLocaleString()}</span>}
                                </p>
                                {clock.average_stack && (
                                    <p className="text-xs text-[#93A9C0] mt-1">
                                        Avg Stack: {formatChips(clock.average_stack)}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* My Status */}
                {!myEntry ? (
                    <div className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-6 text-center">
                        <Users className="w-10 h-10 text-[#7F97B0] mx-auto mb-3" />
                        <p className="text-[#BDD0E2]">You Are Not Registered In This Tournament</p>
                        <button onClick={() => router.push(`/hub/commander/tournament/${id}/register`)}
                            className="mt-3 px-6 py-2.5 bg-[#0C55C0] text-white rounded-xl text-sm font-medium active:bg-[#0A4AA8]">
                            Register Now
                        </button>
                    </div>
                ) : (
                    <>
                        {/* Alternates List State */}
                        {isAlternate && (
                            <div className="mx-4 mt-4 bg-[#0A1829] border border-[#22D3EE]/40 rounded-2xl p-5 text-center">
                                <div className="w-12 h-12 rounded-full bg-[#22D3EE]/10 flex items-center justify-center mx-auto mb-3">
                                    <Users className="w-6 h-6 text-[#22D3EE]" />
                                </div>
                                <p className="text-base font-bold text-white">You Are On The Alternates List</p>
                                {queueInfo.position ? (
                                    <>
                                        <p className="text-4xl font-bold text-[#22D3EE] mt-3 leading-none">
                                            #{queueInfo.position.toLocaleString()}
                                        </p>
                                        <p className="text-[10px] text-[#BDD0E2] uppercase tracking-wide mt-1">Your Place In Line</p>
                                        <p className="text-sm text-[#BDD0E2] mt-3">
                                            {queueInfo.ahead === 0
                                                ? 'You Are Next Up'
                                                : `${(queueInfo.ahead ?? 0).toLocaleString()} ${queueInfo.ahead === 1 ? 'Player Is' : 'Players Are'} Ahead Of You`}
                                        </p>
                                    </>
                                ) : (
                                    <p className="text-sm text-[#BDD0E2] mt-3">Your Place In Line Is Being Confirmed</p>
                                )}
                                <p className="text-xs text-[#93A9C0] mt-4 leading-relaxed">
                                    The Field Is Currently Full. You Will Be Seated Automatically As Seats Open, In The Order You Joined The List. You Do Not Need To Do Anything.
                                </p>
                                <p className="text-xs text-[#93A9C0] mt-2 leading-relaxed">
                                    We Will Send You A Notification With Your Table And Seat The Moment You Are Seated.
                                </p>
                                {!pushEnabled && (
                                    <p className="text-[10px] text-[#22D3EE] mt-3">
                                        Enable Notifications Above So You Do Not Miss Your Seat
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Player Info Card (alternates have no stack or seat yet) */}
                        {!isAlternate && (
                        <div className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-4">
                            <div className="grid grid-cols-3 gap-3 text-center">
                                <div>
                                    <Coins className="w-5 h-5 text-[#22D3EE] mx-auto mb-1" />
                                    <p className="text-lg font-bold text-white">{formatChips(myEntry.current_chips)}</p>
                                    <p className="text-[9px] text-[#BDD0E2] uppercase">My Chips</p>
                                </div>
                                <div>
                                    <Hash className="w-5 h-5 text-[#86DAFF] mx-auto mb-1" />
                                    <p className="text-lg font-bold text-white">
                                        {myEntry.table_number ? `T${myEntry.table_number}` : '-'}
                                        {myEntry.seat_number ? `/S${myEntry.seat_number}` : ''}
                                    </p>
                                    <p className="text-[9px] text-[#BDD0E2] uppercase">Table/Seat</p>
                                </div>
                                <div>
                                    <TrendingUp className="w-5 h-5 text-[#1D9BF0] mx-auto mb-1" />
                                    <p className="text-lg font-bold text-white">
                                        {myEntry.finish_position ? `${myEntry.finish_position}` : isEliminated ? 'Out' : 'Active'}
                                    </p>
                                    <p className="text-[9px] text-[#BDD0E2] uppercase">Status</p>
                                </div>
                            </div>
                        </div>
                        )}

                        {/* Check-In Code + reminders (Phase 6). Hides itself when
                            Commander has no live entry for this player. */}
                        {!isEliminated && (
                            <TournamentCheckInCard
                                tournamentId={id}
                                refreshKey={myEntry.id}
                                className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-4"
                                t={tLocale}
                            />
                        )}

                        {/* Eliminated Banner */}
                        {isEliminated && (
                            <div className="mx-4 mt-3 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl p-4 text-center">
                                <p className="text-sm font-bold text-[#EF4444]">Eliminated, {myEntry.finish_position ? `Finished ${myEntry.finish_position}${myEntry.finish_position === 1 ? 'st' : myEntry.finish_position === 2 ? 'nd' : myEntry.finish_position === 3 ? 'rd' : 'th'}` : 'Better Luck Next Time'}</p>
                                {myEntry.payout_amount > 0 && (
                                    <p className="text-lg font-bold text-[#1D9BF0] mt-1">${myEntry.payout_amount.toLocaleString()}</p>
                                )}
                            </div>
                        )}

                        {/* Chip Count Entry (active players only - an alternate
                            has no stack to report until they are seated) */}
                        {isLive && !isEliminated && !isAlternate && (
                            <div className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl p-4">
                                <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                                    <Coins className="w-4 h-4 text-[#22D3EE]" />
                                    Update My Chip Count
                                </h3>
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    value={chipValue}
                                    onChange={e => setChipValue(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter' && chipValue) handleUpdateChips(); }}
                                    placeholder="Enter Your Current Chips"
                                    className="w-full px-4 py-4 bg-[#040D18] border-2 border-[#445E77] rounded-xl text-2xl font-mono font-bold text-white text-center focus:border-[#1981EC] focus:outline-none"
                                />
                                <button
                                    onClick={handleUpdateChips}
                                    disabled={saving || !chipValue || saved}
                                    className={`w-full mt-3 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 ${saved ? 'bg-[#1D9BF0]/20 text-[#1D9BF0] border border-[#1D9BF0]/30' : 'bg-[#0C55C0] text-white active:bg-[#0A4AA8]'} disabled:opacity-50`}>
                                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle2 className="w-4 h-4" /> : <Coins className="w-4 h-4" />}
                                    {saved ? 'Updated!' : saving ? 'Saving...' : 'Update Chips'}
                                </button>
                                {error && <p className="text-xs text-[#EF4444] mt-2 text-center">{error}</p>}
                                <p className="text-[10px] text-[#93A9C0] mt-2 text-center">
                                    Self-Reported Counts Are Visible On The Public Tournament Page And Leaderboard
                                </p>
                            </div>
                        )}

                        {/* Quick Link to Public Page */}
                        <div className="mx-4 mt-4">
                            <button onClick={() => router.push(`/commander/tournaments/${id}/public`)}
                                className="w-full py-3 bg-[#0A1829] border border-[#445E77] rounded-xl text-sm text-[#BDD0E2] font-medium flex items-center justify-center gap-2 active:bg-[#132A42]">
                                <Trophy className="w-4 h-4" /> View Public Tournament Page
                            </button>
                        </div>

                        {/* Share to Story (nothing to share until seated) */}
                        {!isAlternate && (
                        <div className="mx-4 mt-3">
                            {storyShared ? (
                                <div className="w-full py-3 bg-[#1D9BF0]/10 border border-[#1D9BF0]/30 rounded-xl text-sm text-[#1D9BF0] font-medium flex items-center justify-center gap-2">
                                    <CheckCircle2 className="w-4 h-4" /> Story Shared!
                                </div>
                            ) : showStoryPreview ? (
                                <div className="bg-[#0A1829] border border-[#445E77] rounded-2xl p-4">
                                    <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                                        <Camera className="w-4 h-4 text-[#86DAFF]" />
                                        Share Tournament Story
                                    </h3>
                                    <div className="flex justify-center mb-3">
                                        <TournamentStoryCard
                                            storyType={isEliminated ? (myEntry.payout_amount > 0 ? 'itm' : 'custom') : 'chip_update'}
                                            tournamentName={t.name}
                                            chipCount={myEntry?.current_chips}
                                            finishPosition={myEntry?.finish_position}
                                            payoutAmount={myEntry?.payout_amount}
                                            compact={true}
                                        />
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => setShowStoryPreview(false)}
                                            className="flex-1 py-2.5 bg-[#132A42] text-white rounded-xl text-sm font-medium active:bg-[#1B3753]"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={() => handleShareStory(isEliminated ? (myEntry.payout_amount > 0 ? 'itm' : 'custom') : 'chip_update')}
                                            disabled={sharingStory}
                                            className="flex-1 py-2.5 bg-[#0C55C0] text-white rounded-xl text-sm font-medium flex items-center justify-center gap-2 active:bg-[#0A4AA8] disabled:opacity-50"
                                        >
                                            {sharingStory ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                                            {sharingStory ? 'Sharing...' : 'Share'}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setShowStoryPreview(true)}
                                    className="w-full py-3 bg-[#0A1829] border border-[#445E77] rounded-xl text-sm text-[#BDD0E2] font-medium flex items-center justify-center gap-2 active:bg-[#132A42]"
                                >
                                    <Share2 className="w-4 h-4" /> Share To Story
                                </button>
                            )}
                        </div>
                        )}
                    </>
                )}

                {/* Verified Tournament Staking & Action-Selling Splits (#16) */}
                {stakingSplits?.splits?.length > 0 && (
                    <section
                        data-testid="tournament-staking-splits-card"
                        aria-labelledby="tournament-staking-splits-heading"
                        className="mx-4 mt-4 bg-[#0A1829] border border-[#445E77] rounded-2xl overflow-hidden"
                    >
                        <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-[#38BDF8]" aria-hidden="true" />
                                <h2 id="tournament-staking-splits-heading" className="text-sm font-bold text-[#F2F7FF]">
                                    Verified Tournament Staking Splits
                                </h2>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
                                <span className="px-2 py-0.5 rounded-full bg-[#0C55C0]/30 border border-[#86DAFF]/50 text-[#86DAFF]">
                                    {`Retained ${stakingSplits.player_retained_pct}%`}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]">
                                    {`Sold ${stakingSplits.total_sold_pct}%`}
                                </span>
                            </div>
                        </div>
                        <div className="p-4 space-y-2">
                            {stakingSplits.splits.map((sp) => (
                                <div
                                    key={sp.id}
                                    data-testid={`staking-split-row-${sp.id}`}
                                    className="px-3 py-2.5 rounded-xl bg-[#040D18] border border-[#2A4560] flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-[#F2F7FF] truncate">
                                            {sp.backer_name}
                                        </p>
                                        <p className="text-[11px] text-[#9FB3C8]">
                                            {`${sp.share_pct}% Share · ${sp.markup.toFixed(2)}x Markup`}
                                        </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        {sp.payout_amount != null && Number(sp.payout_amount) > 0 ? (
                                            <p className="text-sm font-bold text-[#38BDF8] tabular-nums">
                                                {`$${Number(sp.payout_amount).toLocaleString('en-US')}`}
                                            </p>
                                        ) : (
                                            <span className="px-2 py-0.5 rounded bg-[#132A42] border border-[#445E77] text-[11px] font-semibold text-[#BDD0E2]">
                                                Cage Escrow Verified
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                            <p className="text-[11px] text-[#9FB3C8] pt-1">
                                Cage Payouts And W-2G Tax Allocations Settle Directly Per Verified Share Split
                            </p>
                        </div>
                    </section>
                )}

                {/* Live Tournament Media Blog & Public Chip-Count Leaderboard (#7) */}
                <TournamentLiveMediaCard
                    tournamentId={id}
                    tournamentName={t.name}
                    className="mx-4 mt-4"
                    t={tLocale}
                />

                {id && (
                    <TournamentSatisfactionPulseSection
                        tournamentId={id}
                        className="mx-4 mt-4"
                    />
                )}

                {/* Branding */}
                <div className="mt-8 text-center">
                    <p className="text-white/10 text-xs tracking-wider">Powered By Smarter.Poker</p>
                </div>
            </div>
        </>
        </CommanderPageShell>
    );
}

MyTournamentStatus.getLayout = commanderPageLayout;
