// Law (2026-12-17): a Home Games migration is written to the rules of the
// repository that installs it.
//
// Why it broke: the fourteen round two migrations were written and proven here,
// then recorded in Club Arena, whose applier is the only route to production.
// Club Arena refused them on its first required checks for rules this
// repository had never run: rollback notes after COMMIT, no live proof, no lock
// timeout, an index built inside the transaction on an existing relation,
// replaced functions whose grants were named in a grouped statement or not at
// all, and pinned functions with no declared post-image. Each refusal costs a
// three-hour merge window. This test applies the same rules here, so a Home
// Games migration is installable before it leaves this repository.
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dirs = [join(root, 'supabase/migrations'), join(root, '__tests__/fixtures')];
const FROM = '20261217183046';
const files = dirs.flatMap(d => readdirSync(d).filter(f => /^\d{14}_home_game.*\.sql$/.test(f) && f >= FROM).map(f => ({ f, sql: readFileSync(join(d, f), 'utf8') })));
const code = sql => sql.replace(/--[^\n]*/g, '');
// `-- @probe-exempt: schema.fn <reason of 20+ characters>` excuses a function
// Club Arena cannot call directly (a trigger function), as its checker does.
const exempt = (sql, name) => new RegExp(`^--[ \\t]*@probe-exempt:[ \\t]*${esc(name)}[ \\t]+(.{20,})$`, 'm').test(sql);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function problems(sql, companion='') {
  const proof = sql+'\n'+companion;
  const out = [];
  const body = code(sql);
  if (!/\nCOMMIT;\s*$/.test(sql)) out.push('nothing may follow COMMIT;');
  if ((body.match(/^BEGIN;/gm) || []).length !== 1) out.push('exactly one BEGIN;');
  if (!/^-- @live-proof: .+/m.test(proof)) out.push('declare a -- @live-proof: line');
  if (!/\bSET\s+LOCAL\s+lock_timeout\b/i.test(body)) out.push('SET LOCAL lock_timeout');
  if (/[\u2013\u2014]/.test(sql)) out.push('no long dashes');
  const begin = body.search(/^BEGIN;/m);
  const created = new Set([...body.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z0-9_]+)/gi)].map(m => m[1]));
  for (const m of body.slice(begin).matchAll(/\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)(?:IF\s+NOT\s+EXISTS\s+)?([a-z0-9_]+)\s+ON\s+(?:public\.)?([a-z0-9_]+)/gi))
    if (!created.has(m[2])) out.push(`index ${m[1]} on existing ${m[2]} must be built CONCURRENTLY before BEGIN;`);
  for (const m of body.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(public|smarter_private)\.([a-z0-9_]+)\s*\(/gi)) {
    // A private function gets a statement of its own; a public one may share a
    // statement, but must be named in one (Club Arena reads both forms so).
    const own = new RegExp(`\\bREVOKE\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\s+${m[1]}\\.${esc(m[2])}\\s*\\([^)]*\\)\\s+FROM\\s+[^;]*\\bPUBLIC\\b`, 'i');
    const named = new RegExp(`\\bREVOKE\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\b[^;]*\\b${m[1]}\\.${esc(m[2])}\\s*\\([^;]*\\bFROM\\s+[^;]*\\bPUBLIC\\b`, 'i');
    if (!(m[1] === 'smarter_private' ? own : named).test(code(proof))) out.push(`${m[1]}.${m[2]}: name it in a REVOKE ... FROM PUBLIC${m[1] === 'smarter_private' ? ' statement of its own' : ''}`);
  }
  for (const m of body.matchAll(/md5\(pg_get_functiondef\('([^']+)'::regprocedure\)\)\s+IS\s+DISTINCT\s+FROM/gi)) {
    const name = m[1].split('(')[0];
    if (!new RegExp(`^-- @live-proof: md5\\(pg_get_functiondef\\('${esc(name)}\\(`, 'm').test(proof)) out.push(`${name}: declare its post-image md5 as a live proof`);
    // Rewritten in place (no CREATE in this file): Club Arena wants a probe for it.
    if (!new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+${esc(name)}\\s*\\(`, 'i').test(body) && !new RegExp(`^-- @probe-for: ${esc(name)}\\s*$`, 'm').test(sql) && !exempt(sql, name))
      out.push(`${name}: a function rewritten in place needs a -- @probe-for: probe block`);
  }
  // Club Arena law a-migration-proves-its-functions-before-commit: every
  // plpgsql SECURITY DEFINER (not a trigger) created here runs in a probe.
  for (const m of body.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:public|smarter_private)\.[a-z0-9_]+)\s*\(([\s\S]*?)\$\w*\$/gi)) {
    const head = m[2];
    if (/SECURITY\s+DEFINER/i.test(head) && /LANGUAGE\s+plpgsql/i.test(head) && !/RETURNS\s+trigger/i.test(head) && !new RegExp(`^-- @probe-for: ${esc(m[1])}\\s*$`, 'm').test(proof))
      out.push(`${m[1]}: a plpgsql definer needs a -- @probe-for: probe block`);
  }
  // 2026-12-18: Club Arena's security sweep refuses any table grant to anon or
  // PUBLIC (a column list included) unless the line carries a reasoned
  // -- security-ok: note; a USING (true) policy needs a -- public-ok: note;
  // a new public table must enable RLS in the same file.
  for (const line of sql.split('\n')) {
    const c = line.replace(/--.*$/, '');
    if (/\bGRANT\b[^;]*\bON\s+(?:TABLE\s+)?(?!FUNCTION\b|SCHEMA\b|SEQUENCE\b|ALL\s+FUNCTIONS\b)[^;]*\bTO\b[^;]*\b(anon|PUBLIC)\b/i.test(c) && !/--\s*security-ok:\s*\S/.test(line))
      out.push(`table grant to anon/PUBLIC: ${c.trim()}`);
    if (/\bUSING\s*\(\s*true\s*\)/i.test(c) && !/--\s*public-ok:\s*\S/.test(line)) out.push(`USING (true) needs a -- public-ok: note: ${c.trim()}`);
  }
  // 2026-12-18: plpgsql_check judges a trigger function against the first table
  // it is attached to. One body that picks a column by TG_TABLE_NAME and reads
  // NEW.<column> directly names columns the other tables lack (42703), so the
  // onboarding fix missed its first window. Read the row as to_jsonb(NEW) ->> key.
  for (const m of body.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:public|smarter_private)\.[a-z0-9_]+)\s*\([^)]*\)\s*RETURNS\s+trigger\b[\s\S]*?(\$\w*\$)([\s\S]*?)\2/gi)) {
    const picked = new Set([...m[3].matchAll(/\bTG_TABLE_NAME\s*=\s*'[a-z0-9_]+'\s+THEN\b[^;]*\bNEW\.([a-z0-9_]+)/gi)].map(x => x[1]));
    if (picked.size > 1) out.push(`${m[1]}: one trigger body for several tables reads NEW.${[...picked].join(', NEW.')}; use to_jsonb(NEW) ->> key`);
  }
  for (const t of created) if (!new RegExp(`ALTER\\s+TABLE\\s+(?:public\\.)?${esc(t)}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i').test(body) && !/^(temp|smarter_private)/.test(t)) out.push(`${t}: enable RLS in the same file`);
  return out;
}

test('the checker refuses each shape Club Arena refused on 2026-12-17 and 18', () => {
  const good = "-- @live-proof: true\nBEGIN;\nSET LOCAL lock_timeout='3s';\nCOMMIT;\n";
  assert.deepEqual(problems(good), []);
  assert.ok(problems(good + '-- Rollback: drop it\n').includes('nothing may follow COMMIT;'));
  assert.ok(problems(good.replace('-- @live-proof: true\n', '')).includes('declare a -- @live-proof: line'));
  assert.ok(problems(good.replace("SET LOCAL lock_timeout='3s';\n", '')).includes('SET LOCAL lock_timeout'));
  assert.ok(problems(good.replace('COMMIT;', 'CREATE INDEX a ON public.hg_alert_log(x);\nCOMMIT;')).some(p => p.startsWith('index a')));
  assert.deepEqual(problems(good.replace('COMMIT;', 'CREATE TABLE public.t(x int);\nALTER TABLE public.t ENABLE ROW LEVEL SECURITY;\nCREATE INDEX a ON public.t(x);\nCOMMIT;')), []);
  const fn = 'CREATE OR REPLACE FUNCTION smarter_private.f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;\n';
  assert.ok(problems(good.replace('COMMIT;', fn + 'COMMIT;')).some(p => p.startsWith('smarter_private.f')));
  assert.ok(problems(good.replace('COMMIT;', fn + 'REVOKE ALL ON FUNCTION smarter_private.g(), smarter_private.f() FROM PUBLIC;\nCOMMIT;')).some(p => p.startsWith('smarter_private.f')));
  assert.deepEqual(problems(good.replace('COMMIT;', fn + 'REVOKE ALL ON FUNCTION smarter_private.f() FROM PUBLIC, anon;\nCOMMIT;')), []);
  const pin = "CREATE OR REPLACE FUNCTION public.f() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;\nREVOKE ALL ON FUNCTION public.f() FROM PUBLIC;\nDO $$ BEGIN IF md5(pg_get_functiondef('public.f()'::regprocedure)) IS DISTINCT FROM 'x' THEN RAISE EXCEPTION 'drift'; END IF; END $$;\n";
  assert.ok(problems(good.replace('COMMIT;', pin + 'COMMIT;')).some(p => p.includes('post-image')));
  assert.ok(problems(good.replace('COMMIT;', () => pin.replace(/^CREATE[^\n]*\n/, '') + 'COMMIT;')).some(p => p.includes('rewritten in place')));
  assert.ok(!problems('-- @probe-exempt: public.f is a trigger function, fired by the block below\n' + good.replace('COMMIT;', () => pin.replace(/^CREATE[^\n]*\n/, '') + 'COMMIT;')).some(p => p.includes('rewritten in place')));
  assert.ok(problems(good.replace('COMMIT;', () => fn.replace('LANGUAGE sql', 'LANGUAGE plpgsql SECURITY DEFINER') + 'REVOKE ALL ON FUNCTION smarter_private.f() FROM PUBLIC;\nCOMMIT;')).some(p => p.includes('plpgsql definer')));
  assert.ok(problems(good.replace('COMMIT;', 'GRANT SELECT (key, enabled) ON TABLE public.t TO anon, authenticated;\nCOMMIT;')).some(p => p.startsWith('table grant')));
  assert.ok(problems(good.replace('COMMIT;', 'GRANT SELECT ON public.t TO PUBLIC;\nCOMMIT;')).some(p => p.startsWith('table grant')));
  assert.deepEqual(problems(good.replace('COMMIT;', 'GRANT SELECT (key) ON TABLE public.t TO authenticated;\nGRANT EXECUTE ON FUNCTION public.f() TO anon;\nCOMMIT;')), []);
  assert.ok(problems(good.replace('COMMIT;', 'CREATE POLICY p ON public.t FOR SELECT USING (true);\nCOMMIT;')).some(p => p.startsWith('USING (true)')));
  assert.ok(problems(good.replace('COMMIT;', 'CREATE TABLE public.t(x int);\nCOMMIT;')).some(p => p.includes('enable RLS')));
  const shared = (read) => good.replace('COMMIT;', () => `CREATE OR REPLACE FUNCTION public.g()\n RETURNS trigger\n LANGUAGE plpgsql\nAS $f$\nBEGIN\n${read}\n RETURN NEW;\nEND $f$;\nREVOKE ALL ON FUNCTION public.g() FROM PUBLIC;\nCOMMIT;`);
  assert.ok(problems(shared("IF TG_TABLE_NAME = 'a' THEN v := NEW.owner_id; ELSIF TG_TABLE_NAME = 'b' THEN v := NEW.host_id; END IF;")).some(p => p.includes('to_jsonb(NEW)')));
  assert.deepEqual(problems(shared("v := (to_jsonb(NEW) ->> (CASE TG_TABLE_NAME WHEN 'a' THEN 'owner_id' WHEN 'b' THEN 'host_id' END))::uuid;")), []);
});

// These exact production files are immutable. Their companion migrations
// revoke explicitly, check the installed bodies and run the missing probes.
// Check the transaction structure of each file independently. Only the grant,
// probe and post-image checks can use evidence from the paired transaction.
// New migrations still have to supply all evidence in their own transaction.
const queueFile='20261229130300_home_game_offer_queue.sql';
const historicalProofs = new Map([
  [queueFile,['20261229130805','39baacff9fe9c9d07066d7647c7065a74009b38acb5c2657dab164a5688a8ee2','20261229131000_home_game_offer_authority_proof.sql']],
  ['20261229025000_home_game_recipient_invitations.sql', ['20261229030412','ede9231b47ab3ac2ccaf2d04d022358e6ea3bd2cebcda12577840f0df0848c25','20261229032300_home_game_invitation_authority_proof.sql']],
  ['20261229025100_home_game_emergency_pause.sql', ['20261229030422','bc40cc247512ae777a54f90da465c410c977b727df1e2a6a24e864371856e16c','20261229032301_home_game_pause_authority_proof.sql']],
]);
function evidence(f,sql) {
  if (!historicalProofs.has(f)) return '';
  const [version,digest,proof]=historicalProofs.get(f);
  const installed=JSON.parse(readFileSync(join(root,'supabase/history/installed-after-baseline.json'),'utf8')).files;
  assert.equal(createHash('sha256').update(sql).digest('hex'),digest);
  assert.ok(installed.some(row=>row.path==='supabase/migrations/'+f && row.sha256===digest && row.installedVersion===version));
  const companion=readFileSync(join(dirs[0],proof),'utf8');
  assert.deepEqual(problems(companion),[]);
  for(const [,name] of sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION (public\.\w+)\(/gi)){
    assert.ok(companion.includes("-- @live-proof: md5(pg_get_functiondef('"+name+"("));
    assert.ok(companion.includes('PERFORM '+name+'('));
    assert.ok(companion.includes('REVOKE ALL ON FUNCTION '+name+'('));
  }
  return companion;
}

test('immutable installed files need the full evidence of both transactions',()=>{
  for (const [name] of historicalProofs) {
    const original=readFileSync(join(dirs[0],name),'utf8');
    const proof=evidence(name,original);
    assert.throws(()=>evidence(name,original+' '));
    assert.ok(problems(original).length);
    assert.ok(problems(original,proof.replaceAll('@probe-for:', 'absent')).some(x=>x.includes('probe block')));
    assert.ok(problems(original,proof.replaceAll('@live-proof:', 'absent')).some(x=>x.includes('live-proof')));
    assert.ok(problems(original.replaceAll('REVOKE ALL','absent'),proof.replaceAll('REVOKE ALL','absent')).some(x=>x.includes('REVOKE')));
  }
});

// The installed ledger includes two operator notes after the queue transaction.
// Verify the complete ledger digest first. Validate the transaction independently
// and require the exact two notes, without allowing additional SQL or comments.
function installedTransaction(f,sql) {
  if (f!==queueFile) return sql;
  evidence(f,sql);
  const end=sql.indexOf('\nCOMMIT;')+'\nCOMMIT;'.length;
  assert.equal(sql.slice(end), '\n-- Rollback via forward migration revoking authenticated execution on this adapter.\n-- No RSVP, queue or legacy history is changed at installation.\n');
  return sql.slice(0,end);
}

test('the archived queue transaction and its operator notes cannot be extended',()=>{
  const sql=readFileSync(join(dirs[0],queueFile),'utf8');
  assert.throws(()=>installedTransaction(queueFile,sql+'SELECT 1;'));
  assert.ok(problems(sql).includes('nothing may follow COMMIT;'));
  assert.ok(problems(installedTransaction('new.sql',sql)).includes('nothing may follow COMMIT;'));
});

test('every Home Games migration from round two on meets the applier laws', () => {
  assert.ok(files.length >= 16, `expected the round two migrations, found ${files.length}`);
  assert.deepEqual(files.flatMap(({ f, sql }) => problems(installedTransaction(f,sql),evidence(f,sql)).map(p => `${f}: ${p}`)), []);
});
