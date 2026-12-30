/**
 * GameNightPhase3Tools — Dynamically loaded (ssr: false) inside GameDesk.jsx.
 * Provides: Dry-Run Sandbox Mode, Random Seat Draw & Table Balance, Side-Game/Bounty Tags,
 * Sub-Host 1-Night Handoff, Potluck Host Manager, Floor Waitlist,
 * JARVIS Schedule Draft (Opens The Schedule Form), 9:16 Night Recap Story Download,
 * One-Tap Tonight's Sheet Print/Copy, Rainout Pivot to Club Arena, and Offline Persistence.
 */
import { useEffect, useRef, useState } from 'react';
import { safeCopyToClipboard } from '../../lib/clipboard';
import { nightFloor, nightRoster } from '../../lib/home-games/nightRoster.mjs';
import { hostReadiness } from '../../lib/home-games/hostForecast.mjs';
import { supabase } from '../../lib/supabase';
import {
  buildFillRescueNudge,
  buildNightRecapStorySvg,
  buildSmsWhatsappSeatInvite,
  buildTonightsSheetText,
  computeTableBalanceMoves,
  createOfflineNightStore,
  drawRandomSeats,
  getWaitlistOfferState,
  isWithinQuietHours,
  sanitizePublicHomeGameText,
} from '../../lib/home-games/phase3Supercharge.mjs';
import {
  RESTRICTED_SUBHOST_ACTIONS,
  WAITLIST_MODES,
  buildNextWeekCloneDraft,
  buildPrintableKitHtml,
  computeFairMultiTableMove,
  createActionIdempotencyKey,
  findNoShowCandidates,
  noShowGraceEnded,
  rankWaitlistCandidates,
  subscribeHomeGameLive,
} from '../../lib/home-games/phase5Upgrades.mjs';
import { getLocalDateKey } from '../../lib/home-games/playerSchedule.mjs';
import { buildWebcalUrl, isClubInactiveNudgeDue } from '../../lib/home-games/phase6Polish.mjs';

const SIDE_GAME_OPTIONS = [
  { key: 'bounty', label: 'Bounty / KO Tags' },
  { key: 'seven_deuce', label: '7-2 Game' },
  { key: 'stand_up', label: 'Stand-Up Game' },
  { key: 'straddle_rit', label: 'Straddle / Run-It-Twice' },
];

const SAMPLE_SANDBOX_PLAYERS = [
  { id: 'demo-1', name: 'Alex (Demo)' },
  { id: 'demo-2', name: 'Jordan (Demo)' },
  { id: 'demo-3', name: 'Casey (Demo)' },
  { id: 'demo-4', name: 'Morgan (Demo)' },
  { id: 'demo-5', name: 'Taylor (Demo)' },
  { id: 'demo-6', name: 'Riley (Demo)' },
];

const offlineStore = createOfflineNightStore();

export default function GameNightPhase3Tools(props) {
  const [dryRun, setDryRun] = useState(false);
  if (!props.canManage || !props.gameId || props.game?.id !== props.gameId) return null;
  return <NightTools key={String(dryRun)} {...props} dryRun={dryRun} setDryRun={setDryRun}/>;
}

function NightTools({ groupId, gameId, game, row, board, events, userId, members = [], canManage, onDraftAnnouncement, onScheduleDraft, dryRun, setDryRun }) {
  const [sideGames, setSideGames] = useState([]);
  const [draw, setDraw] = useState(null);
  const [potluck, setPotluck] = useState([]);
  const [newPotluck, setNewPotluck] = useState('');
  const [subhosts, setSubhosts] = useState([]);
  const [subhostId, setSubhostId] = useState('');
  const finished = game.status === 'completed';
  const [roster, setRoster] = useState(dryRun ? {seats:SAMPLE_SANDBOX_PLAYERS,waitlist:[]} : null);
  const [manualCopy, setManualCopy] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [offering, setOffering] = useState(false);
  const offerLock = useRef(false);
  const [jarvisInput, setJarvisInput] = useState('');
  const [status, setStatus] = useState({ text: '', failed: false });
  const setStatusMsg = (text, failed = false) => setStatus({ text, failed });
  const statusMsg = status.text;
  const [offlineSavedAt, setOfflineSavedAt] = useState(null);
  const [policy, setPolicy] = useState({ waitlist_priority_mode: 'fifo', noshow_grace_minutes: 20, rules_version: 1, rules_summary: '' });
  // Saving before the saved policy was read would replace it with the defaults above.
  const [policyRead, setPolicyRead] = useState('loading');
  const policyLoaded = useRef(false);
  const [vipIds, setVipIds] = useState(null);
  const [buttonSeat, setButtonSeat] = useState('');
  const [rulesDraft, setRulesDraft] = useState('');
  const [bumpVersion, setBumpVersion] = useState(false);
  const [sponsoredGuests, setSponsoredGuests] = useState([]);
  const [subhostAudit, setSubhostAudit] = useState([]);

  const roomTz = game?.timezone || row.zone;
  const quietNow = isWithinQuietHours(roomTz);
  const activeRoster = roster?.seats || [];
  // The public page path is /hub/home-games/<slug>; a group without one has no slug.
  const slug = decodeURIComponent(/^\/hub\/home-games\/([^/?#]+)$/.exec(board || '')?.[1] || '');
  const regularIds = [...(vipIds || []), ...(members || []).filter((m) => m.is_regular === true && m.user_id).map((m) => m.user_id)];
  const newestGame = [game, ...(row.games || [])].filter((g) => g?.status !== 'cancelled').map((g) => g?.scheduled_date || '').sort().pop();
  const eligibleHosts = dryRun ? SAMPLE_SANDBOX_PLAYERS : (members || [])
    .filter(m => m.user_id && m.status === 'approved' && !m.banned_at && !m.suspended_at && m.user_id !== userId)
    .map(m => ({id:m.user_id,name:m.profiles?.display_name || m.display_name || 'Member'}));
  const rosterKey = JSON.stringify([activeRoster,roster?.waitlist]);
  const drawnSeats = draw?.key === rosterKey ? draw.seats : [];
  const plan = !dryRun && roster && !roster.waitlist.length && hostReadiness(row,game,events,members,userId);
  useEffect(() => {
    if (dryRun || offering || finished) return;
    let live = true;
    const failed = () => { if (live) setRoster(false); };
    supabase.rpc('hg_waitlist_offer',{p_game:gameId,p_action:'read',p_data:{}}).then(({data,error})=>{
      if (!live) return;
      try {
        if (error) return failed();
        setRoster(nightRoster(data));
      } catch { failed(); }
    },failed);
    return () => { live = false; };
  }, [gameId, row, refresh, dryRun, offering, finished]);

  useEffect(() => {
    if (!gameId || dryRun) return undefined;
    let live = true;
    const loadDesk = () => {
      offlineStore.load(gameId).then((saved) => {
        if (live && saved?.payload?.sideGames) {
          setSideGames(saved.payload.sideGames);
          setOfflineSavedAt(saved.updatedAt);
        }
      }, () => {});
      supabase.rpc('hg_potluck_manage', { p_game: gameId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
        if (live && !error && data?.ok) setPotluck(data.items || []);
      }, () => {});
      if (canManage) {
        supabase.rpc('hg_subhost_handoff', { p_game: gameId, p_action: 'read', p_data: {} }).then(({ data, error }) => {
          if (live && !error && data?.ok) setSubhosts(data.active_subhosts || []);
        }, () => {});
        supabase.rpc('hg_guest_sponsor_manage', { p_game: gameId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
          if (live && !error && data?.guests) setSponsoredGuests(data.guests || []);
        }, () => {});
        if (groupId) {
          // Read once: a live refresh must not replace the policy the host is editing.
          if (!policyLoaded.current) supabase.rpc('hg_group_policy', { p_group: groupId, p_action: 'read', p_data: {} }).then(({ data, error }) => {
            if (!live || policyLoaded.current) return;
            if (error || !data?.group_id) { setPolicyRead('failed'); return; }
            policyLoaded.current = true;
            setPolicyRead('ready');
            setPolicy(data);
            setRulesDraft(data.rules_summary || '');
          }, () => { if (live) setPolicyRead('failed'); });
          supabase.rpc('hg_member_private_note', { p_group: groupId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
            if (live && !error && data?.ok) setVipIds((data.notes || []).filter((note) => note.vip_regular).map((note) => note.member_user_id));
          }, () => {});
          supabase.rpc('hg_subhost_audit_log', { p_group: groupId, p_action: 'list', p_data: {} }).then(({ data, error }) => {
            if (live && !error && data?.entries) setSubhostAudit(data.entries || []);
          }, () => {});
        }
      }
    };
    loadDesk();
    const unsub = subscribeHomeGameLive(supabase, gameId, () => { if (live) loadDesk(); });
    return () => { live = false; unsub(); };
  }, [gameId, groupId, canManage, dryRun]);

  // One path for every change: the result is shown only when the server
  // confirmed it, and a refusal or a lost connection always says so.
  const change = async (name, args, confirmed, failure) => {
    try {
      const { data, error } = await supabase.rpc(name, args);
      if (error || !confirmed(data)) throw new Error('Not Confirmed');
      return data;
    } catch {
      setStatusMsg(failure, true);
      return null;
    }
  };

  const handleSavePolicy = async () => {
    if (dryRun) { setStatusMsg('Dry Run: Nothing Was Saved.'); return; }
    if (policyRead !== 'ready') { setStatusMsg('Could Not Read The Saved Policy. Reopen Game Night Mode Before Saving.', true); return; }
    const data = await change('hg_group_policy', {
      p_group: groupId,
      p_action: 'update',
      p_data: {
        waitlist_priority_mode: policy.waitlist_priority_mode,
        noshow_grace_minutes: policy.noshow_grace_minutes,
        rules_summary: sanitizePublicHomeGameText(rulesDraft),
        bump_rules_version: bumpVersion,
        // Omitted scopes are reset to the defaults by the server.
        ...(Array.isArray(policy.subhost_scopes) ? { subhost_scopes: policy.subhost_scopes } : {}),
        idempotency_key: createActionIdempotencyKey('save_policy', groupId, userId),
      },
    }, (d) => d?.group_id === groupId, 'Policy Not Saved. Check Your Connection And Access, Then Try Again.');
    if (!data) return;
    setPolicy(data);
    setRulesDraft(data.rules_summary || '');
    setBumpVersion(false);
    setStatusMsg(`Saved Club Policy (Rules V${data.rules_version})`);
  };

  const handleSweepExpiredOffers = async () => {
    if (dryRun) { setStatusMsg('Dry Run: Nothing Was Swept.'); return; }
    const data = await change('hg_waitlist_cascade_sweep', { p_game: gameId }, (d) => Number.isInteger(d?.expired_count),
      'Expired Offers Were Not Swept. Refresh The Roster And Try Again.');
    if (!data) return;
    setStatusMsg(`Swept ${data.expired_count} Expired Waitlist ${data.expired_count === 1 ? 'Offer' : 'Offers'}`);
    setRefresh((v) => v + 1);
  };

  const handleGuestAction = async (id, action) => {
    if (dryRun) return;
    const data = await change('hg_guest_sponsor_manage', {
      p_game: gameId,
      p_action: action,
      p_data: { id, idempotency_key: createActionIdempotencyKey(`guest_${action}`, gameId, userId) },
    }, (d) => Array.isArray(d?.guests), 'Guest Not Updated. Refresh And Try Again.');
    if (!data) return;
    setSponsoredGuests(data.guests);
    const done = action === 'checkin' ? 'Guest Checked In' : 'Guest Converted';
    setStatusMsg(done);
    const eventAction = `guest_${action}`;
    if (groupId && !RESTRICTED_SUBHOST_ACTIONS.includes(eventAction)) {
      await change('hg_subhost_audit_log', { p_group: groupId, p_action: 'record', p_data: { game_id: gameId, event_action: eventAction, details: { guest_id: id } } },
        (d) => Array.isArray(d?.entries), `${done}. The Activity Log Entry Was Not Recorded.`);
    }
  };

  // Check-ins, tables and seats are read when the host asks, never guessed from the RSVP list.
  const readFloor = async () => {
    try {
      const { data, error } = await supabase.rpc('hg_board', { p_group_id: groupId });
      if (error) throw new Error('Lineup Unavailable');
      return nightFloor(data, gameId, { roster: activeRoster, members });
    } catch {
      setStatusMsg('Could Not Read Live Check-Ins And Tables For This Game. Refresh And Try Again.', true);
      return null;
    }
  };

  const handleFairBalance = async () => {
    if (dryRun) { setStatusMsg('Practice Players Have No Tables. Exit The Sandbox To Balance A Real Game.'); return; }
    const floor = await readFloor();
    if (!floor) return;
    if (floor.running.length < 2) {
      setStatusMsg(`Balancing Needs Two Running Tables With Seated Players. Running Now: ${floor.running.length}.`);
      return;
    }
    const largest = Math.max(...floor.running.map((t) => t.players.length));
    const move = computeFairMultiTableMove(floor.running.map((t) => (t.players.length === largest ? { ...t, buttonSeat } : t)));
    setStatusMsg(!move ? 'Tables Already Balanced'
      : `Move ${move.player?.name || 'One Player'} From ${move.fromTable} (${move.fromCount} Seated) To ${move.toTable} (${move.toCount} Seated). ${move.reason}.`);
  };

  const handleNoShowCheck = async () => {
    if (dryRun) { setStatusMsg('Practice Players Have No Check-Ins. Exit The Sandbox To Check A Real Game.'); return; }
    if (!roster) { setStatusMsg('Load The Roster Before Checking No-Shows.', true); return; }
    const floor = await readFloor();
    if (!floor) return;
    const partial = floor.complete ? '' : ' Players Without A Seat Could Not All Be Checked.';
    if (!floor.starts) { setStatusMsg('This Game Has No Start Time To Check Against.', true); return; }
    if (!noShowGraceEnded(floor.starts, policy.noshow_grace_minutes)) {
      setStatusMsg(`No-Shows Can Be Checked ${policy.noshow_grace_minutes} Minutes After The Start.`);
      return;
    }
    const missing = findNoShowCandidates(floor.arrivals, floor.starts, policy.noshow_grace_minutes);
    setStatusMsg((missing.length ? `${missing.length} Not Checked In: ${missing.map((p) => p.name).join(', ')}.`
      : floor.arrivals.length ? 'Every Player On The Lineup Is Checked In Or Running Late.' : 'No Expected Players On The Lineup.') + partial);
  };

  const openSchedule = (draft) => {
    if (dryRun) { setStatusMsg('Exit The Sandbox To Open The Schedule Form.'); return; }
    onScheduleDraft(draft);
    setStatusMsg('Review The Schedule Form. Nothing Is Saved Until You Schedule.');
  };

  const handleCloneNextWeek = () => {
    const full = { ...game, ...(events || []).find((e) => e.id === gameId) };
    openSchedule({ source: 'Copy Of This Game One Week Later', fields: buildNextWeekCloneDraft(full, getLocalDateKey(roomTz)) });
  };

  const handlePrintKit = () => {
    const html = buildPrintableKitHtml({
      groupName: game?.title || 'Home Game',
      slug,
      board: board || '',
      stakes: game?.stakes || '',
      dateLabel: game?.scheduled_date || '',
      rulesSummary: policy.rules_summary,
      waitlistMode: policy.waitlist_priority_mode,
    });
    try {
      // `noopener` makes window.open answer null even when the tab opened, so the
      // kit was never written. The opener is cut by hand instead.
      const w = window.open('', '_blank');
      if (!w) throw new Error('Blocked');
      w.opener = null;
      w.document.write(html);
      w.document.close();
      w.focus();
      w.print();
      setStatusMsg('Print Window Opened');
    } catch {
      setStatusMsg('Could Not Open The Print Window. Allow Pop-Ups For Smarter.Poker And Try Again.', true);
    }
  };

  if (!canManage) return null;

  const toggleSideGame = async (key) => {
    const next = sideGames.includes(key) ? sideGames.filter((k) => k !== key) : [...sideGames, key];
    setSideGames(next);
    if (gameId && !dryRun) {
      await offlineStore.save(gameId, { sideGames: next });
      setOfflineSavedAt(Date.now());
    }
  };

  const handleSeatDraw = () => {
    const seats = drawRandomSeats(activeRoster, 9, Date.now() & 0xffff);
    setDraw({key:rosterKey,seats});
    setStatusMsg(dryRun ? 'Dry-Run Seat Draw Ready (Zero Writes)' : `Drew ${seats.length} Random Seats`);
  };

  const copy = async (text, success) => {
    const ok = await safeCopyToClipboard(text);
    setManualCopy(ok ? null : {key:rosterKey,text});
    setStatusMsg(ok ? success : 'Copy Unavailable. Select The Text Below And Copy It Manually.', !ok);
  };
  const handleCopySheet = async () => {
    if (!roster) return;
    const text = buildTonightsSheetText({
      groupName: game?.title || 'Home Game',
      dateLabel: game?.scheduled_date || '',
      seats: drawnSeats.length ? drawnSeats : activeRoster.map((p, i) => ({ seatNumber: i + 1, name: p.name })),
      waitlist: roster.waitlist,
      potluck,
      rules: sideGames.map((k) => SIDE_GAME_OPTIONS.find((o) => o.key === k)?.label).filter(Boolean),
    });
    await copy(text, "Copied Tonight's Sheet To Clipboard");
  };

  const handleDownloadRecap = () => {
    const svg = buildNightRecapStorySvg({
      groupName: game?.title || 'Home Game',
      area: [game?.city, game?.state].filter(Boolean).join(', ') || 'General Area Only',
      dateLabel: game?.scheduled_date || 'Game Night',
      playersCount: dryRun ? activeRoster.length : row.counts.checked,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'home-game-night-recap-9x16.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg('Downloaded 9:16 Night Recap Story Card');
  };

  const handleAddPotluck = async () => {
    const label = newPotluck.trim();
    if (!label) return;
    if (dryRun) {
      setPotluck((prev) => [...prev, { id: `demo-${Date.now()}`, label, claimed_name: null }]);
      setNewPotluck('');
      return;
    }
    const data = await change('hg_potluck_manage', { p_game: gameId, p_action: 'add', p_data: { label } },
      (d) => d?.ok === true, 'Item Not Added. Check Your Connection And Try Again.');
    if (!data) return;
    setPotluck(data.items || []);
    setNewPotluck('');
    setStatusMsg(`Added "${label}" To Potluck`);
  };

  const handleRemovePotluck = async (itemId) => {
    if (dryRun) {
      setPotluck((prev) => prev.filter((i) => i.id !== itemId));
      return;
    }
    const data = await change('hg_potluck_manage', { p_game: gameId, p_action: 'remove', p_data: { item_id: itemId } },
      (d) => d?.ok === true, 'Item Not Removed. Check Your Connection And Try Again.');
    if (!data) return;
    setPotluck(data.items || []);
    setStatusMsg('Removed Potluck Item');
  };

  const handleAssignSubhost = async () => {
    if (!subhostId || dryRun) {
      setStatusMsg(dryRun ? 'Dry-Run: Sub-Host Handoff Simulated' : 'Select A Co-Host First');
      return;
    }
    const data = await change('hg_subhost_handoff', {
      p_game: gameId,
      p_action: 'assign',
      p_data: { subhost_user_id: subhostId, hours: 12 },
    }, (d) => d?.ok === true && (d.active_subhosts || []).some((s) => s.subhost_user_id === subhostId),
    'Sub-Host Access Was Not Granted. Check Your Connection And Try Again.');
    if (!data) return;
    setSubhosts(data.active_subhosts);
    setStatusMsg('Delegated Tonight Desk For 12 Hours (Auto-Reverts)');
  };

  const handleRevokeSubhost = async () => {
    if (dryRun) {
      setSubhosts([]);
      return;
    }
    const data = await change('hg_subhost_handoff', {
      p_game: gameId,
      p_action: 'revoke',
      p_data: {},
    }, (d) => d?.ok === true && !(d.active_subhosts || []).length, 'Sub-Host Access May Still Be Active. Try Revoking Again.');
    if (!data) return;
    setSubhosts([]);
    setStatusMsg('Revoked Temporary Sub-Host Access');
  };

  const handleSendWaitlistOffer = async () => {
    if (dryRun || offerLock.current) return;
    offerLock.current = true;
    setOffering(true);
    setRoster(null);
    try {
      const { data, error } = await supabase.rpc('hg_waitlist_offer', {
        p_game: gameId, p_action: 'offer', p_data: {},
      });
      if (error || !data?.ok) throw new Error();
      setStatusMsg('Seat Offers Refreshed According To The Current Table Rules.');
    } catch {
      setStatusMsg('Seat Offers Unavailable. Check Host Seat Controls Before Retrying.', true);
    } finally {
      offerLock.current = false;
      setOffering(false);
    }
  };

  const handleCopySmsInvite = async () => {
    const inviteText = buildSmsWhatsappSeatInvite({
      groupName: game?.title || 'Home Game',
      board, gameId,
      dateLabel: game?.scheduled_date || '',
      stakes: game?.stakes || 'Friendly',
      area: [game?.city, game?.state].filter(Boolean).join(', ') || 'General Area',
    });
    await copy(inviteText, 'Copied SMS / WhatsApp Invite Link');
  };

  const handleFillRescue = () => {
    if (!plan?.fill) return;
    const rescue = buildFillRescueNudge({openSeats:plan.open,roomTimezone:roomTz});
    onDraftAnnouncement('smart',rescue.draft);
  };

  const handleJarvisParse = () => {
    if (!jarvisInput.trim()) return;
    openSchedule({ source: 'JARVIS Draft', text: jarvisInput.trim() });
  };

  const balanceMoves = drawnSeats.length > 9 ? computeTableBalanceMoves([Math.ceil(drawnSeats.length / 2), Math.floor(drawnSeats.length / 2)]) : [];

  return (
    <section
      data-testid="home-game-phase3-tools"
      style={{
        marginTop: 16,
        padding: 16,
        borderRadius: 12,
        background: '#081426',
        border: '1px solid rgba(56, 189, 248, 0.32)',
        color: '#e2e8f0',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <strong style={{ fontSize: 15, color: '#7dd3fc' }}>Game Night Tools</strong>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {offlineSavedAt && <span style={{ fontSize: 11, color: '#94a3b8' }}>Offline Cache Active</span>}
          <button
            type="button"
            onClick={() => setDryRun((v) => !v)}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid rgba(56,189,248,0.45)',
              background: dryRun ? '#0284c7' : '#0f2744',
              color: '#fff',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {dryRun ? 'Exit Dry-Run Sandbox' : 'Try Dry-Run Sandbox'}
          </button>
        </div>
      </div>

      {dryRun && (
        <div role="status" style={{ padding: 10, marginBottom: 12, borderRadius: 8, background: 'rgba(2,132,199,0.2)', border: '1px solid #38bdf8', fontSize: 12.5 }}>
          Dry-Run Sandbox Active: Practicing On 6 Sample Players. Zero Notifications Sent And Zero Real Records Modified.
        </div>
      )}

      {quietNow && (
        <div style={{ padding: 8, marginBottom: 12, borderRadius: 8, background: 'rgba(15,39,68,0.8)', border: '1px solid rgba(148,163,184,0.35)', fontSize: 12, color: '#cbd5e1' }}>
          Quiet Hours Active ({roomTz}, 10 PM - 8 AM): Review Timing Before Sending Reminders.
        </div>
      )}

      {/* Quick Actions Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <button type="button" disabled={!activeRoster.length} onClick={handleSeatDraw} style={{ minHeight: 40, padding: '0 12px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
          Draw Random Seats
        </button>
        <button type="button" disabled={!roster} onClick={handleCopySheet} style={{ minHeight: 40, padding: '0 12px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
          Copy Tonight’s Sheet
        </button>
        <button type="button" onClick={handleDownloadRecap} style={{ minHeight: 40, padding: '0 12px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
          Download 9:16 Night Recap
        </button>
        <button type="button" disabled={dryRun || !board} onClick={handleCopySmsInvite} style={{ minHeight: 40, padding: '0 12px', background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
          Copy SMS / WhatsApp Invite
        </button>
        {plan?.fill && typeof onDraftAnnouncement === 'function' && (
          <button type="button" onClick={handleFillRescue} style={{ minHeight: 40, padding: '0 12px', background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>
            2-Hour Fill Rescue Draft
          </button>
        )}
        {!dryRun && typeof onDraftAnnouncement === 'function' && (
          <button
            type="button"
            onClick={() => onDraftAnnouncement('members','Wrapping Up Tonight! Tap Upcoming Games To Lock In Your Seat For Next Week Before They Fill.')}
            style={{ minHeight: 40, padding: '0 12px', background: '#075985', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}
          >
            Wrap Up &amp; Lock In Next Week
          </button>
        )}
        <a
          href={`/hub/club-arena?source=home_game_rainout&group=${encodeURIComponent(groupId || '')}`}
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 12px', background: '#1e293b', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 8, fontWeight: 700, textDecoration: 'none', fontSize: 13 }}
        >
          Rainout Pivot → Club Arena
        </a>
      </div>

      {!dryRun && !finished && <button type="button" disabled={offering} onClick={()=>{setRoster(null);setRefresh(v=>v+1);}}>Refresh Roster</button>}
      {!finished && !roster && <p role="status">{roster === false ? 'Roster Unavailable. Refresh To Retry.' : 'Loading Roster…'}</p>}
      {statusMsg && <p role={status.failed ? 'alert' : 'status'}>{statusMsg}</p>}
      {manualCopy?.key === rosterKey && <textarea aria-label="Copy Manually" readOnly rows={8}
        value={manualCopy.text} onFocus={e=>e.target.select()} style={{width:'100%',color:'#fff',background:'#0c1d36'}}/>}

      {drawnSeats.length > 0 && (
        <div style={{ marginBottom: 14, padding: 10, borderRadius: 8, background: '#0c1d36', fontSize: 12.5 }}>
          <strong>Random Seat Assignments:</strong>{' '}
          {drawnSeats.map((s) => `T${s.tableNumber}S${s.seatNumber}: ${s.name}`).join(' · ')}
          {balanceMoves.length > 0 && (
            <div style={{ marginTop: 4, color: '#7dd3fc' }}>
              Balance Suggestion: {balanceMoves.map((m) => `Move 1 from Table ${m.fromTable} → Table ${m.toTable}`).join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Side-Game & Bounty Tags */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>Friendly Side-Game Tags (Non-Cash)</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {SIDE_GAME_OPTIONS.map((opt) => {
            const active = sideGames.includes(opt.key);
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleSideGame(opt.key)}
                style={{
                  minHeight: 34,
                  padding: '0 10px',
                  borderRadius: 999,
                  border: '1px solid rgba(56,189,248,0.4)',
                  background: active ? '#0284c7' : '#0c1d36',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {active ? '✓ ' : '+ '}{opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Potluck Host Manager */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>Potluck &amp; Supplies Checklist</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <input
            type="text"
            value={newPotluck}
            onChange={(e) => setNewPotluck(e.target.value)}
            placeholder="E.G., Pizza, Ice, Extra Chip Set"
            style={{ flex: 1, minHeight: 38, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          />
          <button type="button" onClick={handleAddPotluck} style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Add Item
          </button>
        </div>
        {potluck.length > 0 && (
          <div style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {potluck.map((item) => (
              <span key={item.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 6, background: '#0c1d36' }}>
                {item.label} ({item.claimed_name || 'Open'})
                <button type="button" onClick={() => handleRemovePotluck(item.id)} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 700 }}>
                  Remove
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Sub-Host 1-Night Desk Handoff */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>1-Night Sub-Host Desk Handoff</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <select
            value={subhostId}
            onChange={(e) => setSubhostId(e.target.value)}
            style={{ flex: '1 1 180px', minHeight: 38, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            <option value="">Choose Approved Member…</option>
            {eligibleHosts.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <button type="button" onClick={handleAssignSubhost} style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#fff', border: '1px solid rgba(56,189,248,0.45)', fontWeight: 700, cursor: 'pointer' }}>
            Delegate Tonight (12h)
          </button>
        </div>
        {subhosts.length > 0 && (
          <div style={{ fontSize: 12, color: '#7dd3fc', marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Active Sub-Hosts: {subhosts.length} (Auto-Reverts After Expiry)</span>
            <button type="button" onClick={handleRevokeSubhost} style={{ minHeight: 30, padding: '0 10px', borderRadius: 6, background: 'transparent', color: '#fca5a5', border: '1px solid rgba(248,113,113,0.4)', fontWeight: 700, cursor: 'pointer' }}>
              Revoke Sub-Host
            </button>
          </div>
        )}
      </div>

      {!dryRun && !finished && <div style={{marginBottom:14}}>
        <h3>Waitlist And Seat Offers</h3>
        {roster && !roster.waitlist.length && <p>No Waiting Players.</p>}
        <ol>{roster?.waitlist?.map(player=><li key={player.id}>
          {player.name} · {player.status === 'pending' ? 'Offered' : player.status === 'ready' ? 'Ready' : 'Waiting'}
          {player.expires_at && ' · ' + getWaitlistOfferState(player.expires_at).label}
        </li>)}</ol>
        {game.status !== 'completed' && <button type="button" disabled={offering || !roster}
          onClick={handleSendWaitlistOffer}>Refresh Seat Offers</button>}
      </div>}

      {/* Conversational JARVIS Natural-Language Host Command Bar */}
      {typeof onScheduleDraft === 'function' && <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>JARVIS Quick Schedule Draft</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            value={jarvisInput}
            onChange={(e) => setJarvisInput(e.target.value)}
            aria-label="Game To Draft"
            placeholder='E.G., "Friday 7pm $1/$2 PLO 9 Seats"'
            style={{ flex: 1, minHeight: 38, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          />
          <button type="button" onClick={handleJarvisParse} style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Draft
          </button>
        </div>
      </div>}

      {/* Phase 5 Host Operations: Waitlist Policy, Sweep, No-Show Grace, Multi-Table Balance, Clone & Print Kit */}
      <div id="phase5-ops" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(56,189,248,0.22)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
          Waitlist Policy, Versioned Rules &amp; Game-Night Automation
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          <select
            aria-label="Waitlist Priority Mode"
            value={policy.waitlist_priority_mode}
            onChange={(e) => setPolicy((p) => ({ ...p, waitlist_priority_mode: e.target.value }))}
            style={{ minHeight: 40, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          >
            {WAITLIST_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <input
            type="number"
            min={5}
            max={120}
            aria-label="No-Show Grace Minutes"
            value={policy.noshow_grace_minutes}
            onChange={(e) => setPolicy((p) => ({ ...p, noshow_grace_minutes: Number(e.target.value) || 20 }))}
            style={{ width: 90, minHeight: 40, padding: '0 8px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          />
          <input
            type="text"
            value={rulesDraft}
            onChange={(e) => setRulesDraft(e.target.value)}
            placeholder="House Rules Summary (E.G., Bomb Pots On Dealer Change)"
            style={{ flex: '1 1 200px', minHeight: 40, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <input type="checkbox" checked={bumpVersion} onChange={(e) => setBumpVersion(e.target.checked)} />
            Require Re-Ack
          </label>
          <button type="button" onClick={handleSavePolicy} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
            Save Policy
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          <button type="button" onClick={handleSweepExpiredOffers} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}>
            Sweep Expired Offers
          </button>
          <button type="button" onClick={handleNoShowCheck} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}>
            Check No-Shows
          </button>
          <button type="button" onClick={handleFairBalance} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}>
            Fair Table Balance
          </button>
          <input type="number" min={1} max={10} aria-label="Button Seat At The Fuller Table" placeholder="Button Seat" value={buttonSeat}
            onChange={(e) => setButtonSeat(e.target.value)}
            style={{ width: 110, minHeight: 40, padding: '0 8px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }} />
          {typeof onScheduleDraft === 'function' && <button type="button" onClick={handleCloneNextWeek} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}>
            Clone Next Week
          </button>}
          <button type="button" onClick={handlePrintKit} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, cursor: 'pointer' }}>
            Print Game-Night Kit
          </button>
        </div>
        {policyRead === 'failed' && !dryRun && <p role="alert">Could Not Read The Saved Policy. Reopen Game Night Mode Before Saving.</p>}
        {sponsoredGuests.length > 0 && (
          <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 6 }}>
            <strong style={{ color: '#93c5fd' }}>Sponsored +1 Guests:</strong>{' '}
            {sponsoredGuests.map((g) => (
              <span key={g.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 8 }}>
                {g.guest_name} ({g.status})
                <button type="button" onClick={() => handleGuestAction(g.id, 'checkin')} style={{ background: 'transparent', border: 'none', color: '#7dd3fc', cursor: 'pointer', fontWeight: 700 }}>Check In</button>
                <button type="button" onClick={() => handleGuestAction(g.id, 'convert')} style={{ background: 'transparent', border: 'none', color: '#7dd3fc', cursor: 'pointer', fontWeight: 700 }}>Convert</button>
              </span>
            ))}
          </div>
        )}
        {Array.isArray(roster?.waitlist) && roster.waitlist.length > 0 && (
          <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 6 }}>
            <strong style={{ color: '#93c5fd' }}>Suggested Waitlist Order ({WAITLIST_MODES.find((m) => m.id === policy.waitlist_priority_mode)?.label}):</strong>{' '}
            {rankWaitlistCandidates(roster.waitlist, regularIds, policy.waitlist_priority_mode).slice(0, 5).map((w) => `#${w.position} ${w.name}${w.vip ? ' (Regular)' : ''}`).join(' | ')}
            <div>{vipIds === null && policy.waitlist_priority_mode === 'regulars_first' ? 'VIP Flags Could Not Be Read, So This Order May Be Incomplete. ' : ''}Seat Offers Follow The Table Rules In Host Seat Controls.</div>
          </div>
        )}
        {subhostAudit.length > 0 && (
          <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
            Recent Sub-Host Audit: {subhostAudit.slice(0, 3).map((e) => e.action).join(' | ')}
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 12, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {slug && <a href={buildWebcalUrl(slug)} style={{ color: '#7dd3fc', fontWeight: 700, textDecoration: 'underline' }}>Subscribe Calendar Feed</a>}
          {isClubInactiveNudgeDue(newestGame) && <span style={{ color: '#7dd3fc' }}>Tip: Schedule Next Week To Stay Active In Discovery</span>}
        </div>
      </div>

      {statusMsg && <div style={{ marginTop: 10, fontSize: 12.5, color: status.failed ? '#fca5a5' : '#7dd3fc', fontWeight: 700 }}>{statusMsg}</div>}
    </section>
  );
}
