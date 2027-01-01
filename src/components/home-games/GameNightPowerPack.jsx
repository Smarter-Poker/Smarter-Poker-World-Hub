/**
 * GameNightPowerPack - Lazy-loaded Game Night tools for hosts and players:
 *  - Non-Cash Chip & Rebuy Ledger (minimum-transfer chip math + Bankroll Manager handoff)
 *  - Side-Game Floor Timers (Bomb Pot & Dealer Shift with Web Audio chimes + High-Hand tracker)
 *  - Local Player Interest (groups of 3 or more players only) & 90-Day Source Attribution
 *  - Multi-Season League Archive & Trophy Badges
 *  - 4-Hour Late-Cancel Fill Cascade, 60-Second End-Game Wrap-Up & Club Arena Online Bridge
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { hostReadiness } from '../../lib/home-games/hostForecast.mjs';
import useHomeFeatureSwitches from './useHomeFeatureSwitches';
import { fetchInterest, hostInterestHref, interestPhrase, sameRequest } from '../../lib/home-games/localInterest.mjs';
import { stateSlugToCode } from '../../lib/home-games/locationUtils';
import { computeChipSettlement, playClockChime } from '../../lib/home-games/powerPack.mjs';

const btn = 'min-h-[44px] px-3 py-2 rounded-lg border border-[#62829e] bg-[#0b2037] text-white text-sm font-semibold cursor-pointer';
const primaryBtn = 'min-h-[44px] px-3 py-2 rounded-lg border border-[#8fd3ff] bg-[#1554af] text-white text-sm font-bold cursor-pointer';
const inputCls = 'w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#62829e] bg-[#071526] text-white text-sm';

function SideGameTimers({ groupId, gameId, userId }) {
  const recordKey=JSON.stringify(['hg.highhand.v2',groupId,gameId,userId]);
  const [bombMin, setBombMin] = useState(30);
  const [bombLeft, setBombLeft] = useState(0);
  const [dealerMin, setDealerMin] = useState(30);
  const [dealerLeft, setDealerLeft] = useState(0);
  const bombEndsAtRef = useRef(0);
  const dealerEndsAtRef = useRef(0);
  const [highHand, setHighHand] = useState(() => {
    if (typeof window === 'undefined') return '';
    try { return window.sessionStorage.getItem(recordKey) || ''; } catch { return ''; }
  });
  const [highDraft, setHighDraft] = useState('');

  useEffect(() => {
    if (bombLeft <= 0 && dealerLeft <= 0) return undefined;
    const syncRemaining = () => {
      const nowMs = Date.now();
      setBombLeft((n) => {
        if (n <= 0) return 0;
        const remaining = bombEndsAtRef.current > 0
          ? Math.max(0, Math.ceil((bombEndsAtRef.current - nowMs) / 1000))
          : n - 1;
        const next = Math.min(n - 1 >= 0 && remaining === n ? n - 1 : remaining, n);
        if (next === 0 && n > 0) playClockChime('bomb_pot');
        return Math.max(0, next);
      });
      setDealerLeft((n) => {
        if (n <= 0) return 0;
        const remaining = dealerEndsAtRef.current > 0
          ? Math.max(0, Math.ceil((dealerEndsAtRef.current - nowMs) / 1000))
          : n - 1;
        const next = Math.min(n - 1 >= 0 && remaining === n ? n - 1 : remaining, n);
        if (next === 0 && n > 0) playClockChime('level_up');
        return Math.max(0, next);
      });
    };
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncRemaining();
    }, 1000);
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden && document.visibilityState !== 'hidden') {
        syncRemaining();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      clearInterval(id);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [bombLeft > 0, dealerLeft > 0]);

  const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <details>
      <summary>Bomb Pot, Dealer Shift And High Hand</summary>
      <div className="grid gap-3 pt-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="p-3 rounded-lg border border-[#456582] bg-[#091a31]">
            <strong>Bomb Pot Timer</strong>
            <p role="status">{bombLeft > 0 ? `Next Bomb Pot In ${fmt(bombLeft)}` : 'Timer Idle'}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <label className="text-xs">Minutes
                <input className={inputCls} type="number" min={5} max={120} value={bombMin} onChange={(e) => setBombMin(Math.max(5, Math.min(120, Number(e.target.value) || 30)))} />
              </label>
              <button type="button" className={primaryBtn} onClick={() => { bombEndsAtRef.current = Date.now() + bombMin * 60 * 1000; setBombLeft(bombMin * 60); }}>Start Bomb Pot Timer</button>
              {bombLeft > 0 && <button type="button" className={btn} onClick={() => { bombEndsAtRef.current = 0; setBombLeft(0); }}>Stop</button>}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[#456582] bg-[#091a31]">
            <strong>Dealer Rotation Timer</strong>
            <p role="status">{dealerLeft > 0 ? `Next Dealer Change In ${fmt(dealerLeft)}` : 'Timer Idle'}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <label className="text-xs">Minutes
                <input className={inputCls} type="number" min={10} max={120} value={dealerMin} onChange={(e) => setDealerMin(Math.max(10, Math.min(120, Number(e.target.value) || 30)))} />
              </label>
              <button type="button" className={primaryBtn} onClick={() => { dealerEndsAtRef.current = Date.now() + dealerMin * 60 * 1000; setDealerLeft(dealerMin * 60); }}>Start Dealer Timer</button>
              {dealerLeft > 0 && <button type="button" className={btn} onClick={() => { dealerEndsAtRef.current = 0; setDealerLeft(0); }}>Stop</button>}
            </div>
          </div>
        </div>
        <div className="p-3 rounded-lg border border-[#456582] bg-[#091a31]">
          <strong>High Hand Of The Night</strong>
          <p>{highHand || 'No High Hand Recorded Yet.'}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <input
              aria-label="High Hand Entry"
              className={inputCls}
              maxLength={80}
              placeholder="Example: Aces Full Of Kings · Alex"
              value={highDraft}
              onChange={(e) => setHighDraft(e.target.value)}
            />
            <button
              type="button"
              className={primaryBtn}
              onClick={() => {
                const clean = highDraft.trim().slice(0, 80);
                if (!clean) return;
                setHighHand(clean);
                setHighDraft('');
                try { window.sessionStorage.setItem(recordKey, clean); } catch { /* ignore */ }
              }}
            >
              Update High Hand
            </button>
            {highHand && (
              <button
                type="button"
                className={btn}
                onClick={() => {
                  setHighHand('');
                  try { window.sessionStorage.removeItem(recordKey); } catch { /* ignore */ }
                }}
              >
                Clear High Hand
              </button>
            )}
          </div>
        </div>
      </div>
    </details>
  );
}

function ChipLedgerSection({ gameId, game, members = [], canManage }) {
  const [entries, setEntries] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [starting, setStarting] = useState(5000);
  const [rebuyCount, setRebuyCount] = useState(0);
  const [rebuyChips, setRebuyChips] = useState(0);
  const [finalChips, setFinalChips] = useState(5000);

  const summary = useMemo(() => computeChipSettlement(entries), [entries]);

  async function loadLedger() {
    if (!gameId) return;
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await supabase.rpc('hg_chip_ledger', { p_game: gameId, p_action: 'read' });
      if (error || !data?.ok) throw new Error('Unavailable');
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setLoaded(true);
    } catch {
      setNote('Chip Ledger Unavailable Right Now. Refresh To Try Again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveEntry(e) {
    e.preventDefault();
    if (!playerId || busy) return;
    const hit = members.find((m) => String(m.user_id) === String(playerId));
    setBusy(true);
    setNote('');
    try {
      const { data, error } = await supabase.rpc('hg_chip_ledger', {
        p_game: gameId,
        p_action: 'upsert',
        p_data: {
          user_id: playerId,
          player_name: hit?.profiles?.display_name || hit?.display_name || 'Player',
          starting_chips: Number(starting) || 0,
          rebuy_count: Number(rebuyCount) || 0,
          rebuy_chips: Number(rebuyChips) || 0,
          final_chips: Number(finalChips) || 0,
        },
      });
      if (error || !data?.ok) throw new Error('Save Failed');
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setNote('Chip Count Saved.');
    } catch {
      setNote('Could Not Save Chip Entry. Check Permissions And Values.');
    } finally {
      setBusy(false);
    }
  }

  const bankrollHref = `/hub/bankroll-manager?venueType=home_game&gameType=${encodeURIComponent(game?.game_type || 'nlhe')}&stakes=${encodeURIComponent(game?.stakes || '')}&date=${encodeURIComponent(game?.scheduled_date || '')}`;

  return (
    <details onToggle={(e) => { if (e.currentTarget.open && !loaded) void loadLedger(); }}>
      <summary>Non-Cash Chip And Rebuy Ledger</summary>
      <div className="grid gap-3 pt-2">
        <p>Friendly Chip-Count Reconciliation Only. No Payments, No Rake, And No Cash Processing.</p>
        {note && <p role="status">{note}</p>}
        {canManage && (
          <form onSubmit={saveEntry} className="grid gap-2 p-3 rounded-lg border border-[#456582] bg-[#091a31]">
            <label>Player
              <select className={inputCls} value={playerId} onChange={(e) => setPlayerId(e.target.value)} required>
                <option value="">Select Member</option>
                {members.filter((m) => m?.user_id && m.status === 'approved').map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name || m.display_name || 'Member'}</option>
                ))}
              </select>
            </label>
            <div className="grid gap-2 sm:grid-cols-4">
              <label>Starting Chips<input className={inputCls} type="number" min={0} max={10000000} value={starting} onChange={(e) => setStarting(e.target.value)} /></label>
              <label>Rebuys<input className={inputCls} type="number" min={0} max={50} value={rebuyCount} onChange={(e) => setRebuyCount(e.target.value)} /></label>
              <label>Rebuy Chips<input className={inputCls} type="number" min={0} max={10000000} value={rebuyChips} onChange={(e) => setRebuyChips(e.target.value)} /></label>
              <label>Final Chips<input className={inputCls} type="number" min={0} max={20000000} value={finalChips} onChange={(e) => setFinalChips(e.target.value)} /></label>
            </div>
            <button type="submit" disabled={busy || !playerId} className={primaryBtn}>Save Chip Count</button>
          </form>
        )}
        <div className="p-3 rounded-lg border border-[#456582] bg-[#091a31]">
          <p role="status">
            Total In: {summary.totalIn.toLocaleString()} Chips · Total Out: {summary.totalOut.toLocaleString()} Chips ·{' '}
            {summary.balanced ? 'Chip Count Balanced' : `Chip Discrepancy: ${summary.discrepancy > 0 ? '+' : ''}${summary.discrepancy.toLocaleString()} Chips`}
          </p>
          {summary.rows.map((r) => (
            <p key={r.user_id}>
              <strong>{r.player_name}</strong> · In {(r.starting_chips + r.rebuy_chips).toLocaleString()} ({r.rebuy_count} Rebuys) · Out {r.final_chips.toLocaleString()} · Net {r.net_chips >= 0 ? '+' : ''}{r.net_chips.toLocaleString()} Chips
            </p>
          ))}
          {summary.transfers.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#456582]">
              <strong>Minimum-Transfer Chip Reconciliation</strong>
              {summary.transfers.map((t, idx) => (
                <p key={idx}>{t.from} To {t.to} · {t.chips.toLocaleString()} Chips</p>
              ))}
            </div>
          )}
        </div>
        <a className={btn} href={bankrollHref}>Log Session In Bankroll Manager</a>
      </div>
    </details>
  );
}

function DemandRadarAndSeasons({ groupId, season, people = [] }) {
  const [radar, setRadar] = useState(null);
  const [interest, setInterest] = useState(null);
  const [history, setHistory] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  // The radar RPC still supplies attribution. Its demand list is not used: it
  // reads saved-search keys no saved search has, so it is always empty.
  async function loadRadar() {
    try {
      const { data, error } = await supabase.rpc('hg_local_demand_radar', { p_group: groupId });
      if (error || !data?.ok) throw new Error();
      setRadar(data);
    } catch { setRadar({ failed: true }); }
  }

  async function loadInterest() {
    try {
      const { data, error } = await supabase.from('commander_home_groups').select('city, state').eq('id', groupId).maybeSingle();
      if (error || !data) throw new Error();
      const state = stateSlugToCode(data.state);
      if (!state) { setInterest({ noArea: true }); return; }
      const near = group => sameRequest(group, { ...group, city: data.city });
      const groups = await fetchInterest({ state });
      setInterest({ state, groups: [...groups].sort((a, b) => near(b) - near(a)) });
    } catch { setInterest({ failed: true }); }
  }

  async function loadHistory() {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('hg_list_season_history', { p_group: groupId });
      if (!error && data?.ok) setHistory(data);
    } finally {
      setBusy(false);
    }
  }

  async function archiveCurrentSeason() {
    if (!season?.name || !season?.first_day || !season?.last_day || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const standings = people
        .filter((p) => p?.score != null)
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, 20)
        .map((p) => ({ name: p.person || 'Player', score: p.score }));
      const { data, error } = await supabase.rpc('hg_archive_season', {
        p_group: groupId,
        p_season_name: season.name,
        p_first_day: season.first_day,
        p_last_day: season.last_day,
        p_standings: standings,
      });
      if (error || !data?.ok) throw new Error();
      setStatus('Season Archived To League History.');
      await loadHistory();
    } catch {
      setStatus('Could Not Archive Season Right Now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <details onToggle={(e) => {
        if (!e.currentTarget.open) return;
        if (!radar || radar.failed) void loadRadar();
        if (!interest || interest.failed) void loadInterest();
      }}>
        <summary>Local Player Interest And Channel Attribution</summary>
        <div className="grid gap-2 pt-2">
          <p>What Players In Your State Asked To Play In The Last 30 Days. Shown Only When 3 Or More Players Want The Same Game. No Names Or Notes.</p>
          {!interest && <p role="status">Checking Local Interest...</p>}
          {interest?.failed && <p role="alert">Local Interest Could Not Be Loaded. Close And Open This Section To Try Again.</p>}
          {interest?.noArea && <p>Add A City And State To Your Group To See Local Interest.</p>}
          {interest?.groups?.map((group) => {
            const phrase = interestPhrase(group);
            return <p key={phrase}><strong>{phrase}</strong> <a href={hostInterestHref(group)}>Host This Game</a></p>;
          })}
          {interest?.groups && !interest.groups.length && <p>Not Enough Local Interest To Show Yet.</p>}
          <strong className="mt-2">90-Day Source Attribution</strong>
          {radar?.attribution?.length ? radar.attribution.map((a) => (
            <p key={a.source}>{a.source} · {a.views} Views · {a.joins} Joins · {a.rsvps} RSVPs · {a.checkins} Check-Ins</p>
          )) : radar?.failed ? <p role="alert">Source Attribution Could Not Be Loaded.</p>
            : radar ? <p>No Attributed Visits Recorded Yet.</p> : <p role="status">Checking Source Attribution...</p>}
        </div>
      </details>

      <details onToggle={(e) => { if (e.currentTarget.open && !history) void loadHistory(); }}>
        <summary>Season Archive And League Trophies</summary>
        <div className="grid gap-2 pt-2">
          {status && <p role="status">{status}</p>}
          {season && (
            <button type="button" disabled={busy} className={primaryBtn} onClick={archiveCurrentSeason}>
              Archive Active Season ({season.name})
            </button>
          )}
          {history?.seasons?.length ? history.seasons.map((s) => (
            <article key={s.id}>
              <strong>{s.season_name}</strong>
              <p>{s.first_day} To {s.last_day}{s.champion_name ? ` · Champion: ${s.champion_name}` : ''}</p>
            </article>
          )) : <p>No Archived Seasons Yet.</p>}
          {history?.trophies?.length > 0 && (
            <div>
              <strong>Awarded Badges</strong>
              {history.trophies.map((t) => <p key={t.id}>{t.title}</p>)}
            </div>
          )}
        </div>
      </details>
    </>
  );
}

export default function GameNightPowerPack({ groupId, gameId, userId, game, row, members = [], events, canManage, onDraftAnnouncement }) {
  const switches=useHomeFeatureSwitches();
  const readiness=canManage&&gameId===game?.id?hostReadiness(row,game,events,members,userId):null;
  const openSeats=readiness?.open;

  return (
    <div className="grid gap-2">
      {readiness?.lastMinute && switches.fill_my_game && (
        <div className="p-3 rounded-lg border border-[#8fd3ff] bg-[#0e2a4a]">
          <strong>Last-Minute Open Seat Cascade</strong>
          <p>{openSeats} Open {openSeats === 1 ? 'Seat' : 'Seats'} Within 4 Hours Of Start.</p>
          <button
            type="button"
            className={primaryBtn}
            onClick={() => onDraftAnnouncement?.('smart', 'Please Check Current Seat Availability And Request A Seat If You Can Attend.')}
          >
            Draft Last-Minute Fill Blast
          </button>
        </div>
      )}

      {canManage && game?.status === 'completed' && (
        <div className="p-3 rounded-lg border border-[#8fd3ff] bg-[#0e2a4a] grid gap-2">
          <strong>60-Second End-Of-Night Wrap-Up</strong>
          <p>Lock In Next Week While Tonight Is Fresh.</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryBtn}
              onClick={() => onDraftAnnouncement?.('return', 'Thanks For Playing. Review Our Upcoming Schedule And Request A Seat If You Can Attend.')}
            >
              Review A Return Invitation
            </button>
            <a className={btn} href={`/hub/bankroll-manager?venueType=home_game&gameType=${encodeURIComponent(game?.game_type || 'nlhe')}&date=${encodeURIComponent(game?.scheduled_date || '')}`}>
              Log Session In Bankroll Manager
            </a>
          </div>
        </div>
      )}

      {gameId && <ChipLedgerSection gameId={gameId} game={game} members={members} canManage={canManage} />}
      {canManage && userId && gameId && <SideGameTimers groupId={groupId} gameId={gameId} userId={userId} />}
      {canManage && <DemandRadarAndSeasons groupId={groupId} season={row?.season} people={row?.people} />}

      {canManage && (
        <details>
          <summary>Play Online Between Live Nights</summary>
          <div className="grid gap-2 pt-2">
            <p>Spin Up A Private Invite-Only Table In Club Arena For Your Home Game Roster Between Live Nights.</p>
            <a className={primaryBtn} href={`/hub/club-arena?source=home_game&groupId=${encodeURIComponent(groupId)}`}>
              Open Private Club Arena Table
            </a>
          </div>
        </details>
      )}
    </div>
  );
}
