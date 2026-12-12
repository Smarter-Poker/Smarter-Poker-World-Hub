// Production Alerts: an owner page from Club Arena's owner page route is never
// pushed to the owner's phone, whatever title it carries (Dan, 2026-10-09 and
// 2026-10-31). Regression for 20261201221500: the push guard classified by a
// title list and discarded the notification's data, so every new owner page
// kind ('Unintended Delay Between Hands', 'Merged Migration Not Installed',
// 'Engine Update Missed At 4 AM', '4 AM Engine Update At Risk') reached the
// phone. Fails on the production preimage, passes after the migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import net from 'node:net';
import { scratchRoot, postgresEnv } from './helpers/postgres-scratch.mjs';
import { isPlatformAlert, isRoutedToProductionAlerts, mayDeliverNotification, OWNER_REAL_ALERT_SOURCE } from '../src/lib/notifications/deliveryPolicy.mjs';
import { isVisibleNotification } from '../src/lib/notificationVisibility.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261201221500_owner_real_alert_source_is_never_pushed.sql');
const preimage = join(root, '__tests__/fixtures/owner-real-alert-source/preimage-20261201.sql');
const owner = '47965354-0e56-43ef-931c-ddaab82af765';
const player = '11111111-1111-4111-8111-111111111111';
const OWNER_PAGE_TITLES = ['Unintended Delay Between Hands', 'Merged Migration Not Installed', 'Engine Update Missed At 4 AM',
  '4 AM Engine Update At Risk', 'A Title Club Arena Has Not Invented Yet'];
const data = { source: 'owner-real-alert', kind: 'hand_delay', alert: 'fn_ca_hand_gap_watch' };

test('JavaScript mirror: owner-real-alert source routes to Production Alerts, in-app row stays visible', () => {
  assert.equal(OWNER_REAL_ALERT_SOURCE, 'owner-real-alert');
  for (const title of OWNER_PAGE_TITLES) {
    const row = { type: 'system', title, data };
    assert.equal(isPlatformAlert(row), true, title);
    assert.equal(isRoutedToProductionAlerts(row), true, `${title} is never pushed`);
    assert.equal(mayDeliverNotification(player, row), false, `${title} never reaches another account`);
    assert.equal(isVisibleNotification({ id: 'x', ...row }, owner), true, `${title} stays in the owner's in-app list (2026-10-31)`);
  }
  for (const row of [
    { type: 'system', title: 'Weekly Rakeback: Statements Sent (4 Of 4 Clubs)', data: { source: 'weekly-payout-owner-update' } },
    { type: 'system', title: 'Daily Digest: 3 Signups', data: { _push: 'none' } },
    { type: 'new_message', title: 'Message', data },
  ]) assert.equal(isRoutedToProductionAlerts(row), false, row.title);
});

test('real PostgreSQL: the push guard reads the source notification and skips every owner page', async () => {
  const bin = process.env.PG17_BINDIR || ['/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin'].find(existsSync);
  assert.ok(bin && existsSync(join(bin, 'initdb')), 'PostgreSQL binaries are required');
  const base = scratchRoot('NOTIFICATION_POLICY_POSTGRES_ROOT');
  assert.ok(base && existsSync(base), 'A writable PostgreSQL scratch directory is required');
  const scratch = mkdtempSync(join(base, 'owner-page-pg-')); const pgdata = join(scratch, 'data');
  const server = net.createServer(); await new Promise(done => server.listen(0, '127.0.0.1', done));
  const port = server.address().port; await new Promise(done => server.close(done));
  const args = ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'];
  const q = sql => execFileSync(join(bin, 'psql'), [...args, '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const file = f => execFileSync(join(bin, 'psql'), [...args, '-f', f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  let started = false;
  const page = (user, title, json = JSON.stringify(data)) => q(`INSERT INTO notifications(user_id,type,title,data) VALUES('${user}','system','${title.replace(/'/g, "''")}','${json}'::jsonb)`);
  const pushes = () => q(`SELECT string_agg(title||'='||status||':'||coalesce(failure_reason,''),'|' ORDER BY title) FROM push_outbox`);
  try {
    execFileSync(join(bin, 'initdb'), ['-D', pgdata, '-U', 'postgres', '-A', 'trust', '--no-locale'], { stdio: 'pipe' });
    execFileSync(join(bin, 'pg_ctl'), ['-D', pgdata, '-l', join(scratch, 'postgres.log'), '-o', `-p ${port} -h 127.0.0.1 -k ''`, '-w', 'start'], { stdio: 'pipe', env: postgresEnv() });
    started = true;
    q(`CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb,created_at timestamptz DEFAULT now());
       CREATE TABLE public.push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),recipient_user_id uuid,title text,event text,status text,claimed_at timestamptz,failure_reason text,related_entity_id uuid);
       CREATE FUNCTION public.mirror() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
         INSERT INTO public.push_outbox(recipient_user_id,title,event,status,related_entity_id) VALUES(NEW.user_id,NEW.title,NEW.type,'pending',NEW.id); RETURN NEW; END $$;
       CREATE TRIGGER mirror AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.mirror();`);
    file(preimage);
    q('CREATE TRIGGER aa_platform_push_recipient_guard BEFORE INSERT OR UPDATE ON public.push_outbox FOR EACH ROW EXECUTE FUNCTION public.fn_platform_push_recipient_guard()');

    page(owner, 'Unintended Delay Between Hands');
    assert.equal(pushes(), 'Unintended Delay Between Hands=pending:', 'pre-fix: the owner page is queued for the phone (the defect)');
    q('TRUNCATE notifications, push_outbox');

    file(migration);
    for (const title of OWNER_PAGE_TITLES) page(owner, title);
    page(owner, 'Weekly Rakeback: Statements Sent', '{"source":"weekly-payout-owner-update"}');
    page(owner, 'Push Health Alert', '{}');
    q(`INSERT INTO push_outbox(recipient_user_id,title,event,status) VALUES('${owner}','Unrelated Business Push','system','pending')`);
    const rows = Object.fromEntries(pushes().split('|').map(r => r.split('=')));
    for (const title of OWNER_PAGE_TITLES) assert.equal(rows[title], 'skipped:routed_to_production_alerts', title);
    assert.equal(rows['Weekly Rakeback: Statements Sent'], 'pending:', 'approved business notice still pushes');
    assert.equal(rows['Push Health Alert'], 'pending:', 'device-health notice still pushes');
    assert.equal(rows['Unrelated Business Push'], 'pending:', 'a push with no source notification keeps the old behaviour');
    q(`UPDATE push_outbox SET status='pending' WHERE title='Unintended Delay Between Hands'`);
    assert.equal(q(`SELECT status FROM push_outbox WHERE title='Unintended Delay Between Hands'`), 'skipped', 'an update cannot re-enable the push');
    assert.equal(q(`SELECT count(*) FROM notifications WHERE user_id='${owner}' AND data->>'source'='owner-real-alert'`), String(OWNER_PAGE_TITLES.length), 'in-app rows are kept');

    const before = q(`SELECT md5(pg_get_functiondef('public.fn_is_platform_operational_alert(text,text,jsonb)'::regprocedure))||md5(pg_get_functiondef('public.fn_platform_push_recipient_guard()'::regprocedure))`);
    file(migration);
    assert.equal(q(`SELECT md5(pg_get_functiondef('public.fn_is_platform_operational_alert(text,text,jsonb)'::regprocedure))||md5(pg_get_functiondef('public.fn_platform_push_recipient_guard()'::regprocedure))`), before, 'replay is a no-op');
    assert.match(readFileSync(migration, 'utf8'), /^-- @live-proof: /, 'the migration carries its live proof');
  } finally {
    if (started) execFileSync(join(bin, 'pg_ctl'), ['-D', pgdata, '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
