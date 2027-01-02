/**
 * A news headline is not a charity event (2027-01-02).
 *
 * 14 headlines were public on smarter.poker/charity as events of real charities, every one with the
 * same invented goal, buy-in, sponsorship and player count. The job that wrote them runs every hour,
 * so the rule lives in the table. This runs the real migration file on a real PostgreSQL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MIGRATION = readFileSync(new URL(
  '../supabase/migrations/20270102162039_an_unclaimed_charity_listing_is_public_only_when_its_date_is.sql',
  import.meta.url), 'utf8');

function binDir() {
  const probe = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8' });
  if (probe.status === 0 && spawnSync(join(probe.stdout.trim(), 'initdb'), ['--version']).status === 0) return probe.stdout.trim();
  for (const v of ['18', '17', '16', '15', '14']) {
    const dir = `/usr/lib/postgresql/${v}/bin`;
    if (spawnSync(join(dir, 'initdb'), ['--version']).status === 0) return dir;
  }
  return null;
}
const BIN = binDir();
const isRoot = process.getuid?.() === 0;
const skip = BIN ? false : 'PostgreSQL is not installed here';

const COLS = 'slug, table_code, organization_name, event_title, listing_origin, is_public, event_date, event_date_source_url, suggested_buyin_dollars';
const insert = (code, v) => `INSERT INTO public.growth_charity_events (${COLS}) VALUES ('${code}', '${code}', ${v});`;

test('a listing nobody claimed is public only when its date was stated', { skip }, () => {
  const dir = mkdtempSync(join(process.env.PG_SCRATCH_PARENT || tmpdir(), 'charity-'));
  const run = (cmd, args, input) => {
    const [c, a] = isRoot ? ['runuser', ['-u', 'postgres', '--', join(BIN, cmd), ...args]] : [join(BIN, cmd), args];
    return spawnSync(c, a, { encoding: 'utf8', input });
  };
  try {
    chmodSync(dir, 0o777);
    if (isRoot) execFileSync('chown', ['postgres', dir]);
    const data = join(dir, 'd');
    assert.equal(run('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres']).status, 0);
    assert.equal(run('pg_ctl', ['-D', data, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''`, 'start']).status, 0);
    const psql = (sql) => run('psql', ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], sql);
    const ok = (sql) => { const r = psql(sql); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    const refused = (sql, name) => { const r = psql(sql); assert.notEqual(r.status, 0, `accepted: ${sql}`); assert.match(r.stderr, name); };

    // The table as production had it: the figures NOT NULL, with made-up defaults.
    ok(`CREATE TABLE public.growth_charity_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, table_code text NOT NULL UNIQUE,
      organizer_lead_id uuid, organization_name text NOT NULL, event_title text NOT NULL, event_date date,
      target_raise_dollars integer NOT NULL DEFAULT 5000, suggested_buyin_dollars integer NOT NULL DEFAULT 100,
      table_sponsor_dollars integer NOT NULL DEFAULT 250, expected_players integer NOT NULL DEFAULT 60,
      duration_hours numeric(4,1) NOT NULL DEFAULT 3.5, rsvp_player_count integer NOT NULL DEFAULT 0,
      sponsor_pledge_count integer NOT NULL DEFAULT 0, is_public boolean NOT NULL DEFAULT true,
      updated_at timestamptz NOT NULL DEFAULT now(), listing_origin text NOT NULL DEFAULT 'organizer_verified', claimed_at timestamptz);
      INSERT INTO public.growth_charity_events (slug, table_code, organization_name, event_title, listing_origin)
        VALUES ('headline', 'CH-A', 'Ante4Autism', 'Ante4Autism Poker Tournament adds, renews sponsors.', 'public_unclaimed');
      INSERT INTO public.growth_charity_events (slug, table_code, organization_name, event_title)
        VALUES ('real', 'CH-B', 'A Real Charity', 'Our Poker Night');`);
    ok(MIGRATION);

    assert.equal(ok(`SELECT is_public, target_raise_dollars IS NULL, suggested_buyin_dollars IS NULL, table_sponsor_dollars IS NULL,
      expected_players IS NULL, duration_hours IS NULL FROM public.growth_charity_events WHERE slug = 'headline'`), 'f|t|t|t|t|t',
    'the headline is unpublished and its invented figures are gone');
    assert.equal(ok(`SELECT is_public, target_raise_dollars, suggested_buyin_dollars FROM public.growth_charity_events WHERE slug = 'real'`),
      't|5000|100', 'an organizer\'s own listing is untouched');

    // What the hourly job does: put the old row back, or write a new one.
    const rule = /growth_charity_events_unclaimed_public_is_stated/;
    refused(`UPDATE public.growth_charity_events SET is_public = true WHERE slug = 'headline';`, rule);
    refused(insert('n1', `'Some Charity', 'Some Charity Night', 'public_unclaimed', true, NULL, NULL, NULL`), rule);
    // A date nobody can point to is a date the code made up.
    refused(insert('n2', `'Some Charity', 'Some Charity Night', 'public_unclaimed', true, '2027-03-15', NULL, NULL`), rule);
    refused(insert('n3', `'Some Charity', 'Some Charity Night', 'public_unclaimed', true, '2027-03-15', 'guess', NULL`), rule);
    // The organization is the headline.
    refused(insert('n4', `'Candidate Makes Final Table', 'Candidate Makes Final Table.', 'public_unclaimed', true, '2027-03-15', 'https://example.org/a', NULL`), rule);
    refused(insert('n5', `'Some Charity', 'Some Charity Night', 'public_unclaimed', false, NULL, NULL, 100`), /growth_charity_events_unclaimed_has_no_figures/);

    ok(insert('s1', `'Some Charity', 'Some Charity Night', 'public_unclaimed', true, '2027-03-15', 'https://example.org/a', NULL`));
    ok(insert('o1', `'Own Charity', 'Own Night', 'organizer_verified', true, NULL, NULL, 75`));
    assert.equal(ok(`SELECT target_raise_dollars IS NULL, suggested_buyin_dollars, expected_players IS NULL FROM public.growth_charity_events WHERE slug = 'o1'`),
      't|75|t', 'what the organizer did not state stays empty');
    run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
