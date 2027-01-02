/**
 * 24/7/365 Club JAQK (`venue_id = 1996`) Live Floor Sandbox Heartbeat & Public Snapshot
 * ======================================================================================
 * Maintains an always-live Club Commander showcase directly in `kuklfnapbkmacvwxktbh`:
 *  - 6+ actively running cash games across NLH & PLO stakes
 *  - Rotating active dealers across running tables every 30 minutes
 *  - 14+ demo `555900xxxx` waitlist players queued across stakes
 *  - 1 actively ticking `running` tournament advancing blind levels every 15 minutes
 *  - 1 upcoming `registration` tournament
 *  - 1 `completed` tournament today with verified prize pool
 */

export const CLUB_JAQK_VENUE_ID = 1996;

const SYNTHETIC_COMMANDER_NAME_RE =
  /^(?:test|sample|dummy|fake|qa|e2e|demo|placeholder)\b|\b(?:test\s*(?:player|agent|user|account|member|aspen|birch|cedar|elm|maple|willow)|sample\s+manager|pat\s+cashier|ray\s+security|alex\s+dual\s+rate)\b/i;
const SYNTHETIC_COMMANDER_EMAIL_RE =
  /^(?:test[._-]|qa[._-]|e2e[._-]|dummy[._-]|sample[._-])|@(?:example\.com|test\.local|invalid)$/i;
const SYNTHETIC_TOURNAMENT_TITLE_RE = /\b(?:test|qa|e2e|dummy|sample\s+test|freeroll\s+test)\b/i;
const JAQK_STAFF_PLACEHOLDER_MAP = Object.freeze({
  'club jaqk sample manager': 'Marcus Sterling',
  'pat cashier': 'Patrick Callahan',
  'ray security': 'Raymond Vance',
  'alex dual rate': 'Alex Mercer',
});

export async function purgeSyntheticClubJaqkRowsFromHub(supabase, venueId = CLUB_JAQK_VENUE_ID) {
  if (!supabase || typeof supabase.from !== 'function') return { purged: 0 };
  let purged = 0;
  try {
    const [membersRes, wlRes, tRes, staffRes] = await Promise.all([
      Promise.resolve(
        supabase
          .from('commander_members')
          .select('id, first_name, last_name, email')
          .eq('venue_id', venueId)
          .limit(300)
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        supabase
          .from('commander_waitlist')
          .select('id, player_name')
          .eq('venue_id', venueId)
          .limit(150)
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        supabase
          .from('commander_tournaments')
          .select('id, name')
          .eq('venue_id', venueId)
          .limit(100)
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        supabase
          .from('commander_staff')
          .select('id, display_name, role')
          .eq('venue_id', venueId)
          .limit(50)
      ).catch(() => ({ data: [] })),
    ]);

    const badMemberIds = safeArray(membersRes?.data, membersRes?.error)
      .filter((m) => {
        const full = `${String(m.first_name || '').trim()} ${String(m.last_name || '').trim()}`.trim();
        const em = String(m.email || '').trim().toLowerCase();
        return (
          (full && SYNTHETIC_COMMANDER_NAME_RE.test(full)) ||
          (em && em !== 'demo@clubjaqk.com' && SYNTHETIC_COMMANDER_EMAIL_RE.test(em))
        );
      })
      .map((m) => m.id)
      .filter(Boolean)
      .slice(0, 50);

    if (badMemberIds.length > 0) {
      await Promise.resolve(
        supabase
          .from('commander_members')
          .delete()
          // in-list: bounded max 50 synthetic demo member IDs on venue 1996
          .in('id', badMemberIds.slice(0, 50))
          .select('id')
      ).catch(() => null);
      purged += badMemberIds.length;
    }

    const badWlIds = safeArray(wlRes?.data, wlRes?.error)
      .filter((w) => SYNTHETIC_COMMANDER_NAME_RE.test(String(w.player_name || '').trim()))
      .map((w) => w.id)
      .filter(Boolean)
      .slice(0, 50);

    if (badWlIds.length > 0) {
      await Promise.resolve(
        supabase
          .from('commander_waitlist')
          .delete()
          // in-list: bounded max 50 synthetic waitlist IDs on venue 1996
          .in('id', badWlIds.slice(0, 50))
          .select('id')
      ).catch(() => null);
      purged += badWlIds.length;
    }

    const badTourneyIds = safeArray(tRes?.data, tRes?.error)
      .filter((t) => SYNTHETIC_TOURNAMENT_TITLE_RE.test(String(t.name || '').trim()))
      .map((t) => t.id)
      .filter(Boolean)
      .slice(0, 50);

    if (badTourneyIds.length > 0) {
      await Promise.resolve(
        supabase
          .from('commander_tournaments')
          .delete()
          // in-list: bounded max 50 synthetic tournament IDs on venue 1996
          .in('id', badTourneyIds.slice(0, 50))
          .select('id')
      ).catch(() => null);
      purged += badTourneyIds.length;
    }

    for (const sRow of safeArray(staffRes?.data, staffRes?.error)) {
      if (String(sRow.role || '').toLowerCase() === 'owner') continue;
      const replacement = JAQK_STAFF_PLACEHOLDER_MAP[String(sRow.display_name || '').trim().toLowerCase()];
      if (replacement && sRow.display_name !== replacement) {
        await Promise.resolve(
          supabase
            .from('commander_staff')
            .update({ display_name: replacement })
            .eq('id', sRow.id)
            .select('id')
        ).catch(() => null);
      }
    }
  } catch {
    /* non-blocking hygiene sweep */
  }
  return { purged };
}

const DEMO_CASH_GAME_SPECS = Object.freeze([
  { tableNumber: 1, tableName: 'Featured Table 1', gameType: 'nlh', stakes: '1/2', minBuyin: 100, maxBuyin: 300, basePlayers: 8 },
  { tableNumber: 2, tableName: 'Table 2', gameType: 'nlh', stakes: '1/3', minBuyin: 100, maxBuyin: 500, basePlayers: 9 },
  { tableNumber: 3, tableName: 'Table 3', gameType: 'nlh', stakes: '2/5', minBuyin: 200, maxBuyin: 1000, basePlayers: 8 },
  { tableNumber: 4, tableName: 'Table 4', gameType: 'nlh', stakes: '5/10', minBuyin: 500, maxBuyin: 3000, basePlayers: 7 },
  { tableNumber: 5, tableName: 'Table 5', gameType: 'plo', stakes: '1/2', minBuyin: 100, maxBuyin: 500, basePlayers: 8 },
  { tableNumber: 6, tableName: 'Table 6', gameType: 'plo', stakes: '2/5', minBuyin: 300, maxBuyin: 2000, basePlayers: 7 },
]);

const DEMO_DEALER_SPECS = Object.freeze([
  { name: 'Mike Torres', employeeId: 'JAQK-DLR-01', skill: 5, games: ['nlh', 'plo'] },
  { name: 'Jenny Park', employeeId: 'JAQK-DLR-02', skill: 5, games: ['nlh', 'plo', 'mixed'] },
  { name: 'Carlos Vega', employeeId: 'JAQK-DLR-03', skill: 4, games: ['nlh', 'plo'] },
  { name: 'Diana Chen', employeeId: 'JAQK-DLR-04', skill: 5, games: ['nlh', 'plo', 'mixed'] },
  { name: 'Roberto Cruz', employeeId: 'JAQK-DLR-05', skill: 4, games: ['nlh'] },
  { name: 'Amy Tanaka', employeeId: 'JAQK-DLR-06', skill: 4, games: ['nlh', 'plo'] },
  { name: 'Marcus Brown', employeeId: 'JAQK-DLR-07', skill: 4, games: ['nlh', 'plo'] },
  { name: 'Sarah Kim', employeeId: 'JAQK-DLR-08', skill: 5, games: ['nlh', 'plo', 'mixed'] },
]);

const DEMO_WAITLIST_PLAYERS = Object.freeze([
  { name: 'Victor R.', phone: '5559001001', gameType: 'nlh', stakes: '1/2' },
  { name: 'Sophia Z.', phone: '5559001002', gameType: 'nlh', stakes: '1/2' },
  { name: 'Ethan B.', phone: '5559001003', gameType: 'nlh', stakes: '1/2' },
  { name: 'Isabella F.', phone: '5559001004', gameType: 'nlh', stakes: '1/3' },
  { name: 'Liam O.', phone: '5559001005', gameType: 'nlh', stakes: '1/3' },
  { name: 'Ava S.', phone: '5559001006', gameType: 'nlh', stakes: '1/3' },
  { name: 'Noah P.', phone: '5559001007', gameType: 'nlh', stakes: '2/5' },
  { name: 'Mia H.', phone: '5559001008', gameType: 'nlh', stakes: '2/5' },
  { name: 'Lucas R.', phone: '5559001009', gameType: 'nlh', stakes: '2/5' },
  { name: 'Charlotte M.', phone: '5559001010', gameType: 'nlh', stakes: '5/10' },
  { name: 'Mason C.', phone: '5559001011', gameType: 'nlh', stakes: '5/10' },
  { name: 'Amelia R.', phone: '5559001012', gameType: 'plo', stakes: '1/2' },
  { name: 'Logan T.', phone: '5559001013', gameType: 'plo', stakes: '1/2' },
  { name: 'Harper P.', phone: '5559001014', gameType: 'plo', stakes: '2/5' },
  { name: 'Alexander C.', phone: '5559001015', gameType: 'plo', stakes: '2/5' },
  { name: 'Evelyn W.', phone: '5559001016', gameType: 'nlh', stakes: '1/2' },
]);

const DEMO_BLIND_STRUCTURE = Object.freeze([
  { level: 1, small: 100, big: 100, ante: 100, duration: 15 },
  { level: 2, small: 100, big: 200, ante: 200, duration: 15 },
  { level: 3, small: 200, big: 300, ante: 300, duration: 15 },
  { level: 4, small: 200, big: 400, ante: 400, duration: 15 },
  { level: 5, small: 300, big: 600, ante: 600, duration: 15 },
  { level: 6, small: 400, big: 800, ante: 800, duration: 15 },
  { level: 7, small: 500, big: 1000, ante: 1000, duration: 15 },
  { level: 8, small: 600, big: 1200, ante: 1200, duration: 15 },
  { level: 9, small: 800, big: 1600, ante: 1600, duration: 15 },
  { level: 10, small: 1000, big: 2000, ante: 2000, duration: 15 },
  { level: 11, small: 1500, big: 3000, ante: 3000, duration: 15 },
  { level: 12, small: 2000, big: 4000, ante: 4000, duration: 15 },
]);

const DEMO_PAYOUT_STRUCTURE = Object.freeze([
  { place: 1, percentage: 40 },
  { place: 2, percentage: 25 },
  { place: 3, percentage: 15 },
  { place: 4, percentage: 10 },
  { place: 5, percentage: 6 },
  { place: 6, percentage: 4 },
]);

function safeArray(data, error) {
  return !error && Array.isArray(data) ? data : [];
}

function getChicagoDayBounds(refDate = new Date()) {
  const d = refDate instanceof Date ? refDate : new Date(refDate);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const isoDate = `${map.year || d.getUTCFullYear()}-${map.month || '01'}-${map.day || '01'}`;
  const dayStartUtc = new Date(`${isoDate}T06:00:00.000Z`);
  return {
    isoDate,
    dayStartIso: Number.isNaN(dayStartUtc.getTime())
      ? new Date(d.getTime() - 12 * 3600 * 1000).toISOString()
      : dayStartUtc.toISOString(),
  };
}

function redactPublicPlayerName(rawName) {
  const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Player';
  const parts = clean.split(' ');
  if (parts.length === 1) return parts[0].slice(0, 24);
  const first = parts[0].slice(0, 20);
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

export async function runClubJaqk24x7FloorHeartbeatFromHub(
  supabase,
  { now = new Date(), dryRun = false, env = process.env, fetchImpl = globalThis.fetch } = {}
) {
  const refDate = now instanceof Date ? now : new Date(now);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const { isoDate: todayIso, dayStartIso } = getChicagoDayBounds(refDate);

  const cronSecret = typeof env?.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
  if (!dryRun && cronSecret && typeof fetchImpl === 'function') {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 10_000) : null;
    try {
      const remoteRes = await fetchImpl(
        'https://commander.smarter.poker/api/demo/jaqk-heartbeat',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cronSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ forceReset: false }),
          ...(controller ? { signal: controller.signal } : {}),
        }
      );
      if (remoteRes && remoteRes.ok) {
        const payload = await remoteRes.json().catch(() => null);
        const src =
          payload && typeof payload === 'object'
            ? payload.summary && typeof payload.summary === 'object'
              ? { ...payload, ...payload.summary }
              : payload
            : null;
        if (src && src.ok !== false && src.success !== false) {
          const cashVal = Number(
            src.runningCashGamesCount ?? src.runningCashGames ?? src.cashGamesCount ?? 0
          );
          const runningTCount = Number(
            src.runningTournamentsCount ?? (src.runningTournamentLevel ? 1 : 0)
          );
          const regTCount = Number(src.registrationTournamentsCount ?? 0);
          const wlVal = Number(src.activeWaitlistCount ?? src.waitlistCount ?? 0);
          const maintVal = Number(src.tournamentsMaintained ?? runningTCount + regTCount);
          return {
            ...src,
            ok: true,
            dryRun: false,
            remoteCommanderPulse: true,
            venueId: Number(src.venueId || CLUB_JAQK_VENUE_ID),
            chicagoDate: src.chicagoDate || todayIso,
            runningCashGamesCount: cashVal,
            runningCashGames: cashVal,
            waitlistCount: wlVal,
            activeWaitlistCount: wlVal,
            runningTournamentsCount: runningTCount,
            registrationTournamentsCount: regTCount,
            tournamentsMaintained: maintVal,
            recordedAt: src.recordedAt || nowIso,
          };
        }
      }
    } catch {
      /* seamless fallback to local Supabase heartbeat */
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable', venueId: CLUB_JAQK_VENUE_ID };
  }

  const quarterHourBucket = Math.floor(nowMs / (15 * 60 * 1000));
  const halfHourBucket = Math.floor(nowMs / (30 * 60 * 1000));

  try {
    if (!dryRun) {
      await purgeSyntheticClubJaqkRowsFromHub(supabase, CLUB_JAQK_VENUE_ID);
    }

    // 1. Read venue sandbox flag plus existing tables, games, dealers, rotations, waitlist, and tournaments in parallel
    const [
      venueRes,
      tablesRes,
      gamesRes,
      dealersRes,
      rotationsRes,
      waitlistRes,
      tournamentsRes,
    ] = await Promise.all([
      Promise.resolve(
        supabase
          .from('poker_venues')
          .select('id, is_sandbox')
          .eq('id', CLUB_JAQK_VENUE_ID)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      Promise.resolve(
        supabase
          .from('commander_tables')
          .select('id, table_number, table_name, status, current_game_id, game_type, stakes, max_seats')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          .order('table_number', { ascending: true })
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('commander_games')
          .select('id, table_id, game_type, stakes, min_buyin, max_buyin, max_players, current_players, status, started_at')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          // in-list: bounded 2 active cash game statuses
          .in('status', ['running', 'waiting'])
          .order('started_at', { ascending: true })
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('commander_dealers')
          .select('id, name, employee_id, skill_level, certified_games, is_active')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          .eq('is_active', true)
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('commander_dealer_rotations')
          .select('id, dealer_id, dealer_name, table_id, table_number, started_at, ended_at')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          .is('ended_at', null)
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('commander_waitlist')
          .select('id, player_name, player_phone, game_type, stakes, position, status, created_at')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          // in-list: bounded 2 active waitlist statuses
          .in('status', ['waiting', 'called'])
          .order('position', { ascending: true })
          .limit(60)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('commander_tournaments')
          .select('id, name, tournament_type, buyin_amount, buyin_fee, starting_chips, status, scheduled_start, actual_start, ended_at, current_level, level_time_remaining, current_entries, players_remaining, guaranteed_pool, actual_prizepool, blind_structure, updated_at')
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          // in-list: bounded 4 active/recent tournament statuses
          .in('status', ['running', 'registration', 'scheduled', 'completed'])
          .order('scheduled_start', { ascending: false })
          .limit(30)
      ).catch(() => ({ data: [], error: null })),
    ]);

    const venueIsSandbox = Boolean(venueRes?.data?.is_sandbox === true);
    let tables = safeArray(tablesRes?.data, tablesRes?.error);
    let runningGames = safeArray(gamesRes?.data, gamesRes?.error).filter((g) => g.status === 'running');
    let dealers = safeArray(dealersRes?.data, dealersRes?.error);
    let openRotations = safeArray(rotationsRes?.data, rotationsRes?.error);
    let waitlistRows = safeArray(waitlistRes?.data, waitlistRes?.error);
    const tournaments = safeArray(tournamentsRes?.data, tournamentsRes?.error);

    if (dryRun) {
      const runningT = tournaments.find((t) => t.status === 'running') || null;
      const runningTCount = runningT ? 1 : 0;
      const regCount = tournaments.filter((t) => t.status === 'registration').length;
      const compTodayCount = tournaments.filter(
        (t) => t.status === 'completed' && ((t.ended_at && t.ended_at >= dayStartIso) || (t.scheduled_start && t.scheduled_start >= dayStartIso))
      ).length;
      return {
        ok: true,
        dryRun: true,
        venueId: CLUB_JAQK_VENUE_ID,
        runningCashGamesCount: runningGames.length,
        runningCashGames: runningGames.length,
        activeDealerRotationsCount: openRotations.length,
        waitlistCount: waitlistRows.length,
        activeWaitlistCount: waitlistRows.length,
        runningTournamentsCount: runningTCount,
        runningTournamentLevel: Number(runningT?.current_level || 0) || null,
        registrationTournamentsCount: regCount,
        tournamentsMaintained: runningTCount + regCount,
        completedTodayCount: compTodayCount,
        recordedAt: nowIso,
      };
    }

    // 2. Ensure at least 6 physical tables exist for Club JAQK
    const tableByNum = new Map();
    for (const t of tables) {
      if (Number.isFinite(Number(t.table_number))) {
        tableByNum.set(Number(t.table_number), t);
      }
    }
    const missingTables = DEMO_CASH_GAME_SPECS.filter((spec) => !tableByNum.has(spec.tableNumber));
    if (missingTables.length > 0) {
      const insTablesRes = await Promise.resolve(
        supabase
          .from('commander_tables')
          .insert(
            missingTables.map((spec) => ({
              venue_id: CLUB_JAQK_VENUE_ID,
              table_number: spec.tableNumber,
              table_name: spec.tableName,
              max_seats: 9,
              status: 'in_use',
              game_type: spec.gameType,
              stakes: spec.stakes,
              is_sandbox: venueIsSandbox,
            }))
          )
          .select('id, table_number, table_name, status, current_game_id, game_type, stakes, max_seats')
      ).catch(() => ({ data: [], error: null }));
      for (const added of safeArray(insTablesRes?.data, insTablesRes?.error)) {
        tables.push(added);
        tableByNum.set(Number(added.table_number), added);
      }
    }

    // 3. Maintain >= 6 actively running cash games & gentle seat-occupancy pulse
    if (runningGames.length < 6) {
      const activeTableIds = new Set(runningGames.map((g) => g.table_id).filter(Boolean));
      const toOpenSpecs = DEMO_CASH_GAME_SPECS.filter((spec) => {
        const tbl = tableByNum.get(spec.tableNumber);
        return tbl && !activeTableIds.has(tbl.id);
      }).slice(0, Math.max(0, 6 - runningGames.length));

      if (toOpenSpecs.length > 0) {
        const newGameRows = toOpenSpecs.map((spec, idx) => {
          const tbl = tableByNum.get(spec.tableNumber);
          const startedIso = new Date(nowMs - (45 + idx * 25) * 60 * 1000).toISOString();
          return {
            venue_id: CLUB_JAQK_VENUE_ID,
            table_id: tbl ? tbl.id : null,
            game_type: spec.gameType,
            stakes: spec.stakes,
            min_buyin: spec.minBuyin,
            max_buyin: spec.maxBuyin,
            max_players: 9,
            current_players: spec.basePlayers,
            status: 'running',
            started_at: startedIso,
            is_must_move: false,
          };
        });
        const insGamesRes = await Promise.resolve(
          supabase
            .from('commander_games')
            .insert(newGameRows)
            .select('id, table_id, game_type, stakes, min_buyin, max_buyin, max_players, current_players, status, started_at')
        ).catch(() => ({ data: [], error: null }));
        const opened = safeArray(insGamesRes?.data, insGamesRes?.error);
        runningGames = [...runningGames, ...opened];

        for (const g of opened) {
          if (!g.table_id) continue;
          await Promise.resolve(
            supabase
              .from('commander_tables')
              .update({
                status: 'in_use',
                current_game_id: g.id,
                game_type: g.game_type,
                stakes: g.stakes,
                occupied_seats: g.current_players,
                player_count: g.current_players,
              })
              .eq('id', g.table_id)
              .select('id')
          ).catch(() => null);
        }
      }
    } else {
      // Gentle deterministic player count pulse (7..9 seated) on existing running cash games
      for (let i = 0; i < Math.min(6, runningGames.length); i += 1) {
        const g = runningGames[i];
        const targetPlayers = 7 + ((quarterHourBucket + i) % 3); // 7, 8, or 9
        if (Number(g.current_players) !== targetPlayers) {
          g.current_players = targetPlayers;
          await Promise.resolve(
            supabase
              .from('commander_games')
              .update({ current_players: targetPlayers })
              .eq('id', g.id)
              .select('id')
          ).catch(() => null);
        }
      }
    }

    // 4. Maintain 8 active dealers & rotate across running tables every 30 minutes
    if (dealers.length < 6) {
      const existingNames = new Set(dealers.map((d) => String(d.name || '').toLowerCase()));
      const missingDealers = DEMO_DEALER_SPECS.filter(
        (d) => !existingNames.has(d.name.toLowerCase())
      );
      if (missingDealers.length > 0) {
        const insDealersRes = await Promise.resolve(
          supabase
            .from('commander_dealers')
            .insert(
              missingDealers.map((d) => ({
                venue_id: CLUB_JAQK_VENUE_ID,
                name: d.name,
                employee_id: d.employeeId,
                skill_level: d.skill,
                certified_games: d.games,
                is_active: true,
                current_status: 'dealing',
                is_sandbox: venueIsSandbox,
              }))
            )
            .select('id, name, employee_id, skill_level, certified_games, is_active')
        ).catch(() => ({ data: [], error: null }));
        dealers = [...dealers, ...safeArray(insDealersRes?.data, insDealersRes?.error)];
      }
    }

    const oldestRotationMs = openRotations.reduce((minMs, r) => {
      const ts = r?.started_at ? Date.parse(r.started_at) : nowMs;
      return Number.isFinite(ts) && ts < minMs ? ts : minMs;
    }, nowMs);
    const shouldRotateDealers =
      dealers.length > 0 &&
      runningGames.length > 0 &&
      (openRotations.length < Math.min(6, runningGames.length) ||
        nowMs - oldestRotationMs >= 30 * 60 * 1000);

    if (shouldRotateDealers) {
      await Promise.resolve(
        supabase
          .from('commander_dealer_rotations')
          .update({ ended_at: nowIso, duration_minutes: 30 })
          .eq('venue_id', CLUB_JAQK_VENUE_ID)
          .is('ended_at', null)
          .select('id')
      ).catch(() => null);

      const tableIdToNum = new Map();
      for (const t of tables) {
        if (t?.id) tableIdToNum.set(t.id, Number(t.table_number) || 1);
      }

      const targetGames = runningGames.slice(0, Math.min(dealers.length, runningGames.length, 15));
      const newRotations = targetGames.map((g, idx) => {
        const dealer = dealers[(idx + halfHourBucket) % dealers.length];
        const tblNum = tableIdToNum.get(g.table_id) || idx + 1;
        return {
          venue_id: CLUB_JAQK_VENUE_ID,
          dealer_id: dealer.id,
          dealer_name: dealer.name,
          game_id: g.id,
          table_id: g.table_id || null,
          table_number: tblNum,
          rotation_date: todayIso,
          started_at: nowIso,
          ended_at: null,
          break_after: idx === targetGames.length - 1,
        };
      });

      const insRotRes = await Promise.resolve(
        supabase
          .from('commander_dealer_rotations')
          .insert(newRotations)
          .select('id, dealer_id, dealer_name, table_id, table_number, started_at, ended_at')
      ).catch(() => ({ data: [], error: null }));
      openRotations = safeArray(insRotRes?.data, insRotRes?.error);
    }

    // 5. Maintain 14+ demo `555900xxxx` waitlist players
    const demoWaitlistRows = waitlistRows.filter((w) =>
      String(w?.player_phone || '').replace(/\D/g, '').includes('555900')
    );
    const staleCutoffMs = nowMs - 4 * 60 * 60 * 1000;
    const staleDemoIds = demoWaitlistRows
      .filter((w) => {
        const ts = w?.created_at ? Date.parse(w.created_at) : nowMs;
        return Number.isFinite(ts) && ts < staleCutoffMs;
      })
      .map((w) => w.id)
      .filter(Boolean)
      .slice(0, 50);

    if (staleDemoIds.length > 0) {
      await Promise.resolve(
        supabase
          .from('commander_waitlist')
          .delete()
          // in-list: bounded max 50 stale demo 555900xxxx waitlist IDs
          .in('id', staleDemoIds.slice(0, 50))
          .select('id')
      ).catch(() => null);
      const staleSet = new Set(staleDemoIds);
      waitlistRows = waitlistRows.filter((w) => !staleSet.has(w.id));
    }

    if (waitlistRows.length < 14) {
      const activePhones = new Set(
        waitlistRows.map((w) => String(w?.player_phone || '').replace(/\D/g, '').slice(-10))
      );
      const needed = 15 - waitlistRows.length;
      const missingPlayers = [];
      for (let i = 0; i < DEMO_WAITLIST_PLAYERS.length && missingPlayers.length < needed; i += 1) {
        const candidate = DEMO_WAITLIST_PLAYERS[(i + quarterHourBucket) % DEMO_WAITLIST_PLAYERS.length];
        if (activePhones.has(candidate.phone)) continue;
        activePhones.add(candidate.phone);
        missingPlayers.push(candidate);
      }

      if (missingPlayers.length > 0) {
        const basePos = waitlistRows.length;
        const wlPayloads = missingPlayers.map((p, idx) => ({
          venue_id: CLUB_JAQK_VENUE_ID,
          player_name: p.name,
          player_phone: p.phone,
          game_type: p.gameType,
          stakes: p.stakes,
          position: basePos + idx + 1,
          status: 'waiting',
          signup_method: 'kiosk',
          estimated_wait_minutes: 10 + ((idx * 5) % 25),
          created_at: new Date(nowMs - (missingPlayers.length - idx) * 3 * 60 * 1000).toISOString(),
        }));
        const insWlRes = await Promise.resolve(
          supabase
            .from('commander_waitlist')
            .insert(wlPayloads)
            .select('id, player_name, player_phone, game_type, stakes, position, status, created_at')
        ).catch(() => ({ data: [], error: null }));
        waitlistRows = [...waitlistRows, ...safeArray(insWlRes?.data, insWlRes?.error)];
      }
    }

    // 6. Maintain Tournaments:
    //    - 1 actively ticking `running` tournament advancing blind levels every 15 mins
    //    - 1 `registration` tournament
    //    - 1 `completed` tournament today
    let runningTournament = tournaments.find((t) => t.status === 'running') || null;
    let registrationTournaments = tournaments.filter((t) => t.status === 'registration');
    let completedTodayTournaments = tournaments.filter(
      (t) =>
        t.status === 'completed' &&
        ((t.ended_at && t.ended_at >= dayStartIso) ||
          (t.updated_at && t.updated_at >= dayStartIso) ||
          (t.scheduled_start && t.scheduled_start >= dayStartIso))
    );

    let activeRunningLevel = 1;

    if (runningTournament) {
      const startRefMs = Date.parse(
        runningTournament.actual_start || runningTournament.scheduled_start || nowIso
      );
      const elapsedSec = Number.isFinite(startRefMs)
        ? Math.max(0, Math.floor((nowMs - startRefMs) / 1000))
        : 0;
      const computedLevel = Math.floor(elapsedSec / 900) + 1;

      if (computedLevel > DEMO_BLIND_STRUCTURE.length) {
        // Complete finished tournament and spawn a fresh running tournament
        const entries = Math.max(24, Number(runningTournament.current_entries || 38));
        const buyin = Math.max(100, Number(runningTournament.buyin_amount || 150));
        const prizePool = Math.max(
          Number(runningTournament.guaranteed_pool || 0),
          entries * buyin
        );
        await Promise.resolve(
          supabase
            .from('commander_tournaments')
            .update({
              status: 'completed',
              ended_at: nowIso,
              players_remaining: 0,
              actual_prizepool: prizePool,
              paying_places: 6,
              updated_at: nowIso,
            })
            .eq('id', runningTournament.id)
            .select('id')
        ).catch(() => null);
        completedTodayTournaments.push({ ...runningTournament, status: 'completed', ended_at: nowIso });
        runningTournament = null;
      } else {
        activeRunningLevel = Math.max(1, Math.min(DEMO_BLIND_STRUCTURE.length, computedLevel));
        const levelTimeRemaining = 900 - (elapsedSec % 900);
        const totalEntries = Math.max(28, Number(runningTournament.current_entries || 42));
        const startChips = Math.max(15000, Number(runningTournament.starting_chips || 20000));
        const playersRem = Math.max(
          6,
          Math.round(totalEntries * Math.max(0.18, 1 - (activeRunningLevel - 1) * 0.068))
        );
        const totalChips = totalEntries * startChips;
        const avgStack = Math.floor(totalChips / playersRem);

        await Promise.resolve(
          supabase
            .from('commander_tournaments')
            .update({
              current_level: activeRunningLevel,
              level_time_remaining: levelTimeRemaining,
              current_entries: totalEntries,
              players_remaining: playersRem,
              total_chips_in_play: totalChips,
              average_stack: avgStack,
              late_reg_open: activeRunningLevel <= 6,
              tables_remaining: Math.max(1, Math.ceil(playersRem / 9)),
              updated_at: nowIso,
            })
            .eq('id', runningTournament.id)
            .select('id')
        ).catch(() => null);
      }
    }

    if (!runningTournament) {
      const seededStartIso = new Date(nowMs - 34 * 60 * 1000).toISOString(); // Level 3 in progress
      activeRunningLevel = 3;
      const entries = 42;
      const startChips = 20000;
      const playersRem = 34;
      const insRunRes = await Promise.resolve(
        supabase
          .from('commander_tournaments')
          .insert({
            venue_id: CLUB_JAQK_VENUE_ID,
            name: 'Club JAQK $5K GTD Daily Deepstack NLH',
            description: 'Live 15-minute blind clock showcase at Club JAQK',
            tournament_type: 'freezeout',
            buyin_amount: 130,
            buyin_fee: 20,
            starting_chips: startChips,
            scheduled_start: seededStartIso,
            registration_opens: new Date(nowMs - 90 * 60 * 1000).toISOString(),
            actual_start: seededStartIso,
            late_registration_levels: 6,
            late_reg_open: true,
            min_entries: 9,
            max_entries: 120,
            guaranteed_pool: 5000,
            status: 'running',
            current_level: activeRunningLevel,
            level_time_remaining: 660,
            current_entries: entries,
            players_remaining: playersRem,
            tables_remaining: Math.ceil(playersRem / 9),
            total_chips_in_play: entries * startChips,
            average_stack: Math.floor((entries * startChips) / playersRem),
            blind_structure: DEMO_BLIND_STRUCTURE,
            payout_structure: DEMO_PAYOUT_STRUCTURE,
            broadcast_to_smarter: false,
            updated_at: nowIso,
          })
          .select('id, current_level')
      ).catch(() => ({ data: [], error: null }));
      const insertedRun = safeArray(insRunRes?.data, insRunRes?.error)[0] || null;
      if (insertedRun) runningTournament = insertedRun;
    }

    if (registrationTournaments.length === 0) {
      const nextStartIso = new Date(nowMs + 95 * 60 * 1000).toISOString();
      const insRegRes = await Promise.resolve(
        supabase
          .from('commander_tournaments')
          .insert({
            venue_id: CLUB_JAQK_VENUE_ID,
            name: 'Club JAQK Evening PLO4 Bounty Special',
            description: 'Open registration showcase tournament at Club JAQK',
            tournament_type: 'bounty',
            buyin_amount: 160,
            buyin_fee: 25,
            bounty_amount: 50,
            starting_chips: 25000,
            scheduled_start: nextStartIso,
            registration_opens: new Date(nowMs - 30 * 60 * 1000).toISOString(),
            late_registration_levels: 6,
            late_reg_open: true,
            min_entries: 9,
            max_entries: 90,
            guaranteed_pool: 4000,
            status: 'registration',
            current_level: 1,
            level_time_remaining: 900,
            current_entries: 16,
            players_remaining: 16,
            tables_remaining: 2,
            total_chips_in_play: 16 * 25000,
            average_stack: 25000,
            blind_structure: DEMO_BLIND_STRUCTURE,
            payout_structure: DEMO_PAYOUT_STRUCTURE,
            broadcast_to_smarter: false,
            updated_at: nowIso,
          })
          .select('id')
      ).catch(() => ({ data: [], error: null }));
      registrationTournaments = safeArray(insRegRes?.data, insRegRes?.error);
    }

    if (completedTodayTournaments.length === 0) {
      const compStartIso = new Date(nowMs - 5 * 60 * 60 * 1000).toISOString();
      const compEndIso = new Date(nowMs - 75 * 60 * 1000).toISOString();
      const insCompRes = await Promise.resolve(
        supabase
          .from('commander_tournaments')
          .insert({
            venue_id: CLUB_JAQK_VENUE_ID,
            name: 'Club JAQK Matinee Turbo Freezeout',
            description: 'Completed daily showcase tournament at Club JAQK',
            tournament_type: 'turbo',
            buyin_amount: 100,
            buyin_fee: 15,
            starting_chips: 15000,
            scheduled_start: compStartIso,
            registration_opens: compStartIso,
            actual_start: compStartIso,
            ended_at: compEndIso,
            late_registration_levels: 4,
            late_reg_open: false,
            min_entries: 9,
            max_entries: 90,
            guaranteed_pool: 3000,
            actual_prizepool: 4800,
            paying_places: 6,
            status: 'completed',
            current_level: 12,
            level_time_remaining: 0,
            current_entries: 48,
            players_remaining: 0,
            tables_remaining: 0,
            total_chips_in_play: 0,
            average_stack: 0,
            blind_structure: DEMO_BLIND_STRUCTURE,
            payout_structure: DEMO_PAYOUT_STRUCTURE,
            broadcast_to_smarter: false,
            updated_at: nowIso,
          })
          .select('id')
      ).catch(() => ({ data: [], error: null }));
      completedTodayTournaments = safeArray(insCompRes?.data, insCompRes?.error);
    }

    const runningTournamentsCount = runningTournament ? 1 : 0;
    return {
      ok: true,
      dryRun: false,
      venueId: CLUB_JAQK_VENUE_ID,
      chicagoDate: todayIso,
      runningCashGamesCount: runningGames.length,
      runningCashGames: runningGames.length,
      activeDealerRotationsCount: openRotations.length,
      waitlistCount: waitlistRows.length,
      activeWaitlistCount: waitlistRows.length,
      runningTournamentsCount,
      runningTournamentLevel: activeRunningLevel,
      registrationTournamentsCount: registrationTournaments.length,
      tournamentsMaintained: runningTournamentsCount + registrationTournaments.length,
      completedTodayCount: completedTodayTournaments.length,
      dealersRotated: shouldRotateDealers,
      recordedAt: nowIso,
    };
  } catch (err) {
    return {
      ok: false,
      venueId: CLUB_JAQK_VENUE_ID,
      error: String(err?.message || 'club_jaqk_heartbeat_failed').slice(0, 200),
    };
  }
}

export async function getClubJaqkPublicSandboxSnapshot(supabase, { now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: false,
      venueId: CLUB_JAQK_VENUE_ID,
      venueName: 'Club JAQK',
      cashGames: [],
      dealerRotations: [],
      waitlist: [],
      tournaments: { running: null, registration: [], completedToday: [] },
    };
  }

  const { dayStartIso } = getChicagoDayBounds(now);

  const [tablesRes, gamesRes, rotationsRes, waitlistRes, tournamentsRes] = await Promise.all([
    Promise.resolve(
      supabase
        .from('commander_tables')
        .select('id, table_number, table_name, status, game_type, stakes, max_seats')
        .eq('venue_id', CLUB_JAQK_VENUE_ID)
        .order('table_number', { ascending: true })
        .limit(25)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('commander_games')
        .select('id, table_id, game_type, stakes, min_buyin, max_buyin, max_players, current_players, status, started_at')
        .eq('venue_id', CLUB_JAQK_VENUE_ID)
        .eq('status', 'running')
        .order('started_at', { ascending: true })
        .limit(20)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('commander_dealer_rotations')
        .select('table_number, dealer_name, started_at, break_after')
        .eq('venue_id', CLUB_JAQK_VENUE_ID)
        .is('ended_at', null)
        .order('table_number', { ascending: true })
        .limit(20)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('commander_waitlist')
        .select('player_name, game_type, stakes, position, status, estimated_wait_minutes')
        .eq('venue_id', CLUB_JAQK_VENUE_ID)
        // in-list: bounded 2 active waitlist statuses
        .in('status', ['waiting', 'called'])
        .order('position', { ascending: true })
        .limit(40)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('commander_tournaments')
        .select('id, name, tournament_type, buyin_amount, buyin_fee, bounty_amount, starting_chips, status, scheduled_start, actual_start, ended_at, current_level, level_time_remaining, current_entries, players_remaining, average_stack, guaranteed_pool, actual_prizepool, blind_structure')
        .eq('venue_id', CLUB_JAQK_VENUE_ID)
        // in-list: bounded 3 showcase tournament statuses
        .in('status', ['running', 'registration', 'completed'])
        .order('scheduled_start', { ascending: false })
        .limit(20)
    ).catch(() => ({ data: [], error: null })),
  ]);

  const tables = safeArray(tablesRes?.data, tablesRes?.error);
  const tableNumById = new Map(tables.map((t) => [t.id, Number(t.table_number) || 1]));
  const dealerByTableNum = new Map();
  const dealerRotations = safeArray(rotationsRes?.data, rotationsRes?.error).map((r) => {
    const tableNumber = Number(r.table_number) || 1;
    const dealerName = redactPublicPlayerName(r.dealer_name || 'Floor Dealer');
    dealerByTableNum.set(tableNumber, dealerName);
    return {
      tableNumber,
      dealerName,
      startedAt: r.started_at || null,
      breakAfter: Boolean(r.break_after),
    };
  });

  const cashGames = safeArray(gamesRes?.data, gamesRes?.error).map((g, idx) => {
    const tableNumber = tableNumById.get(g.table_id) || idx + 1;
    return {
      tableNumber,
      gameType: String(g.game_type || 'nlh').toUpperCase(),
      stakes: g.stakes || '1/2',
      minBuyin: Number(g.min_buyin || 100),
      maxBuyin: Number(g.max_buyin || 300),
      currentPlayers: Number(g.current_players || 8),
      maxPlayers: Number(g.max_players || 9),
      dealerName: dealerByTableNum.get(tableNumber) || null,
      startedAt: g.started_at || null,
    };
  });

  const waitlist = safeArray(waitlistRes?.data, waitlistRes?.error).map((w, idx) => ({
    position: Number(w.position) || idx + 1,
    playerDisplay: redactPublicPlayerName(w.player_name),
    gameType: String(w.game_type || 'nlh').toUpperCase(),
    stakes: w.stakes || '1/2',
    status: w.status || 'waiting',
    estimatedWaitMinutes: Number(w.estimated_wait_minutes || 15),
  }));

  const rawTournaments = safeArray(tournamentsRes?.data, tournamentsRes?.error);
  const formatPublicTourney = (t) =>
    t
      ? {
          id: t.id,
          name: t.name,
          tournamentType: t.tournament_type,
          buyinAmount: Number(t.buyin_amount || 0),
          buyinFee: Number(t.buyin_fee || 0),
          bountyAmount: t.bounty_amount ? Number(t.bounty_amount) : null,
          startingChips: Number(t.starting_chips || 15000),
          status: t.status,
          scheduledStart: t.scheduled_start || null,
          actualStart: t.actual_start || null,
          endedAt: t.ended_at || null,
          currentLevel: Number(t.current_level || 1),
          levelTimeRemaining: Number(t.level_time_remaining || 900),
          currentEntries: Number(t.current_entries || 0),
          playersRemaining: Number(t.players_remaining || 0),
          averageStack: Number(t.average_stack || 0),
          guaranteedPool: t.guaranteed_pool ? Number(t.guaranteed_pool) : null,
          actualPrizepool: t.actual_prizepool ? Number(t.actual_prizepool) : null,
        }
      : null;

  const running = formatPublicTourney(rawTournaments.find((t) => t.status === 'running') || null);
  const registration = rawTournaments
    .filter((t) => t.status === 'registration')
    .slice(0, 4)
    .map(formatPublicTourney);
  const completedToday = rawTournaments
    .filter(
      (t) =>
        t.status === 'completed' &&
        ((t.ended_at && t.ended_at >= dayStartIso) ||
          (t.scheduled_start && t.scheduled_start >= dayStartIso))
    )
    .slice(0, 4)
    .map(formatPublicTourney);

  return {
    ok: true,
    venueId: CLUB_JAQK_VENUE_ID,
    venueName: 'Club JAQK',
    cashGamesCount: cashGames.length,
    waitlistCount: waitlist.length,
    cashGames,
    dealerRotations,
    waitlist,
    tournaments: {
      running,
      registration,
      completedToday,
    },
  };
}
