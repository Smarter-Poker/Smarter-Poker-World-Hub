/**
 * Home Game Group Management Page
 * Host can manage members, schedule events, send announcements.
 *
 * This page owns sign-in, the group load, the staff gate, the header and the
 * tab switch. Every tab and every dialog is its own file and its own download
 * (tabChunk / dialogChunk), so a host on a weak signal fetches only the tab
 * they open. State that must survive a tab switch is held here and passed in.
 */
import layout from '../../../../../src/components/home-games/HomeGameManagement.module.css';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeft, Users, Calendar, Plus, Settings, Loader2, Heart, MessageSquare, Trophy } from 'lucide-react';
import { toast } from '../../../../../src/stores/toastStore';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../../src/lib/commander/usePlayerLocale';
import CasinoActionDialog from '../../../../../src/components/poker-near-me/CasinoActionDialog';
import { tabChunk, dialogChunk } from '../../../../../src/components/home-games/manage/tabChunk';
import { supabase } from '../../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken, getSafeUser } from '../../../../../src/lib/authUtils';
import useTrainingBus from '../../../../../src/hooks/useTrainingBus';
import KeepListing from '../../../../../src/components/home-games/KeepListing';
import {homeGameUrl} from '../../../../../src/lib/home-games/urls';
import { keepDraft, refusesAccess } from '../../../../../src/lib/home-games/hostConsole.mjs';

const EventsTab = tabChunk(() => import('../../../../../src/components/home-games/manage/EventsTab'));
const TournamentsTab = tabChunk(() => import('../../../../../src/components/home-games/manage/TournamentsTab'));
const MembersTab = tabChunk(() => import('../../../../../src/components/home-games/manage/MembersTab'));
const AudienceTab = tabChunk(() => import('../../../../../src/components/home-games/manage/AudienceTab'));
const SettingsTab = tabChunk(() => import('../../../../../src/components/home-games/manage/SettingsTab'));
// Game Night Mode and Game Planner are components other pages share already.
const GameDesk = tabChunk(() => import('../../../../../src/components/home-games/GameDesk'));
const HomePlanner = tabChunk(() => import('../../../../../src/components/home-games/HomePlanner'));
const TAB_PARTS = { night: GameDesk, events: EventsTab, tournaments: TournamentsTab, planner: HomePlanner,
  members: MembersTab, saves: AudienceTab, settings: SettingsTab };

const ScheduleEventModal = dialogChunk(() => import('../../../../../src/components/home-games/manage/ScheduleEventModal'));
const HostRosterPickerModal = dialogChunk(() => import('../../../../../src/components/home-games/HostRosterPickerModal'));
const HostCreateTableModal = dialogChunk(() => import('../../../../../src/components/home-games/HostCreateTableModal'));
const TournamentEditModal = dialogChunk(() => import('../../../../../src/components/home-games/TournamentEditModal'));
const HomeAnnouncement = dialogChunk(() => import('../../../../../src/components/home-games/HomeAnnouncement'));

export default function ManageHomeGamePage() {
  const router = useRouter();
  const { id } = router.query;
  const { checking: authChecking } = useRequireAuth(`/hub/commander/home-games/${id}/manage`);
  useTrainingBus('home-games-manage');

  // The router can reuse this page. Never carry an authorized roster, open
  // confirmation or an unsaved announcement into another account or room.
  const [viewer, identify] = useState(undefined);
  useEffect(() => {
    let active = true, observed = false;
    const subscription = supabase.auth?.onAuthStateChange?.((event, session) => {
      if (!active || (event === 'INITIAL_SESSION' && !session)) return;
      observed = true;
      identify(event === 'SIGNED_OUT' ? null : session?.user?.id || null);
    })?.data?.subscription;
    (async () => {
      let user;
      try { user = await getSafeUser(supabase); } catch { /* Fail closed. */ }
      if (active && !observed) identify(user?.id || null);
    })();
    return () => { active = false; subscription?.unsubscribe(); };
  }, []);
  return <HostSession key={JSON.stringify([id,viewer])} router={router} id={id} currentUserId={viewer} authChecking={authChecking}/>;
}

function HostSession({router,id,currentUserId,authChecking}) {
  const localeApi = usePlayerLocale({});
  const tx = (key, fallback, vars = null) =>
    typeof localeApi?.t === 'function' ? localeApi.t(key, vars) : fallback;
  const identityReady = currentUserId !== undefined;
  const [readError, setReadError] = useState(false);
  const latestRead = useRef(0);
  const [group, setGroup] = useState(null);
  // The console on screen could not be re-read; what it shows may be old.
  const [stale, setStale] = useState(false);
  // The group as last read or saved. `group` also holds unsaved typing.
  const savedGroup = useRef(null);
  const [settingsDraft, setSettingsDraft] = useState(null);
  const [listingDraft, setListingDraft] = useState(null);
  const [members, setMembers] = useState([]);
  const [events, setEvents] = useState([]);
  const [audience, setAudience] = useState({ total: 0, savers: [] });
  // Sections whose own read failed. They say so; they never read as empty.
  const [unread, setUnread] = useState({});
  const [loading, setLoading] = useState(true);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState(null);
  const draftSchedule = draft => { setScheduleDraft(draft); setShowScheduleModal(true); };
  // Downloaded when first opened, then kept mounted so typed text survives a close.
  const scheduleOpened = useRef(false);
  if (showScheduleModal) scheduleOpened.current = true;
  const [activeTab, setActiveTab] = useState('events');
  const [deleteError, setDeleteError] = useState(null);
  const [expandedEventId, setExpandedEventId] = useState(null);
  // Tournaments load through rpc_hg_list_tournaments: the events API does not return their format.
  const [tournaments, setTournaments] = useState([]);
  const [tournamentModal, setTournamentModal] = useState({ open: false, mode: 'create', target: null });
  const [eventRsvps, setEventRsvps] = useState([]);
  const [rsvpLoading, setRsvpLoading] = useState(false);
  const [socialPageId, setSocialPageId] = useState(null);
  const [history, setHistory] = useState(null);
  const [pageSlug, setPageSlug] = useState(null);
  const [actionDialog, setActionDialog] = useState(null);
  const [actionDialogBusy, setActionDialogBusy] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  // bug-hunt-zero/B-MGR-7: re-entry guard for the irreversible delete-group action.
  const deletingGroupRef = useRef(false);
  const togglingActiveRef = useRef(false);

  const dirty = settingsDraft && settingsDraft.id === id && settingsDraft?.user === currentUserId;
  useEffect(() => {
    if ((!dirty && !listingDraft) || typeof window === 'undefined') return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, listingDraft]);
  const [rosterPickerState, setRosterPickerState] = useState(null);
  // shape: { gameId, tableId, seatNumber, maxSeats, occupiedSeats }
  const [createTableState, setCreateTableState]   = useState(null);
  // shape: { gameId, defaults }
  const [seatRefreshKey, setSeatRefreshKey] = useState(0);

  const requestAction = useCallback((config) => {
    setActionDialog(config);
  }, []);

  const acting = useRef(false);
  const confirmRequestedAction = useCallback(async () => {
    if (!actionDialog?.action || actionDialogBusy || acting.current) return;
    acting.current = true;
    setActionDialogBusy(true);
    try {
      await actionDialog.action();
      setActionDialog(null);
    } finally {
      acting.current = false;
      setActionDialogBusy(false);
    }
  }, [actionDialog, actionDialogBusy]);

  const fetchData = useCallback(async (signal) => {

    if (!currentUserId) { setLoading(false); return; }
    if (!router.isReady) return null;

    if (!id) return;
    const read = ++latestRead.current;
    const retired = () => signal?.aborted || read !== latestRead.current;

    try {
      const token = (typeof getFreshAccessToken === 'function' ? await getFreshAccessToken().catch(() => null) : null) || getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      const fo = signal ? { headers, signal } : { headers };
      let [groupRes, membersRes, eventsRes] = await Promise.all([
        fetch(`/api/commander/home-games/groups/${id}`, fo),
        fetch(`/api/commander/home-games/groups/${id}/members`, fo),
        fetch(`/api/commander/home-games/events?group_id=${id}`, fo)
      ]);
      if (!retired() && groupRes?.status === 404) {
        const archivedTry = await fetch(`/api/commander/home-games/groups/${id}?include_archived=1`, fo);
        if (archivedTry?.ok) groupRes = archivedTry;
      }

      if (retired()) return;
      const allUnauthorized = [groupRes, membersRes, eventsRes].some((r) => r?.status === 401)
        && ![groupRes, membersRes, eventsRes].some((r) => [403, 404].includes(r?.status));
      if (allUnauthorized && savedGroup.current?.id === id) {
        setStale(true);
        return;
      }
      if (refusesAccess([groupRes, membersRes, eventsRes])) {
        throw Object.assign(new Error('Could Not Verify Group Access'), { refused: true });
      }
      const [groupData, membersData, eventsData] = await Promise.all([groupRes, membersRes, eventsRes].map(r => r.json()));

      if (retired()) return;
      const g = groupData.group || groupData.data?.group;
      const loadedMembers = membersData.members || membersData.data?.members;
      const loadedEvents = eventsData.events || eventsData.data?.events;
      if (!groupRes.ok || g?.id !== id || !membersRes.ok || !eventsRes.ok ||
          !Array.isArray(loadedMembers) || !Array.isArray(loadedEvents)) {
        throw new Error('Could Not Load Group Details');
      }
      setReadError(false);
      setStale(false);
      setMembers(loadedMembers);
      setEvents(loadedEvents);
      setHistory(Array.isArray(groupData.settings_history) ? groupData.settings_history : null);
      const before = savedGroup.current;
      if (before && before.id !== id) {
        setExpandedEventId(null); setEventRsvps([]);
        setSettingsDraft(null);
        setListingDraft(null);
        setPageSlug(null);
        setSocialPageId(null);
        // Another group's rows never stand in for this one's.
        setTournaments([]); setAudience({ total: 0, savers: [] });
      }
      savedGroup.current = g;
      setGroup(prev => keepDraft(prev, before, g));

      // The public page slug exists only for public groups. Tournaments and
      // saves have reads of their own: one that fails keeps its last rows and
      // marks its section, and never takes the console down.
      const asked = (query) => Promise.resolve(query).catch(error => ({ data: null, error }));
      const [page, trn, savers] = await Promise.all([
        asked(supabase
          .from('social_pages')
          .select('id, slug, is_public')
          .eq('linked_entity_type', 'home_group')
          .eq('linked_entity_id', g.id)
          .in('page_type', ['home_game', 'club'])
          .maybeSingle()),
        asked(supabase.rpc('rpc_hg_list_tournaments', { p_group_id: id, p_include_past: true })),
        asked(supabase.rpc('hg_group_savers', { p_group: id })),
      ]);
      if (retired()) return;
      if (page.error) { setPageSlug(null); setSocialPageId(null); }
      else {
        setPageSlug(!g.is_private && g.is_active && page.data?.is_public ? page.data.slug : null);
        setSocialPageId(page.data?.id || null);
      }
      const read = {
        tournaments: !trn.error && Array.isArray(trn.data),
        audience: !savers.error && Array.isArray(savers.data?.savers),
      };
      if (read.tournaments) setTournaments(trn.data);
      if (read.audience) setAudience({ savers: savers.data.savers, total: Math.max(Number(savers.data.total) || 0, savers.data.savers.length) });
      setUnread({ tournaments: !read.tournaments, audience: !read.audience });
    } catch (error) {
      if (retired()) return;
      console.warn('Failed to fetch data:', error);
      // Every seat and member change re-reads this page. Losing the signal for
      // one of those reads used to replace the whole console, and whatever the
      // host was typing. Only an answer that refuses access closes it.
      if (!error?.refused && savedGroup.current?.id === id) { setStale(true); return; }
      setSettingsDraft(null);
      setListingDraft(null);
      setExpandedEventId(null); setEventRsvps([]);
      savedGroup.current = null;
      // The page itself says so and offers Try Again; a toast said it twice.
      setReadError(true);
    } finally {
      if (!retired()) setLoading(false);
    }
  }, [id, currentUserId, router.isReady]);

  useEffect(() => {
    if (authChecking) return;
    const _c = new AbortController();
    fetchData(_c.signal);
    return () => _c.abort();
  }, [fetchData, authChecking]);

  // Dan-fix/tournament-buildout: honor ?tab=tournaments query param.
  // When the host clicks "Edit" on a tournament from /hub/commander/home-games/[id].js,
  // they're redirected here with the query param set. Activate the right
  // tab so they land on the tournaments view instead of the default events.
  useEffect(() => {
    if (!router.isReady) return;
    const wanted = router.query?.tab;
    const named = typeof wanted === 'string' && Object.hasOwn(TAB_PARTS, wanted);
    setActiveTab(named ? wanted : 'events');
    // Fetch the opening tab while the group loads, so it costs no extra wait.
    TAB_PARTS[named ? wanted : 'events']?.preload();
    const action = router.query?.action;
    if (action === 'announce' && wanted === 'settings') setBroadcastOpen(true);
    if (action === 'schedule' && wanted === 'events') setShowScheduleModal(true);
    if (typeof router.query?.eventId === 'string' && router.query.eventId) {
      setExpandedEventId(router.query.eventId);
    }
  }, [router.isReady, router.query?.tab, router.query?.action, router.query?.eventId]);
  // Realtime listener - live updates for home-games/[id]/manage.js
  // v2 suffix forces reconnect for browser sessions opened before the
  // 2026-04-26 publication migration.
  useEffect(() => {
    if (!id || !currentUserId) return;
    const ch = supabase
      .channel(`hg-manage-v2:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_games', filter: `group_id=eq.${id}` }, () => { fetchData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_home_members', filter: `group_id=eq.${id}` }, () => { fetchData(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, currentUserId, fetchData]);

  const pendingMembers = members.filter(m => m.status === 'pending');
  // audit 2026-08-14: was `status !== 'pending'`, a negation that put BANNED
  // and DECLINED members in the approved list with full member rendering.
  const approvedMembers = members.filter(m => m.status === 'approved');

  if (loading || !identityReady || authChecking) {
    return (
      <div className="cmd-page flex items-center justify-center" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <main className="text-center">
          <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_manage_loading', 'Loading Management Console')}</h1>
          <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto" aria-hidden="true" />
          <p className="text-sm text-[#9FB3C8] mt-2" role="status" aria-live="polite">Checking Your Staff Access For This Group…</p>
        </main>
      </div>
    );
  }

  // Staff = group owner, or an approved member holding owner/admin/co_host,
  // mirroring the fn_home_is_group_staff RLS helper in the database.
  const viewerMembership = members.find((m) => m.user_id && m.user_id === currentUserId);
  const isGroupOwner = !!(group?.owner_id && currentUserId && group.owner_id === currentUserId);
  const isGroupStaff =
    isGroupOwner ||
    !!(viewerMembership &&
       viewerMembership.status === 'approved' &&
       ['owner', 'admin', 'co_host'].includes(viewerMembership.role));

  if (readError || !group || group.id !== id || !currentUserId) {
    return (
      <CommanderPageShell>
        <div className="cmd-page" data-pnm-home-games="true">
          <header className="cmd-header-bar"><h1 className="p-4">{tx('hg_manage_title', 'Manage Group')}</h1></header>
          <main className="cmd-panel p-5 mx-auto max-w-lg">
            <p role="alert">Could Not Verify Group Access</p>
            <button type="button" className="cmd-btn cmd-btn-primary mt-4"
              onClick={() => currentUserId ? fetchData() : router.reload()}>Try Again</button>
          </main>
        </div>
      </CommanderPageShell>
    );
  }

  if (group && currentUserId && !isGroupStaff) {
    return (
      <CommanderPageShell>
        <SEOHead title="Not Authorized" description="Smarter.Poker" noindex={true} />
        <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
          <header className="cmd-header-bar">
            <div className="max-w-4xl mx-auto px-4 py-3">
              <h1 className="font-bold text-white">{tx('hg_manage_title', 'Manage Group')}</h1>
            </div>
          </header>
          <main className="max-w-md mx-auto w-full text-center px-4 py-16">
            <h2 className="text-xl font-semibold text-white mb-2">{tx('hg_manage_not_manager', 'You Do Not Manage This Game')}</h2>
            <p className="text-sm text-[#9FB3C8] mb-6">
              Only The Host And Group Staff Can Open The Management Console.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => router.push(`/hub/commander/home-games/${id}`)}
                aria-label={`Back To ${group?.name || 'Home Game'}`}
                className="cmd-btn cmd-btn-secondary px-4 h-11"
              >
                View The Group
              </button>
              <button type="button" onClick={() => router.push('/hub/home-games')} className="cmd-btn cmd-btn-primary px-4 h-11">
                Browse Home Games
              </button>
            </div>
          </main>
        </div>
      </CommanderPageShell>
    );
  }

  return (
    <CommanderPageShell>
    <>
      <SEOHead
                title="Manage Home Game"
                description="Smarter.Poker - The Future Of The Game."
                noindex={true}
            />

      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link"
            onClick={() => router.push(`/hub/commander/home-games/${id}`)}
            >
            <ArrowLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar hg-group-header sticky top-0 z-40">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="font-bold text-white">{tx('hg_manage_title', 'Manage Group')}</h1>
                <p className="text-sm text-[#9FB3C8]">{group?.name}</p>
              </div>
            </div>

            <button
              onClick={() => setShowScheduleModal(true)}
              className="cmd-btn cmd-btn-primary flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {tx('hg_manage_schedule_btn', 'Schedule Game')}
            </button>
          </div>
        </header>

        {/* Tabs */}
        <nav className={`hg-host-nav ${layout.nav}`} aria-label="Manage Group Sections">
            <div>
              {[
                { id: 'night', label: 'Game Night Mode', icon: Calendar },
                { id: 'events', label: 'Upcoming Games', icon: Calendar },
                { id: 'tournaments', label: 'Tournaments', icon: Trophy,
                  badge: tournaments.filter((t) => t.status === 'scheduled').length > 0
                           ? tournaments.filter((t) => t.status === 'scheduled').length
                           : null },
                { id:'planner',label:'Game Planner',icon:MessageSquare },
                { id: 'members', label: `Members (${members.length})`, icon: Users },
                { id: 'saves', label: 'Audience', icon: Heart, badge: audience.total > 0 ? audience.total : null },
                { id: 'settings', label: 'Settings', icon: Settings }
              ].map(({ id: tabId, label, icon: Icon, badge }) => (
                <button
                  key={tabId}
                  onClick={() => setActiveTab(tabId)}
                  type="button"
                  aria-pressed={activeTab === tabId}
                  aria-controls="hg-host-section"
                >
                  <Icon aria-hidden="true" className="w-4 h-4" />
                  <span>{label}</span>
                  {tabId === 'members' && pendingMembers.length > 0 && (
                    <span className="px-1.5 py-0.5 bg-[#1981EC] text-white text-xs rounded-full">
                      {pendingMembers.length}
                    </span>
                  )}
                  {badge && (
                    <span className="px-1.5 py-0.5 bg-[#0C55C0] text-white text-xs rounded-full">
                      {badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
        </nav>

        {(dirty || listingDraft?.id === id) && activeTab !== 'settings' && (
          <button type="button" className="cmd-btn mx-auto block" onClick={() => setActiveTab('settings')}>
            {tx('hg_manage_review_unsaved', 'Review Unsaved Settings')}
          </button>
        )}
        {/* Content */}
        <main id="hg-host-section" className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex justify-end mb-3"><PlayerLocaleSwitcher /></div>
          {stale && (
            <div role="status" className="cmd-panel p-3 mb-4 flex flex-wrap items-center gap-3 text-sm text-[#DCEBFA]">
              Could Not Refresh. These Details May Have Changed.
              <button type="button" className="cmd-btn cmd-btn-secondary" onClick={() => fetchData()}>Try Again</button>
            </div>
          )}
          {isGroupStaff && <KeepListing key={id} groupId={id} />}
          {activeTab === 'events' && (
            <EventsTab group={group} events={events} tournaments={tournaments} currentUserId={currentUserId}
              isGroupStaff={isGroupStaff} router={router} fetchData={fetchData} requestAction={requestAction}
              expandedEventId={expandedEventId} setExpandedEventId={setExpandedEventId}
              eventRsvps={eventRsvps} setEventRsvps={setEventRsvps}
              rsvpLoading={rsvpLoading} setRsvpLoading={setRsvpLoading}
              seatRefreshKey={seatRefreshKey} setRosterPickerState={setRosterPickerState}
              setCreateTableState={setCreateTableState} setShowScheduleModal={setShowScheduleModal} />
          )}
          {activeTab === 'tournaments' && (
            <TournamentsTab tournaments={tournaments} unread={unread.tournaments} currentUserId={currentUserId}
              setTournamentModal={setTournamentModal} fetchData={fetchData} />
          )}
          {activeTab==='night' && isGroupStaff && <GameDesk manage key={id+currentUserId} groupId={id} userId={currentUserId} events={events} members={members}
            initialGame={router.query.lineupEvent} onScheduleDraft={draftSchedule} board={pageSlug||group.club_code?homeGameUrl({slug:pageSlug,club_code:group.club_code}):null}/>}
          {activeTab==='planner' && isGroupStaff && <HomePlanner key={id+currentUserId} groupId={id}/>}
          {activeTab === 'members' && (
            <MembersTab id={id} group={group} pendingMembers={pendingMembers} approvedMembers={approvedMembers}
              currentUserId={currentUserId} isGroupStaff={isGroupStaff} router={router}
              fetchData={fetchData} requestAction={requestAction} onScheduleDraft={draftSchedule} />
          )}
          {activeTab === 'saves' && <AudienceTab socialPageId={socialPageId} audience={audience} unread={unread.audience} fetchData={fetchData} />}
          {activeTab === 'settings' && (
            <SettingsTab key={id+currentUserId} id={id} events={events} currentUserId={currentUserId} schedule={()=>setShowScheduleModal(true)}
              listingDraft={listingDraft?.id === id && listingDraft?.user === currentUserId ? listingDraft : null} setListingDraft={setListingDraft}
              draft={dirty ? settingsDraft : null} setDraft={setSettingsDraft}
              canEdit={isGroupOwner || ['owner','admin'].includes(viewerMembership?.role)}
              stale={stale} socialPageId={socialPageId} history={isGroupOwner ? history : null}
              onGroupSaved={updated => {
                if (savedGroup.current?.id !== updated.id) return;
                latestRead.current++;
                savedGroup.current = updated;
                setGroup(updated);
                setPageSlug(null);
                setHistory(null);
                void fetchData();
              }} group={group} members={members} isGroupOwner={isGroupOwner}
              onSetActive={async (nextActive) => {
                if (!isGroupOwner || stale || typeof nextActive !== 'boolean' || togglingActiveRef.current) return;
                togglingActiveRef.current = true;
                try {
                  const { data, error } = await supabase.rpc('hg_set_group_active', { p_group: id, p_active: nextActive });
                  if (error || data?.id !== id || data.is_active !== nextActive) {
                    void fetchData();
                    toast.error(nextActive ? 'Could Not Reactivate Group.' : 'Could Not Archive Group.');
                    return;
                  }
                  toast.success(nextActive ? 'Group Reactivated' : 'Group Archived');
                  await fetchData();
                } finally { togglingActiveRef.current = false; }
              }}
              pageSlug={pageSlug} router={router} fetchData={fetchData} requestAction={requestAction}
              deletingGroupRef={deletingGroupRef} deleteError={deleteError} setDeleteError={setDeleteError}
              setActiveTab={setActiveTab} setBroadcastOpen={setBroadcastOpen} />
          )}
        </main>
      </div>

      {/* Schedule Modal */}
      {scheduleOpened.current && <ScheduleEventModal key={id} events={events}
        isOpen={showScheduleModal} initialDraft={scheduleDraft}
        onClose={() => setShowScheduleModal(false)}
        onSubmit={() => fetchData()} onReview={() => fetchData()}
        group={group}
      />}

      {rosterPickerState && (
        <HostRosterPickerModal groupId={id} tableId={rosterPickerState.tableId} seatNumber={rosterPickerState.seatNumber}
          maxSeats={rosterPickerState.maxSeats} occupiedSeats={rosterPickerState.occupiedSeats}
          onClose={() => setRosterPickerState(null)} onSeated={() => setSeatRefreshKey((k) => k + 1)} />
      )}
      {createTableState && (
        <HostCreateTableModal gameId={createTableState.gameId} defaults={createTableState.defaults}
          onClose={() => setCreateTableState(null)} onCreated={() => setSeatRefreshKey((k) => k + 1)} />
      )}
      {tournamentModal.open && <TournamentEditModal open={tournamentModal.open} group={group} onReview={() => fetchData()}
        mode={tournamentModal.mode} groupId={id} tournament={tournamentModal.target}
        onClose={() => setTournamentModal({ open: false, mode: 'create', target: null })}
        onSaved={() => {
          setTournamentModal({ open: false, mode: 'create', target: null });
          toast.success(tournamentModal.mode === 'create' ? 'Tournament Created' : 'Tournament Saved');
          fetchData();
        }}
      />}
      <CasinoActionDialog open={!!actionDialog} eyebrow={actionDialog?.eyebrow} title={actionDialog?.title || 'Confirm Action'}
        message={actionDialog?.message} confirmLabel={actionDialog?.confirmLabel || 'Confirm'}
        destructive={actionDialog?.destructive !== false} busy={actionDialogBusy}
        onConfirm={confirmRequestedAction} onClose={() => { if (!actionDialogBusy) setActionDialog(null); }} />

      {broadcastOpen && <HomeAnnouncement key={id} groupId={id} onClose={() => setBroadcastOpen(false)} />}
    </>
    </CommanderPageShell>
  );
}

export async function getServerSideProps() {
  return { props: {} };
}

ManageHomeGamePage.getLayout = commanderPageLayout;
