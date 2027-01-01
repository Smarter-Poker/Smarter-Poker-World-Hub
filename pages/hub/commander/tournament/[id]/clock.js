/**
 * Public Live Tournament Page (PokerAtlas Style)
 * Tabs: Clock | Structure | Chips | Payouts
 * UI: Dark industrial sci-fi gaming theme, cyan accents, mobile-first
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import { Users, Trophy, Clock, DollarSign } from 'lucide-react';
import { useCommanderSync } from '../../../../../src/lib/commander/useCommanderSync';
import { supabase } from '../../../../../src/lib/supabase';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import { captureInboundPnmReferral } from '../../../../../src/lib/poker-near-me/attribution';
import { extractClockMessageText, resolveTournamentVenue } from '../../../../../src/lib/poker-near-me/commanderTournamentDisplay.mjs';
import TournamentLiveMediaCard from '../../../../../src/components/commander/player/TournamentLiveMediaCard';
import PlayerLocaleSwitcher from '../../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../../src/lib/commander/usePlayerLocale';

const TABS = [
  { id: 'clock', label: 'Clock', labelKey: 'trn_clock_tab_clock' },
  { id: 'structure', label: 'Structure', labelKey: 'trn_clock_tab_structure' },
  { id: 'chips', label: 'Chips', labelKey: 'trn_clock_tab_chips' },
  { id: 'payouts', label: 'Payouts', labelKey: 'trn_clock_tab_payouts' }
];

// Format seconds as MM:SS
function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

// ISO timestamp -> "5 Minutes Ago"
function relativeTime(iso) {
  if (!iso) return null;
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs)) return null;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just Now';
  if (mins === 1) return '1 Minute Ago';
  if (mins < 60) return `${mins} Minutes Ago`;
  const hours = Math.floor(mins / 60);
  if (hours === 1) return '1 Hour Ago';
  if (hours < 24) return `${hours} Hours Ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 Day Ago' : `${days} Days Ago`;
}

export default function TournamentLivePage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = usePlayerLocale();

  const [tournament, setTournament] = useState(null);
  const [clock, setClock] = useState(null);
  const [clockState, setClockState] = useState({
    currentLevel: 1,
    secondsRemaining: 0,
    isRunning: false,
    isOnBreak: false
  });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('clock');
  const [isOfflineCached, setIsOfflineCached] = useState(false);

  /* fetchTournament reads mountedRef four times and nothing ever declared it.
     That is a ReferenceError, and the placement made it fatal rather than
     noisy: the first read sits inside the try, so it was swallowed and logged
     as "Failed to fetch tournament" - but the read in the `finally` throws
     again, outside any handler, and takes the whole page down behind the error
     boundary. Every load of the live tournament clock, for every operator.

     It is a ref and not state on purpose: the poller, the realtime channel and
     the visibility handler all resolve after the component may be gone, and a
     ref is readable from those closures without re-creating the callback. */
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Fetch tournament data.
  // Static fields (buy-in, prize pool, chips) come from the plain tournament GET;
  // the live clock (computed time remaining + current/next blinds + structure +
  // chip counts + payouts) comes from the dedicated public /clock endpoint.
  // Both are public reads.
  const fetchTournament = useCallback(async (maybeSignal) => {
    if (!id) return;
    // Callers vary: the poller passes an AbortSignal, but useCommanderSync
    // passes an entity name and onClick-style callers pass an event. Anything
    // that is not a real AbortSignal must be ignored - fetch() throws a
    // synchronous TypeError on a bad `signal`, which used to kill the refetch.
    const signal = (typeof AbortSignal !== 'undefined' && maybeSignal instanceof AbortSignal)
      ? maybeSignal
      : null;
    try {
      const opts = signal ? { signal } : {};
      const dead = { ok: false };
      const [tRes, cRes] = await Promise.all([
        fetch(`/api/commander/tournaments/${id}`, opts).catch(() => dead),
        fetch(`/api/commander/tournaments/${id}/clock?include=chips,payouts`, opts).catch(() => dead)
      ]);

      if (signal?.aborted || !mountedRef.current) return;

      let nextTournament = null;
      let nextClock = null;
      let nextClockState = null;

      if (tRes.ok) {
        const tData = await tRes.json().catch(() => null);
        if (tData?.success && tData.data?.tournament && mountedRef.current) {
          nextTournament = tData.data.tournament;
          setTournament(prev => ({ ...(prev || {}), ...tData.data.tournament }));
        }
      }

      if (cRes.ok) {
        const cData = await cRes.json().catch(() => null);
        if (cData?.success && cData.data && mountedRef.current) {
          const c = cData.data;
          nextClock = c;
          setClock(c);
          const remaining = Math.max(0, Math.floor(Number(c.clock?.timeRemaining) || 0));
          const running = !!c.clock?.isRunning;
          nextClockState = {
            currentLevel: c.currentBlind?.level || ((c.tournament?.current_level || 0) + 1),
            secondsRemaining: remaining,
            deadlineAt: running ? Date.now() + remaining * 1000 : null,
            isRunning: running,
            isOnBreak: !!c.currentBlind?.isBreak
          };
          setClockState(nextClockState);
          // Merge the live subset (players remaining, entries, avg stack) onto the
          // static tournament record so the stat row stays current.
          if (c.tournament) {
            nextTournament = { ...(nextTournament || {}), ...c.tournament };
            setTournament(prev => ({ ...(prev || {}), ...c.tournament }));
          }
        }
      }

      const cacheKey = `cmd_clock_cache_${id}`;
      if (tRes.ok || cRes.ok) {
        if (mountedRef.current) setIsOfflineCached(false);
        try {
          if (typeof window !== 'undefined' && window.sessionStorage && (nextTournament || nextClock)) {
            const existingRaw = window.sessionStorage.getItem(cacheKey);
            const existing = existingRaw ? JSON.parse(existingRaw) : {};
            window.sessionStorage.setItem(cacheKey, JSON.stringify({
              tournament: nextTournament ? { ...(existing.tournament || {}), ...nextTournament } : existing.tournament || null,
              clock: nextClock || existing.clock || null,
              clockState: nextClockState || existing.clockState || null,
              cachedAt: Date.now(),
            }));
          }
        } catch { /* ignore storage quota errors */ }
      } else {
        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            const raw = window.sessionStorage.getItem(cacheKey);
            if (raw) {
              const cached = JSON.parse(raw);
              if (cached?.tournament && mountedRef.current) {
                setTournament(cached.tournament);
                if (cached.clock) setClock(cached.clock);
                if (cached.clockState) setClockState({ ...cached.clockState, isRunning: false, deadlineAt: null });
                setIsOfflineCached(true);
              }
            }
          }
        } catch { /* ignore corrupt cache */ }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') console.warn('Failed to fetch tournament:', err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [id]);

  // Poll every 15 seconds; pause while the tab is hidden, refetch on return.
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let interval = null;

    const startPolling = () => {
      if (interval) return;
      interval = setInterval(() => {
        if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || document.hidden)) return;
        fetchTournament(controller.signal);
      }, 15000);
    };
    const stopPolling = () => {
      if (interval) { clearInterval(interval); interval = null; }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || document.hidden)) {
        stopPolling();
      } else {
        // Catch up immediately, then resume the 15s cadence.
        stopPolling();
        fetchTournament(controller.signal);
        startPolling();
      }
    };

    // Always do one load so the page renders even if it mounts hidden, but
    // only run the interval while the tab is actually visible.
    fetchTournament(controller.signal);
    if (typeof document === 'undefined' || (document.visibilityState !== 'hidden' && !document.hidden)) startPolling();
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      controller.abort();
      stopPolling();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [id, fetchTournament]);

  // Realtime listener - live updates for tournament/[id]/clock.js
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`td-clock:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_tournaments', filter: `id=eq.${id}` }, () => { fetchTournament(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, fetchTournament]);

  // Commander Data Bus - instant sync when tournament state changes (clock, entries, etc.)
  const [venueId] = useState(() => {
    try { return JSON.parse(localStorage.getItem('commander_staff') || '{}').venue_id; } catch { return null; }
  });
  // useCommanderSync invokes its callback with an entity name, which is not a
  // valid fetch signal - wrap it so fetchTournament always gets no argument.
  const syncRefetch = useCallback(() => { fetchTournament(); }, [fetchTournament]);
  useCommanderSync(venueId || '', syncRefetch, { entities: ['tournaments'] });

  // Client-side countdown tick between polls. Derived from the level deadline
  // rather than decremented, so setInterval drift and background-tab throttling
  // cannot desync the display, and it can never go negative.
  useEffect(() => {
    if (!clockState.isRunning || !clockState.deadlineAt) return;
    const deadline = clockState.deadlineAt;
    const tick = () => {
      const secs = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      setClockState(prev => (
        prev.secondsRemaining === secs ? prev : { ...prev, secondsRemaining: secs }
      ));
    };
    tick();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      tick();
    }, 500);
    return () => clearInterval(timer);
  }, [clockState.isRunning, clockState.deadlineAt]);

  const resolvedVenue = resolveTournamentVenue(tournament);
  const resolvedVenueId = resolvedVenue.id;
  const resolvedVenueName = resolvedVenue.name;

  useEffect(() => {
    if (!router.isReady || !resolvedVenueId) return;
    captureInboundPnmReferral({ surface: 'commander_tournament_clock', venueId: resolvedVenueId });
  }, [router.isReady, resolvedVenueId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1426] flex items-center justify-center">
        <Clock className="w-12 h-12 text-white animate-pulse" />
      </div>
    );
  }

  if (!tournament) {
    return (
      <CommanderPageShell>
        <>
          <SEOHead
            title="Tournament Not Found | Club Commander"
            description="This Live Tournament Clock Could Not Be Found On Smarter.Poker."
            noindex={true}
          />
          <main className="min-h-screen bg-[#0B1426] flex flex-col items-center justify-center gap-4 px-4 text-center">
            <p className="text-white text-xl font-semibold">{t('trn_clock_not_found')}</p>
            <Link href="/hub/daily-tournaments" className="min-h-[44px] inline-flex items-center px-4 py-2.5 rounded-lg bg-[#0369A1] text-white text-sm font-semibold hover:opacity-90">
              {t('trn_clock_browse_daily')}
            </Link>
          </main>
        </>
      </CommanderPageShell>
    );
  }

  const currentBlind = clock?.currentBlind || null;
  const nextBlind = clock?.nextBlind || null;
  const blindStructure = Array.isArray(clock?.blindStructure) ? clock.blindStructure : [];
  const chips = clock?.chips || null;
  const payouts = clock?.payouts || null;
  const currentMessage = extractClockMessageText(clock?.currentMessage);

  const playersRemaining = tournament.players_remaining ?? 0;
  const currentEntries = tournament.current_entries || tournament.total_entries || 0;
  const avgStack = tournament.average_stack
    || (playersRemaining && currentEntries && tournament.starting_chips
      ? Math.round((currentEntries * tournament.starting_chips) / playersRemaining)
      : tournament.starting_chips || 0);

  const prizePool = payouts?.prize_pool
    || tournament.actual_prizepool
    || tournament.guaranteed_pool
    || tournament.guaranteed_prizepool
    || 0;
  const isRegOpen = (
    ['scheduled', 'registering', 'registration'].includes(tournament.status)
    || tournament.late_reg_open === true
  );
  const isClockPaused = (
    tournament.status === 'paused'
    || (!clockState.isRunning && tournament.status === 'running')
  );

  const clockSeoTitle = resolvedVenueName
    ? `${tournament.name} Live Clock | ${resolvedVenueName}`
    : `${tournament.name} | Live Tournament Clock`;
  const clockSeoBuyin = `$${(tournament.buyin_amount ?? 0).toLocaleString('en-US')} + $${(tournament.buyin_fee ?? 0).toLocaleString('en-US')}`;
  const clockSeoDescription = `${tournament.name}${resolvedVenueName ? ` At ${resolvedVenueName}` : ''}. Buy-In ${clockSeoBuyin}.${prizePool > 0 ? ` Prize Pool $${Number(prizePool).toLocaleString('en-US')}.` : ''}`;

  return (
    // 2026-07-25 audit fix: CommanderPageShell stays at page level (never inside
    // repeated tiles, which stacked fixed hamburger menus).
    <CommanderPageShell>
    <>
      <SEOHead
        title={clockSeoTitle}
        description={clockSeoDescription}
        noindex={true}
      />

      <div className="min-h-screen bg-[#0B1426] text-white flex flex-col">
        {/* Header */}
        <header className="text-center px-4 pt-6 pb-4 relative">
          <h1 className="text-2xl sm:text-4xl font-bold text-white">{tournament.name}</h1>
          <p className="text-base sm:text-xl text-[#9FB3C8] mt-2">
            {(tournament.buyin_amount ?? 0) === 0 && (tournament.buyin_fee ?? 0) === 0
              ? 'Freeroll'
              : `$${(tournament.buyin_amount ?? 0).toLocaleString('en-US')} + $${(tournament.buyin_fee ?? 0).toLocaleString('en-US')}`}{' '}
            {tournament.tournament_type
              ? String(tournament.tournament_type).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
              : ''}
            {Number(tournament.starting_chips) > 0 ? ` • ${Number(tournament.starting_chips).toLocaleString('en-US')} Chips` : ''}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-2 text-sm">
            {resolvedVenueId && (
              <Link href={`/hub/venues/${encodeURIComponent(String(resolvedVenueId))}`} className="text-[#22D3EE] hover:underline font-medium">
                {resolvedVenueName || 'View Poker Room'}
              </Link>
            )}
            {id && isRegOpen && (
              <Link href={`/hub/commander/tournament/${encodeURIComponent(String(id))}/register`} className="px-3 py-1 rounded-lg bg-[#0369A1] text-white font-semibold hover:opacity-90">
                {tournament.late_reg_open ? 'Late Reg Open • Register' : 'Pre-Register'}
              </Link>
            )}
          </div>
          {isClockPaused && (
            <span className="inline-block mt-2 px-3 py-1 bg-[#EF4444] text-white text-sm font-semibold rounded-lg animate-pulse">
              {t('trn_clock_paused')}
            </span>
          )}
        </header>

        <main className="flex-1 flex flex-col">
          <div className="max-w-4xl w-full mx-auto px-4 pb-2 flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Offline Stale-While-Offline Banner */}
          {isOfflineCached && (
            <div role="status" className="mx-4 mb-3 px-4 py-2 rounded-lg bg-[#1E293B] border border-[#445E77] text-[#9FB3C8] text-center text-xs font-semibold">
              {t('trn_clock_offline_banner') || 'Offline: Showing Last Synced Level'}
            </div>
          )}

          {/* Floor Announcement Banner */}
          {currentMessage && (
            <div className="mx-4 mb-3 px-4 py-3 rounded-lg bg-[#22D3EE]/15 border-2 border-[#22D3EE] text-[#22D3EE] text-center font-semibold text-sm sm:text-base">
              {currentMessage}
            </div>
          )}

          {/* Tab Bar */}
          <div className="border-b-2 border-[#445E77] bg-[#0F1C32]">
            <div className="max-w-4xl mx-auto px-2 sm:px-4">
              <div role="tablist" aria-label="Tournament Clock Views" className="flex gap-1 sm:gap-2 overflow-x-auto py-2">
                {TABS.map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 min-h-[44px] min-w-[80px] px-3 py-2 rounded-lg text-sm font-bold uppercase tracking-wide transition-colors border-2 whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'cmd-tab cmd-tab--active'
                        : 'cmd-tab'
                    }`}
                  >
                    {t(tab.labelKey) || tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tab Content */}
          <div role="tabpanel" className="flex-1 max-w-4xl w-full mx-auto px-4 py-6">
            {activeTab === 'clock' && (
              <ClockTab
                clockState={clockState}
                currentBlind={currentBlind}
                nextBlind={nextBlind}
                playersRemaining={playersRemaining}
                currentEntries={currentEntries}
                avgStack={avgStack}
                prizePool={prizePool}
                t={t}
              />
            )}
            {activeTab === 'structure' && (
              <StructureTab blindStructure={blindStructure} t={t} />
            )}
            {activeTab === 'chips' && (
              <ChipsTab chips={chips} t={t} />
            )}
            {activeTab === 'payouts' && (
              <PayoutsTab payouts={payouts} fallbackPrizePool={prizePool} t={t} />
            )}
          </div>

          <div className="max-w-4xl w-full mx-auto px-4 pb-8">
            <TournamentLiveMediaCard tournamentId={id} tournamentName={tournament.name} t={t} />
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

function ClockTab({ clockState, currentBlind, nextBlind, playersRemaining, currentEntries, avgStack, prizePool, t = (k) => k }) {
  return (
    <div className="flex flex-col items-center">
      {clockState.isOnBreak ? (
        <div className="text-center py-6">
          <p className="text-2xl sm:text-3xl text-[#22D3EE] font-semibold mb-4">
            {currentBlind?.label || 'Break'}
          </p>
          <div className="text-7xl sm:text-9xl font-bold leading-none tabular-nums text-[#22D3EE]">
            {formatTime(clockState.secondsRemaining)}
          </div>
        </div>
      ) : (
        <div className="text-center py-6">
          {/* Level Number (break-aware, from currentBlind.level) */}
          <p className="text-xl sm:text-3xl text-[#9FB3C8] mb-2">
            LEVEL {currentBlind?.level ?? clockState.currentLevel}
          </p>

          {/* Time Remaining */}
          <div className={`text-7xl sm:text-9xl font-bold leading-none tabular-nums ${
            clockState.secondsRemaining <= 60 ? 'text-[#EF4444]' :
            clockState.secondsRemaining <= 300 ? 'text-[#22D3EE]' :
            'text-white'
          }`}>
            {formatTime(clockState.secondsRemaining)}
          </div>

          {/* Current Blinds */}
          {currentBlind && (
            <div className="mt-6 text-center">
              <p className="text-3xl sm:text-5xl font-bold text-[#38BDF8]">
                {(currentBlind.smallBlind ?? 0).toLocaleString()} / {(currentBlind.bigBlind ?? 0).toLocaleString()}
                {currentBlind.ante > 0 && ` / ${currentBlind.ante.toLocaleString()}`}
              </p>
              <p className="text-lg sm:text-2xl text-[#9FB3C8] mt-2">{t('trn_clock_blinds')}</p>
            </div>
          )}
        </div>
      )}

      {/* Next Level Preview */}
      <div className="w-full max-w-md mx-auto mt-2 mb-6 px-4 py-3 rounded-lg bg-[#132240] border-2 border-[#445E77] text-center">
        <p className="text-xs text-[#9FB3C8] uppercase tracking-wide font-bold mb-1">{t('trn_clock_next_level')}</p>
        {nextBlind ? (
          nextBlind.isBreak ? (
            <p className="text-lg font-bold text-[#22D3EE]">{nextBlind.label || 'Break'}</p>
          ) : (
            <p className="text-lg font-bold text-white">
              {(nextBlind.smallBlind ?? 0).toLocaleString()} / {(nextBlind.bigBlind ?? 0).toLocaleString()}
              {nextBlind.ante > 0 && ` / ${nextBlind.ante.toLocaleString()}`}
            </p>
          )
        ) : (
          <p className="text-lg font-bold text-white">{t('trn_clock_final_level')}</p>
        )}
      </div>

      {/* Stat Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8 w-full max-w-3xl mx-auto">
        <StatCard
          icon={Users}
          label={t('trn_clock_players')}
          value={`${playersRemaining} / ${currentEntries}`}
        />
        <StatCard
          icon={DollarSign}
          label={t('trn_clock_prize_pool')}
          value={`$${(prizePool || 0).toLocaleString()}`}
        />
        <StatCard
          icon={Trophy}
          label={t('trn_clock_avg_stack')}
          value={(avgStack || 0).toLocaleString()}
        />
        <StatCard
          icon={Clock}
          label={t('trn_clock_entries')}
          value={(currentEntries || 0).toLocaleString()}
        />
      </div>
    </div>
  );
}

function StructureTab({ blindStructure, t = (k) => k }) {
  if (!Array.isArray(blindStructure) || blindStructure.length === 0) {
    return (
      <div className="text-center py-12 text-[#9FB3C8]">
        {t('trn_clock_empty_structure')}
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-[#445E77] overflow-hidden">
      <table className="w-full text-sm sm:text-base">
        <thead>
          <tr className="bg-[#0F1C32] text-[#9FB3C8] uppercase tracking-wide text-xs">
            <th className="px-3 py-3 text-left font-bold">Level</th>
            <th className="px-3 py-3 text-right font-bold">Blinds</th>
            <th className="px-3 py-3 text-right font-bold">Ante</th>
            <th className="px-3 py-3 text-right font-bold">Duration</th>
          </tr>
        </thead>
        <tbody>
          {blindStructure.map((lvl, idx) => {
            if (lvl.isBreak) {
              return (
                <tr
                  key={`break-${idx}`}
                  className={`bg-[#22D3EE]/10 border-t border-[#445E77]/50 ${lvl.isCurrent ? 'outline outline-2 outline-[#22D3EE] -outline-offset-2' : ''}`}
                >
                  <td colSpan={3} className="px-3 py-3 font-bold text-[#22D3EE]">
                    {lvl.label || 'Break'}
                  </td>
                  <td className="px-3 py-3 text-right text-[#22D3EE] font-semibold">
                    {lvl.duration ? `${lvl.duration} Min` : ''}
                  </td>
                </tr>
              );
            }
            return (
              <tr
                key={`level-${lvl.level}-${idx}`}
                className={`border-t border-[#445E77]/50 ${
                  lvl.isCurrent
                    ? 'bg-[#132240] text-[#22D3EE] font-bold outline outline-2 outline-[#22D3EE] -outline-offset-2'
                    : 'text-[#CBD5E1]'
                }`}
              >
                <td className="px-3 py-3">{lvl.level}</td>
                <td className="px-3 py-3 text-right">
                  {(lvl.smallBlind ?? 0).toLocaleString()} / {(lvl.bigBlind ?? 0).toLocaleString()}
                </td>
                <td className="px-3 py-3 text-right">
                  {lvl.ante > 0 ? lvl.ante.toLocaleString() : '-'}
                </td>
                <td className="px-3 py-3 text-right">
                  {lvl.duration ? `${lvl.duration} Min` : '-'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ChipsTab({ chips, t = (k) => k }) {
  const players = Array.isArray(chips?.players) ? chips.players : [];
  const updated = relativeTime(chips?.updated_at);

  if (players.length === 0) {
    return (
      <div className="text-center py-12">
        <Trophy className="w-10 h-10 text-[#9FB3C8] mx-auto mb-3" />
        <p className="text-[#9FB3C8]">{t('trn_clock_empty_chips')}</p>
      </div>
    );
  }

  return (
    <div>
      {updated && (
        <p className="text-xs text-[#9FB3C8] uppercase tracking-wide font-bold mb-3 text-right">
          Last Updated: {updated}
        </p>
      )}
      <div className="rounded-xl border-2 border-[#445E77] overflow-hidden">
        <table className="w-full text-sm sm:text-base">
          <thead>
            <tr className="bg-[#0F1C32] text-[#9FB3C8] uppercase tracking-wide text-xs">
              <th className="px-3 py-3 text-left font-bold">Rank</th>
              <th className="px-3 py-3 text-left font-bold">Player</th>
              <th className="px-3 py-3 text-right font-bold">Table / Seat</th>
              <th className="px-3 py-3 text-right font-bold">Chips</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p, idx) => (
              <tr key={`${p.player_name}-${idx}`} className="border-t border-[#445E77]/50 text-[#CBD5E1]">
                <td className="px-3 py-3 font-bold text-white">{idx + 1}</td>
                <td className="px-3 py-3">{p.player_name}</td>
                <td className="px-3 py-3 text-right">
                  {p.table_number != null ? `${p.table_number} / ${p.seat_number ?? '-'}` : '-'}
                </td>
                <td className="px-3 py-3 text-right font-bold text-[#38BDF8]">
                  {(p.chips ?? 0).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PayoutsTab({ payouts, fallbackPrizePool, t = (k) => k }) {
  const places = Array.isArray(payouts?.places) ? payouts.places : [];
  // Numeric JSONB columns can arrive as strings, and toLocaleString on a string
  // silently drops the thousands separators.
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const prizePool = num(payouts?.prize_pool) || num(fallbackPrizePool);
  const guaranteed = num(payouts?.guaranteed_pool);
  const overlay = num(payouts?.overlay_amount);
  const hasPercentages = places.some(p => p.percentage != null);

  return (
    <div>
      {/* Prize Pool Headline */}
      <div className="text-center mb-6">
        <p className="text-xs text-[#9FB3C8] uppercase tracking-wide font-bold mb-1">{t('trn_clock_prize_pool')}</p>
        <p className="text-4xl sm:text-5xl font-bold text-[#38BDF8]">
          ${prizePool.toLocaleString()}
        </p>
        {guaranteed > 0 && (
          <p className="text-sm text-[#9FB3C8] mt-2">
            ${guaranteed.toLocaleString()} Guaranteed
          </p>
        )}
        {overlay > 0 && (
          <p className="text-sm text-[#22D3EE] mt-1 font-semibold">
            Overlay: ${overlay.toLocaleString()}
          </p>
        )}
        {payouts?.is_deal && (
          <span className="inline-block mt-3 px-3 py-1 rounded-lg bg-[#22D3EE]/15 border-2 border-[#22D3EE] text-[#22D3EE] text-sm font-bold uppercase tracking-wide">
            Deal Made
          </span>
        )}
      </div>

      {/* Places Table */}
      {places.length === 0 ? (
        <div className="text-center py-8">
          <DollarSign className="w-10 h-10 text-[#9FB3C8] mx-auto mb-3" />
          <p className="text-[#9FB3C8]">{t('trn_clock_empty_payouts')}</p>
        </div>
      ) : (
        <div className="rounded-xl border-2 border-[#445E77] overflow-hidden max-w-md mx-auto">
          <table className="w-full text-sm sm:text-base">
            <thead>
              <tr className="bg-[#0F1C32] text-[#9FB3C8] uppercase tracking-wide text-xs">
                <th className="px-3 py-3 text-left font-bold">Place</th>
                {hasPercentages && (
                  <th className="px-3 py-3 text-right font-bold">Share</th>
                )}
                <th className="px-3 py-3 text-right font-bold">Payout</th>
              </tr>
            </thead>
            <tbody>
              {places.map((p, idx) => (
                <tr key={`place-${p.position}-${idx}`} className="border-t border-[#445E77]/50 text-[#CBD5E1]">
                  <td className="px-3 py-3 font-bold text-white">{ordinal(p.position)}</td>
                  {hasPercentages && (
                    <td className="px-3 py-3 text-right">
                      {p.percentage != null ? `${p.percentage}%` : '-'}
                    </td>
                  )}
                  <td className="px-3 py-3 text-right font-bold text-[#38BDF8]">
                    ${num(p.amount).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value }) {
  return (
    <div className="text-center">
      <Icon className="w-6 h-6 sm:w-8 sm:h-8 text-[#9FB3C8] mx-auto mb-2" />
      <p className="text-xl sm:text-3xl font-bold text-white">{value}</p>
      <p className="text-xs sm:text-sm text-[#9FB3C8] uppercase tracking-wide">{label}</p>
    </div>
  );
}

TournamentLivePage.getLayout = commanderPageLayout;
