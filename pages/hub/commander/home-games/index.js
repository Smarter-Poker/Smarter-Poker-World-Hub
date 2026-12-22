/**
 * Player Home Games Hub
 * Reference: IMPLEMENTATION_PHASES.md - Phase 4
 * /hub/commander/home-games - Find and join home games
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import React, { useState, useEffect, useRef } from 'react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { useRouter } from 'next/router';
import { Home, Calendar, Globe, UserPlus, Search, Filter, QrCode } from 'lucide-react';
import GroupCard from '../../../../src/components/commander/home-games/GroupCard';
import GameCalendar from '../../../../src/components/commander/home-games/GameCalendar';
import { supabase } from '../../../../src/lib/supabase';
import { usePersistedFilters } from '../../../../src/hooks/usePersistedFilters';
import PlayerSchedule from '../../../../src/components/home-games/PlayerSchedule';
import { homeGameJoinOutcome, createHomeGameJoinOperation } from '../../../../src/lib/home-games/joinOutcome.mjs';
import AgeConfirmation from '../../../../src/components/home-games/AgeConfirmation';
import { ensurePlayerAge } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';
import { getAccessToken, getFreshAccessToken, ensureAuthReady } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import useAccessibleDialog from '../../../../src/hooks/useAccessibleDialog';
import { resolveCommanderHref } from '../../../../src/lib/commander/openClubCommander';

/* Inline HomeGameCard replaced by shared GroupCard component */

export default function PlayerHomeGamesHub() {
  const router = useRouter();
  const [games, setGames] = useState([]);
  const [filteredGames, setFilteredGames] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const { filters: persistedFilters, setFilter: setPersistedFilter } = usePersistedFilters('commander-home-games', {
    filter: 'all',
    activeTab: 'my-games'
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  const [filters, setFilters] = useState({
    gameType: 'all',
    maxBuyin: '',
    daysAhead: 30
  });
  const [message, setMessage] = useState(null);
  // bug-hunt-zero/B-IDX-1: in-flight guard for the join-by-code POST so a
  // host who spam-clicks Submit during the request doesn't fire parallel
  // joins (which can race in the membership upsert at the DB level).
  const joinInFlightRef = useRef(false);
  const [discoverGames, setDiscoverGames] = useState([]);
  const [discoverFailed,setDiscoverFailed] = useState(false);
  const [discoverRevision,setDiscoverRevision] = useState(0);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [calendarEvents, setCalendarEvents] = useState([]);
  const calendarLoading = isLoading;
  const [user, setUser] = useState(null);
  const joinDialog = useAccessibleDialog({
    open: showJoinModal,
    onClose: () => setShowJoinModal(false),
  });
  const filtersDialog = useAccessibleDialog({
    open: showFiltersModal,
    onClose: () => setShowFiltersModal(false),
  });

  // Use persisted values for filter and activeTab
  const filter = persistedFilters.filter;
  const setFilter = (val) => setPersistedFilter('filter', val);
  const activeTab = persistedFilters.activeTab;
  const setActiveTab = (val) => setPersistedFilter('activeTab', val);

  const [loadError,setLoadError] = useState('');
  const [revision,setRevision] = useState(0);
  const joinOperation = useRef(createHomeGameJoinOperation(() => crypto.randomUUID()));
  useEffect(() => {
    const {data} = supabase.auth.onAuthStateChange((_event,session) => {
      setUser(session?.user || null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    setGames([]);
    setCalendarEvents([]);
    setLoadError('');
    setIsLoading(true);
    async function refresh() {
      const token = await getFreshAccessToken();
      if (signal.aborted) return;
      if (!token) { setLoadError('Sign In To View Your Games'); setIsLoading(false); return; }
      const headers = {Authorization:'Bearer '+token};
      const load = async (path,field) => {
        const res = await fetch('/api/commander/home-games/'+path,{headers,signal,cache:'no-store'});
        if (!res.ok) throw new Error('Read Failed');
        const body = await res.json();
        if (!Array.isArray(body[field])) throw new Error('Invalid Schedule');
        return body[field];
      };
      const [groups,events] = await Promise.allSettled([
        load('groups?my_groups=true','groups'),load('events?upcoming=true','events')
      ]);
      if (signal.aborted) return;
      if (groups.status==='fulfilled') setGames(groups.value);
      if (events.status==='fulfilled') setCalendarEvents(events.value);
      if (groups.status==='rejected' || events.status==='rejected') setLoadError('Some Games Could Not Be Loaded');
      setIsLoading(false);
    }
    refresh().catch(()=>{ if (!signal.aborted) { setLoadError('Unable To Load Games'); setIsLoading(false); } });
    return ()=>controller.abort();
  },[user?.id,revision]);

  useEffect(() => {
    if (!user?.id) return;
    const update = ()=>setRevision(n=>n+1);
    const channel = supabase.channel('hg-schedule:'+user.id);
    for (const table of ['commander_home_groups','commander_home_games','commander_home_members','commander_home_rsvps']) {
      channel.on('postgres_changes',{event:'*',schema:'public',table,
        ...(['commander_home_members','commander_home_rsvps'].includes(table) ? {filter:'user_id=eq.'+user.id} : {})},update);
    }
    channel.subscribe();
    window.addEventListener('focus',update);
    return ()=>{window.removeEventListener('focus',update);supabase.removeChannel(channel);};
  },[user?.id]);

  useEffect(() => {
    if (activeTab !== 'discover') return;
    const controller = new AbortController();
    loadDiscoverGames(controller.signal);
    return ()=>controller.abort();
  }, [activeTab,discoverRevision]);

  // Filter games when search or filters change
  useEffect(() => {    const _c = new AbortController();

    let result = games;

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(game =>
        game.name?.toLowerCase().includes(query) ||
        game.city?.toLowerCase().includes(query) ||
        game.state?.toLowerCase().includes(query) ||
        game.host_name?.toLowerCase().includes(query) ||
        game.game_type?.toLowerCase().includes(query) ||
        game.stakes?.toLowerCase().includes(query)
      );
    }

    // Game type filter
    if (filters.gameType !== 'all') {
      result = result.filter(game => game.game_type?.toLowerCase() === filters.gameType.toLowerCase());
    }

    // Max buyin filter
    if (filters.maxBuyin) {
      result = result.filter(game => !game.max_buyin || game.max_buyin <= parseInt(filters.maxBuyin));
    }

    // Days ahead filter
    // 2026-07-25 audit fix: group rows have no scheduled_date - new Date(undefined)
    // is Invalid Date and the comparison filtered everything out. Only apply the
    // cutoff to items that actually carry a scheduled_date.
    if (filters.daysAhead) {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() + filters.daysAhead);
      result = result.filter(game => !game.scheduled_date || new Date(game.scheduled_date) <= cutoffDate);
    }

    setFilteredGames(result);
    return () => _c.abort();
  }, [games, searchQuery, filters]);

  const handleJoinByCode = async () => {
    if (!joinCode.trim()) return;
    // bug-hunt-zero/B-IDX-1: re-entry guard
    if (joinInFlightRef.current) return;
    joinInFlightRef.current = true;

    try {
      const authUser = await ensureAuthReady(supabase);
      if (!authUser) {
        router.push('/auth/login?redirect=/hub/commander/home-games');
        return;
      }
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Sign In Required');
      // The database refuses a join request without the player age confirmation.
      try {
        await ensurePlayerAge(supabase, ageConfirmed);
      } catch (ageError) {
        setMessage({ type: 'error', text: trustErrorMessage(ageError) || 'Confirm Your Age Before Joining.' });
        return;
      }
      const code = joinCode.trim();
      const data = await joinOperation.current.run(code, async key => {
        const res = await fetch('/api/commander/home-games/join/'+encodeURIComponent(code), {
          method:'POST', headers:{Authorization:'Bearer '+token,'X-Idempotency-Key':key}
        });
        const payload = await res.json();
        return res.ok ? payload : {...payload,success:false};
      });
      const result = homeGameJoinOutcome(data);
      const accepted = result.state==='joined' || result.state==='pending';
      setMessage({type:accepted ? 'success':'error',text:result.message});
      if (accepted) {
        setShowJoinModal(false);
        setJoinCode('');
        setRevision(n=>n+1);
      }
    } catch (err) {
      console.warn('Join error:', err);
      setMessage({ type: 'error', text: 'Unable To Verify Membership. Check My Games Before Retrying.' });
    } finally {
      // bug-hunt-zero/B-IDX-1: always clear the in-flight ref
      joinInFlightRef.current = false;
    }
    setTimeout(() => setMessage(null), 4000);
  };

  const loadDiscoverGames = async(signal) => {
    setDiscoverLoading(true);
    setDiscoverFailed(false);
    try {
      const token = getAccessToken();
      const res = await fetch('/api/public/home-games/discover?limit=20', {
        signal,
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error(`Request Failed (${res.status})`);
      const data = await res.json();
      if (!Array.isArray(data.groups)) throw new Error('Invalid Directory Response');
      if (!signal.aborted) {
        setDiscoverGames(data.groups);
      }
    } catch (err) {
      if (!signal.aborted) setDiscoverFailed(true);
    } finally {
      if (!signal.aborted) setDiscoverLoading(false);
    }
  };

  const handleJoinGame = async (game) => {
    const authUser = await ensureAuthReady(supabase);
    if (!authUser) {
      router.push('/auth/login?redirect=/hub/commander/home-games');
      return;
    }
    if (game.slug) router.push('/hub/home-games/'+encodeURIComponent(game.slug));
    else router.push('/hub/commander/home-games/'+encodeURIComponent(game.id));
  };

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Poker Home Games"
        description="Find And Host Private Poker Home Games Through Club Commander: Invitations, Seat Requests, Schedules And Player Verification In One Place."
        canonical="/hub/commander/home-games"
        jsonLd={commanderBreadcrumbs('Poker Home Games', '/hub/commander/home-games')}
      />

      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* Notification Banner */}
        {message && (
          <div className={`fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center font-bold uppercase tracking-wide ${
            message.type === 'success'
              ? 'bg-[#86DAFF]/20 border-b-2 border-[#86DAFF] text-[#86DAFF]'
              : 'bg-[#EF4444]/20 border-b-2 border-[#EF4444] text-[#EF4444]'
          }`}>
            {message.text}
          </div>
        )}

        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-6xl mx-auto px-4 py-6">
            <div className="cmd-home-games-header-row flex items-center justify-between">
              <div className="cmd-home-games-header-copy flex items-center gap-4">
                <div className="cmd-icon-box cmd-icon-box-glow w-14 h-14">
                  <Home className="w-7 h-7" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold text-white tracking-wider cmd-text-glow">Home Games</h1>
                </div>
              </div>
              <div className="cmd-home-games-header-actions flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(true)}
                  className="cmd-btn cmd-btn-secondary"
                >
                  <QrCode size={18} />
                  JOIN BY CODE
                </button>
                <button
                  type="button"
                  onClick={() => window.location.href = resolveCommanderHref('/commander/register?tier=home_game&from=club_commander&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
                  className="cmd-btn cmd-btn-primary"
                >
                  <UserPlus size={18} />
                  HOST GAME
                </button>
              </div>
            </div>
          </div>
        </header>

        <main data-pnm-secondary-foundation="interaction-v1">
        {/* Search */}
        <div className="border-b-2 border-[#445E77] bg-[#0F1C32]">
          <div className="max-w-6xl mx-auto px-4 py-3">
            <div className="cmd-home-games-search-row flex gap-3">
              <div className="flex-1 relative">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#9FB3C8]" />
                <input
                  type="text"
                  placeholder="Search By City, Game Type, Or Host..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                  className="cmd-input pl-12"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFiltersModal(true)}
                className="cmd-btn cmd-btn-secondary"
              >
                <Filter size={18} />
                FILTERS
                {(filters.gameType !== 'all' || filters.maxBuyin) && (
                  <span className="w-2 h-2 bg-[#22D3EE] rounded-full shadow-[0_0_6px_rgba(34,211,238,0.6)]"></span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b-2 border-[#445E77] bg-[#0F1C32]">
          <div className="cmd-home-games-tabs max-w-6xl mx-auto px-4 flex gap-1">
            <button
              aria-pressed={activeTab === 'my-games'}
              onClick={() => setActiveTab('my-games')}
              className={`px-4 py-3 text-sm font-bold uppercase tracking-wide border-b-2 transition-colors ${
                activeTab === 'my-games'
                  ? 'border-[#22D3EE] text-[#22D3EE]'
                  : 'border-transparent text-[#9FB3C8] hover:text-white'
              }`}
            >
              My Games
            </button>
            <button
              aria-pressed={activeTab === 'discover'}
              onClick={() => setActiveTab('discover')}
              className={`px-4 py-3 text-sm font-bold uppercase tracking-wide border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'discover'
                  ? 'border-[#22D3EE] text-[#22D3EE]'
                  : 'border-transparent text-[#9FB3C8] hover:text-white'
              }`}
            >
              <Globe size={16} />
              Discover
            </button>
            <button
              aria-pressed={activeTab === 'calendar'}
              onClick={() => setActiveTab('calendar')}
              className={`px-4 py-3 text-sm font-bold uppercase tracking-wide border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'calendar'
                  ? 'border-[#22D3EE] text-[#22D3EE]'
                  : 'border-transparent text-[#9FB3C8] hover:text-white'
              }`}
            >
              <Calendar size={16} />
              Calendar
            </button>
          </div>
        </div>

        {/* Games Grid */}
        <div className="max-w-6xl mx-auto px-4 py-6">
          {activeTab !== 'discover' && loadError && <div role="alert" className="cmd-panel p-4">
            {loadError} <button type="button" className="cmd-btn" onClick={()=>setRevision(n=>n+1)}>Retry</button>
            {!user && <a className="cmd-btn" href="/auth/login?redirect=/hub/commander/home-games">Sign In</a>}
          </div>}
          {activeTab === 'my-games' && !isLoading && <PlayerSchedule userId={user?.id} events={calendarEvents} groups={games}/>}
          {activeTab === 'calendar' ? (
            calendarLoading ? (
              <div className="cmd-panel p-12 text-center">
                <div className="w-8 h-8 animate-spin rounded-full border-2 border-[#22D3EE] border-t-transparent mx-auto" />
              </div>
            ) : (
              <GameCalendar
                events={calendarEvents.map(e => ({
                  ...e,
                  event_date: e.scheduled_date || e.event_date
                }))}
                onSelectEvent={(event) => {
                  if (event.group_id) {
                    router.push(`/hub/commander/home-games/${event.group_id}`);
                  }
                }}
              />
            )
          ) : activeTab === 'discover' ? (
            discoverLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="h-64 rounded-xl animate-pulse bg-[#132240]" />
                ))}
              </div>
            ) : discoverFailed ? (
              <div role="alert" className="cmd-panel p-4">Directory Unavailable <button type="button" className="cmd-btn" onClick={()=>setDiscoverRevision(n=>n+1)}>Retry</button></div>
            ) : discoverGames.length === 0 ? (
              <div className="cmd-panel p-12 text-center">
                <div className="cmd-icon-box mx-auto mb-4">
                  <Globe className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-white">No Public Games Found</h3>
                <p className="text-[#9FB3C8] mt-1">Check Back Later Or Host Your Own Game</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {discoverGames.map(game => (
                  <GroupCard
                    key={game.id}
                    group={{
                      ...game,
                      is_private: false,
                      member_count: game.member_count || 0,
                      default_game_type: game.default_game_type,
                      default_stakes: game.default_stakes
                    }}
                    onClick={() => handleJoinGame(game)}
                  />
                ))}
              </div>
            )
          ) : isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div
                  key={i}
                  className="h-64 rounded-xl animate-pulse bg-[#132240]"
                />
              ))}
            </div>
          ) : loadError && !games.length ? null : filteredGames.length === 0 ? (
            <div className="cmd-panel p-12 text-center">
              <div className="cmd-icon-box mx-auto mb-4">
                <Home className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-white">
                {searchQuery || filters.gameType !== 'all' ? 'No Matching Games Found' : 'No Home Games Found'}
              </h3>
              <p className="text-[#9FB3C8] mt-1">
                {searchQuery || filters.gameType !== 'all'
                  ? 'Try Adjusting Your Search Or Filters'
                  : 'Be The First To Host A Game In Your Area'
                }
              </p>
              {searchQuery || filters.gameType !== 'all' ? (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setFilters({ gameType: 'all', maxBuyin: '', daysAhead: 30 });
                  }}
                  className="cmd-btn cmd-btn-secondary mt-4"
                >
                  CLEAR FILTERS
                </button>
              ) : (
                <button
                  onClick={() => window.location.href = resolveCommanderHref('/commander/register?tier=home_game&from=club_commander&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
                  className="cmd-btn cmd-btn-primary mt-4"
                >
                  HOST A GAME
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredGames.map(game => (
                <GroupCard
                  key={game.id}
                  group={{
                    ...game,
                    is_private: game.visibility === 'private',
                    // B2: prefer server member_count; rsvp_count is a different field
                    member_count: game.member_count ?? game.rsvp_count ?? 0,
                    default_game_type: game.game_type,
                    default_stakes: game.stakes
                  }}
                  onClick={() => handleJoinGame(game)}
                />
              ))}
            </div>
          )}
        </div>
        </main>

        {/* Join by Code Modal */}
        {showJoinModal && (
          <div
            ref={joinDialog.dialogRef}
            className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
            data-pnm-home-games="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-games-join-title"
            aria-describedby="home-games-join-description"
            tabIndex={-1}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setShowJoinModal(false);
            }}
          >
            <div className="cmd-panel cmd-corner-lights p-6 w-full max-w-md">
              <span className="cmd-light cmd-light-tl" />
              <span className="cmd-light cmd-light-br" />
              <h3 id="home-games-join-title" className="text-lg font-bold text-white mb-4 uppercase tracking-wide">Join By Invite Code</h3>
              <p id="home-games-join-description" className="text-sm text-[#9FB3C8] mb-4">
                Enter The Invite Code Or Club Code Shared By The Host
              </p>
              <label htmlFor="home-games-join-code" className="sr-only">Invite Or Club Code</label>
              <input
                ref={joinDialog.initialFocusRef}
                id="home-games-join-code"
                type="text"
                placeholder="Enter Code, Like ABC123"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                className="cmd-input text-center text-lg font-mono tracking-wider"
                maxLength={8}
              />
              <div className="mt-4"><AgeConfirmation checked={ageConfirmed} onChange={setAgeConfirmed} /></div>
              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="cmd-btn cmd-btn-secondary flex-1 justify-center"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  onClick={handleJoinByCode}
                  disabled={!joinCode.trim() || !ageConfirmed}
                  className="cmd-btn cmd-btn-primary flex-1 justify-center disabled:opacity-50"
                >
                  JOIN
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Filters Modal */}
        {showFiltersModal && (
          <div
            ref={filtersDialog.dialogRef}
            className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
            data-pnm-home-games="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-games-filters-title"
            tabIndex={-1}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setShowFiltersModal(false);
            }}
          >
            <div className="cmd-panel cmd-corner-lights p-6 w-full max-w-md">
              <span className="cmd-light cmd-light-tl" />
              <span className="cmd-light cmd-light-br" />
              <h3 id="home-games-filters-title" className="text-lg font-bold text-white mb-4 uppercase tracking-wide">Filter Games</h3>

              <div className="space-y-4">
                <div>
                  <label htmlFor="home-games-type-filter" className="block text-sm font-bold text-[#CBD5E1] mb-2 uppercase tracking-wide">Game Type</label>
                  <select
                    ref={filtersDialog.initialFocusRef}
                    id="home-games-type-filter"
                    value={filters.gameType}
                    onChange={(e) => setFilters(prev => ({ ...prev, gameType: e.target.value }))}
                    className="cmd-input"
                  >
                    <option value="all">All Types</option>
                    <option value="nlhe">No Limit Hold'em</option>
                    <option value="plo">Pot Limit Omaha</option>
                    <option value="mixed">Mixed Games</option>
                    <option value="limit">Limit Hold'em</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="home-games-buyin-filter" className="block text-sm font-bold text-[#CBD5E1] mb-2 uppercase tracking-wide">Max Buy-In</label>
                  <select
                    id="home-games-buyin-filter"
                    value={filters.maxBuyin}
                    onChange={(e) => setFilters(prev => ({ ...prev, maxBuyin: e.target.value }))}
                    className="cmd-input"
                  >
                    <option value="">Any Amount</option>
                    <option value="100">Up To $100</option>
                    <option value="200">Up To $200</option>
                    <option value="500">Up To $500</option>
                    <option value="1000">Up To $1,000</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="home-games-days-filter" className="block text-sm font-bold text-[#CBD5E1] mb-2 uppercase tracking-wide">Days Ahead</label>
                  <select
                    id="home-games-days-filter"
                    value={filters.daysAhead}
                    onChange={(e) => setFilters(prev => ({ ...prev, daysAhead: parseInt(e.target.value) }))}
                    className="cmd-input"
                  >
                    <option value="7">Next 7 Days</option>
                    <option value="14">Next 14 Days</option>
                    <option value="30">Next 30 Days</option>
                    <option value="90">Next 90 Days</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setFilters({ gameType: 'all', maxBuyin: '', daysAhead: 30 });
                  }}
                  className="cmd-btn cmd-btn-secondary flex-1 justify-center"
                >
                  RESET
                </button>
                <button
                  type="button"
                  onClick={() => setShowFiltersModal(false)}
                  className="cmd-btn cmd-btn-primary flex-1 justify-center"
                >
                  APPLY FILTERS
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {/* Server rendered, outside every client-only wrapper: measured on
          production this page returned only navigation labels to a crawler
          (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="commander-home-games" />
    </>
    </CommanderPageShell>
  );
}

PlayerHomeGamesHub.getLayout = commanderPageLayout;
