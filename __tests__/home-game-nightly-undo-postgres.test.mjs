import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const tool = (name) => [process.env.PNM_POSTGRES_BIN && join(process.env.PNM_POSTGRES_BIN, name), process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
async function portNumber() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('one night of changes is put back word by word, and nothing a person did since is touched', async () => {
  const port = await portNumber();
  const scratch = mkdtempSync(join(tmpdir(), 'pnm-night-'));
  const data = join(scratch, 'db');
  const sql = (input) => execFileSync(tool('psql'), ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'], { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const asService = (input) => sql(`set role service_role; ${input}`);
  let started = false;
  try {
    execFileSync(tool('initdb'), ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(tool('pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'], { stdio: 'ignore', env: postgresEnv() });
    started = true;
    sql(`create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;
      create schema auth; create table auth.users(id uuid primary key, email text); insert into auth.users values ('${id(90)}', 'ana@example.com'), ('${id(91)}', 'vip-menu@probe.smarter.poker');
      create table public.bug_report_routing(id boolean primary key, recipient_user_id uuid); insert into public.bug_report_routing values (true, '${id(99)}');
      create table public.push_outbox(recipient_user_id uuid, title text, body text, url text, event text, tag text, status text, related_entity_id uuid, created_at timestamptz default now());
      create table public.pnm_game_imports(id uuid primary key, name text not null, city text, state text, status text not null, reviewed_by uuid, reviewed_at timestamptz, last_seen_at timestamptz, expires_at timestamptz, first_seen_at timestamptz default '2026-12-01',
        check (status = 'review' or reviewed_by is not null));
      create table public.pnm_game_contacts(listing_id uuid primary key references public.pnm_game_imports(id), phone text, email text, other_phone text, address text, lat double precision, lng double precision, check ((lat is null) = (lng is null)));
      create table public.pnm_game_taps(listing_id uuid references public.pnm_game_imports(id), day date, kind text not null constraint pnm_game_taps_kind_check check (kind in ('call','email','page','directions')), taps integer default 1, primary key (listing_id, day, kind));
      create table public.pnm_game_saves(user_id uuid, listing_id uuid, saved_at timestamptz default now(), reminded_on date);
      create table public.pnm_game_votes(listing_id uuid, user_id uuid, vote text, voted_at timestamptz default now());
      grant select, insert, update, delete on all tables in schema public to service_role;
      insert into public.pnm_game_imports values
       ${[1, 2, 3, 4, 5, 6].map((n) => `('${id(n)}', 'League At Bar ${n}, Monday 7:00 PM', 'Town', 'TX', 'published', '${id(80)}', null, '2026-12-20', '2027-01-20')`).join(',')};
      insert into public.pnm_game_contacts select id, '+13125550142', null, null, '1 Main St, Town, TX 75001', 30, -95 from public.pnm_game_imports;`);
    sql(readFileSync(join(root, 'supabase/migrations/20270102040500_home_game_nightly_undo_closures_and_alerts.sql'), 'utf8'));

    assert.equal(asService(`select public.pnm_game_nightly_begin('2027-01-02')`), '6');
    asService(`update public.pnm_game_imports set name = 'League At Bar 1, Monday 3:00 PM' where id = '${id(1)}';
      update public.pnm_game_contacts set address = '9 Wrong Ave, Town, TX 75001', lat = 31, lng = -96 where listing_id = '${id(2)}';
      update public.pnm_game_imports set expires_at = '2027-04-01', last_seen_at = '2027-01-02' where id = '${id(3)}';
      update public.pnm_game_contacts set phone = '+13125550199' where listing_id = '${id(4)}';
      update public.pnm_game_imports set name = 'League At Bar 5, Monday 3:00 PM' where id = '${id(5)}';
      insert into public.pnm_game_imports(id, name, city, state, status, reviewed_by, reviewed_at, last_seen_at, expires_at, first_seen_at) values ('${id(7)}', 'League At Bar 7, Monday 7:00 PM', 'Town', 'TX', 'published', '${id(80)}', null, now(), '2027-04-01', now());
      insert into public.pnm_game_contacts(listing_id, phone) values ('${id(7)}', '+13125550142');`);
    assert.equal(asService(`select public.pnm_game_nightly_finish('2027-01-02')`), '6', 'the bar nobody changed leaves no row');

    const said = JSON.parse(asService(`select public.pnm_game_nightly_changes('2027-01-02')`));
    assert.deepEqual(said.map((row) => [row.id.at(-1), row.added, Object.keys(row.changed || {})]), [['1', false, ['name']], ['2', false, ['address']], ['4', false, ['phone']], ['5', false, ['name']], ['7', true, []]], 'a game only seen again is not a change');
    assert.deepEqual(said[0].changed.name, ['League At Bar 1, Monday 7:00 PM', 'League At Bar 1, Monday 3:00 PM']);

    // The next morning staff fix one phone by hand, and hide one listing.
    asService(`update public.pnm_game_contacts set phone = '+13125550111' where listing_id = '${id(4)}'; update public.pnm_game_imports set status = 'suppressed' where id = '${id(5)}';`);
    assert.deepEqual(JSON.parse(asService(`select public.pnm_game_nightly_undo('2027-01-02')`)), { kept: 2, hidden: 1, put_back: 3 });
    const now = JSON.parse(sql(`select json_object_agg(right(i.id::text, 1), json_build_array(i.name, i.status, (i.expires_at at time zone 'UTC')::date, c.phone, c.address, c.lat)) from public.pnm_game_imports i join public.pnm_game_contacts c on c.listing_id = i.id`));
    assert.equal(now[1][0], 'League At Bar 1, Monday 7:00 PM');
    assert.deepEqual(now[2].slice(4), ['1 Main St, Town, TX 75001', 30], 'a street and its pin go back together');
    assert.equal(now[3][2], sql(`select ('2027-01-20'::timestamptz at time zone 'UTC')::date`));
    assert.equal(now[4][3], '+13125550111', 'what staff typed since is theirs');
    assert.deepEqual([now[5][1], now[5][0]], ['suppressed', 'League At Bar 5, Monday 3:00 PM'], 'a listing staff hid stays hidden');
    assert.equal(now[7][1], 'review', 'a listing added that night is hidden, never deleted');
    assert.deepEqual(JSON.parse(asService(`select public.pnm_game_nightly_undo('2027-01-02')`)), { kept: 2, hidden: 0, put_back: 0 }, 'a second press changes nothing more');

    const one = (what, n) => sql(`select ${what} from public.pnm_game_imports i left join public.pnm_game_contacts c on c.listing_id = i.id where i.id = '${id(n)}'`);
    assert.equal(one('reviewed_at is not null', 7), 't', 'the next run never publishes it again by itself');
    assert.equal(sql(`select start || ' ' || first_seen from public.pnm_game_start_hints where listing_id = '${id(1)}'`), '3:00 PM infinity', 'the start that was put back is not believed again');
    assert.equal(one('published_at is not null', 7), 't', 'the day players first saw it is written by the database');

    // A second run on a day that was undone can be undone again.
    asService(`select public.pnm_game_nightly_begin('2027-01-02'); update public.pnm_game_imports set name = 'League At Bar 6, Monday 2:00 PM' where id = '${id(6)}'; select public.pnm_game_nightly_finish('2027-01-02'); select public.pnm_game_nightly_undo('2027-01-02')`);
    assert.equal(one('name', 6), 'League At Bar 6, Monday 7:00 PM');

    // A street one night, its pin the next: undoing the first may not leave the pin without its street.
    asService(`update public.pnm_game_contacts set address = null, lat = null, lng = null where listing_id = '${id(6)}'; select public.pnm_game_nightly_begin('2027-01-03'); update public.pnm_game_contacts set address = '5 New St, Town, TX 75001' where listing_id = '${id(6)}';
      select public.pnm_game_nightly_finish('2027-01-03'); update public.pnm_game_contacts set lat = 40, lng = -80 where listing_id = '${id(6)}'`);
    assert.deepEqual(JSON.parse(asService(`select public.pnm_game_nightly_undo('2027-01-03')`)), { kept: 1, hidden: 0, put_back: 0 });
    assert.equal(one(`address || lat`, 6), '5 New St, Town, TX 7500140');

    // A run that was cut off has no last word, and can still be put back.
    asService(`select public.pnm_game_nightly_begin('2027-01-04'); update public.pnm_game_imports set name = 'League At Bar 6, Monday 1:00 PM' where id = '${id(6)}';
      insert into public.pnm_game_imports(id, name, city, state, status, reviewed_by, first_seen_at) values ('${id(8)}', 'League At Bar 8, Monday 7:00 PM', 'Town', 'TX', 'published', '${id(80)}', now())`);
    const night = (date) => JSON.parse(asService('select public.pnm_game_scorecard()')).nightly.find((row) => row.day === date);
    assert.equal(night('2027-01-04').cut_off, true, 'staff see a night that was cut off');
    for (const call of [`undo('2027-01-04')`, `begin('2027-01-04')`, `begin('2027-01-05')`]) assert.throws(() => asService('select public.pnm_game_nightly_' + call), /Still Running/, 'a run that may be alive is left alone');
    const died = (day) => asService(`update public.pnm_game_nightly set begun_at = begun_at - interval '7 minutes' where day = '${day}' and after is null; update public.pnm_game_imports set first_seen_at = first_seen_at - interval '7 minutes' where first_seen_at > now() - interval '7 minutes'`);
    died('2027-01-04');
    assert.deepEqual(JSON.parse(asService(`select public.pnm_game_nightly_undo('2027-01-04')`)), { kept: 0, hidden: 1, put_back: 1 });
    assert.deepEqual([one('name', 6), one('status', 8)], ['League At Bar 6, Monday 7:00 PM', 'review']);

    // Undone a day late, it leaves alone what staff and the next run did since.
    asService(`update public.pnm_game_imports set first_seen_at = '2026-12-01' where id = '${id(8)}'; select public.pnm_game_nightly_begin('2027-01-05'); update public.pnm_game_imports set name = 'League At Bar 6, Monday 1:00 PM' where id = '${id(6)}'`);
    asService(`update public.pnm_game_contacts set phone = '+13125550177' where listing_id = '${id(6)}'; update public.pnm_game_nightly set begun_at = now() - interval '1 day' where day = '2027-01-05';
      insert into public.pnm_game_imports(id, name, city, state, status, reviewed_by, first_seen_at) values ('${id(9)}', 'League By Hand, Monday 7:00 PM', 'Town', 'TX', 'published', '${id(80)}', now());
      select public.pnm_game_nightly_begin('2027-01-06'); update public.pnm_game_imports set expires_at = '2027-07-06' where id = '${id(3)}'; select public.pnm_game_nightly_finish('2027-01-06')`);
    asService(`select public.pnm_game_nightly_undo('2027-01-05')`);
    assert.deepEqual([one('name', 6), one('phone', 6), one('status', 9), one('expires_at::date', 3)], ['League At Bar 6, Monday 7:00 PM', '+13125550177', 'published', '2027-07-06']);

    // Cut off, then run again the same day: what the first run added is still its own. A person's yes since is not.
    const add = (n, status = 'review') => `insert into public.pnm_game_imports(id, name, city, state, status, reviewed_by, first_seen_at) values ('${id(n)}', 'League At Bar ${n}, Monday 7:00 PM', 'Town', 'TX', '${status}', ${status === 'review' ? 'null' : `'${id(80)}'`}, now());`;
    const yes = (n) => `update public.pnm_game_imports set status = 'published', reviewed_by = '${id(81)}', reviewed_at = now() where id = '${id(n)}';`;
    asService(`update public.pnm_game_imports set first_seen_at = '2026-12-01', status = 'review', reviewed_at = null, reviewed_by = null where id = '${id(8)}'; select public.pnm_game_nightly_begin('2027-01-08'); ${add(10, 'published')} ${add(11)}
      update public.pnm_game_imports set name = 'League At Bar 2, Monday 1:00 PM' where id = '${id(2)}'; update public.pnm_game_contacts set other_phone = '+13125550100' where listing_id = '${id(3)}'`);
    died('2027-01-08');
    asService(`${yes(8)} ${yes(11)} select public.pnm_game_nightly_begin('2027-01-08')`);
    assert.equal(asService(`select public.pnm_game_nightly_finish('2027-01-08')`), '3');
    assert.throws(() => asService(`select public.pnm_game_nightly_finish('2027-01-08')`), /never begun/, 'a night ends once');
    // Between two finished runs staff correct one address. The second run moves another bar and calls a date off.
    asService(`update public.pnm_game_contacts set address = '2 Right St, Town, TX 75001' where listing_id = '${id(2)}'; select public.pnm_game_nightly_begin('2027-01-08');
      update public.pnm_game_imports set name = 'League At Bar 1, Monday 1:00 PM' where id = '${id(1)}'; insert into public.pnm_game_closures values ('${id(1)}', '2027-01-11', now()), ('${id(2)}', '2027-01-11', '2027-01-01'); select public.pnm_game_nightly_finish('2027-01-08')`);
    assert.deepEqual(JSON.parse(asService(`select public.pnm_game_nightly_undo('2027-01-08')`)), { kept: 0, hidden: 1, put_back: 3 });
    assert.deepEqual([one('name', 1), one('name', 2), one('address', 2), one('status', 8), one('status', 10), one('status', 11), one('coalesce(other_phone, 0::text)', 3)],
      ['League At Bar 1, Monday 7:00 PM', 'League At Bar 2, Monday 7:00 PM', '2 Right St, Town, TX 75001', 'published', 'review', 'published', '0']);
    assert.equal(sql(`select string_agg(right(listing_id::text, 1), '') from public.pnm_game_closures`), '2', 'only the dates that run called off are open again');

    assert.throws(() => asService(`select public.pnm_game_nightly_finish('2027-01-07')`), /never begun/);
    asService(`select public.pnm_game_nightly_begin('2027-01-20')`);
    assert.equal(sql(`select count(*) from public.pnm_game_nightly where day = '2027-01-02'`), '0', 'fourteen days are kept');

    asService(`select public.pnm_game_gap('OK', ' tulsa '); select public.pnm_game_gap('OK', 'Tulsa'); insert into public.pnm_game_taps values ('${id(1)}', (now() at time zone 'America/Chicago')::date, 'view', 4), ('${id(1)}', (now() at time zone 'America/Chicago')::date, 'call', 2)`);
    const card = JSON.parse(asService('select public.pnm_game_scorecard()'));
    assert.equal(card.weeks.length, 8);
    assert.deepEqual(card.weeks[0].used, { gap: 2, call: 2, view: 4 });
    assert.deepEqual([card.gaps, card.towns], [[{ city: 'Tulsa', state: 'OK', searches: 2 }], [{ city: 'Town', state: 'TX', views: 4, reached: 2 }]]);
    for (const role of ['anon', 'authenticated']) {
      assert.throws(() => sql(`set role ${role}; select public.pnm_game_nightly_undo('2027-01-20')`), /permission denied/);
      for (const table of ['pnm_game_nightly', 'pnm_league_reads', 'pnm_game_closures', 'pnm_game_area_alerts', 'pnm_game_visits', 'pnm_game_gaps', 'pnm_game_start_hints', 'pnm_game_going', 'pnm_game_player_settings']) assert.throws(() => sql(`set role ${role}; select * from public.${table}`), /permission denied/);
    }
    assert.throws(() => asService(`insert into public.pnm_game_visits(listing_id, user_id, went_on, photo_url) values ('${id(1)}', '${id(90)}', '2027-01-04', 'https://x.example/a.webp')`), /check constraint/, 'a photo always has a review state');

    // The nobody-reads-it failure: a waiting photo tells staff once an hour, and a test player's never does.
    const visit = (user, day) => asService(`insert into public.pnm_game_visits(listing_id, user_id, went_on) values ('${id(1)}', '${user}', '${day}'); update public.pnm_game_visits set photo_url = 'https://x.example/a.webp', photo_status = 'review' where user_id = '${user}' and went_on = '${day}'`);
    visit(id(91), '2027-01-04');
    assert.equal(sql('select count(*) from public.push_outbox'), '0');
    visit(id(90), '2027-01-04'); visit(id(90), '2027-01-11');
    assert.equal(sql(`select string_agg(title || ' ' || url, ',') from public.push_outbox`), 'A Poker Night Photo Is Waiting /admin/venue-reports#photos');
    assert.throws(() => asService(`insert into public.pnm_game_visits(listing_id, user_id, went_on) values ('${id(1)}', '${id(90)}', '2027-01-11')`), /duplicate key/);
  } finally {
    if (started) execFileSync(tool('pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
