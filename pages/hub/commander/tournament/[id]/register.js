/**
 * Player Tournament Registration Page
 * Allows players to register for tournaments from their phone
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import { Trophy, Calendar, Users, DollarSign, Clock, CheckCircle, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '../../../../../src/lib/supabase';
// 2026-07-25 audit fix: added getAuthUser for the entries-list fallback check.
import { getAccessToken, getAuthUser, getFreshAccessToken } from '../../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import TournamentCheckInCard from '../../../../../src/components/commander/tournaments/TournamentCheckInCard';
import PlayerLocaleSwitcher from '../../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../../src/lib/commander/usePlayerLocale';
import { captureInboundPnmReferral } from '../../../../../src/lib/poker-near-me/attribution';
import {
  resolveTournamentVenue,
  formatTournamentStartTime,
  formatTournamentPrizePool,
} from '../../../../../src/lib/poker-near-me/commanderTournamentDisplay.mjs';

const parseBlinds = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.length > 0) { try { const p = JSON.parse(raw); if (Array.isArray(p)) return p; } catch (e) { console.warn('[App] Handled exception:', e); } }
  return [];
};

export default function TournamentRegisterPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = usePlayerLocale();

  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [error, setError] = useState(null);
  const [myEntry, setMyEntry] = useState(null);
  // The entries API explains the outcome itself (seated at table/seat, or placed
  // on the alternates list). Show its message rather than a generic "Registered!".
  const [successMessage, setSuccessMessage] = useState(null);
  const [isOfflineCached, setIsOfflineCached] = useState(false);

  // Fetch tournament
  useEffect(() => {
    if (!router.isReady) return;

    if (id) fetchTournament();
  }, [router.isReady, id]);
  // Realtime listener - live updates for tournament/[id]/register.js
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`td-register:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_tournaments', filter: `id=eq.${id}` }, () => { fetchTournament(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tournament_entries', filter: `tournament_id=eq.${id}` }, () => { fetchTournament(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  async function fetchTournament(signal) {
    try {
      const token = getAccessToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const [tournamentRes, entriesRes] = await Promise.all([
        fetch(`/api/commander/tournaments/${id}`, { headers }).catch(() => null),
        fetch(`/api/commander/tournaments/${id}/entries?check_my_entry=true`, { headers }).catch(() => null)
      ]);

      const tournamentData = tournamentRes?.ok ? await tournamentRes.json().catch(() => null) : null;
      const entriesData = entriesRes?.ok ? await entriesRes.json().catch(() => null) : null;

      if (tournamentData?.success && tournamentData.data?.tournament) {
        setTournament(tournamentData.data.tournament);
        setIsOfflineCached(false);
        setError(null);
        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem(
              `cmd_register_cache_${id}`,
              JSON.stringify({ tournament: tournamentData.data.tournament, savedAt: Date.now() })
            );
          }
        } catch {
          // Ignore storage quota / private mode errors.
        }
      } else if (!tournamentRes || !tournamentRes.ok) {
        try {
          const raw = typeof window !== 'undefined' && window.sessionStorage
            ? window.sessionStorage.getItem(`cmd_register_cache_${id}`)
            : null;
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.tournament) {
              setTournament(parsed.tournament);
              setIsOfflineCached(true);
            }
          }
        } catch {
          // Ignore malformed cache.
        }
      }

      // 2026-07-25 audit fix: keep ?check_my_entry=true but also fall back to
      // scanning data.entries for the caller's own entry by player_id.
      if (entriesData?.success) {
        let entry = entriesData.data?.my_entry || null;
        if (!entry) {
          const userId = getAuthUser()?.id;
          const entries = entriesData.data?.entries || [];
          if (userId) {
            entry = entries.find(e => e.player_id === userId && e.status !== 'cancelled') || null;
          }
        }
        if (entry) {
          setMyEntry(entry);
          setRegistered(true);
        } else {
          setMyEntry(null);
          setRegistered(false);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch tournament:', err);
      setError('Failed To Load Tournament');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(signal) {
    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/tournament/${id}/register`);
      return;
    }

    setRegistering(true);
    setError(null);

    try {
      const res = await fetch(`/api/commander/tournaments/${id}/entries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          source: 'app'
        })
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        const entry = data.data?.entry || null;
        const seat = data.data?.seat_assignment || null;
        setRegistered(true);
        setMyEntry(entry);
        setSuccessMessage(
          data.data?.message
          || (data.data?.is_alternate
            ? 'Field Is Full. You Are On The Alternates List And Will Be Seated As Seats Open.'
            : seat
              ? `Registered And Seated At Table ${seat.table_number}, Seat ${seat.seat_number}.`
              : null)
        );
        // Reflect the new headcount (and any newly-full field) immediately.
        fetchTournament();
      } else {
        setError(data?.error?.message || (typeof data?.error === 'string' ? data.error : null) || 'Failed To Register');
      }
    } catch (err) {
      setError('Connection Error. Please Try Again.');
    } finally {
      setRegistering(false);
    }
  }

  async function handleUnregister(signal) {
    if (!myEntry) return;

    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/tournament/${id}/register`);
      return;
    }

    setRegistering(true);
    setError(null);

    try {
      // 2026-07-25 audit fix: entries DELETE lives at .../entries and reads
      // {entry_id} from the JSON body (the /entries/:entryId route does not exist).
      const res = await fetch(`/api/commander/tournaments/${id}/entries`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ entry_id: myEntry.id })
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setRegistered(false);
        setMyEntry(null);
        setSuccessMessage(null);
        fetchTournament();
      } else {
        setError(data?.error?.message || (typeof data?.error === 'string' ? data.error : null) || 'Failed To Unregister');
      }
    } catch (err) {
      setError('Connection Error. Please Try Again.');
    } finally {
      setRegistering(false);
    }
  }

  function formatDate(dateStr) {
    return formatTournamentStartTime(dateStr, tournament);
  }

  const resolvedVenue = resolveTournamentVenue(tournament);
  const resolvedVenueId = resolvedVenue.id;
  const resolvedVenueName = resolvedVenue.name;

  useEffect(() => {
    if (!router.isReady || !resolvedVenueId) return;
    captureInboundPnmReferral({ surface: 'commander_tournament_register', venueId: resolvedVenueId });
  }, [router.isReady, resolvedVenueId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1426] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
      </div>
    );
  }

  if (!tournament) {
    return (
      <CommanderPageShell>
        <>
          <SEOHead
            title="Tournament Not Found | Club Commander"
            description="This Tournament Could Not Be Found On Smarter.Poker."
            noindex={true}
          />
          <div className="cmd-page">
            <header className="cmd-header-full text-white">
              <div className="max-w-lg mx-auto px-4 py-4 sm:py-5">
                <div className="flex items-center gap-3">
                  <div className="cmd-icon-box w-11 h-11 flex items-center justify-center shrink-0">
                    <Trophy className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h1>{t('trn_reg_title')}</h1>
                  </div>
                </div>
              </div>
            </header>
            <main className="max-w-lg mx-auto px-4 py-12 text-center space-y-4">
              <div className="flex justify-end">
                <PlayerLocaleSwitcher />
              </div>
              <AlertCircle className="w-12 h-12 text-[#EF4444] mx-auto" />
              <h2 className="text-xl font-semibold text-white">{t('trn_clock_not_found')}</h2>
              <div>
                <Link href="/hub/daily-tournaments" className="inline-flex items-center px-4 py-2.5 rounded-lg bg-[#0369A1] text-white text-sm font-semibold hover:opacity-90">
                  {t('trn_clock_browse_daily')}
                </Link>
              </div>
            </main>
          </div>
        </>
      </CommanderPageShell>
    );
  }

  const canRegister = (
    ['registering', 'registration', 'scheduled'].includes(tournament.status)
    || (tournament.late_reg_open === true && ['running', 'paused', 'break'].includes(tournament.status))
  );
  const statusLabelMap = {
    registering: 'Registration Open',
    registration: 'Registration Open',
    running: tournament.late_reg_open ? 'Running • Late Reg Open' : 'In Progress',
    paused: 'Paused',
    break: 'On Break',
    hand_for_hand: 'Hand For Hand',
    final_table: 'Final Table',
    completed: 'Completed',
    cancelled: 'Cancelled',
    scheduled: 'Scheduled',
  };
  const statusLabel = statusLabelMap[tournament.status] || 'Scheduled';
  const isFull = Boolean(tournament.max_entries && tournament.current_entries >= tournament.max_entries);
  // A full field no longer hard-rejects: the entries API places the player on
  // the alternates list (entry.status === 'alternate').
  const isAlternate = myEntry?.status === 'alternate';

  const registerSeoTitle = resolvedVenueName
    ? `${tournament.name} Registration | ${resolvedVenueName}`
    : `${tournament.name} | Tournament Registration`;
  const registerSeoBuyin = `$${(tournament.buyin_amount ?? 0).toLocaleString('en-US')} + $${(tournament.buyin_fee ?? 0).toLocaleString('en-US')}`;
  const registerSeoPool = formatTournamentPrizePool(tournament);
  const registerSeoDescription = `${tournament.name}${resolvedVenueName ? ` At ${resolvedVenueName}` : ''}. Buy-In ${registerSeoBuyin}. Prize Pool ${registerSeoPool}.`;

  return (
    // 2026-07-25 audit fix: CommanderPageShell moved here from DetailRow, which
    // wrapped every detail row in its own shell (stacking fixed hamburger menus).
    <CommanderPageShell>
    <>
      <SEOHead
        title={registerSeoTitle}
        description={registerSeoDescription}
        noindex={true}
      />

      <div className="cmd-page">
        {/* #SMARTERDESIGN page image header (scene, hamburger and painted help from CommanderPageShell) */}
        <header className="cmd-header-full text-white">
          <div className="max-w-lg mx-auto px-4 py-4 sm:py-5">
            <div className="flex items-center gap-3">
              <div className="cmd-icon-box w-11 h-11 flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1>{tournament.name}</h1>
                <div className="flex flex-wrap items-center gap-3 text-sm mt-0.5">
                  {resolvedVenueName && (
                    resolvedVenueId ? (
                      <Link href={`/hub/venues/${encodeURIComponent(String(resolvedVenueId))}`} className="text-[#22D3EE] hover:underline">
                        {resolvedVenueName}
                      </Link>
                    ) : (
                      <p>{resolvedVenueName}</p>
                    )
                  )}
                  {id && (
                    <Link href={`/hub/commander/tournament/${encodeURIComponent(String(id))}/clock`} className="text-[#9FB3C8] hover:text-white underline">
                      {t('trn_reg_live_clock')}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="max-w-lg mx-auto px-4 py-4">
          <div className="flex justify-end mb-3">
            <PlayerLocaleSwitcher />
          </div>
          {isOfflineCached && (
            <div role="status" className="mb-3 px-4 py-2 rounded-lg bg-[#1E293B] border border-[#445E77] text-[#9FB3C8] text-center text-xs font-semibold">
              Offline: Showing Last Synced Details
            </div>
          )}
          {/* Main Card */}
          <div className="cmd-panel overflow-hidden">
            {/* Status Badge */}
            <div className="p-4 border-b border-[#445E77]">
              <div className="flex items-center justify-between">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                  ['registering', 'registration'].includes(tournament.status) ? 'bg-[#22D3EE]/10 text-[#22D3EE]' :
                  ['running', 'final_table'].includes(tournament.status) ? 'bg-[#F4F8FF]/10 text-[#F4F8FF]' :
                  ['paused', 'cancelled'].includes(tournament.status) ? 'bg-[#EF4444]/15 text-[#EF4444]' :
                  tournament.status === 'completed' ? 'bg-[#445E77]/20 text-[#9FB3C8]' :
                  'bg-[#22D3EE]/10 text-[#22D3EE]'
                }`}>
                  {statusLabel}
                </span>
                {registered && (
                  isAlternate ? (
                    <span className="flex items-center gap-1 text-[#22D3EE] text-sm font-medium">
                      <Users className="w-4 h-4" />
                      {t('trn_reg_alternates_badge')}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[#F4F8FF] text-sm font-medium">
                      <CheckCircle className="w-4 h-4" />
                      {t('trn_reg_registered_badge')}
                    </span>
                  )
                )}
              </div>
            </div>

            {/* Details */}
            <div className="p-4 space-y-4">
              <DetailRow
                icon={Calendar}
                label={t('trn_reg_start_time')}
                value={formatDate(tournament.scheduled_start)}
              />
              <DetailRow
                icon={DollarSign}
                label={t('trn_reg_buyin')}
                value={
                  (tournament.buyin_amount ?? 0) === 0 && (tournament.buyin_fee ?? 0) === 0
                    ? 'Freeroll'
                    : `$${(tournament.buyin_amount ?? 0).toLocaleString('en-US')} + $${(tournament.buyin_fee ?? 0).toLocaleString('en-US')} Fee`
                }
              />
              <DetailRow
                icon={Users}
                label={t('trn_reg_entries')}
                value={`${tournament.current_entries || 0}${tournament.max_entries ? ` / ${tournament.max_entries}` : ''} Players`}
              />
              <DetailRow
                icon={Trophy}
                label={t('trn_reg_prize_pool')}
                value={formatTournamentPrizePool(tournament)}
              />
              <DetailRow
                icon={Clock}
                label={t('trn_reg_starting_stack')}
                value={Number(tournament.starting_chips) > 0 ? `${Number(tournament.starting_chips).toLocaleString('en-US')} Chips` : 'TBD'}
              />
            </div>

            {/* Error */}
            {error && (
              <div className="mx-4 mb-4 p-3 bg-[#EF4444]/10 rounded-lg">
                <p className="text-sm text-[#EF4444]">{error}</p>
              </div>
            )}

            {/* Action */}
            <div className="p-4 border-t border-[#445E77]">
              {registered ? (
                <div className="space-y-3">
                  {isAlternate ? (
                    <div className="p-4 bg-[#22D3EE]/10 rounded-lg text-center">
                      <Users className="w-8 h-8 text-[#22D3EE] mx-auto mb-2" />
                      <p className="font-semibold text-[#22D3EE]">You Are On The Alternates List</p>
                      <p className="text-sm text-[#22D3EE]/80 mt-1">
                        {successMessage
                          || 'Field Is Full. You Will Be Seated Automatically As Seats Open.'}
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 bg-[#38BDF8]/10 rounded-lg text-center">
                      <CheckCircle className="w-8 h-8 text-[#38BDF8] mx-auto mb-2" />
                      <p className="font-semibold text-[#38BDF8]">You're Registered!</p>
                      {successMessage && (
                        <p className="text-sm text-[#38BDF8]/80 mt-1">{successMessage}</p>
                      )}
                      {myEntry?.table_number != null && (
                        <p className="text-sm text-[#38BDF8]/80 mt-1">
                          Table {myEntry.table_number}
                          {myEntry.seat_number != null ? `, Seat ${myEntry.seat_number}` : ''}
                        </p>
                      )}
                      <p className="text-sm text-[#38BDF8]/80 mt-1">
                        Entry #{myEntry?.entry_number || '?'}
                      </p>
                      {resolvedVenueId && (
                        <a
                          href={`/api/poker/calendar-feed?venue_id=${encodeURIComponent(String(resolvedVenueId))}`}
                          className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:opacity-90"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Add To Calendar
                        </a>
                      )}
                    </div>
                  )}
                  {canRegister && (
                    <button
                      onClick={handleUnregister}
                      disabled={registering || isOfflineCached}
                      className="cmd-btn cmd-btn-danger w-full h-12 disabled:opacity-50"
                    >
                      {registering ? 'Processing...' : isAlternate ? t('trn_reg_leave_alternates') : t('trn_reg_cancel_btn')}
                    </button>
                  )}
                </div>
              ) : canRegister ? (
                <div className="space-y-3">
                  {isFull && (
                    <div className="p-3 bg-[#22D3EE]/10 rounded-lg text-center">
                      <p className="font-medium text-[#22D3EE]">Tournament Full</p>
                      <p className="text-sm text-[#22D3EE]/80 mt-1">
                        Join The Alternates List And You Will Be Seated Automatically As Seats Open.
                      </p>
                    </div>
                  )}
                  <button
                    onClick={handleRegister}
                    disabled={registering || isOfflineCached}
                    className={`cmd-btn ${isFull ? 'cmd-btn-secondary' : 'cmd-btn-primary'} w-full h-12 disabled:opacity-50 flex items-center justify-center gap-2`}
                  >
                    {registering ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        {isFull ? 'Joining...' : 'Registering...'}
                      </>
                    ) : isFull ? (
                      <>
                        <Users className="w-5 h-5" />
                        {t('trn_reg_join_alternates')}
                      </>
                    ) : (
                      <>
                        <Trophy className="w-5 h-5" />
                        {t('trn_reg_register_now')}
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="p-4 bg-[#0D192E] rounded-lg text-center">
                  <p className="font-medium text-[#9FB3C8]">{t('trn_reg_closed')}</p>
                </div>
              )}
            </div>
          </div>

          {/* Check-In Code + reminders (Phase 6). Self-contained: hides itself
              when Commander has no live entry, never blocks register/cancel. */}
          {registered && (
            <TournamentCheckInCard
              tournamentId={id}
              refreshKey={myEntry?.id || 'registered'}
              className="mt-6 cmd-panel p-4"
              t={t}
            />
          )}

          {/* Blind Structure Preview */}
          {(() => {
            const blinds = parseBlinds(tournament.blind_structure);
            if (blinds.length === 0) return null;
            // Break-aware level numbering: breaks occupy structure slots but do
            // not consume a level number.
            let levelNumber = 0;
            const numbered = blinds.map((level) => {
              if (!level?.is_break) levelNumber++;
              return { level, displayNumber: levelNumber };
            });
            return (
              <div className="mt-6 cmd-panel p-4">
                <h3 className="font-semibold text-white mb-3">{t('trn_reg_blind_structure')}</h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {numbered.slice(0, 10).map(({ level, displayNumber }, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between py-2 px-3 rounded-lg ${
                        level.is_break ? 'bg-[#22D3EE]/10' : 'bg-[#0D192E]'
                      }`}
                    >
                      <span className="text-sm text-[#9FB3C8]">
                        {level.is_break ? 'Break' : `Level ${displayNumber}`}
                      </span>
                      <span className="text-sm font-medium text-white">
                        {level.is_break ? `${level.duration ?? level.duration_minutes ?? 0} Min` :
                          `${(level.small_blind ?? 0).toLocaleString()}/${(level.big_blind ?? 0).toLocaleString()}${level.ante ? `/${level.ante.toLocaleString()}` : ''}`
                        }
                      </span>
                    </div>
                  ))}
                  {blinds.length > 10 && (
                    <p className="text-xs text-[#8FA6BE] text-center pt-2">
                      +{blinds.length - 10} More Levels
                    </p>
                  )}
                </div>
              </div>
            );
          })()}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3 text-[#9FB3C8]">
        <Icon className="w-5 h-5" />
        <span className="text-sm">{label}</span>
      </div>
      <span className="font-medium text-white">{value}</span>
    </div>
  );
}

TournamentRegisterPage.getLayout = commanderPageLayout;
