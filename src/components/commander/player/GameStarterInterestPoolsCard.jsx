/**
 * Smart "Game-Starter" Player Interest Pools Card
 * Reusable component mounted on /hub/commander/venues/[id] and /hub/commander/waitlist/[venueId]
 * Follows #SMARTERDESIGN palette (zero prohibited yellow/gold/amber/purple/pink hues, zero window.confirm/alert)
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { Users, Zap, Plus, CheckCircle, AlertCircle, Loader2, Lock, X, Clock } from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

const GAME_TYPES = ['NLH', 'PLO', 'PLO5', 'MIXED', 'LHE', 'BIG-O'];
const STAKES_PRESETS = ['1/2', '1/3', '2/5', '5/5', '5/10', '10/25'];
const TARGET_OPTIONS = [6, 7, 8, 9];

export function normalizeInterestPool(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const commitments = Array.isArray(raw.commitments)
    ? raw.commitments
    : Array.isArray(raw.players)
      ? raw.players
      : [];
  const committedCount = Number(
    raw.committed_count
    ?? raw.current_players
    ?? raw.player_count
    ?? commitments.length
    ?? 0
  ) || 0;
  const targetPlayers = Math.max(
    2,
    Number(raw.target_players ?? raw.min_players ?? raw.threshold ?? 8) || 8
  );
  const lockedCount = Number(
    raw.locked_count
    ?? raw.locked_seats_count
    ?? raw.seat_locks_count
    ?? 0
  ) || 0;
  const status = String(raw.status || 'forming').toLowerCase();
  const launchExpiresAt =
    raw.launch_expires_at
    || raw.seat_lock_expires_at
    || raw.lock_expires_at
    || raw.expires_at
    || null;
  const myCommitmentStatus = String(raw.my_commitment?.status || '').trim().toLowerCase();

  return {
    id: raw.id,
    venue_id: raw.venue_id,
    game_type: String(raw.game_type || 'NLH').toUpperCase(),
    stakes: String(raw.stakes || '1/3').trim(),
    committed_count: committedCount,
    target_players: targetPlayers,
    locked_seats_count: lockedCount,
    status,
    is_committed: Boolean(
      raw.is_committed
      || raw.viewer_committed
      || raw.joined
      || ['interested', 'seat_locked'].includes(myCommitmentStatus)
    ),
    is_seat_locked: Boolean(
      raw.is_seat_locked
      || raw.viewer_seat_locked
      || raw.seat_locked
      || myCommitmentStatus === 'seat_locked'
    ),
    launch_expires_at: launchExpiresAt,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
  };
}

function formatLaunchCountdown(expiresAt, nowMs) {
  if (!expiresAt) return '15:00 Window';
  const targetMs = Date.parse(expiresAt);
  if (!Number.isFinite(targetMs)) return '15:00 Window';
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec <= 0) return 'Window Closing';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} Left`;
}

export default function GameStarterInterestPoolsCard({ venueId, venueName = '' }) {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const [pools, setPools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [showProposeForm, setShowProposeForm] = useState(false);
  const [gameType, setGameType] = useState('PLO');
  const [stakes, setStakes] = useState('5/5');
  const [targetPlayers, setTargetPlayers] = useState(8);
  const [notes, setNotes] = useState('');
  const [banner, setBanner] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const mountedVenueRef = useRef(venueId);
  mountedVenueRef.current = venueId;

  const resolveToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback below */
    }
    const cached = getAccessToken();
    if (cached) return cached;
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('smarter-poker-auth');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.access_token) return parsed.access_token;
        }
      } catch {
        /* ignore storage parse errors */
      }
    }
    return null;
  }, []);

  const loadPools = useCallback(async (signal) => {
    if (!venueId) {
      setPools([]);
      setLoading(false);
      return;
    }
    try {
      const token = await resolveToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(
        `/api/commander/games/interest-pools?venue_id=${encodeURIComponent(venueId)}`,
        {
          headers,
          cache: 'no-store',
          ...(signal instanceof AbortSignal ? { signal } : {}),
        }
      );
      if (signal?.aborted || String(mountedVenueRef.current) !== String(venueId)) return;
      if (!res.ok) {
        setPools([]);
        return;
      }
      const json = await res.json().catch(() => ({}));
      const rawList =
        json?.data?.pools
        || json?.data?.interest_pools
        || json?.pools
        || json?.interest_pools
        || (Array.isArray(json?.data) ? json.data : []);
      const normalized = Array.isArray(rawList)
        ? rawList.map(normalizeInterestPool).filter(Boolean)
        : [];
      setPools(normalized);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setPools([]);
      }
    } finally {
      if (!signal?.aborted && String(mountedVenueRef.current) === String(venueId)) {
        setLoading(false);
      }
    }
  }, [venueId, resolveToken]);

  useEffect(() => {
    if (!venueId) return undefined;
    setLoading(true);
    const controller = new AbortController();
    loadPools(controller.signal);
    const pollId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadPools(controller.signal);
    }, 30000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadPools(controller.signal);
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      controller.abort();
      clearInterval(pollId);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [venueId, loadPools]);

  const hasLaunchingPools = pools.some((p) => p.status === 'launching');
  useEffect(() => {
    if (!hasLaunchingPools) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasLaunchingPools]);

  const runPoolMutation = useCallback(async (action, payload, key, successText) => {
    if (busyKey) return;
    setBusyKey(key);
    setBanner(null);
    try {
      const token = await resolveToken();
      if (!token) {
        const redirectTarget = router?.asPath || `/hub/commander/venues/${encodeURIComponent(venueId)}`;
        router.push(`/auth/login?redirect=${encodeURIComponent(redirectTarget)}`);
        return;
      }

      const numericVenue = Number(venueId);
      const res = await fetch('/api/commander/games/interest-pools', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          venue_id: Number.isFinite(numericVenue) ? numericVenue : venueId,
          ...payload,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Update Game Interest Pool';
        setBanner({ kind: 'error', text: msg });
        return;
      }

      setBanner({ kind: 'success', text: json?.data?.message || successText });
      if (action === 'create_pool' || action === 'propose') {
        setShowProposeForm(false);
        setNotes('');
      }
      await loadPools();
    } catch {
      setBanner({ kind: 'error', text: 'Network Error Updating Interest Pool. Try Again.' });
    } finally {
      setBusyKey(null);
    }
  }, [busyKey, loadPools, resolveToken, router, venueId]);

  const handleProposeSubmit = async (e) => {
    e.preventDefault();
    const cleanStakes = stakes.trim();
    if (!cleanStakes) {
      setBanner({ kind: 'error', text: 'Enter Stakes Before Proposing A Game Pool' });
      return;
    }
    await runPoolMutation(
      'create_pool',
      {
        game_type: gameType,
        stakes: cleanStakes,
        target_players: Number(targetPlayers) || 8,
        notes: notes.trim() || undefined,
      },
      'create_pool',
      `Proposed ${cleanStakes} ${gameType} Interest Pool`
    );
  };

  if (!venueId) return null;

  return (
    <section
      className="cmd-panel overflow-hidden"
      data-testid="game-starter-interest-pools-card"
      aria-labelledby="game-starter-pools-heading"
    >
      <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0A1525] border border-[#22D3EE]/40 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="game-starter-pools-heading" className="font-semibold text-[#F2F7FF] text-base">
              {tr('interest_pools_title', 'Game-Starter Interest Pools')}
            </h2>
            <p className="text-xs text-[#9FB3C8]">
              {venueName
                ? `Commit To Launch New Tables At ${venueName}`
                : tr('interest_pools_subtitle', 'Commit With Players To Spark The Next Live Table')}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="propose-interest-pool-toggle"
          onClick={() => {
            setBanner(null);
            setShowProposeForm((v) => !v);
          }}
          className="cmd-btn cmd-btn-secondary min-h-[44px] px-3 py-2 text-xs font-bold flex items-center gap-1.5"
        >
          {showProposeForm ? (
            <>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tr('interest_pools_close_btn', 'Close')}</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
              <span>{tr('interest_pools_propose_btn', 'Propose New Game')}</span>
            </>
          )}
        </button>
      </div>

      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className="mx-4 mt-3 rounded-lg p-3 flex items-center gap-2 text-xs font-semibold"
          style={{
            background: banner.kind === 'success' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
            border: banner.kind === 'success' ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)',
            color: banner.kind === 'success' ? '#10B981' : '#EF4444',
          }}
        >
          {banner.kind === 'success' ? (
            <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {showProposeForm && (
        <form
          onSubmit={handleProposeSubmit}
          data-testid="propose-interest-pool-form"
          className="p-4 border-b border-[#445E77] bg-[#0A1525]/80 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="pool-game-type" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                Game Type
              </label>
              <select
                id="pool-game-type"
                value={gameType}
                onChange={(e) => setGameType(e.target.value)}
                className="cmd-input h-10 w-full text-sm"
              >
                {GAME_TYPES.map((gt) => (
                  <option key={gt} value={gt}>{gt}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pool-stakes-input" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                Stakes
              </label>
              <input
                id="pool-stakes-input"
                type="text"
                value={stakes}
                onChange={(e) => setStakes(e.target.value)}
                placeholder="5/5 Or 2/5"
                maxLength={24}
                className="cmd-input h-10 w-full text-sm"
              />
            </div>

            <div>
              <label htmlFor="pool-target-players" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                Target Players
              </label>
              <select
                id="pool-target-players"
                value={targetPlayers}
                onChange={(e) => setTargetPlayers(Number(e.target.value))}
                className="cmd-input h-10 w-full text-sm"
              >
                {TARGET_OPTIONS.map((num) => (
                  <option key={num} value={num}>{num} Players</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STAKES_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setStakes(preset)}
                className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                  stakes === preset
                    ? 'bg-[#0C55C0] border-[#86DAFF] text-[#F2F7FF]'
                    : 'bg-[#0F1C32] border-[#445E77] text-[#9FB3C8] hover:border-[#86DAFF]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="pool-notes-input" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
              Optional Pool Note
            </label>
            <input
              id="pool-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Deep Stack, Bomb Pots Every Orbit"
              maxLength={120}
              className="cmd-input h-10 w-full text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busyKey !== null}
            data-testid="submit-propose-interest-pool-btn"
            className="cmd-btn cmd-btn-primary w-full min-h-[44px] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {busyKey === 'create_pool' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{tr('interest_pools_submit_btn', 'Propose New Game Interest Pool')}</span>
          </button>
        </form>
      )}

      {loading ? (
        <div className="p-6 flex items-center justify-center gap-2 text-sm text-[#9FB3C8]">
          <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" aria-hidden="true" />
          <span>Loading Interest Pools...</span>
        </div>
      ) : pools.length === 0 ? (
        <div className="p-6 text-center">
          <Users className="w-9 h-9 text-[#5A7590] mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#BDD0E2]">
            {tr('interest_pools_empty', 'No Active Game-Starter Pools Yet')}
          </p>
          <p className="text-xs text-[#9FB3C8] mt-1">
            Tap Propose New Game To Rally Players For PLO, Mixed, Or High-Stakes Hold&apos;Em.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#445E77]">
          {pools.map((pool) => {
            const pct = Math.min(100, Math.round((pool.committed_count / pool.target_players) * 100));
            const isLaunching = pool.status === 'launching';
            const countdownLabel = isLaunching ? formatLaunchCountdown(pool.launch_expires_at, nowMs) : null;

            return (
              <div key={pool.id} className="p-4 space-y-3" data-testid={`interest-pool-row-${pool.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#F2F7FF] text-base">
                        {pool.stakes} {pool.game_type}
                      </span>
                      <span className="text-xs font-semibold text-[#86DAFF]">
                        · {pool.committed_count} / {pool.target_players} Players Committed
                      </span>
                    </div>
                    {pool.notes && (
                      <p className="text-xs text-[#9FB3C8] mt-1">{pool.notes}</p>
                    )}
                  </div>

                  {isLaunching ? (
                    <span className="cmd-badge cmd-badge-live text-xs flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>{countdownLabel}</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-[#9FB3C8] tabular-nums shrink-0">
                      {pct}% Ready
                    </span>
                  )}
                </div>

                {/* Progress Bar */}
                <div
                  className="w-full h-2.5 rounded-full bg-[#0A1525] border border-[#2A4560] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pool.committed_count}
                  aria-valuemin={0}
                  aria-valuemax={pool.target_players}
                  aria-label={`${pool.stakes} ${pool.game_type} Interest Pool Progress`}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: isLaunching
                        ? 'linear-gradient(90deg, #10B981, #22D3EE)'
                        : 'linear-gradient(90deg, #0C55C0, #22D3EE)',
                    }}
                  />
                </div>

                {/* Actions */}
                {isLaunching ? (
                  pool.is_seat_locked ? (
                    <div
                      data-testid={`seat-locked-badge-${pool.id}`}
                      className="w-full rounded-lg py-2.5 px-3 bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] text-xs font-bold flex items-center justify-center gap-2"
                    >
                      <CheckCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Starting Seat Locked - Check In With Floor Within 15 Minutes</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`lock-starting-seat-btn-${pool.id}`}
                      disabled={busyKey !== null}
                      onClick={() =>
                        runPoolMutation(
                          'lock_seat',
                          { pool_id: pool.id, interest_pool_id: pool.id },
                          `lock:${pool.id}`,
                          'Starting Seat Locked - Head To The Floor Within 15 Minutes'
                        )
                      }
                      className="w-full rounded-lg py-3 px-4 text-sm font-extrabold text-[#F2F7FF] flex items-center justify-center gap-2 animate-pulse disabled:opacity-60"
                      style={{
                        background: 'linear-gradient(135deg, #0C55C0, #10B981)',
                        border: '2px solid #86DAFF',
                        boxShadow: '0 0 18px rgba(34, 211, 238, 0.35)',
                      }}
                    >
                      {busyKey === `lock:${pool.id}` ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Lock className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{tr('interest_pools_lock_seat_btn', 'Game Launching! Lock My Starting Seat')}</span>
                    </button>
                  )
                ) : (
                  <div className="flex items-center gap-2">
                    {pool.is_committed ? (
                      <button
                        type="button"
                        data-testid={`withdraw-interest-pool-btn-${pool.id}`}
                        disabled={busyKey !== null}
                        onClick={() =>
                          runPoolMutation(
                            'withdraw',
                            { pool_id: pool.id, interest_pool_id: pool.id },
                            `withdraw:${pool.id}`,
                            'Withdrew From Game Interest Pool'
                          )
                        }
                        className="w-full min-h-[44px] rounded-lg py-2.5 px-3 text-xs font-bold border border-[#EF4444]/50 bg-[#EF4444]/10 text-[#EF4444] hover:bg-[#EF4444]/20 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {busyKey === `withdraw:${pool.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{tr('interest_pools_withdraw_btn', 'Withdraw')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`join-interest-pool-btn-${pool.id}`}
                        disabled={busyKey !== null}
                        onClick={() =>
                          runPoolMutation(
                            'commit',
                            { pool_id: pool.id, interest_pool_id: pool.id },
                            `commit:${pool.id}`,
                            `Joined ${pool.stakes} ${pool.game_type} Interest Pool`
                          )
                        }
                        className="cmd-btn cmd-btn-primary w-full min-h-[44px] py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {busyKey === `commit:${pool.id}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{tr('interest_pools_join_btn', 'Join Interest Pool')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
