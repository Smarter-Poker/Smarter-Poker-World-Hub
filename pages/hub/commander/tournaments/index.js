/**
 * Player Tournament Hub
 * Reference: IMPLEMENTATION_PHASES.md - Phase 3
 * /hub/commander/tournaments - Browse and register for tournaments
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import React, { useState, useEffect } from 'react';
import useSWR from 'swr';
import SEOHead from '../../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { useRouter } from 'next/router';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import {
  Trophy, Calendar, Users, DollarSign, Clock, MapPin,
  CheckCircle
} from 'lucide-react';
import { supabase } from '../../../../src/lib/supabase';
import { getAccessToken, getFreshAccessToken, ensureAuthReady } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

const isLiveStatus = status => ['running', 'paused', 'break', 'final_table', 'hand_for_hand'].includes(status);
const registrationOpen = status => ['registering', 'registration'].includes(status);
const TOURNAMENT_FILTER_KEYS = {
  all: 'trn_filter_all',
  upcoming: 'trn_filter_upcoming',
  live: 'trn_filter_live',
  registered: 'trn_filter_registered'
};

function TournamentCard({ tournament, onRegister, isRegistered, isAlternate, pending, message, t = (k) => k }) {
  const router = useRouter();
  const startDate = new Date(tournament.scheduled_start);
  const isLive = isLiveStatus(tournament.status);
  const guarantee = tournament.guaranteed_prizepool ?? tournament.guaranteed_pool;
  const canRegister = registrationOpen(tournament.status) && !isRegistered;
  // The list endpoint returns current_entries; total_entries only exists on the
  // venue-scoped ("*") variant, so read both.
  const entryCount = tournament.current_entries ?? tournament.total_entries ?? 0;
  // A full field does not block registration any more: the entries API puts the
  // player on the alternates list instead.
  const isFull = Boolean(tournament.max_entries && entryCount >= tournament.max_entries);

  return (
    <div className="cmd-panel cmd-corner-lights overflow-hidden">
      {/* Corner glow lights */}
      <span className="cmd-light cmd-light-tl" />
      <span className="cmd-light cmd-light-br" />

      {/* Rivets */}
      <div className="absolute top-3 left-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute top-3 right-3"><span className="cmd-rivet cmd-rivet-sm" /></div>

      {/* Status banner */}
      {isLive && (
        <div className="bg-[#10B981]/20 border-b-2 border-[#10B981] text-[#10B981] text-center py-1.5 text-xs font-bold uppercase tracking-wider">
          LIVE NOW{tournament.players_remaining != null && ` - ${tournament.players_remaining} Players Remaining`}
        </div>
      )}

      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3 break-words">
          <div>
            <h3 className="font-bold text-white text-lg">{tournament.name}</h3>
            <div className="flex items-center gap-1 mt-1 text-sm text-[#9FB3C8]">
              <MapPin size={14} />
              {tournament.venue_name || tournament.poker_venues?.name || 'Poker Room'}
            </div>
          </div>
          <span className={`cmd-badge ${
            isLive ? 'cmd-badge-live' :
            registrationOpen(tournament.status) ? 'cmd-badge-primary' :
            tournament.status === 'completed' ? 'cmd-badge-chrome' :
            'cmd-badge-warning'
          }`}>
            {registrationOpen(tournament.status) ? 'OPEN' : tournament.status.replace(/_/g, ' ').toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <Calendar size={16} className="text-[#9FB3C8]" />
            <span>{startDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <Clock size={16} className="text-[#9FB3C8]" />
            <span>{startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <DollarSign size={16} className="text-[#9FB3C8]" />
            <span>${(tournament.buyin_amount ?? 0).toLocaleString()}{tournament.buyin_fee != null && ` + $${tournament.buyin_fee.toLocaleString()}`}</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <Users size={16} className="text-[#9FB3C8]" />
            <span>{entryCount.toLocaleString()} / {tournament.max_entries ? tournament.max_entries.toLocaleString() : 'Unlimited'}</span>
          </div>
        </div>

        {/* Prize pool */}
        <div className="cmd-divider" style={{ margin: '12px 0' }} />
        <div className="flex items-center justify-between py-2 mb-4">
          <span className="text-sm text-[#9FB3C8] uppercase tracking-wide font-bold">{t('trn_card_prize_pool')}</span>
          <span className="text-lg font-bold text-[#10B981]">
            ${(tournament.actual_prizepool || guarantee || 0).toLocaleString()}
            {Boolean(guarantee) && !tournament.actual_prizepool && ' GTD'}
          </span>
        </div>

        {/* Actions */}
        {message && <p role="status" className="py-2 break-words">{message.text}</p>}
        {isRegistered ? (
          isAlternate ? (
            <div className="cmd-badge cmd-badge-warning w-full justify-center py-3">
              <Users size={18} />
              <span className="font-bold">{t('trn_card_on_alternates')}</span>
            </div>
          ) : (
            <div className="cmd-badge cmd-badge-live w-full justify-center py-3">
              <CheckCircle size={18} />
              <span className="font-bold">{t('trn_card_registered')}</span>
            </div>
          )
        ) : canRegister ? (
          <button
            disabled={pending}
            onClick={() => onRegister(tournament)}
            className={`cmd-btn ${isFull ? 'cmd-btn-secondary' : 'cmd-btn-primary'} w-full justify-center`}
          >
            {isFull ? t('trn_card_join_alternates') : t('trn_card_register_now')}
          </button>
        ) : isLive ? (
          <button onClick={() => router.push('/hub/commander/tournament/' + tournament.id + '/clock')} className="cmd-btn cmd-btn-success w-full justify-center">
            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" aria-hidden="true" />
            {t('trn_card_view_live')}
          </button>
        ) : tournament.status === 'completed' ? (
          <button onClick={() => router.push('/hub/commander/tournament/' + tournament.id + '/clock')} className="cmd-btn cmd-btn-secondary w-full justify-center">
            {t('trn_card_view_results')}
          </button>
        ) : (
          <button className="cmd-btn cmd-btn-secondary w-full justify-center opacity-50 cursor-not-allowed" disabled>
            {t('trn_card_reg_closed')}
          </button>
        )}
      </div>
    </div>
  );
}

export default function PlayerTournamentsHub() {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const [myRegistrations, setMyRegistrations] = useState([]);
  // Tournament ids where my entry status is 'alternate' (field was full).
  const [myAlternates, setMyAlternates] = useState([]);
  const [filter, setFilter] = usePersistedState('sp-filters-commander-tournaments', 'all');
  const [pending, setPending] = useState(false);
  const registering = React.useRef(false);
  const [registrationError, setRegistrationError] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'success'|'error', text: '' }
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Gate SWR until mounted so swrLocalStorageProvider never hydrates ahead of SSR.
  const { data: swrData, error, isLoading, mutate: refreshTournaments } = useSWR(mounted ? '/api/commander/tournaments?status=active' : null, async (url) => {
    const token = await resolveToken();
    // Every branch must expose .json(): the old catch fallback returned
    // { ok: false } with no json, so ONE failed /my request threw a TypeError
    // and blanked the entire tournament list.
    const emptyRes = { ok: false, json: async () => ({}) };
    const [tourRes, myRes] = await Promise.all([
      fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => emptyRes),
      token ? fetch('/api/commander/tournaments/my', { headers: { Authorization: `Bearer ${token}` } }).catch(() => emptyRes)
             : Promise.resolve(emptyRes)
    ]);
    if (!tourRes.ok) throw new Error(`Request failed (${tourRes.status ?? 'network error'})`);
    const [tourData, myData] = await Promise.all([
      tourRes.json().catch(() => ({})),
      myRes.json().catch(() => ({}))
    ]);
    // 2026-07-25 audit fix: API returns {success, data:{tournaments}} and
    // {success, data:{registrations}} - old code read top-level keys and always got [].
    if (tourData?.success === false || !Array.isArray(tourData?.data?.tournaments || tourData?.tournaments)) throw new Error('Invalid Tournament List');
    const registrations = myData?.data?.registrations || myData?.registrations;
    const unreadable = token && (!myRes.ok || myData?.success === false || !Array.isArray(registrations));
    setRegistrationError(Boolean(unreadable));
    if (unreadable) return tourData?.data?.tournaments || tourData?.tournaments;
    // /my returns every entry including cancelled ones; a cancelled entry must
    // not keep a tournament flagged as registered.
    const liveRegistrations = (registrations || []).filter(r => r.status !== 'cancelled');
    setMyRegistrations(liveRegistrations.map(r => r.tournament_id));
    setMyAlternates(liveRegistrations.filter(r => r.status === 'alternate').map(r => r.tournament_id));
    return tourData?.data?.tournaments || tourData?.tournaments || [];
  });
  const tournaments = Array.isArray(swrData) ? swrData : [];

  const loadTournaments = () => refreshTournaments();

  const handleRegister = async (tournament) => {
    if (registering.current || registrationError) return;
    registering.current = true;
    setPending(true);
    setMessage(null);
    try {
      const authUser = await ensureAuthReady(supabase);
      if (!authUser) {
        await router.push('/auth/login?redirect=/hub/commander/tournaments');
        return;
      }
      const token = await resolveToken();
      const res = await fetch(`/api/commander/tournaments/${tournament.id}/entries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({})
      });
      const data = await res.json();
      // The entries API returns {success, data:{entry, is_alternate?,
      // seat_assignment?, message}}; keep the legacy top-level {entry} fallback.
      const entry = data.data?.entry || data.entry || null;
      if (res.ok && data.success !== false && !data.error && entry) {
        const isAlternate = Boolean(data.data?.is_alternate || entry.status === 'alternate');
        const seat = data.data?.seat_assignment || null;
        setMyRegistrations(prev => (prev.includes(tournament.id) ? prev : [...prev, tournament.id]));
        setMyAlternates(prev => {
          if (isAlternate) return prev.includes(tournament.id) ? prev : [...prev, tournament.id];
          return prev.filter(tid => tid !== tournament.id);
        });
        // Surface the API's own explanation (alternates list, or the table and
        // seat it drew) rather than a generic success line.
        const apiMessage = data.data?.message;
        const fallback = isAlternate
          ? `${tournament.name}: Field Is Full. You Are On The Alternates List And Will Be Seated As Seats Open.`
          : seat
            ? `Registered For ${tournament.name}. Table ${seat.table_number}, Seat ${seat.seat_number}.`
            : `Successfully Registered For ${tournament.name}`;
        setMessage({
          id: tournament.id,
          type: isAlternate ? 'info' : 'success',
          text: apiMessage ? `${tournament.name}: ${apiMessage}` : fallback
        });
        refreshTournaments();
      } else {
        const errText = typeof data.error === 'string' ? data.error : data.error?.message;
        setMessage({ id: tournament.id, type: 'error', text: errText || 'Registration Unconfirmed. Check My Tournaments.' });
      }
    } catch {
      setMessage({ id: tournament.id, type: 'error', text: 'Registration Unconfirmed. Check My Tournaments.' });
      refreshTournaments();
    } finally {
      registering.current = false;
      setPending(false);
    }
  };

  const filteredTournaments = tournaments.filter(t => {
    if (filter === 'upcoming') return t.status === 'scheduled' || registrationOpen(t.status);
    if (filter === 'live') return isLiveStatus(t.status);
    if (filter === 'registered') return myRegistrations.includes(t.id);
    return true;
  });

  // Realtime listener - live updates for tournaments/index.js
  useEffect(() => {
    const ch = supabase
      .channel(`my-tournaments-list`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_tournament_entries' }, () => { refreshTournaments(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'commander_tournaments' }, () => { refreshTournaments(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [refreshTournaments]);

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Live Poker Tournaments"
        description="Upcoming Live Poker Tournaments At Club Commander Venues: Buy Ins, Guarantees, Structures And Start Times, With Online Registration From Your Phone."
        canonical="/hub/commander/tournaments"
        jsonLd={commanderBreadcrumbs('Live Poker Tournaments', '/hub/commander/tournaments')}
      />

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-6xl mx-auto px-4 py-6">
            <div className="flex items-center gap-4">
              <div className="cmd-icon-box cmd-icon-box-glow w-14 h-14">
                <Trophy className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-white tracking-wider cmd-text-glow">{t('trn_hub_title')}</h1>
              </div>
              {/* Rivets */}
              <div className="ml-auto flex gap-2">
                <span className="cmd-rivet" />
                <span className="cmd-rivet" />
                <span className="cmd-rivet" />
              </div>
            </div>
          </div>
        </header>

        <main>
          {/* Filters */}
          <div className="border-b-2 border-[#445E77] bg-[#0F1C32]">
            <div className="max-w-6xl mx-auto px-4 py-3">
              {/* Four tabs never fit a 390px phone at full size: they wrap to a second row instead of pushing the page sideways. */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'live', label: 'Live Now' },
                  { id: 'registered', label: 'My Tournaments' }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold uppercase tracking-wide whitespace-nowrap transition-colors border-2 ${
                      filter === f.id
                        ? 'cmd-tab cmd-tab--active'
                        : 'cmd-tab'
                    }`}
                  >
                    {t(TOURNAMENT_FILTER_KEYS[f.id]) || f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="max-w-6xl mx-auto px-4 pt-4 flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Tournament Grid */}
          <div className="max-w-6xl mx-auto px-4 py-6">
          {registrationError && !error && (
            <button className="cmd-btn min-h-11 mb-3" onClick={loadTournaments}>Retry My Registrations</button>
          )}
          {registrationError && filter === 'registered' && !error ? null : error ? <button className="cmd-btn min-h-11" onClick={loadTournaments}>Retry Tournaments</button> : isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div
                  key={i}
                  className="h-64 rounded-xl animate-pulse bg-[#132240]"
                />
              ))}
            </div>
          ) : filteredTournaments.length === 0 ? (
            <div className="cmd-panel p-12 text-center">
              <div className="cmd-icon-box mx-auto mb-4">
                <Trophy className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-white">{t('trn_empty_title')}</h3>
              <p className="text-[#9FB3C8] mt-1">
                {filter === 'registered'
                  ? t('trn_empty_my_sub')
                  : t('trn_empty_all_sub')
                }
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTournaments.map(tournament => (
                <TournamentCard
                  key={tournament.id}
                  tournament={tournament}
                  pending={pending || registrationError}
                  message={message?.id === tournament.id ? message : null}
                  onRegister={handleRegister}
                  isRegistered={myRegistrations.includes(tournament.id)}
                  isAlternate={myAlternates.includes(tournament.id)}
                  t={t}
                />
              ))}
            </div>
          )}
          </div>
        </main>
      </div>
      {/* Server rendered, outside every client-only wrapper: measured on
          production this page returned only navigation labels to a crawler
          (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="commander-tournaments" />
    </>
    </CommanderPageShell>
  );
}

PlayerTournamentsHub.getLayout = commanderPageLayout;
