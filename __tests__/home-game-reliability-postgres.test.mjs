// Home Games reliability on PostgreSQL 17 (2026-12-17).
//
// Four proofs against the installed production function definitions (each
// preimage is checked against its production md5 by the migrations below):
//   1. Live seat updates: every lineup action sends exactly one invalidation
//      on hg-board-<group>, with an empty payload, and a refused action sends
//      none. Before 20261217183340 a claim sent 2, a release 3, an accepted
//      offer 5 and a table start 1 + 1 per seated player.
//   2. Host device switch: two sessions of the same host interleave; every
//      stale write that matters is refused, and both read one final state.
//   3. Retried claims are idempotent (20261217183409) and a stale host move is
//      refused (20261217183505).
//   4. Scale: 50 concurrent home games x 20 players racing RSVP, seat claims,
//      waiting list and check-in over 100 parallel connections.
//   5. Daylight saving: recurring games across 2026-11-01 and 2027-03-14 in
//      Chicago and Los Angeles keep their wall-clock start.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { startSeatDatabase, addGameDesk, addNightControls, addBoardSenders, tool, root, snapshot } from './helpers/home-game-seat-schema.mjs';

const migration = name => join(root, 'supabase/migrations', name + '.sql');
const BOARD_SIGNAL = migration('20261217183340_home_game_one_board_signal');
const CLAIM_RETRY = migration('20261217183409_home_game_claim_retry_is_idempotent');
const STALE_MOVE = migration('20261217183505_home_game_stale_move_is_refused');
const owner = '11111111-1111-4111-8111-111111111111';
const uuid = (n, prefix = '2') => `${prefix}${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;
const PRIVATE = /address|phone|email|notes|name|seat|user/i;

async function database() {
  const db = await startSeatDatabase();
  addGameDesk(db);
  addNightControls(db);
  addBoardSenders(db);
  return db;
}

/** A room with an owner, `players` approved members and one game whose default table has `seats` seats. */
function room(db, { group, game, players, seats = 9, maxPlayers = seats, zone = 'America/Chicago', days = 2 }) {
  db.query(`INSERT INTO profiles(id) SELECT x FROM unnest(ARRAY['${[owner, ...players].join("','")}']::uuid[]) x ON CONFLICT DO NOTHING;
    INSERT INTO commander_home_groups(id,owner_id,is_private,is_active,name,timezone) VALUES('${group}','${owner}',true,true,'Room','${zone}');
    INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES('${group}','${owner}','approved','owner'),
      ${players.map(p => `('${group}','${p}','approved','member')`).join(',')};
    INSERT INTO commander_home_games(id,group_id,status,scheduled_date,start_time,max_players,host_id,format)
      VALUES('${game}','${group}','scheduled',current_date+${days},'19:00',${maxPlayers},'${owner}','cash');
    UPDATE commander_home_game_tables SET max_seats=${seats} WHERE game_id='${game}';`);
  return db.query(`SELECT id FROM commander_home_game_tables WHERE game_id='${game}'`);
}

const errorOf = fn => { try { fn(); return null; } catch (error) { return (error.stderr || String(error)).match(/ERROR:\s+(?:\w+:\s+)?([^\n]+)/)?.[1] || 'ERROR'; } };

/**
 * Runs a psql script from stdin as separate autocommit statements, like separate
 * API requests. Resolves the printed results and the errors raised at COMMIT
 * (deferred constraint triggers fire after the statement's own exception block).
 */
function script(args, sql) {
  return new Promise((resolve, reject) => {
    const options = args.map(a => (a === 'ON_ERROR_STOP=1' ? 'ON_ERROR_STOP=0' : a));
    const child = spawn(tool('psql'), [...options, '-f', '-'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) return reject(new Error(err || 'psql ' + code));
      const errors = [...err.matchAll(/^psql:<stdin>:\d+: ERROR:\s+(?:\w+:\s+)?(.+)$/gm)].map(m => 'refused at commit ' + m[1]);
      resolve([...out.trim().split('\n').filter(Boolean), ...errors]);
    });
    child.stdin.end(sql);
  });
}

test('every lineup action reaches other screens with exactly one private-free broadcast', async () => {
  const db = await database();
  const { query, caller } = db;
  try {
    const group = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const game = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const p = Array.from({ length: 8 }, (_, i) => uuid(i + 1));
    const table = room(db, { group, game, players: p, seats: 2 });
    const topic = 'hg-board-' + group;
    const A = (u, a, i = {}) => caller(u, `SELECT hg_lineup_action('${game}','${a}','${JSON.stringify(i)}')`);
    const sends = () => query("SELECT coalesce(json_agg(json_build_object('event',event,'topic',topic,'payload',payload,'private',private,'tx',txid)),'[]') FROM test_realtime_log WHERE topic LIKE 'hg-board-%'");
    const measure = fn => { query('TRUNCATE test_realtime_log'); const result = fn(); return { result, sent: JSON.parse(sends()) }; };

    // Before the fix: one action, one signal per row it touched.
    const before = measure(() => caller(p[0], `SELECT rpc_hg_claim_seat('${table}',1,false)`));
    assert.equal(before.sent.length, 2, 'production preimage sends twice for one claim');
    caller(p[0], `SELECT rpc_hg_release_seat('${before.result}')`);
    query(`UPDATE commander_home_rsvps SET response='maybe' WHERE user_id='${p[0]}'`);

    db.apply(BOARD_SIGNAL);
    db.apply(CLAIM_RETRY);
    db.apply(STALE_MOVE);
    assert.equal(errorOf(() => db.apply(BOARD_SIGNAL)), 'preimage drift: public.hg_seats_changed()');
    assert.equal(query("SELECT count(*) FROM pg_proc WHERE prokind='f' AND pg_get_functiondef(oid) ~ 'realtime\\.send\\([^;]*hg-board-'"), '1');
    assert.throws(() => caller(p[0], `SELECT smarter_private.hg_board_signal('${group}')`), /permission denied/);

    const steps = [];
    const one = (label, fn) => {
      const { result, sent } = measure(fn);
      steps.push(label);
      assert.equal(sent.length, 1, `${label}: exactly one broadcast, got ${sent.length}`);
      const [signal] = sent;
      assert.equal(signal.topic, topic, label);
      assert.equal(signal.event, 'changed', label);
      assert.equal(signal.private, false, label);
      assert.deepEqual(signal.payload, {}, `${label}: payload carries nothing`);
      assert.doesNotMatch(JSON.stringify(signal.payload), PRIVATE, label);
      return result;
    };
    const none = (label, fn, refusal) => {
      query('TRUNCATE test_realtime_log');
      assert.throws(fn, refusal, label);
      assert.equal(JSON.parse(sends()).length, 0, `${label}: a refused action sends nothing`);
    };

    const r0 = one('reserve', () => caller(p[0], `SELECT rpc_hg_claim_seat('${table}',1,false)`));
    none('claim of a taken seat', () => caller(p[1], `SELECT rpc_hg_claim_seat('${table}',1,false)`), /SEAT_TAKEN/);
    none('player tries a host move', () => A(p[1], 'move', { reservation: r0, table, seat: 2 }), /HOST_ONLY/);
    one('change own seat', () => caller(p[0], `SELECT rpc_hg_change_seat('${r0}',2)`));
    const r1 = one('reserve second', () => caller(p[1], `SELECT rpc_hg_claim_seat('${table}',1,false)`));
    one('rsvp maybe', () => A(p[4], 'maybe'));
    one('join waiting list', () => A(p[2], 'wait'));
    one('join waiting list again', () => A(p[3], 'wait'));
    one('release', () => caller(p[0], `SELECT rpc_hg_release_seat('${r0}')`));
    const offer = JSON.parse(caller(p[2], `SELECT hg_board('${group}')`)).events[0].myQueue;
    assert.equal(offer.state, 'offered');
    one('accept seat offer', () => A(p[2], 'accept', { offer: offer.offer }));
    one('leave waiting list', () => A(p[3], 'leave'));
    one('running late', () => A(p[1], 'late', { reservation: r1 }));
    one('check in', () => A(p[1], 'checkin', { reservation: r1 }));
    const quiet = measure(() => A(p[1], 'checkin', { reservation: r1 }));
    assert.equal(quiet.sent.length, 0, 'a repeated check-in changes nothing and sends nothing');
    one('host opens a table', () => A(owner, 'open', { number: 2, capacity: 4 }));
    const second = query(`SELECT id FROM commander_home_game_tables WHERE game_id='${game}' AND table_number=2`);
    const member = query(`SELECT id FROM commander_home_members WHERE user_id='${p[5]}'`);
    one('rsvp before host seating', () => A(p[5], 'yes'));
    one('host seats a player', () => A(owner, 'seat_player', { member, table: second, seat: 3 }));
    const r5 = query(`SELECT id FROM commander_home_seat_reservations WHERE user_id='${p[5]}' AND status IN ('reserved','seated')`);
    one('host moves a player', () => A(owner, 'move', { reservation: r5, table: second, seat: 4, from: { table: second, seat: 3 } }));
    none('stale host move', () => A(owner, 'move', { reservation: r5, table: second, seat: 1, from: { table: second, seat: 3 } }), /SEAT_CHANGED/);
    one('show my seat to followers', () => caller(p[1], `SELECT hg_set_seat_visibility('${r1}',true)`));
    one('host starts a table of 2', () => caller(owner, `SELECT rpc_hg_start_table('${table}')`));
    query(`UPDATE commander_home_games SET status='in_progress' WHERE id='${game}'`);
    one('break', () => A(p[1], 'cmd_break', { reservation: r1 }));
    one('return', () => A(p[1], 'cmd_return', { reservation: r1 }));
    one('host break clock', () => caller(owner, `SELECT hg_continuity('${game}','break','{"minutes":10}')`));
    one('host releases a player', () => A(owner, 'release', { reservation: r5 }));
    one('end game', () => query(`UPDATE commander_home_games SET status='completed' WHERE id='${game}' AND status NOT IN ('completed','cancelled')`));
    one('member leaves the room', () => query(`UPDATE commander_home_members SET status='removed' WHERE user_id='${p[6]}'`));

    // A rolled-back savepoint takes its send with it, so the next sender still signals.
    query('TRUNCATE test_realtime_log');
    query(`BEGIN; SAVEPOINT a; SELECT smarter_private.hg_board_signal('${group}'); ROLLBACK TO SAVEPOINT a;
      SELECT smarter_private.hg_board_signal('${group}'); SELECT smarter_private.hg_board_signal('${group}'); COMMIT;`);
    assert.equal(JSON.parse(sends()).length, 1);
    // One transaction touching two rooms signals each room once.
    query('TRUNCATE test_realtime_log');
    query(`BEGIN; SELECT smarter_private.hg_board_signal('${group}'); SELECT smarter_private.hg_board_signal('${owner}');
      SELECT smarter_private.hg_board_signal('${group}'); COMMIT;`);
    assert.deepEqual(JSON.parse(sends()).map(s => s.topic).sort(), [topic, 'hg-board-' + owner].sort());
    console.log(`# one broadcast each for ${steps.length} actions: ${steps.join(', ')}`);
  } finally { db.stop(); }
});

test('two devices of one host: stale writes are refused and both read one final state', async () => {
  const db = await database();
  const { query, caller, session } = db;
  try {
    db.apply(BOARD_SIGNAL);
    db.apply(CLAIM_RETRY);
    db.apply(STALE_MOVE);
    const group = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const game = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const p = Array.from({ length: 6 }, (_, i) => uuid(i + 1, '3'));
    const table = room(db, { group, game, players: p, seats: 6, maxPlayers: 10 });
    // Two independent connections, both the host: the phone and the laptop.
    const phone = sql => caller(owner, sql);
    const laptop = sql => caller(owner, sql);
    const A = (device, a, i = {}) => JSON.parse(device(`SELECT hg_lineup_action('${game}','${a}','${JSON.stringify(i)}')`));
    const board = device => JSON.parse(device(`SELECT hg_board('${group}')`)).events.find(e => e.id === game);
    const guards = [];
    for (const player of p.slice(0, 4)) caller(player, `SELECT hg_lineup_action('${game}','yes','{}')`);

    // Open table: both screens offer "Table 2".
    const phoneView = board(phone);
    const laptopView = board(laptop);
    assert.equal(phoneView.nextNumber, laptopView.nextNumber);
    A(phone, 'open', { number: phoneView.nextNumber, capacity: 6 });
    assert.throws(() => A(laptop, 'open', { number: laptopView.nextNumber, capacity: 6 }), /TABLE_CHANGED/);
    guards.push('open: expected table number (TABLE_CHANGED)');

    // Seat player: both screens list the same unseated member.
    const member = board(laptop).unassigned.find(u => u.member).member;
    A(phone, 'seat_player', { member, table, seat: 3 });
    assert.throws(() => A(laptop, 'seat_player', { member, table, seat: 4 }), /SEAT_CHANGED/);
    guards.push('seat_player: member still unseated (SEAT_CHANGED)');

    // Move: the laptop still shows the player at seat 3 after the phone moved them.
    const seated = board(phone).tables[0].seats.find(s => s.seat === 3).manage;
    A(phone, 'move', { reservation: seated, table, seat: 5, from: { table, seat: 3 } });
    assert.throws(() => A(laptop, 'move', { reservation: seated, table, seat: 6, from: { table, seat: 3 } }), /SEAT_CHANGED/);
    assert.equal(board(laptop).tables[0].seats.find(s => s.manage === seated).seat, 5);
    guards.push('move: seat the screen showed (SEAT_CHANGED, 20261217183505)');
    const draw = board(laptop).unassigned.map(u => u.member);
    A(phone, 'draw_seats', { members: draw });
    assert.throws(() => A(laptop, 'draw_seats', { members: draw }), /SEAT_CHANGED/);
    guards.push('draw_seats: exact unseated list (SEAT_CHANGED)');

    // Start table: both devices press Start at the same instant.
    const starts = await Promise.all([1, 2].map(() => session(`SET ROLE authenticated; SET request.jwt.claim.sub='${owner}'; SELECT rpc_hg_start_table('${table}')`)));
    assert.equal(starts.filter(r => !r.error).length, 1, starts.map(r => r.stderr).join('\n'));
    assert.match(starts.find(r => r.error).stderr, /TABLE_NOT_IN_OPEN_STATE|TABLE_STATE_CHANGED/);
    guards.push('rpc_hg_start_table: row lock + open status (TABLE_NOT_IN_OPEN_STATE)');
    assert.equal(query(`SELECT count(*) FROM commander_home_seats WHERE table_id='${table}'`),
      query(`SELECT count(*) FROM commander_home_seat_reservations WHERE table_id='${table}' AND status='seated'`));

    // Start and end game use Club Commander's compare-and-set update
    // (pages/api/home-games/events/[id].js): only the request that moves the
    // game out of its prior state wins, so stats are recorded once.
    const cas = (to, from) => `WITH won AS (UPDATE commander_home_games SET status='${to}' WHERE id='${game}' AND status IN (${from}) RETURNING 1) SELECT count(*) FROM won`;
    const started = await Promise.all([1, 2].map(() => session(cas('in_progress', "'scheduled','confirmed'"))));
    assert.deepEqual(started.map(r => r.stdout.trim()).sort(), ['0', '1']);
    guards.push('start game: status compare-and-set (409 Game Is No Longer Scheduled)');

    // Break clock: one shared clock, the latest host choice wins on both screens.
    phone(`SELECT hg_continuity('${game}','break','{"minutes":10}')`);
    const clock = JSON.parse(laptop(`SELECT hg_continuity('${game}','break','{"minutes":5}')`)).until;
    assert.equal(JSON.parse(phone(`SELECT hg_continuity('${game}')`)).until, clock);
    guards.push('break clock: no guard by design; one shared value, last host choice wins');

    // Break for a seated player from both devices: status guarded.
    const player = board(phone).tables[0].seats.find(s => s.status === 'seated').manage;
    A(phone, 'cmd_break', { reservation: player });
    assert.throws(() => A(laptop, 'cmd_break', { reservation: player }), /SEAT_CHANGED/);
    guards.push('cmd_break/cmd_return: seated/away status (SEAT_CHANGED)');

    const ended = await Promise.all([1, 2].map(() => session(cas('completed', "'scheduled','confirmed','in_progress'"))));
    assert.deepEqual(ended.map(r => r.stdout.trim()).sort(), ['0', '1']);
    guards.push('end game: status compare-and-set (409 Game Already Completed)');
    assert.equal(query(`SELECT string_agg(DISTINCT status,',') FROM commander_home_game_tables WHERE game_id='${game}'`), 'cancelled,ended');
    assert.throws(() => A(laptop, 'move', { reservation: seated, table, seat: 6, from: { table, seat: 5 } }), /GAME_UNAVAILABLE|RESERVATION_INACTIVE|SEAT_CHANGED/);

    // Both devices read the same final state.
    const finalPhone = phone(`SELECT hg_game_desk('${group}','${game}')`);
    const finalLaptop = laptop(`SELECT hg_game_desk('${group}','${game}')`);
    assert.deepEqual(JSON.parse(finalPhone).counts, JSON.parse(finalLaptop).counts);
    assert.equal(phone(`SELECT hg_board('${group}')`), laptop(`SELECT hg_board('${group}')`));
    console.log('# host write guards:\n#   ' + guards.join('\n#   '));
  } finally { db.stop(); }
});

test('a retried seat claim returns the same reservation and never a second one', async () => {
  const db = await database();
  const { query, caller } = db;
  try {
    const group = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const game = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const p = [uuid(1, '4'), uuid(2, '4')];
    const table = room(db, { group, game, players: p, seats: 4 });
    query(`UPDATE commander_home_games SET allow_guests=true, guest_limit=2 WHERE id='${game}'`);
    const claim = (u, seat, guest = false) => caller(u, `SELECT rpc_hg_claim_seat('${table}',${seat},${guest})`);

    // The migration body is the production definition plus one block.
    const body = readFileSync(CLAIM_RETRY, 'utf8');
    const definition = body.slice(body.indexOf('CREATE OR REPLACE FUNCTION'), body.indexOf('$function$;') + 11);
    const preimage = definition.replace(/\n  -- A retried claim[\s\S]*?IF v_reservation_id IS NOT NULL THEN RETURN v_reservation_id; END IF;\n/, '')
      .replace(" OR SQLERRM LIKE '%one_person_per_event%'", '');
    assert.notEqual(preimage, definition);
    assert.equal(query(`BEGIN; ${preimage} SELECT md5(pg_get_functiondef('rpc_hg_claim_seat(uuid,integer,boolean)'::regprocedure)); ROLLBACK;`), '4834e5ff7e929f0054c39908f2529c68');
    const lineup = readFileSync(STALE_MOVE, 'utf8');
    const lineupBody = lineup.slice(lineup.indexOf('CREATE OR REPLACE FUNCTION'), lineup.lastIndexOf('$function$;') + 11)
      .replace(/     -- A host screen names the seat it saw\.[\s\S]*?THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;\n/, '');
    assert.equal(query(`BEGIN; ${lineupBody} SELECT md5(pg_get_functiondef('hg_lineup_action(uuid,text,jsonb)'::regprocedure)); ROLLBACK;`), 'e73a5ad95a9411a71659fe3688fb9549');

    // Old code: the repeat of a successful claim is reported as taken.
    const first = claim(p[0], 1);
    assert.match(errorOf(() => claim(p[0], 1)), /SEAT_TAKEN/);
    db.apply(CLAIM_RETRY);
    assert.equal(claim(p[0], 1), first, 'a duplicate claim answers with the same reservation');
    assert.equal(claim(p[0], 1), first);
    const guest = claim(p[0], 2, true);
    assert.equal(claim(p[0], 2, true), guest, 'a retried guest claim is the same guest seat');
    assert.equal(query(`SELECT count(*) FROM commander_home_seat_reservations WHERE status IN ('reserved','seated')`), '2');
    assert.equal(query(`SELECT count(*) FROM commander_home_rsvps WHERE user_id='${p[0]}'`), '1');
    // Somebody else asking for that seat is still refused, and gets nothing of the holder's.
    assert.match(errorOf(() => claim(p[1], 1)), /SEAT_TAKEN/);
    assert.match(errorOf(() => claim(p[1], 2, true)), /SEAT_TAKEN/);
    // A player moving to a different seat is not a retry.
    assert.equal(errorOf(() => claim(p[0], 3)), 'ALREADY_AT_TABLE');
    // A seat at another table of the same game was reported as SEAT_TAKEN; it is ALREADY_AT_TABLE.
    caller(owner, `SELECT hg_lineup_action('${game}','open','{"number":2,"capacity":4}')`);
    const other = query(`SELECT id FROM commander_home_game_tables WHERE game_id='${game}' AND table_number=2`);
    assert.equal(errorOf(() => caller(p[0], `SELECT rpc_hg_claim_seat('${other}',1,false)`)), 'ALREADY_AT_TABLE');
    // Once released, the same request is a new claim, not a replay.
    caller(p[0], `SELECT rpc_hg_release_seat('${first}')`);
    assert.match(errorOf(() => claim(p[0], 1)), /WAITLISTED_CANNOT_SELF_SEAT/);
  } finally { db.stop(); }
});

test('50 concurrent home games of 20 players: no double booking and the desk counts match the rows', async () => {
  const db = await database();
  const { query, caller, args } = db;
  try {
    db.apply(BOARD_SIGNAL);
    db.apply(CLAIM_RETRY);
    db.apply(STALE_MOVE);
    const GAMES = 50;
    const PLAYERS = 20;
    const SEATS = 10;
    const CONNECTIONS = 100;
    const setupStarted = Date.now();
    query(`INSERT INTO profiles(id) VALUES('${owner}') ON CONFLICT DO NOTHING;
      INSERT INTO profiles(id) SELECT ('5'||lpad(n::text,7,'0')||'-0000-4000-8000-000000000000')::uuid FROM generate_series(1,${GAMES * PLAYERS}) n;
      INSERT INTO commander_home_groups(id,owner_id,is_private,is_active,name,timezone)
        SELECT md5('scale-room'||g)::uuid,'${owner}',true,true,'Scale '||g,'America/Chicago' FROM generate_series(1,${GAMES}) g;
      INSERT INTO commander_home_members(group_id,user_id,status,role)
        SELECT md5('scale-room'||g)::uuid,'${owner}','approved','owner' FROM generate_series(1,${GAMES}) g;
      INSERT INTO commander_home_members(group_id,user_id,status,role)
        SELECT md5('scale-room'||((n-1)/${PLAYERS}+1))::uuid,('5'||lpad(n::text,7,'0')||'-0000-4000-8000-000000000000')::uuid,'approved','member'
        FROM generate_series(1,${GAMES * PLAYERS}) n;
      INSERT INTO commander_home_games(id,group_id,status,scheduled_date,start_time,max_players,host_id,format)
        SELECT md5('scale-game'||g)::uuid,md5('scale-room'||g)::uuid,'scheduled',current_date+3,'20:00',${SEATS},'${owner}','cash' FROM generate_series(1,${GAMES}) g;
      UPDATE commander_home_game_tables SET max_seats=${SEATS} WHERE game_id IN (SELECT md5('scale-game'||g)::uuid FROM generate_series(1,${GAMES}) g);`);
    const tables = Object.fromEntries(query(`SELECT game_id,id FROM commander_home_game_tables WHERE game_id IN (SELECT md5('scale-game'||g)::uuid FROM generate_series(1,${GAMES}) g)`)
      .split('\n').map(line => line.split('|')));
    assert.equal(Object.keys(tables).length, GAMES);
    const games = query(`SELECT md5('scale-game'||g)::uuid FROM generate_series(1,${GAMES}) g ORDER BY g`).split('\n');
    // Per game: players 1-12 claim seats (two pairs collide on purpose),
    // 13-16 RSVP without a seat, 17-20 join the waiting list.
    const operations = [];
    games.forEach((game, g) => {
      for (let k = 0; k < PLAYERS; k += 1) {
        const user = `5${String(g * PLAYERS + k + 1).padStart(7, '0')}-0000-4000-8000-000000000000`;
        const call = k < 12 ? `rpc_hg_claim_seat('${tables[game]}',${(k % SEATS) + 1},false)::text`
          : `hg_lineup_action('${game}','${k < 16 ? 'yes' : 'wait'}','{}')::text`;
        operations.push({ game, user, call });
      }
    });
    // Interleave so each connection touches many games and each game is hit by many connections at once.
    const lanes = Array.from({ length: CONNECTIONS }, () => []);
    operations.forEach((op, i) => lanes[(i * 7) % CONNECTIONS].push(op));
    query(`CREATE FUNCTION public.test_attempt(who uuid, stmt text) RETURNS text LANGUAGE plpgsql AS $$
      DECLARE answer text; BEGIN
        PERFORM set_config('request.jwt.claim.sub',who::text,false);
        EXECUTE 'SELECT '||stmt INTO answer; RETURN 'ok';
      EXCEPTION WHEN others THEN RETURN 'refused '||SQLERRM; END $$;
      GRANT EXECUTE ON FUNCTION public.test_attempt(uuid,text) TO authenticated;`);
    const asCalls = list => 'SET ROLE authenticated;\n' + list.map(op => `SELECT test_attempt('${op.user}',$q$${op.call}$q$);`).join('\n') + '\n';
    const setupMs = Date.now() - setupStarted;
    const raceStarted = Date.now();
    const outcomes = (await Promise.all(lanes.map(list => script(args, asCalls(list))))).flat();
    const raceMs = Date.now() - raceStarted;
    assert.equal(outcomes.length, GAMES * PLAYERS);
    const refusals = outcomes.filter(o => o !== 'ok');
    const reasons = {};
    for (const refusal of refusals) {
      const reason = refusal.replace(/^refused (at commit )?/, '');
      reasons[reason] = (reasons[reason] || 0) + 1;
    }
    for (const reason of Object.keys(reasons)) assert.match(reason, /^(SEAT_TAKEN|SEAT_OFFER_REQUIRED|WAITLISTED_CANNOT_SELF_SEAT|ALREADY_AT_TABLE)$/, reason);

    // Check-in for every seat holder, concurrently.
    const holders = query(`SELECT r.user_id,r.seat_event_id,r.id FROM commander_home_seat_reservations r WHERE r.status='reserved' AND r.seat_event_id IN ('${games.join("','")}')`)
      .split('\n').map(line => { const [user, game, reservation] = line.split('|'); return { user, game, call: `hg_lineup_action('${game}','checkin','{"reservation":"${reservation}"}')::text` }; });
    const checkLanes = Array.from({ length: CONNECTIONS }, () => []);
    holders.forEach((op, i) => checkLanes[i % CONNECTIONS].push(op));
    const checkStarted = Date.now();
    const checked = (await Promise.all(checkLanes.filter(l => l.length).map(list => script(args, asCalls(list))))).flat();
    const checkMs = Date.now() - checkStarted;
    assert.deepEqual([...new Set(checked)], ['ok']);

    // Invariants.
    assert.equal(query(`SELECT count(*) FROM (SELECT table_id,seat_number FROM commander_home_seat_reservations
      WHERE status IN ('reserved','seated') GROUP BY 1,2 HAVING count(*)>1) x`), '0', 'no seat is booked twice');
    assert.equal(query(`SELECT count(*) FROM (SELECT seat_event_id,user_id FROM commander_home_seat_reservations
      WHERE status IN ('reserved','seated') AND NOT is_guest GROUP BY 1,2 HAVING count(*)>1) x`), '0', 'no player holds two seats in one game');
    assert.equal(query(`SELECT count(*) FROM commander_home_seat_reservations r JOIN commander_home_game_tables t ON t.id=r.table_id
      WHERE r.status IN ('reserved','seated') AND r.seat_number>t.max_seats`), '0');
    assert.equal(query(`SELECT count(*) FROM commander_home_seat_reservations r LEFT JOIN commander_home_rsvps v
      ON v.game_id=r.seat_event_id AND v.user_id=r.user_id AND v.response='yes' AND v.seat_number=r.seat_number
      WHERE r.status IN ('reserved','seated') AND NOT r.is_guest AND r.seat_event_id IN ('${games.join("','")}') AND v.user_id IS NULL`), '0',
    'every seat has its matching RSVP');
    let seatsTaken = 0;
    for (const game of games) {
      const group = query(`SELECT group_id FROM commander_home_games WHERE id='${game}'`);
      const counts = JSON.parse(caller(owner, `SELECT hg_game_desk('${group}','${game}')`)).counts;
      const rows = JSON.parse(query(`SELECT json_build_object(
        'yes',(SELECT coalesce(sum(1+greatest(0,bringing_guests)),0) FROM commander_home_rsvps WHERE game_id='${game}' AND response='yes' AND is_confirmed),
        'waiting',(SELECT count(*) FROM commander_home_rsvps WHERE game_id='${game}' AND response='waitlist'),
        'reply',(SELECT count(*) FROM commander_home_rsvps WHERE game_id='${game}' AND response IN ('yes','no','maybe','waitlist')),
        'checked',(SELECT count(*) FROM commander_home_rsvps WHERE game_id='${game}' AND checked_in_at IS NOT NULL),
        'unanswered',${PLAYERS + 1}-(SELECT count(*) FROM commander_home_rsvps WHERE game_id='${game}' AND response IN ('yes','no','maybe','waitlist')),
        'reserved',(SELECT count(*) FROM commander_home_seat_reservations WHERE seat_event_id='${game}' AND status IN ('reserved','seated')),
        'queue',(SELECT count(*) FROM hg_seat_queue WHERE game_id='${game}' AND state IN ('waiting','offered')),
        'waitingQueue',(SELECT count(*) FROM hg_seat_queue WHERE game_id='${game}' AND state='waiting'))`));
      assert.equal(counts.yes, rows.yes, game + ' yes');
      assert.equal(counts.waiting, rows.waiting, game + ' waiting');
      assert.equal(counts.reply, rows.reply, game + ' replies');
      assert.equal(counts.unanswered, rows.unanswered, game + ' unanswered');
      assert.equal(counts.checked, rows.checked, game + ' checked in');
      assert.equal(rows.checked, rows.reserved, game + ' every seat holder checked in once');
      assert.equal(rows.queue, rows.waiting, game + ' every waitlist reply is in the queue (waiting or offered)');
      assert.ok(rows.reserved <= SEATS, game + ' never more seats than the table');
      const board = JSON.parse(caller(owner, `SELECT hg_board('${group}')`)).events.find(e => e.id === game);
      assert.equal(board.tables.reduce((n, t) => n + t.seats.length, 0), rows.reserved, game + ' board seats');
      assert.equal(board.waiting, rows.waitingQueue, game + ' board waiting');
      seatsTaken += rows.reserved;
    }
    const total = Date.now() - setupStarted;
    console.log(`# scale: ${GAMES} games x ${PLAYERS} players, ${CONNECTIONS} connections; setup ${setupMs} ms, `
      + `${operations.length} RSVP/claim/waitlist calls ${raceMs} ms (${refusals.length} refused: ${JSON.stringify(reasons)}), ${holders.length} check-ins ${checkMs} ms, `
      + `${seatsTaken} seats held, total ${total} ms`);
    // Measured 2026-12-17 on the agent container: see the final report. The
    // bound is several times the measured total so a slower CI runner does not flake.
    assert.ok(raceMs + checkMs < 90_000, `concurrent phase took ${raceMs + checkMs} ms`);
  } finally { db.stop(); }
});

test('recurring games keep their wall-clock start across daylight saving in Chicago and Los Angeles', async () => {
  const db = await database();
  const { query, caller } = db;
  try {
    // The production generator, verified by md5 before its clock is pinned.
    const generator = snapshot.replaceAll('\u2014', '-').match(/CREATE OR REPLACE FUNCTION public\.fn_generate_recurring_home_games\(\)[\s\S]*?\$function\$[\s\S]*?\$function\$/)[0] + ';';
    query(`ALTER TABLE commander_home_groups ADD COLUMN auto_generate_games boolean DEFAULT false, ADD COLUMN frequency text,
        ADD COLUMN typical_day text, ADD COLUMN typical_time time, ADD COLUMN last_activity_at timestamptz DEFAULT now(),
        ADD COLUMN auto_generate_weeks_ahead int DEFAULT 4, ADD COLUMN default_game_type text, ADD COLUMN default_stakes text,
        ADD COLUMN typical_buyin_min int, ADD COLUMN typical_buyin_max int, ADD COLUMN max_players int;
      ALTER TABLE commander_home_games ADD COLUMN address_visible_to text DEFAULT 'rsvp';
      ALTER TABLE social_pages ADD COLUMN slug text;
      ALTER TABLE commander_home_games ALTER COLUMN id SET DEFAULT gen_random_uuid();
      ${generator}`);
    assert.equal(query("SELECT md5(pg_get_functiondef('fn_generate_recurring_home_games()'::regprocedure))"), 'b547743ef526254b6a6c9ac594108278');
    // Its only clock is CURRENT_DATE; pin that one expression to a test date.
    assert.equal(generator.split('CURRENT_DATE + 1').length, 2);
    query(`CREATE TABLE test_clock(today date); INSERT INTO test_clock VALUES('2026-10-20');
      CREATE FUNCTION public.test_today() RETURNS date LANGUAGE sql STABLE AS $$SELECT today FROM public.test_clock$$;
      ${generator.replace('CURRENT_DATE + 1', 'public.test_today() + 1')}`);
    const rooms = [['America/Chicago', '19:00'], ['America/Los_Angeles', '19:00'], ['America/Chicago', '00:30'], ['America/Los_Angeles', '23:30']]
      .map(([zone, time], i) => ({ zone, time, group: uuid(i + 1, '6') }));
    for (const { zone, time, group } of rooms) {
      query(`INSERT INTO commander_home_groups(id,owner_id,is_private,is_active,name,timezone,auto_generate_games,frequency,typical_day,typical_time,auto_generate_weeks_ahead)
          VALUES('${group}','${owner}',true,true,'DST ${zone}','${zone}',true,'weekly','sunday','${time}',4);
        INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES('${group}','${owner}','approved','owner');`);
    }
    // Fall back: Sunday 2026-11-01. Spring forward: Sunday 2027-03-14.
    assert.equal(JSON.parse(query('SELECT fn_generate_recurring_home_games()')).generated, 16);
    query("UPDATE test_clock SET today='2027-03-01'");
    assert.equal(JSON.parse(query('SELECT fn_generate_recurring_home_games()')).generated, 16);
    for (const { zone, time, group } of rooms) {
      const games = query(`SELECT id||'|'||scheduled_date FROM commander_home_games WHERE group_id='${group}' ORDER BY scheduled_date`).split('\n')
        .map(line => { const [id, date] = line.split('|'); return { id, date }; });
      const dates = games.map(g => g.date);
      assert.ok(dates.includes('2026-11-01') && dates.includes('2027-03-14'), dates.join());
      const utc = new Set();
      for (const { id, date } of games) {
        const desk = JSON.parse(caller(owner, `SELECT hg_game_desk('${group}','${id}')`));
        assert.equal(desk.zone, zone);
        // The instant the desk publishes, read back on the room's own clock.
        const local = query(`SELECT to_char(('${desk.start}'::timestamptz) AT TIME ZONE '${zone}','YYYY-MM-DD HH24:MI')`);
        assert.equal(local, `${date} ${time}`, `${zone} ${date}`);
        utc.add(new Date(desk.start).toISOString().slice(11, 16));
      }
      // The same wall clock is two different UTC times across the change.
      assert.equal(utc.size, 2, `${zone} ${time}: ${[...utc].join(', ')}`);
    }
    const future = rooms[0];
    const lineup = JSON.parse(caller(owner, `SELECT hg_board('${future.group}')`)).events.find(e => e.date === '2027-03-14');
    assert.equal(query(`SELECT to_char(('${lineup.starts}'::timestamptz) AT TIME ZONE '${future.zone}','HH24:MI')`), future.time);
    assert.equal(new Date(lineup.starts).toISOString(), '2027-03-15T00:00:00.000Z');
    console.log('# daylight saving: 64 generated games in Chicago and Los Angeles keep 19:00, 00:30 and 23:30 local across 2026-11-01 and 2027-03-14');
  } finally { db.stop(); }
});
