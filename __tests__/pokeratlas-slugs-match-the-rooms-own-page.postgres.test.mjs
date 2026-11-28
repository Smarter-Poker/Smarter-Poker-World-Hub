// Listed rooms carry the PokerAtlas slug of their own page, and only with proof.
//
// 20261128170000 .. 20261128170500 (pokeratlas_slug_fix_1 .. _6)
//   110 listed rows had a pokeratlas_slug that differs from the slug in their
//   own pokeratlas_url. A URL alone is not proof (row 1948's URL was another
//   room's), so a slug is corrected only when PokerAtlas itself names the
//   room at that slug: the saved catalog's venue_name, or the slug map's name
//   (data/pokeratlas-slug-map.json), under the tournament daemon's own
//   room-identity rule. 88 rows are corrected (6 of them after retiring the
//   hidden stub that held the slug); 22 are left untouched and listed.
//   The fix is six small migrations (the owner's client cancels large ones):
//   staging tables, two halves of the list, stub retirement, slugs and games,
//   drop staging. Each refuses to run out of order or twice.
//
// The source checks always run. The behaviour checks run the parts, exactly
// as they are sent (comment and blank lines stripped), on a scratch
// PostgreSQL cluster when PostgreSQL 16/17 binaries are installed and the
// test is not running as root; otherwise they skip.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const repoRoot = resolve(import.meta.dirname, '..');
const PART_FILES = [
  '20261128171031_pokeratlas_slug_fix_1_staging.sql',
  '20261128171102_pokeratlas_slug_fix_2_corrections_a.sql',
  '20261128171133_pokeratlas_slug_fix_3_corrections_b.sql',
  '20261128171211_pokeratlas_slug_fix_4_retire_stubs.sql',
  '20261128182240_pokeratlas_slug_fix_5_slugs_and_games.sql',
  '20261128182358_pokeratlas_slug_fix_6_drop_staging.sql',
].map((f) => join(repoRoot, 'supabase/migrations', f));
const identityPath = join(repoRoot, 'supabase/migrations/20260907032000_pokeratlas_derived_venue_identity_contract.sql');
const slugMapPath = join(repoRoot, 'data/pokeratlas-slug-map.json');
const PARTS = PART_FILES.map((f) => readFileSync(f, 'utf8'));
// What is sent: comment lines and blank lines removed.
const strip = (sql) => sql.split('\n').filter((l) => !/^\s*--/.test(l) && !/^\s*$/.test(l)).join('\n') + '\n';
const SENT = PARTS.map(strip);
const activeSql = SENT.join('\n');

// --- The rule, exactly as scripts/tournament-schedule-daemon.py applies it ---
const STOP = new Set(['the', 'and', 'casino', 'poker', 'room', 'club', 'card', 'house', 'hotel', 'resort', 'at', 'in', 'of']);
const tokens = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
  .filter((w) => w.length >= 3 || (/^\d+$/.test(w) && w.length >= 2)).filter((w) => !STOP.has(w)));
function sameRoom(rowName, candidate) {
  const want = tokens(rowName);
  if (!want.size) return false;
  const need = want.size === 1 ? 1 : Math.max(2, Math.floor((want.size * 3 + 3) / 4));
  const have = tokens(candidate);
  let n = 0;
  for (const t of want) if (have.has(t)) n += 1;
  return n >= need;
}

// --- The literal lists in the migration ---
function sqlTuple(line) {
  const out = [];
  const re = /\s*(NULL|-?\d+(?:\.\d+)?|'(?:[^']|'')*')\s*(?:,|\)\s*[,;]?\s*$)/y;
  let i = line.indexOf('(') + 1;
  re.lastIndex = i;
  let m;
  while ((m = re.exec(line))) {
    const v = m[1];
    out.push(v === 'NULL' ? null : v.startsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : Number(v));
    if (re.lastIndex >= line.length) break;
  }
  return out;
}
const matchBlock = SENT[1] + SENT[2];
const MATCH = matchBlock.split('\n').filter((l) => /^\s+\(\d+, /.test(l)).map(sqlTuple)
  .map(([id, name, oldSlug, newSlug, catalogName, mapName]) => ({ id, name, oldSlug, newSlug, catalogName, mapName }));
const stubBlock = SENT[0];
const STUBS = [...stubBlock.matchAll(/\((\d+), (\d+), '([^']+)', '([^']+)', '([A-Z]{2})', '([^']+)',/g)]
  .map(([, stub, canonical, name, city, state, slug]) => ({ stub: +stub, canonical: +canonical, name, city, state, slug }));

// The 22 rows the probe could not prove (live values read 2026-11-28 16:48 UTC).
const UNPROVABLE = [
  [1829, 'Texas Card House Austin', 'TX', 'texas-card-house-austin-austin', 'texas-card-house-austin', null],
  [1830, 'Texas Card House Dallas', 'TX', 'texas-card-house-dallas-dallas', 'texas-card-house-dallas', null],
  [1981, "Momo's Poker Room", 'MI', 'momos-poker-room-taylor', 'momos-taylor', null],
  [1993, 'Peppermill Resort Spa Casino', 'NV', 'peppermill-resort-spa-casino-reno', 'peppermill-reno', 'Peppermill Casino'],
  [2177, 'Harveys Lake Tahoe', 'NV', null, 'harveys-lake-tahoe-stateline', null],
  [2222, 'Black Oak Casino', 'CA', null, 'black-oak-casino-tuolumne', null],
  [2274, 'Dallas Poker Room', 'TX', null, 'shuffle-214-dallas', 'Shuffle 214'],
  [2281, 'SA Poker Club', 'TX', null, 'sa-card-house-san-antonio', 'SA Card House'],
  [2286, 'Corpus Christi Poker', 'TX', null, 'ace-1-social-club-corpus-christi', null],
  [2417, 'Offsuit Poker Lounge', 'TX', null, 'offsuit-poker-lounge-houston', null],
  [2418, 'Paramount Social Club', 'TX', null, 'paramount-social-club-houston', null],
  [2421, 'Stars Poker Club', 'TX', null, 'stars-poker-club-houston', null],
  [2439, 'Palace Poker Grand Prairie', 'TX', 'palace-poker-grand-prairie-grand-prairie', 'palace-poker-grand-prairie', 'Palace Poker'],
  [2473, 'Route 66 Casino', 'NM', null, 'route-66-casino-albuquerque', null],
  [2485, 'Ho-Chunk Gaming Madison', 'WI', null, 'ho-chunk-madison', null],
  [2488, 'Coeur d Alene Casino', 'ID', null, 'coeur-dalene-casino-worley', null],
  [2489, 'Gray Wolf Peak Casino', 'MT', null, '93-casino-liquor-eureka', '93 Casino & Liquor'],
  [2497, 'Dover Downs', 'DE', 'dover-downs-dover', 'dover-downs', null],
  [3372, 'Sands Bethlehem', 'PA', 'sands-bethlehem-bethlehem', 'wind-creek-bethlehem', 'Wind Creek Bethlehem'],
  [3400, 'Seven Feathers Casino Resort', 'OR', 'seven-feathers-casino-resort-canyonville', 'seven-feathers-canyonville', null],
  [3416, 'San Manuel', 'CA', 'san-manuel-highland', 'san-manuel-casino-highland', null],
  [3424, 'Resorts Casino', 'NJ', 'resorts-casino-atlantic-city', 'resorts-atlantic-city', null],
].map(([id, name, state, oldSlug, urlSlug, catalogName]) => ({ id, name, state, oldSlug, urlSlug, catalogName }));

const STATE_PAGES = {
  arizona: 'AZ', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', louisiana: 'LA', maryland: 'MD', michigan: 'MI', minnesota: 'MN', mississippi: 'MS',
  montana: 'MT', nevada: 'NV', 'las-vegas-nevada': 'NV', 'new-jersey': 'NJ', 'new-mexico': 'NM', 'new-york': 'NY',
  'north-carolina': 'NC', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', texas: 'TX', virginia: 'VA',
  washington: 'WA', 'west-virginia': 'WV', wisconsin: 'WI',
};
const slugMap = JSON.parse(readFileSync(slugMapPath, 'utf8')).venues;
const mapEntries = (slug) => slugMap.filter((v) => v.slug === slug).map((v) => ({
  name: String(v.name).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(),
  pageState: STATE_PAGES[String(v.discovered_from || '').split('/').pop()] || null,
}));

test('the migration lists 88 corrections and 6 stub retirements, every one proved by PokerAtlas', () => {
  assert.equal(MATCH.length, 88, 'parsed the 88 VALUES rows');
  assert.equal(new Set(MATCH.map((r) => r.id)).size, 88);
  assert.equal(new Set(MATCH.map((r) => r.newSlug)).size, 88);
  assert.equal(MATCH.filter((r) => r.catalogName).length, 84);
  assert.deepEqual(MATCH.filter((r) => !r.catalogName).map((r) => r.id), [1842, 1969, 1980, 2263]);
  for (const r of MATCH) {
    assert.notEqual(r.oldSlug, r.newSlug, `${r.id} changes`);
    if (r.catalogName) assert.ok(sameRoom(r.name, r.catalogName), `${r.id} ${r.name} vs catalog ${r.catalogName}`);
    const entries = mapEntries(r.newSlug);
    assert.ok(entries.some((e) => e.name === r.mapName), `${r.id} slug-map name is the file's name for ${r.newSlug}`);
    assert.ok(sameRoom(r.name, r.mapName), `${r.id} ${r.name} vs slug map ${r.mapName}`);
    // No slug-map entry for this slug contradicts it.
    for (const e of entries) {
      assert.ok(sameRoom(r.name, e.name), `${r.id} slug map entry ${e.name} disagrees`);
    }
  }
  // The six stubs, each the hidden copy of a listed room in the list.
  assert.deepEqual(STUBS.map((s) => `${s.stub}>${s.canonical}`),
    ['3375>1839', '3399>1983', '3438>2032', '3406>2036', '3439>2499', '3377>3109']);
  for (const s of STUBS) {
    const room = MATCH.find((r) => r.id === s.canonical);
    assert.ok(room && room.newSlug === s.slug, `${s.stub} holds ${s.canonical}'s new slug`);
    for (const t of tokens(s.name)) assert.ok(tokens(room.name).has(t), `${s.stub} name is a part of ${room.name}`);
  }
  // None of the rows 20261128080000/080100 handled is touched again; 1993 Peppermill is not resolved.
  for (const id of [3352, 3383, 3397, 3398, 3402, 3413, 1948, 1892, 1993, 3364]) {
    assert.ok(!MATCH.some((r) => r.id === id) && !STUBS.some((s) => s.stub === id), `${id} is not in the lists`);
  }
});

test('the 22 rows left alone fail the same rule', () => {
  assert.equal(UNPROVABLE.length, 22);
  for (const u of UNPROVABLE) {
    const catalogOk = u.catalogName ? sameRoom(u.name, u.catalogName) : false;
    const agree = mapEntries(u.urlSlug).filter((e) => (!e.pageState || e.pageState === u.state) && sameRoom(u.name, e.name));
    assert.ok(!catalogOk && agree.length === 0, `${u.id} ${u.name} is unprovable`);
    assert.ok(!activeSql.includes(`(${u.id}, '`), `${u.id} is not in the migration`);
  }
});

test('the migration is guarded, exact and only writes slugs, stub retirements, empty games and provenance', () => {
  assert.match(activeSql, /to_regprocedure\('public\.fn_pokeratlas_catalog_games\(text\)'\) IS NULL/);
  assert.match(activeSql, /install 20261128050500 first/);
  assert.match(activeSql, /install 20261128080000 first/);
  assert.match(activeSql, /install 20261128080100 first/);
  assert.match(activeSql, /expected 110 listed rows/);
  assert.match(activeSql, /expected 88 listed rows as probed/);
  assert.match(activeSql, /under 84 new slugs/);
  assert.match(activeSql, /expected 6 hidden stubs as probed/);
  assert.match(activeSql, /corrected % slugs, expected 88/);
  assert.match(activeSql, /still differ from their own page, expected 22/);
  assert.match(activeSql, /expected 2 corrected rows with empty games/);
  assert.match(activeSql, /INSERT INTO public\.venue_duplicate_retirement_log/);
  assert.match(activeSql, /fn_pokeratlas_catalog_games\('pa-' \|\| v\.pokeratlas_slug\)/);
  assert.match(activeSql, /AND coalesce\(cardinality\(v\.games_offered\), 0\) = 0;\s+GET DIAGNOSTICS/);
  assert.doesNotMatch(activeSql, /SET (?:name|address|latitude|longitude|last_verified_at)\b/);
  assert.doesNotMatch(activeSql, /DELETE FROM public\./i);
  assert.doesNotMatch(activeSql, /UPDATE public\.venue_daily_tournaments/);
});

test('six parts, each small enough to send and each guarding its order', () => {
  for (const [i, sql] of PARTS.entries()) {
    const body = sql.slice(sql.indexOf('\nBEGIN;') + 1, sql.lastIndexOf('COMMIT;') + 'COMMIT;'.length + 1);
    assert.ok(Buffer.byteLength(strip(body)) <= 10000, `part ${i + 1} is ${Buffer.byteLength(strip(body))} bytes sent`);
    assert.equal((SENT[i].match(/^BEGIN;$/gm) || []).length, 1, `part ${i + 1} is one transaction`);
    assert.match(SENT[i], /COMMIT;\n$/);
  }
  // Only the first and last parts hold DDL; the staging tables are locked down.
  const ddl = /\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX|FUNCTION|TRIGGER)\b/;
  assert.deepEqual(SENT.map((x) => ddl.test(x.replace(/CREATE TEMP TABLE/g, ''))), [true, false, false, false, false, true]);
  assert.match(SENT[0], /ENABLE ROW LEVEL SECURITY[\s\S]*ENABLE ROW LEVEL SECURITY/);
  assert.match(SENT[0], /REVOKE ALL ON TABLE public\.venue_slug_fix_20261128, public\.venue_slug_fix_stub_20261128 FROM PUBLIC/);
  assert.match(SENT[0], /ARRAY\['anon', 'authenticated'\]/);
  assert.doesNotMatch(activeSql, /\bGRANT\b/);
  // Each part names the part it needs.
  assert.match(SENT[1], /install 20261128170000 first/);
  assert.match(SENT[1], /expected 0; run the parts in order, once/);
  assert.match(SENT[2], /expected 44; run the parts in order, once/);
  assert.match(SENT[3], /install 20261128170100 and 20261128170200 first/);
  assert.match(SENT[4], /install 20261128170300 first/);
  assert.match(SENT[5], /install 20261128170400 first/);
});

function pgTool(name) {
  return [
    process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name),
    join('/usr/local/opt/postgresql@17/bin', name),
    join('/usr/lib/postgresql/17/bin', name),
    join('/usr/lib/postgresql/16/bin', name),
  ].filter(Boolean).find(existsSync);
}

async function reservePort() {
  const server = net.createServer();
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const { port } = server.address();
  await new Promise((ok, fail) => server.close((e) => (e ? fail(e) : ok())));
  return port;
}

const identitySql = readFileSync(identityPath, 'utf8');
const fnStart = identitySql.indexOf('create or replace function public.pnm_pokeratlas_room_slug');
const roomSlugFn = identitySql.slice(fnStart, identitySql.indexOf('$fn$;', fnStart) + 5);

const lit = (v) => (v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const PA = 'https://www.pokeratlas.com/poker-room/';
const ROOMS_080000 = [
  [3352, 'Jamul Casino', 'jamul-casino', ['NLH']],
  [3383, 'FireKeepers Casino', 'firekeepers-battle-creek', ['NLH', 'PLO', 'Limit HE']],
  [3397, 'Seminole Hard Rock Hollywood', 'hard-rock-hollywood-ft-lauderdale', ['NLH', 'PLO', 'Mixed']],
  [3398, 'Texas Card House Houston', 'texas-card-house-houston', ['NLH', 'PLO']],
  [3402, 'Daytona Racing & Card Club', 'daytona-beach', ['NLH', 'PLO', 'Limit HE', 'Limit Omaha']],
  [3413, 'Hollywood Park Casino', 'hollywood-park-inglewood', ['NLH', 'Limit HE', 'Limit Omaha', 'Big O', '7-Stud', 'Mixed']],
];
const EMPTY_GAMES = { 3348: ['NLH', 'PLO', 'Limit HE', 'Limit Omaha', 'Big O', 'Mixed'], 3433: ['NLH', 'PLO', 'Limit HE'] };

function fixture({ withGamesFn = true } = {}) {
  const venues = [];
  const catalogs = [];
  for (const r of MATCH) {
    const stub = STUBS.find((s) => s.canonical === r.id);
    const games = EMPTY_GAMES[r.id] ? 'NULL' : "ARRAY['NLH']";
    venues.push(`(${r.id}, ${lit(r.name)}, ${lit(stub?.city || 'Town')}, ${lit(stub?.state || 'ST')}, 'Some Road', 1, 1, ${lit(r.oldSlug)}, ${lit(PA + r.newSlug)}, ${games}, false)`);
    if (r.catalogName) {
      for (const g of EMPTY_GAMES[r.id] || ['NLH']) catalogs.push(`('pa-${r.newSlug}', ${lit(r.catalogName)}, ${lit(g)})`);
    }
  }
  for (const s of STUBS) {
    venues.push(`(${s.stub}, ${lit(s.name)}, ${lit(s.city)}, ${lit(s.state)}, NULL, NULL, NULL, ${lit(s.slug)}, NULL, ARRAY['NLH'], true)`);
  }
  for (const u of UNPROVABLE) {
    venues.push(`(${u.id}, ${lit(u.name)}, 'Town', ${lit(u.state)}, 'Some Road', 1, 1, ${lit(u.oldSlug)}, ${lit(PA + u.urlSlug)}, ARRAY['NLH'], false)`);
    if (u.catalogName) catalogs.push(`('pa-${u.urlSlug}', ${lit(u.catalogName)}, 'NLH')`);
  }
  for (const [id, name, slug, games] of ROOMS_080000) {
    venues.push(`(${id}, ${lit(name)}, 'Town', 'ST', 'Some Road', 1, 1, ${lit(slug)}, ${lit(PA + slug)}, NULL, false)`);
    for (const g of games) catalogs.push(`('pa-${slug}', ${lit(name)}, ${lit(g)})`);
  }
  // A listed room that already carries its own slug, and a retired row from 080100: neither counts.
  venues.push(`(9001, 'Fine Room', 'Town', 'ST', 'Some Road', 1, 1, 'fine-room', ${lit(PA + 'fine-room')}, ARRAY['NLH'], false)`);
  return String.raw`
  CREATE TABLE public.profiles (id uuid PRIMARY KEY);
  CREATE TABLE public.poker_venues (
    id integer PRIMARY KEY,
    name text, city text, state text, address text,
    latitude numeric, longitude numeric,
    pokeratlas_slug text, pokeratlas_url text,
    games_offered text[],
    is_active boolean DEFAULT true,
    is_suppressed boolean DEFAULT false,
    canonical_venue_id integer REFERENCES public.poker_venues(id) ON DELETE SET NULL,
    retired_at timestamptz, retired_by uuid REFERENCES public.profiles(id), retired_reason text,
    location_integrity_revision timestamptz,
    CHECK (canonical_venue_id IS NULL OR canonical_venue_id <> id)
  );
  CREATE UNIQUE INDEX uq_poker_venues_pokeratlas_slug_normalized_canonical
    ON public.poker_venues (lower(btrim(pokeratlas_slug)))
    WHERE NULLIF(btrim(pokeratlas_slug), '') IS NOT NULL AND canonical_venue_id IS NULL;
  CREATE TABLE public.venue_live_tables (
    id bigserial PRIMARY KEY, bravo_slug text, venue_name text, game_name text,
    source text DEFAULT 'pokeratlas', observation_kind text DEFAULT 'catalog');
  CREATE TABLE public.venue_directory_enrichment_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_id integer NOT NULL REFERENCES public.poker_venues(id) ON DELETE CASCADE,
    actor_id uuid REFERENCES public.profiles(id),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 12 AND 500),
    source_url text NOT NULL,
    confidence numeric NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    before_record jsonb NOT NULL, after_record jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.venue_duplicate_retirement_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    retired_venue_id integer NOT NULL REFERENCES public.poker_venues(id) ON DELETE RESTRICT,
    canonical_venue_id integer NOT NULL REFERENCES public.poker_venues(id) ON DELETE RESTRICT,
    actor_id uuid REFERENCES public.profiles(id),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 12 AND 500),
    before_record jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (retired_venue_id <> canonical_venue_id));
  CREATE TABLE public.venue_daily_tournaments (id bigserial PRIMARY KEY, venue_id integer REFERENCES public.poker_venues(id));
  CREATE TABLE public.venue_location_integrity_state (venue_id integer PRIMARY KEY REFERENCES public.poker_venues(id));
  CREATE TABLE public.poker_near_me_favorites (id bigserial PRIMARY KEY, venue_id text);

  INSERT INTO public.poker_venues (id, name, city, state, address, latitude, longitude,
                                   pokeratlas_slug, pokeratlas_url, games_offered, is_suppressed) VALUES
    ${venues.join(',\n    ')};
  INSERT INTO public.venue_live_tables (bravo_slug, venue_name, game_name) VALUES
    ${catalogs.join(',\n    ')};
  INSERT INTO public.venue_location_integrity_state (venue_id) SELECT stub_id FROM (VALUES ${STUBS.map((s) => `(${s.stub})`).join(',')}) x(stub_id);

  -- 080000 and 080100 are installed (their log rows, as the live database has them).
  INSERT INTO public.venue_directory_enrichment_log (venue_id, reason, source_url, confidence, before_record, after_record)
    SELECT 3402, 'pokeratlas_slug corrected to the room''s own PokerAtlas page. Migration 20261128080000.', '${PA}daytona-beach', 1, '{}'::jsonb, '{}'::jsonb
    UNION ALL SELECT 9001, 'Retired duplicate. Migration 20261128080100.', '${PA}x', 1, '{}', '{}' FROM generate_series(1, 4);
  ${withGamesFn ? String.raw`
  -- Stand-in for 20261128050500's function: the fixture's game_name already is the family.
  CREATE FUNCTION public.fn_pokeratlas_catalog_games(p_bravo_slug text) RETURNS text[] LANGUAGE sql STABLE AS $f$
    SELECT coalesce(array_agg(g ORDER BY array_position(ARRAY['NLH','PLO','Limit HE','Limit Omaha','Big O','7-Stud','Mixed'], g)), ARRAY[]::text[])
      FROM (SELECT DISTINCT t.game_name AS g FROM public.venue_live_tables t
             WHERE t.bravo_slug = p_bravo_slug AND t.source = 'pokeratlas' AND t.observation_kind = 'catalog') x;
  $f$;` : ''}
`;
}

test('the six parts, as sent, on PostgreSQL', async (t) => {
  const initdb = pgTool('initdb');
  const pgCtl = pgTool('pg_ctl');
  const psql = pgTool('psql');
  if (!initdb || !pgCtl || !psql) {
    t.skip('PostgreSQL 16/17 server binaries are not installed');
    return;
  }
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    t.skip('initdb refuses to run as root; run this test as an unprivileged user');
    return;
  }
  assert.ok(roomSlugFn.includes('regexp_match'), 'pnm_pokeratlas_room_slug source not found');

  const scratch = mkdtempSync(join(tmpdir(), 'pa-slug-match-'));
  const data = join(scratch, 'data');
  const sentPaths = SENT.map((sql, i) => {
    const path = join(scratch, `part${i + 1}.sql`);
    writeFileSync(path, sql);
    return path;
  });
  const port = await reservePort();
  let started = false;
  const args = (db) => ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1'];
  const run = (sql, db) => execFileSync(psql, [...args(db), '-Atq', '-c', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const part = (n, db) => execFileSync(psql, [...args(db), '-q', '-f', sentPaths[n - 1]],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const parts = (from, to, db) => { for (let n = from; n <= to; n += 1) part(n, db); };
  const fresh = (db, opts) => { run(`CREATE DATABASE ${db}`, 'postgres'); run(roomSlugFn, db); run(fixture(opts), db); };
  const mismatched = (db) => run(`SELECT count(*) FROM poker_venues WHERE coalesce(is_active, true) AND NOT coalesce(is_suppressed, false)
    AND canonical_venue_id IS NULL AND pnm_pokeratlas_room_slug(pokeratlas_url) IS NOT NULL
    AND lower(btrim(pokeratlas_slug)) IS DISTINCT FROM pnm_pokeratlas_room_slug(pokeratlas_url)`, db);
  const staging = (db) => run("SELECT (to_regclass('public.venue_slug_fix_20261128') IS NOT NULL)::text || ':' || (to_regclass('public.venue_slug_fix_stub_20261128') IS NOT NULL)::text", db);

  try {
    execFileSync(initdb, ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8'], { stdio: 'ignore' });
    execFileSync(pgCtl, [
      '-D', data, '-l', join(scratch, 'postgres.log'),
      '-o', `-F -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,
      '-w', 'start',
    ], { stdio: 'ignore', env: postgresEnv() });
    started = true;

    // Without 20261128050500's function nothing starts.
    fresh('nofn', { withGamesFn: false });
    assert.throws(() => part(1, 'nofn'), /install 20261128050500 first/);
    assert.equal(staging('nofn'), 'false:false');

    // Out of order: every part refuses until the one before it has run.
    fresh('seq');
    run('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;', 'seq');
    for (const n of [2, 3, 4, 5, 6]) assert.throws(() => part(n, 'seq'), /pre-flight failed/, `part ${n} before part 1`);
    part(1, 'seq');
    assert.equal(run("SELECT relrowsecurity::text FROM pg_class WHERE oid = 'public.venue_slug_fix_20261128'::regclass", 'seq'), 'true');
    assert.equal(run("SELECT has_table_privilege('anon', 'public.venue_slug_fix_20261128', 'SELECT')::text || has_table_privilege('authenticated', 'public.venue_slug_fix_stub_20261128', 'SELECT')::text", 'seq'), 'falsefalse');
    assert.throws(() => part(1, 'seq'), /20261128170000 already ran/);
    assert.throws(() => part(3, 'seq'), /expected 44; run the parts in order, once/);
    assert.throws(() => part(4, 'seq'), /install 20261128170100 and 20261128170200 first/);
    part(2, 'seq');
    assert.throws(() => part(2, 'seq'), /holds 44 corrections, expected 0/);
    assert.throws(() => part(5, 'seq'), /install 20261128170100 and 20261128170200 first/);
    part(3, 'seq');
    assert.throws(() => part(3, 'seq'), /holds 88 corrections, expected 44/);
    assert.throws(() => part(5, 'seq'), /install 20261128170300 first/);
    assert.throws(() => part(6, 'seq'), /install 20261128170400 first/);
    assert.equal(run('SELECT count(*) FROM poker_venues WHERE canonical_venue_id IS NOT NULL', 'seq'), '0', 'nothing written yet');
    part(4, 'seq');
    assert.throws(() => part(4, 'seq'), /20261128170300 already ran/);
    assert.throws(() => part(6, 'seq'), /install 20261128170400 first/);
    part(5, 'seq');
    assert.throws(() => part(5, 'seq'), /20261128170400 already ran/);
    part(6, 'seq');
    assert.equal(staging('seq'), 'false:false');
    // Twice, after the end: everything refuses, nothing moves.
    assert.throws(() => part(1, 'seq'), /the slug fix already ran/);
    for (const n of [2, 3, 4, 5]) assert.throws(() => part(n, 'seq'), /install 20261128170000 first/, `part ${n} again`);
    assert.throws(() => part(6, 'seq'), /staging relations are gone/);
    assert.equal(mismatched('seq'), '22');

    // The whole fix, in order.
    fresh('main');
    assert.equal(mismatched('main'), '110', 'fixture reproduces the probed board');
    // Why the stubs go: the slug index refuses a room its own slug while a stub holds it.
    assert.throws(() => run("UPDATE poker_venues SET pokeratlas_slug = 'aria-las-vegas' WHERE id = 2036", 'main'),
      /uq_poker_venues_pokeratlas_slug_normalized_canonical/);
    parts(1, 6, 'main');
    assert.equal(staging('main'), 'false:false');
    assert.equal(run(`SELECT count(*) FROM poker_venues WHERE pokeratlas_slug = pnm_pokeratlas_room_slug(pokeratlas_url)
      AND id IN (${MATCH.map((r) => r.id).join(',')})`, 'main'), '88');
    assert.equal(mismatched('main'), '22');
    assert.equal(run(`SELECT string_agg(id::text, ',' ORDER BY id) FROM poker_venues WHERE pokeratlas_slug IS DISTINCT FROM pnm_pokeratlas_room_slug(pokeratlas_url) AND canonical_venue_id IS NULL AND NOT is_suppressed`, 'main'),
      UNPROVABLE.map((u) => u.id).sort((a, b) => a - b).join(','), 'exactly the 22 unprovable rows are untouched');
    assert.equal(run("SELECT string_agg(id || '>' || canonical_venue_id || ':' || is_active || ':' || is_suppressed, ' ' ORDER BY id) FROM poker_venues WHERE canonical_venue_id IS NOT NULL", 'main'),
      '3375>1839:false:true 3377>3109:false:true 3399>1983:false:true 3406>2036:false:true 3438>2032:false:true 3439>2499:false:true');
    // Empty games filled from the catalog: the 2 corrected rows and 080000's six.
    assert.equal(run("SELECT array_to_string(games_offered, ',') FROM poker_venues WHERE id = 3348", 'main'), 'NLH,PLO,Limit HE,Limit Omaha,Big O,Mixed');
    assert.equal(run("SELECT array_to_string(games_offered, ',') FROM poker_venues WHERE id = 3402", 'main'), 'NLH,PLO,Limit HE,Limit Omaha');
    assert.equal(run('SELECT count(*) FROM poker_venues WHERE games_offered IS NULL', 'main'), '0');
    assert.equal(run("SELECT count(*) FROM venue_directory_enrichment_log WHERE reason LIKE 'games_offered backfilled%20261128170400%'", 'main'), '8');
    assert.equal(run("SELECT count(*) FROM venue_directory_enrichment_log WHERE reason LIKE 'pokeratlas_slug corrected%20261128170400%'", 'main'), '88');
    assert.equal(run("SELECT count(*) FROM venue_directory_enrichment_log WHERE reason LIKE '%20261128170300%'", 'main'), '6');
    assert.equal(run('SELECT count(*) FROM venue_duplicate_retirement_log', 'main'), '6');
    // Existing lists are never overwritten; the stubs keep theirs; nothing deleted.
    assert.equal(run("SELECT count(*) FROM poker_venues WHERE games_offered = ARRAY['NLH']", 'main'), String(86 + 6 + 22 + 1 + 1), '86 corrected + 6 stubs + 22 untouched + 9001 + 3352 filled NLH');
    assert.equal(run('SELECT count(*) FROM poker_venues', 'main'), String(88 + 6 + 22 + 6 + 1));

    // If the collector already filled 080000's six, the fix still runs and fills only the 2.
    fresh('prefilled');
    run("UPDATE poker_venues SET games_offered = ARRAY['NLH'] WHERE id IN (3352, 3383, 3397, 3398, 3402, 3413)", 'prefilled');
    parts(1, 6, 'prefilled');
    assert.equal(run("SELECT count(*) FROM venue_directory_enrichment_log WHERE reason LIKE 'games_offered backfilled%20261128170400%'", 'prefilled'), '2');
    assert.equal(run("SELECT array_to_string(games_offered, ',') FROM poker_venues WHERE id = 3402", 'prefilled'), 'NLH');

    // A catalog that no longer names the room stops the retirement.
    fresh('drift');
    run("UPDATE venue_live_tables SET venue_name = 'Some Other Room' WHERE bravo_slug = 'pa-graton-casino-rohnert-park'", 'drift');
    parts(1, 3, 'drift');
    assert.throws(() => part(4, 'drift'), /expected the probed catalog name under 84 new slugs, found 83/);
    assert.equal(run('SELECT pokeratlas_slug FROM poker_venues WHERE id = 1823', 'drift'), 'graton-resort-and-casino-rohnert-park');
    assert.equal(run('SELECT count(*) FROM poker_venues WHERE canonical_venue_id IS NOT NULL', 'drift'), '0');

    // Drift between parts 4 and 5 stops the slugs; the stubs stay retired (they were hidden already).
    fresh('late');
    parts(1, 4, 'late');
    run("INSERT INTO venue_live_tables (bravo_slug, venue_name, game_name) VALUES ('pa-muskegon-poker-room', 'Another Room', 'NLH')", 'late');
    assert.throws(() => part(5, 'late'), /1 new slugs now have a catalog under another name/);
    assert.equal(run("SELECT count(*) FROM venue_directory_enrichment_log WHERE reason LIKE '%20261128170400%'", 'late'), '0');
    assert.equal(mismatched('late'), '110');
    assert.throws(() => part(6, 'late'), /install 20261128170400 first/);

    // A reference the probe did not see stops the stub retirement.
    fresh('refd');
    run("INSERT INTO poker_near_me_favorites (venue_id) VALUES ('3406')", 'refd');
    parts(1, 3, 'refd');
    assert.throws(() => part(4, 'refd'), /poker_near_me_favorites\.venue_id references a stub being retired/);
    assert.equal(run('SELECT pokeratlas_slug FROM poker_venues WHERE id = 2036', 'refd'), 'aria-casino-las-vegas');

    // A board that moved (another mismatched listed row) is re-probed, not guessed at.
    fresh('moved');
    run("INSERT INTO poker_venues (id, name, pokeratlas_slug, pokeratlas_url) VALUES (9002, 'New Room', 'new-room-town', '" + PA + "new-room')", 'moved');
    parts(1, 3, 'moved');
    assert.throws(() => part(4, 'moved'), /expected 110 listed rows .* found 111/);
  } finally {
    if (started) {
      try { execFileSync(pgCtl, ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* already down */ }
    }
    rmSync(scratch, { recursive: true, force: true });
  }
});
