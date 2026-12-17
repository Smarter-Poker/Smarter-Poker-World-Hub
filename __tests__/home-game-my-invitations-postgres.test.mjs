// hg_my_nights returns the invitations addressed to the viewer (seat offers,
// seat swap requests and addressed one-time invitations) and never another
// user's. Proven on PostgreSQL 17 against the previous definition from
// 20261217031100_home_game_floor.sql, so the migration's preimage check runs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261217153257_home_game_my_invitations.sql');
const floor = readFileSync(join(root, 'supabase/migrations/20261217031100_home_game_floor.sql'), 'utf8');
const previous = (() => {
  const start = floor.indexOf('CREATE OR REPLACE FUNCTION public.hg_my_nights(');
  const end = floor.indexOf('$function$', floor.indexOf('$function$', start) + 1) + '$function$'.length;
  return floor.slice(start, end) + ';';
})();

const me = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const host = '33333333-3333-4333-8333-333333333333';
const outsider = '44444444-4444-4444-8444-444444444444';
const group = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const closed = 'abababab-abab-4bab-8bab-abababababab';
const game = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const game2 = 'bcbcbcbc-bcbc-4cbc-8cbc-bcbcbcbcbcbc';
const table = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function tool(name) {
  return [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)]
    .filter(Boolean).find(existsSync);
}
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  return port;
}

test('hg_my_nights lists only the viewer\'s own open invitations on PostgreSQL 17', async () => {
  const base = process.env.HOME_GAMES_OWNER_POSTGRES_ROOT || scratchRoot();
  assert.ok(base && existsSync(base) && tool('initdb') && tool('pg_ctl') && tool('psql'), 'Required PostgreSQL tools/root must exist; no skipped proof');
  const scratch = mkdtempSync(join(base, 'run-')); const data = join(scratch, 'data');
  const port = await portNumber(); let started = false;
  const args = ['-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq'];
  const query = sql => execFileSync(tool('psql'), [...args,'-c',sql], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim();
  const apply = file => execFileSync(tool('psql'), [...args,'-f',file], { encoding:'utf8', stdio:['ignore','pipe','pipe'] });
  const nights = (id, compact = false) => JSON.parse(query(`SET ROLE authenticated; SET request.jwt.claim.sub='${id}'; SELECT hg_my_nights(${compact})`));
  try {
    execFileSync(tool('initdb'), ['-D',data,'-U','postgres','-A','trust','--no-locale','--encoding=UTF8'], {stdio:'ignore'});
    execFileSync(tool('pg_ctl'), ['-D',data,'-l',join(scratch,'postgres.log'),'-o',`-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,'-w','start'], {stdio:'ignore',env:postgresEnv()}); started=true;
    query(`CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE SCHEMA extensions; GRANT USAGE ON SCHEMA public TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      CREATE TABLE commander_home_groups(id uuid PRIMARY KEY,name text,owner_id uuid,is_active boolean,timezone text,club_code text);
      CREATE TABLE commander_home_games(id uuid PRIMARY KEY,group_id uuid,title text,host_id uuid,scheduled_date date,start_time time,end_time time,
        status text,game_type text,stakes text,timezone text);
      CREATE TABLE commander_home_members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,user_id uuid,status text,role text,banned_at timestamptz);
      CREATE TABLE commander_home_rsvps(game_id uuid,user_id uuid,response text,is_confirmed boolean,checked_in_at timestamptz);
      CREATE TABLE commander_home_game_tables(id uuid PRIMARY KEY,game_id uuid,table_number int,status text,max_seats int);
      CREATE TABLE commander_home_seat_reservations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),table_id uuid,user_id uuid,seat_number int,
        status text,is_guest boolean DEFAULT false,seat_event_id uuid);
      CREATE TABLE hg_seat_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),game_id uuid,user_id uuid,state text,offer_id uuid,offered_until timestamptz,
        table_id uuid,seat_number int);
      CREATE TABLE hg_ticket(reservation uuid,away_since timestamptz);
      CREATE TABLE friendships(user_id uuid,friend_id uuid,status text);
      CREATE TABLE hg_exchange(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),game_id uuid,initiator uuid,recipient uuid,old_table uuid,new_table uuid,
        old_seat int,new_seat int,created_at timestamptz DEFAULT now(),state text DEFAULT 'pending');
      CREATE TABLE hg_invitations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),group_id uuid,creator uuid,digest bytea,expires_at timestamptz,
        revoked boolean DEFAULT false,created_at timestamptz DEFAULT now(),redeemed boolean DEFAULT false);
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
      ${previous}
      INSERT INTO commander_home_groups VALUES('${group}','Friday','${host}',true,'America/Chicago','fri'),('${closed}','Gone','${host}',false,null,'gone');
      INSERT INTO commander_home_games VALUES('${game}','${group}','Friday Game',null,current_date+1,'19:00',null,'scheduled','nlh','1/2',null),
        ('${game2}','${closed}','Gone Game',null,current_date+1,'19:00',null,'scheduled','nlh','1/2',null);
      INSERT INTO commander_home_members(group_id,user_id,status,role) VALUES('${group}','${me}','approved','member'),('${group}','${other}','approved','member'),
        ('${group}','${host}','approved','owner'),('${closed}','${me}','approved','member');
      INSERT INTO commander_home_game_tables VALUES('${table}','${game}',1,'open_for_rsvp',9);`);
    const before = nights(me);
    assert.equal(before.invitations, undefined, 'the previous definition has no invitations');
    apply(migration);
    assert.deepEqual(nights(me).invitations, []);

    query(`INSERT INTO hg_seat_queue(game_id,user_id,state,offer_id,offered_until,table_id,seat_number) VALUES
      ('${game}','${me}','offered','99999999-0000-4000-8000-000000000001',now()+interval '5 minutes','${table}',4),
      ('${game}','${other}','offered','99999999-0000-4000-8000-000000000002',now()+interval '5 minutes','${table}',5),
      ('${game2}','${me}','offered','99999999-0000-4000-8000-000000000003',now()+interval '5 minutes',null,6);
      INSERT INTO hg_seat_queue(game_id,user_id,state,offer_id,offered_until) VALUES('${game}','${me}','offered','99999999-0000-4000-8000-000000000004',now()-interval '1 minute');
      INSERT INTO commander_home_seat_reservations(id,table_id,user_id,seat_number,status,seat_event_id) VALUES
        ('55555555-5555-4555-8555-555555555551','${table}','${other}',2,'reserved','${game}'),
        ('55555555-5555-4555-8555-555555555552','${table}','${me}',7,'reserved','${game}');
      INSERT INTO hg_exchange(id,game_id,initiator,recipient,old_table,new_table,old_seat,new_seat) VALUES
        ('66666666-6666-4666-8666-666666666661','${game}','55555555-5555-4555-8555-555555555551','55555555-5555-4555-8555-555555555552','${table}','${table}',2,7),
        ('66666666-6666-4666-8666-666666666662','${game}','55555555-5555-4555-8555-555555555552','55555555-5555-4555-8555-555555555551','${table}','${table}',7,2);
      INSERT INTO hg_exchange(id,game_id,initiator,recipient,old_table,new_table,old_seat,new_seat,created_at) VALUES
        ('66666666-6666-4666-8666-666666666663','${game}','55555555-5555-4555-8555-555555555551','55555555-5555-4555-8555-555555555552','${table}','${table}',2,7,now()-interval '11 minutes');`);
    const mine = nights(me).invitations;
    assert.deepEqual(mine.map(i => i.kind + ':' + i.id).sort(), [
      'seat_offer:99999999-0000-4000-8000-000000000001', 'seat_swap:66666666-6666-4666-8666-666666666661',
    ], 'own live offer and own incoming swap only; expired, inactive group and outgoing excluded');
    const offer = mine.find(i => i.kind === 'seat_offer');
    assert.equal(offer.table, 1); assert.equal(offer.seat, 4); assert.equal(offer.game, game); assert.equal(offer.name, 'Friday');
    assert.equal(mine.find(i => i.kind === 'seat_swap').seat, 2, 'the swap names the seat the viewer would move to');
    const theirs = nights(other).invitations;
    assert.deepEqual(theirs.map(i => i.id).sort(), ['66666666-6666-4666-8666-666666666662', '99999999-0000-4000-8000-000000000002']);
    assert.deepEqual(nights(outsider).invitations, [], 'a stranger sees nothing');
    assert.equal(nights(me, true).invitations, null, 'compact read stays light');

    query(`UPDATE commander_home_members SET banned_at=now() WHERE user_id='${me}' AND group_id='${group}'`);
    assert.deepEqual(nights(me).invitations, [], 'a banned member loses every invitation');
    query(`UPDATE commander_home_members SET banned_at=null WHERE user_id='${me}'`);

    // An addressee column (trust lane) is honoured without changing the function.
    query(`ALTER TABLE hg_invitations ADD COLUMN invitee uuid;
      INSERT INTO hg_invitations(group_id,creator,digest,expires_at,invitee) VALUES
        ('${group}','${host}','\\x01',now()+interval '1 day','${outsider}'),
        ('${group}','${host}','\\x02',now()+interval '1 day','${other}'),
        ('${group}','${host}','\\x03',now()-interval '1 day','${outsider}');
      INSERT INTO hg_invitations(group_id,creator,digest,expires_at,invitee,revoked) VALUES('${group}','${host}','\\x04',now()+interval '1 day','${outsider}',true);`);
    const addressed = nights(outsider).invitations;
    assert.equal(addressed.length, 1); assert.equal(addressed[0].kind, 'one_time'); assert.equal(addressed[0].name, 'Friday');
    assert.ok(!nights(other).invitations.some(i => i.kind === 'one_time'), 'an existing member is not shown a join invitation');
    assert.ok(!nights(me).invitations.some(i => i.kind === 'one_time'));
    assert.match(query(`SELECT string_agg(grantee,',' ORDER BY grantee) FROM information_schema.routine_privileges WHERE routine_name='hg_my_nights'`), /authenticated/);
    assert.doesNotMatch(query(`SELECT coalesce(string_agg(grantee,','),'') FROM information_schema.routine_privileges WHERE routine_name='hg_my_nights' AND grantee='anon'`), /anon/);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D',data,'-m','immediate','-w','stop'], {stdio:'ignore'});
    rmSync(scratch, { recursive:true, force:true });
  }
});
