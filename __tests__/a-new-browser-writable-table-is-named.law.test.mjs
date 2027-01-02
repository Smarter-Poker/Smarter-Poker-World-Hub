// LAW: A TABLE THE BROWSER CAN WRITE IS NAMED, AND NOTHING OF VALUE IS DECIDED FROM IT (2027-01-02).
// Club Arena holds the list and the same law for its own migrations. Migrations here open tables in the
// same database, so they are read here. Only files newer than the day the list was read from production.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { opened, paidFrom, registerCopyProblem } from '../scripts/ci/browser-writable-tables.mjs';
import { copyReport } from '../scripts/ci/the-app-matches-the-live-schema.mjs';
import { reasons } from '../scripts/ci/hub-live-reason.mjs';

const copy = readFileSync(new URL('../scripts/ci/browser-writable-tables.json', import.meta.url), 'utf8');
const REGISTER = JSON.parse(copy);
const SINCE = '20270102171647';
const dir = new URL('../supabase/migrations/', import.meta.url);
const later = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f) && f.slice(0, 14) > SINCE).map((name) => ({ name, sql: readFileSync(new URL(name, dir), 'utf8') }));

const unnamed = (files, register = REGISTER) => {
  const named = new Set([...Object.keys(register.trustedWith), ...register.browserWritable]);
  return files.flatMap((m) => opened(m.sql).filter((t) => !named.has(t)).map((t) => `${m.name}: ${t}`));
};

test('a later migration opens to the browser only a table the list names', () => {
  assert.deepEqual(unnamed(later), [], 'answer who reads it, then name it in Club Arena scripts/ci/browser-writable-tables.json and copy the file here, or let the server write it');
  const sql = 'CREATE POLICY own ON public.a_new_thing FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);';
  assert.deepEqual(unnamed([{ name: 'x', sql }]), ['x: a_new_thing']);
  assert.deepEqual(unnamed([{ name: 'x', sql: sql.replace('a_new_thing', 'share_events') }]), ['x: share_events']);
});

test('a later migration pays nobody from a table a player writes himself', () => {
  assert.deepEqual(later.flatMap((m) => paidFrom(m.sql, REGISTER.browserWritable).map((f) => `${m.name}: ${f.name} reads ${f.reads.join(', ')}`)), []);
  const pays = `CREATE FUNCTION public.fn_reward(u uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
    IF (SELECT current_streak FROM public.user_streaks WHERE user_id=u) >= 7 THEN
      PERFORM public.add_diamonds_to_balance(u, 100, 'x', 'y', 'z'); END IF; END $$;`;
  assert.deepEqual(paidFrom(pays, REGISTER.browserWritable), [{ name: 'fn_reward', reads: ['user_streaks'] }]);
  assert.deepEqual(paidFrom(pays.replace('user_streaks', 'trivia_streaks'), REGISTER.browserWritable), []);
});

test('the reading sees each way a table is opened, and is quiet about reads, refusals and the server', () => {
  assert.deepEqual(opened(`CREATE POLICY own ON public.a FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);
    CREATE POLICY "my own" ON public.b USING (auth.uid()=user_id);
    GRANT SELECT, UPDATE ON public.c, public.d TO authenticated;
    CREATE TABLE public.e (id uuid);`).sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(opened(`CREATE POLICY r ON public.a FOR SELECT TO authenticated USING (true);
    CREATE POLICY s ON public.a TO service_role USING (true) WITH CHECK (true);
    GRANT SELECT ON public.a TO authenticated; GRANT ALL ON public.a TO service_role;
    CREATE TABLE public.b (id uuid); ALTER TABLE public.b ENABLE ROW LEVEL SECURITY;`), []);
});

test('a copy that differs is said out loud, and a list that could not be read is never the same', async () => {
  const answer = (body, status = 200) => async () => ({ ok: status === 200, status, text: async () => body });
  assert.equal(await registerCopyProblem(copy, answer(copy)), null);
  assert.match(await registerCopyProblem(copy, answer(copy.replace('share_events', 'other'))), /differs from Club Arena main/);
  assert.match(await registerCopyProblem(copy, answer('', 404)), /could not be read: HTTP 404/);
  assert.match(await registerCopyProblem(copy, answer('not json')), /could not be read/);
  assert.match(await registerCopyProblem(copy, async () => { throw new Error('offline'); }), /could not be read: offline/);
  assert.match(reasons({ suites: [{ specs: [copyReport('it differs')] }] }), /it differs/);
});
