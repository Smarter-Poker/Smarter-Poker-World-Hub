// The review form asked for category stars no column held, the "How was the
// game?" reminder opened a page that does not exist, and the author of a
// review hidden by moderation could unhide it. Each defect is shown on
// production's own functions first, then the migration is installed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';

const root = resolve(import.meta.dirname, '..');
const migrations = join(root, 'supabase/migrations');
const migration = join(migrations, readdirSync(migrations).find((f) => f.endsWith('_home_game_review_category_stars_and_reminder_link.sql')));
const snapshot = readFileSync(join(migrations, 'ZZZZ_snapshot_home_games_schema.sql'), 'utf8');
function live(name) {
  const source = snapshot;
  const at = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(at >= 0, `${name} is in its source`);
  const open = source.indexOf('AS $function$', at) + 'AS $function$'.length;
  return `${source.slice(at, source.indexOf('$function$', open) + '$function$'.length)};`;
}
const tool = (name) => [process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
  join('/opt/homebrew/opt/postgresql@17/bin', name), join('/usr/lib/postgresql/17/bin', name)].filter(Boolean).find(existsSync);
async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOST = id(1), ANA = id(2);
const GROUP = id(101), GAME = id(201), NEXT = id(202);

const SCHEMA = `
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TABLE public.commander_home_games(id uuid PRIMARY KEY, group_id uuid, host_id uuid, title text, status text, scheduled_date date, updated_at timestamptz);
CREATE TABLE public.commander_home_rsvps(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid, user_id uuid, checked_in_at timestamptz, review_prompt_sent_at timestamptz);
CREATE TABLE public.social_pages(slug text, linked_entity_type text, linked_entity_id text);
CREATE TABLE public.sent(user_id uuid, type text, link text);
CREATE FUNCTION public.fn_emit_home_notification(u uuid, t text, title text, message text, link text, data jsonb, pref text DEFAULT NULL) RETURNS void
 LANGUAGE sql AS $$INSERT INTO public.sent VALUES(u, t, link)$$;
CREATE TABLE public.commander_home_game_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid NOT NULL, reviewer_id uuid NOT NULL,
 rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5), review_text text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 is_edited boolean NOT NULL DEFAULT false, is_hidden boolean NOT NULL DEFAULT false, hidden_at timestamptz, hidden_by uuid, hidden_reason text, UNIQUE(game_id, reviewer_id));
ALTER TABLE public.commander_home_game_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY s ON public.commander_home_game_reviews FOR SELECT USING (reviewer_id = auth.uid());
CREATE POLICY u ON public.commander_home_game_reviews FOR UPDATE USING (reviewer_id = auth.uid()) WITH CHECK (reviewer_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.commander_home_game_reviews TO authenticated, service_role;
${live('fn_enforce_home_game_reviews_edit_integrity')}
${live('fn_home_game_recap_prompt')}
CREATE TRIGGER trg_enforce_home_game_reviews_edit_integrity BEFORE UPDATE ON public.commander_home_game_reviews
 FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_home_game_reviews_edit_integrity();
INSERT INTO public.social_pages VALUES('friday-room','home_group','${GROUP}');
INSERT INTO public.commander_home_games VALUES('${GAME}','${GROUP}','${HOST}','Friday','completed',current_date-1,now()-interval '1 day'),
 ('${NEXT}','${GROUP}','${HOST}','Saturday','completed',current_date-1,now()-interval '1 day');
INSERT INTO public.commander_home_rsvps(game_id,user_id,checked_in_at) VALUES('${GAME}','${ANA}',now());
INSERT INTO public.commander_home_game_reviews(game_id,reviewer_id,rating) VALUES('${GAME}','${ANA}',2);`;

test('category stars are stored, the reminder opens the form, and a hidden review stays hidden', { timeout: 120000 }, async (t) => {
  assert.ok(tool('initdb'), 'PostgreSQL 17 is required');
  const dir = mkdtempSync(join(scratchRoot(), 'hg-review-stars-'));
  const port = await freePort();
  const env = postgresEnv();
  execFileSync(tool('initdb'), ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-w', '-o', `-p ${port} -h 127.0.0.1 -k ${dir}`, '-l', join(dir, 'log'), 'start'], { env, stdio: 'pipe' });
  t.after(() => {
    execFileSync(tool('pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' });
    rmSync(dir, { recursive: true, force: true });
  });
  const psql = (input) => execFileSync(tool('psql'), ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'], { env, input, encoding: 'utf8' }).trim();
  const as = (user, sql, role = 'authenticated') => psql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${user}',true), set_config('request.jwt.claim.role','${role}',true) \\g /dev/null
SET LOCAL ROLE ${role}; ${sql}; COMMIT;`);
  const review = () => JSON.parse(psql(`SELECT to_jsonb(r) FROM public.commander_home_game_reviews r WHERE game_id='${GAME}'`));
  const edit = (set, user = ANA, role) => as(user, `UPDATE public.commander_home_game_reviews SET ${set} WHERE game_id='${GAME}'`, role);
  const hide = () => psql(`UPDATE public.commander_home_game_reviews SET is_hidden=true, hidden_at=now(), hidden_by='${HOST}', hidden_reason='abuse'`);
  psql(SCHEMA);

  // The defects, on production's functions as they were.
  hide();
  edit('is_hidden=false');
  assert.equal(review().is_hidden, false, 'without the guard an author unhides their own review');
  psql(`UPDATE public.commander_home_rsvps SET review_prompt_sent_at=NULL WHERE game_id='${GAME}'; DELETE FROM public.commander_home_game_reviews; SELECT public.fn_home_game_recap_prompt()`);
  assert.equal(psql(`SELECT link FROM public.sent`), `/hub/home-games/friday-room/games/${GAME}`, 'the reminder used to open a page that does not exist');
  psql(`DELETE FROM public.sent; UPDATE public.commander_home_rsvps SET review_prompt_sent_at=NULL`);

  psql(readFileSync(migration, 'utf8'));
  assert.equal(psql(`SELECT count(*) FROM public.sent`), '0', 'installing sends nobody a reminder');

  psql(`SELECT public.fn_home_game_recap_prompt()`);
  assert.equal(psql(`SELECT link FROM public.sent`), `/hub/commander/home-games/${GROUP}?review=${GAME}`);
  assert.ok(existsSync(join(root, 'pages/hub/commander/home-games/[id].js')), 'the page the reminder opens exists');

  // Optional, whole stars, 1 to 5.
  as(ANA, `INSERT INTO public.commander_home_game_reviews(game_id,reviewer_id,rating,game_quality,host_rating) VALUES('${GAME}','${ANA}',4,5,3)`, 'service_role');
  assert.deepEqual([review().game_quality, review().host_rating, review().location_rating, review().is_edited], [5, 3, null, false]);
  for (const column of ['game_quality', 'host_rating', 'location_rating'])
    for (const stars of [0, 6]) assert.throws(() => edit(`${column}=${stars}`), /violates check constraint/);

  // A changed category star is an edit, like the overall rating.
  edit('location_rating=2');
  assert.deepEqual([review().location_rating, review().is_edited], [2, true]);

  // Moderation still hides; the author cannot undo it or touch its record.
  hide();
  for (const set of ['is_hidden=false', 'hidden_reason=NULL', `hidden_by='${ANA}'`, 'hidden_at=NULL'])
    assert.throws(() => edit(set), /SYSTEM_ONLY_FIELD/);
  assert.equal(review().is_hidden, true);
  edit("review_text='Still Mine To Edit'");
  assert.equal(review().review_text, 'Still Mine To Edit');
  edit('is_hidden=false', HOST, 'service_role');
  assert.equal(review().is_hidden, false, 'the server may restore a review');
});
