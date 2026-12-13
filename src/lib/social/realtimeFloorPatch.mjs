/**
 * Incremental Realtime Delta Patcher for Live Club Floors
 *
 * Applies Supabase postgres_changes payloads (INSERT / UPDATE / DELETE) directly
 * to in-memory floor state in <1ms so routine seat/waitlist/high-hand ticks do
 * not trigger full HTTP refetches of /api/social/pages/games.
 *
 * Returns { floor, needsFullRefresh } so callers only fall back to a full fetch
 * when a delta references an unknown table or structural schema change.
 */
import {
  redactName,
  estimateWaitMinutes,
  normalizeGameKey,
  formatGameLabel,
  buildHighHandTicker,
  isTournamentTable,
} from './clubLiveSnapshot.mjs';

const ACTIVE_SESSION_STATUSES = new Set(['active', 'paused', 'meal_break']);
const ACTIVE_WAITLIST_STATUSES = new Set(['waiting', 'called']);

function recomputeSummary(prevFloor, games, waitlists, highHands) {
  const prevSummary = prevFloor?.summary || {};
  const groupMap = new Map();
  const ensure = (gameType, stakes, source) => {
    const key = normalizeGameKey(gameType, stakes);
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        game_type: String(gameType || 'NLH').toUpperCase(),
        stakes: String(stakes || ''),
        label: formatGameLabel(gameType, stakes),
        tables_running: 0,
        seated_count: 0,
        max_seats: 0,
        open_seats: 0,
        waitlist_count: 0,
        forming: false,
        source: source || 'commander',
      });
    }
    return groupMap.get(key);
  };

  let tablesRunning = 0;
  let totalSeated = 0;
  let openSeats = 0;
  for (const g of games || []) {
    const maxSeats = Number(g.max_seats || g.max_players || 9);
    const seated = Number(g.seated_count ?? g.current_players ?? (Array.isArray(g.seats) ? g.seats.length : 0));
    const open = Math.max(0, maxSeats - seated);
    if (g.status === 'running' || seated > 0) tablesRunning += 1;
    totalSeated += seated;
    openSeats += open;
    const grp = ensure(g.game_type, g.stakes, g.source);
    if (g.status === 'running' || seated > 0) grp.tables_running += 1;
    grp.seated_count += seated;
    grp.max_seats += maxSeats;
    grp.open_seats += open;
  }

  let totalWaiting = 0;
  for (const wl of waitlists || []) {
    const count = Number(wl.count ?? (Array.isArray(wl.players) ? wl.players.length : 0));
    totalWaiting += count;
    const grp = ensure(wl.game_type, wl.stakes, wl.source);
    grp.waitlist_count += count;
    if (grp.tables_running === 0 && count > 0) grp.forming = true;
  }

  const gamesSummary = Array.from(groupMap.values())
    .map((grp) => ({
      ...grp,
      estimated_wait_minutes: estimateWaitMinutes(grp.waitlist_count, grp.tables_running),
    }))
    .sort((a, b) => {
      if (b.tables_running !== a.tables_running) return b.tables_running - a.tables_running;
      if (b.waitlist_count !== a.waitlist_count) return b.waitlist_count - a.waitlist_count;
      return a.label.localeCompare(b.label);
    });

  const highHandTicker = buildHighHandTicker(highHands);

  return {
    ...prevSummary,
    tables_running: tablesRunning,
    total_seated: totalSeated,
    open_seats: openSeats,
    total_waiting: totalWaiting,
    games_summary: gamesSummary,
    waitlists,
    high_hands_count: (highHands || []).length,
    high_hand_ticker: highHandTicker,
    room_open: prevSummary.room_open === true || tablesRunning > 0 || totalWaiting > 0,
    updated_at: new Date().toISOString(),
  };
}

export function applyRealtimeFloorDelta(prevFloor, payload) {
  if (!prevFloor || typeof prevFloor !== 'object' || !payload || typeof payload !== 'object') {
    return { floor: prevFloor, needsFullRefresh: true };
  }

  const table = String(payload.table || '').trim();
  const eventType = String(payload.eventType || payload.type || '').toUpperCase();
  const nextRow = payload.new && typeof payload.new === 'object' ? payload.new : null;
  const oldRow = payload.old && typeof payload.old === 'object' ? payload.old : null;
  const showNames = prevFloor.show_player_names !== false;

  const games = Array.isArray(prevFloor.games) ? prevFloor.games.map((g) => ({ ...g })) : [];
  const waitlists = Array.isArray(prevFloor.waitlists)
    ? prevFloor.waitlists.map((w) => ({ ...w, players: Array.isArray(w.players) ? [...w.players] : [] }))
    : [];
  const highHands = Array.isArray(prevFloor.high_hands) ? [...prevFloor.high_hands] : [];

  if (table === 'commander_tables') {
    const row = nextRow || oldRow;
    if (!row) {
      return { floor: prevFloor, needsFullRefresh: false };
    }
    if (isTournamentTable(row)) {
      return { floor: prevFloor, needsFullRefresh: true };
    }
    const idx = games.findIndex((g) => String(g.id) === String(row.id) || (g.source === 'commander' && Number(g.raw_table_number) === Number(row.table_number)));
    if (eventType === 'DELETE' || (nextRow && nextRow.status !== 'in_use')) {
      if (idx >= 0) games.splice(idx, 1);
    } else if (nextRow) {
      const maxSeats = Number(nextRow.max_seats) || 9;
      if (idx >= 0) {
        const existing = games[idx];
        const seated = Number(existing.seated_count || 0);
        games[idx] = {
          ...existing,
          game_type: String(nextRow.game_type || existing.game_type || 'NLH').toUpperCase(),
          stakes: nextRow.stakes ?? existing.stakes,
          game_name: formatGameLabel(nextRow.game_type || existing.game_type, nextRow.stakes ?? existing.stakes),
          max_seats: maxSeats,
          max_players: maxSeats,
          open_seats: Math.max(0, maxSeats - seated),
          table_number: nextRow.table_name || `Table ${nextRow.table_number}`,
          raw_table_number: nextRow.table_number,
        };
      } else {
        games.push({
          id: nextRow.id,
          venue_id: nextRow.venue_id,
          game_name: formatGameLabel(nextRow.game_type || 'NLH', nextRow.stakes || ''),
          game_type: String(nextRow.game_type || 'NLH').toUpperCase(),
          stakes: nextRow.stakes || '',
          max_seats: maxSeats,
          max_players: maxSeats,
          current_players: 0,
          player_count: 0,
          seated_count: 0,
          open_seats: maxSeats,
          status: 'running',
          source: 'commander',
          table_number: nextRow.table_name || `Table ${nextRow.table_number}`,
          raw_table_number: nextRow.table_number,
          seats: [],
          waitlist_count: 0,
          waitlist_players: [],
          dealer_name: null,
        });
      }
    }
    const summary = recomputeSummary(prevFloor, games, waitlists, highHands);
    return { floor: { ...prevFloor, games, summary, room_open: summary.room_open }, needsFullRefresh: false };
  }

  if (table === 'commander_table_sessions') {
    const row = nextRow || oldRow;
    if (!row) return { floor: prevFloor, needsFullRefresh: true };
    const tableNum = row.table_number;
    const gameIdx = games.findIndex((g) => g.source === 'commander' && Number(g.raw_table_number) === Number(tableNum));
    if (gameIdx < 0) {
      return { floor: prevFloor, needsFullRefresh: true };
    }
    const target = { ...games[gameIdx], seats: Array.isArray(games[gameIdx].seats) ? [...games[gameIdx].seats] : [] };
    const isActive = eventType !== 'DELETE' && nextRow && ACTIVE_SESSION_STATUSES.has(nextRow.status);
    const seatIdx = target.seats.findIndex((s) => String(s.id) === String(row.id) || (row.seat_number != null && Number(s.seat_number) === Number(row.seat_number)));

    const existingSeat = seatIdx >= 0 ? target.seats[seatIdx] : null;
    let needsAvatarHydration = false;
    if (!isActive) {
      if (seatIdx >= 0) target.seats.splice(seatIdx, 1);
    } else {
      const seatObj = {
        id: nextRow.id,
        game_id: target.id,
        seat_number: nextRow.seat_number,
        player_name: nextRow.player_name ? (showNames ? redactName(nextRow.player_name) : 'Seated Player') : null,
        player_id: null,
        avatar_url: existingSeat?.avatar_url || null,
        status: nextRow.status === 'meal_break' ? 'meal_break' : 'reserved',
      };
      if (!existingSeat?.avatar_url && nextRow.member_id) needsAvatarHydration = true;
      if (seatIdx >= 0) target.seats[seatIdx] = seatObj;
      else target.seats.push(seatObj);
    }
    target.seated_count = target.seats.length;
    target.current_players = target.seats.length;
    target.player_count = target.seats.length;
    target.open_seats = Math.max(0, Number(target.max_seats || 9) - target.seats.length);
    games[gameIdx] = target;

    const summary = recomputeSummary(prevFloor, games, waitlists, highHands);
    return { floor: { ...prevFloor, games, summary, room_open: summary.room_open }, needsFullRefresh: needsAvatarHydration };
  }

  if (table === 'commander_waitlist') {
    const row = nextRow || oldRow;
    if (!row) return { floor: prevFloor, needsFullRefresh: true };
    const entryId = String(row.id || '');
    // Remove old copy from every bucket first
    for (const wl of waitlists) {
      wl.players = (wl.players || []).filter((p) => String(p.id) !== entryId);
      wl.count = wl.players.length;
    }
    const isActive = eventType !== 'DELETE' && nextRow && ACTIVE_WAITLIST_STATUSES.has(nextRow.status);
    if (isActive) {
      const key = normalizeGameKey(nextRow.game_type, nextRow.stakes);
      let bucket = waitlists.find((w) => w.key === key && w.source === 'commander');
      if (!bucket) {
        const runningForStake = games.filter((g) => normalizeGameKey(g.game_type, g.stakes) === key).length;
        bucket = {
          key,
          game_type: String(nextRow.game_type || 'NLH').toUpperCase(),
          stakes: String(nextRow.stakes || ''),
          label: formatGameLabel(nextRow.game_type, nextRow.stakes),
          count: 0,
          tables_running: runningForStake,
          estimated_wait_minutes: 0,
          forming: runningForStake === 0,
          source: 'commander',
          players: [],
        };
        waitlists.push(bucket);
      }
      bucket.players.push({
        id: nextRow.id,
        position: nextRow.position || bucket.players.length + 1,
        player_name: redactName(nextRow.player_name),
        status: nextRow.status || 'waiting',
        created_at: nextRow.created_at || null,
      });
      bucket.count = bucket.players.length;
      bucket.estimated_wait_minutes = estimateWaitMinutes(bucket.count, bucket.tables_running);
    }
    const prunedWaitlists = waitlists.filter((w) => (w.players || []).length > 0);
    const summary = recomputeSummary(prevFloor, games, prunedWaitlists, highHands);
    return {
      floor: { ...prevFloor, games, waitlists: prunedWaitlists, summary, room_open: summary.room_open },
      needsFullRefresh: false,
    };
  }

  if (table === 'commander_high_hands') {
    const row = nextRow || oldRow;
    if (!row) return { floor: prevFloor, needsFullRefresh: false };
    const idx = highHands.findIndex((h) => String(h.id) === String(row.id));
    if (eventType === 'DELETE') {
      if (idx >= 0) highHands.splice(idx, 1);
    } else if (nextRow) {
      const mapped = {
        id: nextRow.id,
        player_name: redactName(nextRow.player_name),
        hand_description: nextRow.notes || nextRow.hand_rank || 'Qualifying High Hand',
        cards: nextRow.cards || null,
        table_number: nextRow.table_number ?? null,
        prize_amount: nextRow.prize_amount ?? null,
        status: nextRow.status || 'active',
        created_at: nextRow.created_at || null,
      };
      if (idx >= 0) highHands[idx] = mapped;
      else highHands.unshift(mapped);
    }
    const summary = recomputeSummary(prevFloor, games, waitlists, highHands);
    return {
      floor: {
        ...prevFloor,
        high_hands: highHands,
        high_hand_ticker: summary.high_hand_ticker,
        summary,
      },
      needsFullRefresh: false,
    };
  }

  return { floor: prevFloor, needsFullRefresh: true };
}
