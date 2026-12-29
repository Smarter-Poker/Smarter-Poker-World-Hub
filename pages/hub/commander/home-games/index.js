/**
 * Player Home Games Hub
 * Reference: IMPLEMENTATION_PHASES.md - Phase 4
 * /hub/commander/home-games - Find and join home games
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import CommanderDiscoverySeoHead from '../../../../src/components/commander/CommanderDiscoverySeoHead';
import HubPageSummary from '../../../../src/components/seo/HubPageSummary';
import { commanderBreadcrumbs } from '../../../../src/lib/seo/commanderBreadcrumbs';
import { useRouter } from 'next/router';
import { Home, Calendar, Globe, UserPlus, Search, Filter, QrCode } from 'lucide-react';
import GroupCard from '../../../../src/components/commander/home-games/GroupCard';
import GameCalendar from '../../../../src/components/commander/home-games/GameCalendar';
import HomeGameMatchmakerCard from '../../../../src/components/commander/home-games/HomeGameMatchmakerCard';
import { supabase } from '../../../../src/lib/supabase';
import { usePersistedFilters } from '../../../../src/hooks/usePersistedFilters';
import PlayerSchedule from '../../../../src/components/home-games/PlayerSchedule';
import { homeGameJoinOutcome, createHomeGameJoinOperation } from '../../../../src/lib/home-games/joinOutcome.mjs';
import { myReply } from '../../../../src/lib/home-games/playerSchedule.mjs';
import { MAY_HAVE_CHANGED, isNoAnswer, readFailure } from '../../../../src/lib/home-games/keepLastRead.mjs';
import AgeConfirmation from '../../../../src/components/home-games/AgeConfirmation';
import { ensurePlayerAge } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';
import { checkCommanderAccess, HOME_GAME_OFFER } from '../../../../src/lib/home-games/signupIntent.mjs';
import { getAccessToken, getFreshAccessToken, ensureAuthReady } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import useAccessibleDialog from '../../../../src/hooks/useAccessibleDialog';
import { resolveCommanderHref } from '../../../../src/lib/commander/openClubCommander';

const HOME_GAMES = '/hub/commander/home-games';
const loginFor = destination => '/auth/login?redirect=' + encodeURIComponent(destination);
const REGISTER = '/commander/register?tier=home_game&from=club_commander&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate';

// Only a room identifier may survive sign-in. Never send an invite code,
// arbitrary return URL or automatic membership request through login.
function roomPath(game) {
  const safe = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);
  if (safe(game?.slug)) return '/hub/home-games/'+encodeURIComponent(game.slug);
  return safe(game?.id) ? HOME_GAMES+'/'+encodeURIComponent(game.id) : HOME_GAMES;
}

export default function PlayerHomeGamesHub() {
  const router = useRouter();
  const localeApi = usePlayerLocale({});
  const tx = (key, fallback, vars = null) =>
    typeof localeApi?.t === 'function' ? localeApi.t(key, vars) : fallback;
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
  const [signedOut,setSignedOut] = useState(false);
  const [checkingHost,setCheckingHost] = useState(false);
  const hostCheck = useRef(null);
  const activeUser = useRef(null);
  const resumed = useRef(false);
  const [revision,setRevision] = useState(0);
  const joinOperation = useRef(createHomeGameJoinOperation(() => crypto.randomUUID()));
  useEffect(() => {
    const {data} = supabase.auth.onAuthStateChange((_event,session) => {
      const next = session?.user?.id || null;
      if (activeUser.current !== next) {
        activeUser.current = next;
        hostCheck.current = null;
        setCheckingHost(false);
        setJoinCode('');
        setShowJoinModal(false);
        setAgeConfirmed(false);
        setMessage(null);
        joinOperation.current = createHomeGameJoinOperation(() => crypto.randomUUID());
      }
      setUser(session?.user || null);
    });
    return () => {
      hostCheck.current = null;
      activeUser.current = null;
      data.subscription.unsubscribe();
    };
  }, []);

  // Focus and realtime ask for the list again in the background. What this
  // account already sees stays until the new answer arrives, and stays with a
  // note when none does (keepLastRead.mjs); a refusal or another account clears it.
  const shownFor = useRef(null);
  const [stale,setStale] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    const account = user?.id || '';
    const clear = () => { setGames([]); setCalendarEvents([]); setStale(false); };
    if (shownFor.current !== account) {
      shownFor.current = null;
      clear();
      setLoadError('');
      setSignedOut(false);
      setIsLoading(true);
    }
    async function refresh() {
      const token = await getFreshAccessToken();
      if (signal.aborted) return;
      if (!token) {
        if (account && !navigator.onLine) throw readFailure({},'Offline');
        clear();
        shownFor.current = null;
        setLoadError('');
        setSignedOut(true);
        setIsLoading(false);
        return;
      }
      setSignedOut(false);
      const headers = {Authorization:'Bearer '+token};
      const load = async (path,field) => {
        const res = await fetch('/api/commander/home-games/'+path,{headers,signal,cache:'no-store'});
        const body = await res.json().catch(()=>null);
        if (!res.ok || !Array.isArray(body?.[field])) throw Object.assign(new Error('Read Failed'),{status:res.ok ? 502 : res.status});
        return body[field];
      };
      const [groups,events] = await Promise.allSettled([
        load('groups?my_groups=true','groups'),load('events?upcoming=true','events')
      ]);
      if (signal.aborted) return;
      const known = shownFor.current === account;
      const failed = [groups,events].filter(read=>read.status==='rejected').map(read=>read.reason);
      const refused = read => read.status==='rejected' && !isNoAnswer(read.reason);
      if (groups.status==='fulfilled') setGames(groups.value);
      else if (refused(groups)) setGames([]);
      if (events.status==='fulfilled') setCalendarEvents(events.value.map(event=>{
        const reply = myReply(event);
        return {...event,my_rsvp:reply?.response || null,my_confirmed:event.my_confirmed ?? reply?.is_confirmed === true};
      }));
      else if (refused(events)) setCalendarEvents([]);
      if (!failed.length) shownFor.current = account;
      else if (!failed.every(isNoAnswer)) shownFor.current = null;
      const waiting = known && failed.length > 0 && failed.every(isNoAnswer);
      setStale(waiting);
      setLoadError(failed.length && !waiting ? 'Some Games Could Not Be Loaded' : '');
      setIsLoading(false);
    }
    refresh().catch(()=>{
      if (signal.aborted) return;
      if (shownFor.current === account) setStale(true);
      else setLoadError('Unable To Load Games');
      setIsLoading(false);
    });
    return ()=>controller.abort();
  },[user?.id,revision]);

  useEffect(() => {
    if (!stale) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || document.hidden)) return;
      if (navigator.onLine) setRevision((n) => n + 1);
    }, 10000);
    return () => clearInterval(timer);
  }, [stale]);

  // Only this player's own rooms, and one read for a burst of changes. The two
  // room tables had no filter, so every Home Game edited anywhere on the
  // platform reloaded this page for everyone who had it open.
  const channels = useRef(0); // A new topic each time: the old one may still be leaving.
  const roomIds = games.map(game=>game.id).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!user?.id) return;
    let pending = null;
    const update = ()=>{
      if (pending) return;
      pending = setTimeout(()=>{ pending = null; setRevision(n=>n+1); },250);
    };
    const channel = supabase.channel('hg-schedule:'+user.id+':'+(++channels.current));
    const watch = (table,filter)=>channel.on('postgres_changes',{event:'*',schema:'public',table,filter},update);
    watch('commander_home_members','user_id=eq.'+user.id);
    watch('commander_home_rsvps','user_id=eq.'+user.id);
    if (roomIds) {
      watch('commander_home_groups','id=in.('+roomIds+')');
      watch('commander_home_games','group_id=in.('+roomIds+')');
    }
    channel.subscribe();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !document.hidden) {
        update();
      }
    };
    window.addEventListener('focus',update);
    window.addEventListener('online',update);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return ()=>{
      clearTimeout(pending);
      window.removeEventListener('focus',update);
      window.removeEventListener('online',update);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      supabase.removeChannel(channel);
    };
  },[user?.id,roomIds]);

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
        game.profiles?.display_name?.toLowerCase().includes(query) ||
        game.default_game_type?.toLowerCase().includes(query) ||
        game.default_stakes?.toLowerCase().includes(query)
      );
    }

    // Game type filter
    if (filters.gameType !== 'all') {
      result = result.filter(game => game.default_game_type?.toLowerCase() === filters.gameType.toLowerCase());
    }

    // Max buyin filter. These rows are groups, so the figure is the group's
    // usual buy-in; max_buyin is not a column and let every group through.
    if (filters.maxBuyin) {
      result = result.filter(game => !game.typical_buyin_max || Number(game.typical_buyin_max) <= parseInt(filters.maxBuyin, 10));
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
    const actor = user?.id;
    if (!actor || !joinCode.trim() || !ageConfirmed) return;
    const sameViewer = () => actor === activeUser.current;
    // bug-hunt-zero/B-IDX-1: re-entry guard
    if (joinInFlightRef.current) return;
    joinInFlightRef.current = true;

    try {
      const authUser = await ensureAuthReady(supabase);
      if (!sameViewer()) return;
      if (!authUser || (authUser.id || authUser.user_id) !== actor) {
        router.push(loginFor(HOME_GAMES + '?join=1'));
        return;
      }
      const token = await getFreshAccessToken();
      if (!sameViewer()) return;
      if (!token) throw new Error('Sign In Required');
      // The database refuses a join request without the player age confirmation.
      try {
        await ensurePlayerAge(supabase, ageConfirmed);
      } catch (ageError) {
        if (!sameViewer()) return;
        setMessage({ type: 'error', text: trustErrorMessage(ageError) || 'Confirm Your Age Before Joining.' });
        return;
      }
      if (!sameViewer()) return;
      if (token !== getAccessToken()) {
        setMessage({type:'error',text:'Session Changed. Check Your Account And Retry.'});
        return;
      }
      const code = joinCode.trim();
      const data = await joinOperation.current.run(code, async key => {
        const res = await fetch('/api/commander-home-join/'+encodeURIComponent(code), {
          method:'POST', headers:{Authorization:'Bearer '+token,'X-Idempotency-Key':key}
        });
        const payload = await res.json();
        return res.ok ? payload : {...payload,success:false};
      });
      if (!sameViewer()) return;
      const result = homeGameJoinOutcome(data);
      const accepted = result.state==='joined' || result.state==='pending';
      setMessage({type:accepted ? 'success':'error',text:result.message});
      if (accepted) {
        setShowJoinModal(false);
        setJoinCode('');
        setRevision(n=>n+1);
      }
    } catch {
      if (!sameViewer()) return;
      setMessage({ type: 'error', text: 'Unable To Verify Membership. Check My Games Before Retrying.' });
    } finally {
      // bug-hunt-zero/B-IDX-1: always clear the in-flight ref
      joinInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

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
    const destination = roomPath(game);
    const authUser = await ensureAuthReady(supabase);
    router.push(authUser ? destination : loginFor(destination));
  };

  const startHosting = useCallback(async (resume=false) => {
    if (hostCheck.current) return;
    const operation = {};
    hostCheck.current = operation;
    setCheckingHost(true);
    setMessage(null);
    try {
      const actor = await ensureAuthReady(supabase);
      if (hostCheck.current !== operation) return;
      if (!actor) {
        if (user?.id || resume) throw Error();
        window.location.href = resolveCommanderHref(REGISTER);
        return;
      }
      const token = await getFreshAccessToken();
      if (hostCheck.current !== operation) return;
      if (!token || activeUser.current !== (actor.id || actor.user_id)) throw Error();
      const entitled = await checkCommanderAccess(token);
      if (hostCheck.current !== operation) return;
      if (token !== getAccessToken() || typeof entitled !== 'boolean') throw Error();
      if (entitled) {
        if (resume) await router.replace(HOME_GAMES+'/create');
        else await router.push(HOME_GAMES+'/create');
      } else if (resume) window.location.replace(resolveCommanderHref(REGISTER));
      else window.location.href = resolveCommanderHref(REGISTER);
    } catch {
      if (hostCheck.current === operation)
        setMessage({type:'error',text:'Unable To Check Hosting Access. Try Host Game Again.'});
    } finally {
      if (hostCheck.current === operation) {
        hostCheck.current = null;
        setCheckingHost(false);
      }
    }
  }, [router,user?.id]);

  useEffect(() => {
    if (!router.isReady || !user?.id || resumed.current) return;
    if (router.query.join === '1') {
      resumed.current = true;
      setShowJoinModal(true);
    } else if (router.query.host === '1') {
      resumed.current = true;
      void startHosting(true);
    }
  },[router.isReady,router.query.join,router.query.host,user?.id,startHosting]);

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Poker Home Games"
        description="Find And Host Private Poker Home Games Through Club Commander: Invitations, Seat Requests, Schedules And Player Verification In One Place."
        canonical="/hub/commander/home-games"
        jsonLd={commanderBreadcrumbs('Poker Home Games', '/hub/commander/home-games')}
      />
      <CommanderDiscoverySeoHead
        omitTitle={true}
        schemaType="collection"
        title="Poker Home Games"
        description="Find And Host Private Poker Home Games Through Club Commander: Invitations, Seat Requests, Schedules And Player Verification In One Place."
        canonical="/hub/commander/home-games"
        fallbackPath="/hub/commander/home-games"
      />

      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* Notification Banner */}
        {message && (
          <div role={message.type === 'error' ? 'alert' : 'status'} className={`fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center font-bold uppercase tracking-wide ${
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
                  <h1 className="text-xl font-extrabold text-white tracking-wider cmd-text-glow">{tx('hg_hub_title', 'Home Games')}</h1>
                </div>
              </div>
              <div className="cmd-home-games-header-actions flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(true)}
                  className="cmd-btn cmd-btn-secondary"
                >
                  <QrCode size={18} />
                  {tx('hg_join_by_code', 'JOIN BY CODE')}
                </button>
                <button
                  type="button"
                  onClick={() => startHosting()} disabled={checkingHost} aria-busy={checkingHost}
                  className="cmd-btn cmd-btn-primary"
                >
                  <UserPlus size={18} />
                  {tx('hg_host_game', 'HOST GAME')}
                </button>
              </div>
            </div>
            <p className="mt-2 text-sm text-[#CBD5E1]">
              {HOME_GAME_OFFER}
            </p>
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
              {tx('hg_tab_my_games', 'My Games')}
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
              {tx('hg_tab_discover', 'Discover')}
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
              {tx('hg_tab_calendar', 'Calendar')}
            </button>
          </div>
        </div>

        {/* Games Grid */}
        <div className="max-w-6xl mx-auto px-4 py-6">
          <div className="flex justify-end mb-4">
            <PlayerLocaleSwitcher />
          </div>
          {activeTab !== 'discover' && signedOut && <div className="cmd-panel p-4">
            <p className="mb-2">Sign In To View Your Games</p>
            <a className="cmd-btn" href="/auth/login?redirect=/hub/commander/home-games">Sign In</a>
          </div>}
          {activeTab !== 'discover' && loadError && <div role="alert" className="cmd-panel p-4">
            {loadError} <button type="button" className="cmd-btn" onClick={()=>setRevision(n=>n+1)}>Retry</button>
            {!user && <a className="cmd-btn" href="/auth/login?redirect=/hub/commander/home-games">Sign In</a>}
          </div>}
          {activeTab !== 'discover' && stale && <p role="status" className="cmd-panel p-4">{MAY_HAVE_CHANGED}</p>}
          {activeTab === 'my-games' && !signedOut && !isLoading && <PlayerSchedule userId={user?.id} events={calendarEvents} groups={games}/>}
          {activeTab === 'calendar' ? signedOut ? null : (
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
            <div className="space-y-6">
            <HomeGameMatchmakerCard defaultGameType={filters.gameType} />
            {discoverLoading ? (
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
                <h3 className="text-lg font-bold text-white">{tx('hg_no_public_games', 'No Public Games Found')}</h3>
                <p className="text-[#9FB3C8] mt-1">{tx('hg_no_public_sub', 'Check Back Later Or Host Your Own Game')}</p>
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
            )}
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div
                  key={i}
                  className="h-64 rounded-xl animate-pulse bg-[#132240]"
                />
              ))}
            </div>
          ) : signedOut || (loadError && !games.length) ? null : filteredGames.length === 0 ? (
            <div className="cmd-panel p-12 text-center">
              <div className="cmd-icon-box mx-auto mb-4">
                <Home className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-white">
                {searchQuery || filters.gameType !== 'all'
                  ? tx('hg_no_matching_games', 'No Matching Games Found')
                  : tx('hg_no_home_games', 'No Home Games Found')}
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
                  onClick={() => startHosting()} disabled={checkingHost} aria-busy={checkingHost}
                  className="cmd-btn cmd-btn-primary mt-4"
                >
                  HOST A GAME
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredGames.map(game => (
                <div key={game.id} className="min-w-0">
                <GroupCard
                  group={{
                    ...game,
                    // B2: prefer server member_count; rsvp_count is a different field
                    member_count: game.member_count ?? game.rsvp_count ?? 0
                  }}
                  onClick={() => handleJoinGame(game)}
                />
                {user?.id && !stale && (user.id === game.owner_id ||
                  (game.my_membership?.status === 'approved' && ['admin','owner','co_host'].includes(game.my_membership.role))) &&
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <a className="cmd-btn flex items-center justify-center min-h-[44px]" href={'/hub/commander/home-games/'+encodeURIComponent(game.id)+'/manage?tab=events'}>Seat Requests</a>
                    <a className="cmd-btn cmd-btn-primary flex items-center justify-center min-h-[44px]" href={'/hub/commander/home-games/'+encodeURIComponent(game.id)+'/manage?tab=settings'}>Settings</a>
                  </div>}
                </div>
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
              <h3 id="home-games-join-title" className="text-lg font-bold text-white mb-4 uppercase tracking-wide">{tx('hg_modal_join_title', 'Join By Invite Code')}</h3>
              <p id="home-games-join-description" className="text-sm text-[#9FB3C8] mb-4">
                {user?.id ? 'Enter The Invite Code Or Club Code Shared By The Host' : 'Sign In Before Entering Your Private Code.'}
              </p>
              {!user?.id ? <div className="flex gap-2 mt-4">
                <button type="button" ref={joinDialog.initialFocusRef} className="cmd-btn cmd-btn-primary flex-1" onClick={() => router.push(loginFor(HOME_GAMES + '?join=1'))}>Sign In</button>
                <button type="button" className="cmd-btn cmd-btn-secondary flex-1" onClick={() => setShowJoinModal(false)}>Cancel</button>
              </div> : <React.Fragment>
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
              </React.Fragment>}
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
              <h3 id="home-games-filters-title" className="text-lg font-bold text-white mb-4 uppercase tracking-wide">{tx('hg_modal_filter_title', 'Filter Games')}</h3>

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
