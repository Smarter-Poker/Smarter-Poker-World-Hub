/**
 * LAW: A REVERSAL NEVER LEAVES ITS PACK COUNTING.
 *
 * Ruling 27 (Club Arena): Diamonds bought by card win regular chips, every other Diamond wins
 * promo chips, and diamond_purchase_lots is the only proof of a purchase. A partner's reversal
 * lowered the wallet and left the packs alone, so after one that took more than the player's
 * reward Diamonds the next reward read as purchased. Real PostgreSQL, over production's function.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { HOLD_MIGRATION, HOLD_SCHEMA_MIGRATION, ONCE_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';

const REVIEW_MIGRATION = '20261227064820_micro_task_fraud_holds_need_owner_review.sql';
const MIGRATION = '20270101073525_a_reversal_never_leaves_its_pack_counting.sql';
/** md5 of fn_offerwall_settle in production, read 2027-01-01. */
const LIVE_MD5 = 'fb5901f4ca9820bc32e15c04168d1cb1';
const PLAYER = '8cc877ee-af19-488d-b28d-216fb866b996';

/** The packs, and the one function that keeps them true, as Club Arena 20270101034500 installs it. */
const PACKS = `
CREATE TABLE public.diamond_purchase_lots(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, issued bigint NOT NULL,
  consumed bigint NOT NULL DEFAULT 0, refunded bigint NOT NULL DEFAULT 0, arena_reserved bigint NOT NULL DEFAULT 0,
  frozen_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.fn_ca_clip_purchase_lots(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_over bigint; v_lot record; v_take bigint; v_cut jsonb := '[]'::jsonb;
BEGIN
  SELECT COALESCE(sum(GREATEST(l.issued - l.consumed - l.refunded - l.arena_reserved, 0)), 0)
         - COALESCE((SELECT GREATEST(p.diamonds, 0) FROM public.profiles p WHERE p.id = p_user), 0)
    INTO v_over FROM public.diamond_purchase_lots l WHERE l.user_id = p_user;
  IF COALESCE(v_over, 0) <= 0 THEN RETURN v_cut; END IF;
  FOR v_lot IN
    SELECT l.id, (l.issued - l.consumed - l.refunded - l.arena_reserved) AS avail
      FROM public.diamond_purchase_lots l
     WHERE l.user_id = p_user AND (l.issued - l.consumed - l.refunded - l.arena_reserved) > 0
     ORDER BY (l.frozen_at IS NOT NULL), l.created_at, l.id
     FOR UPDATE
  LOOP
    EXIT WHEN v_over <= 0;
    v_take := LEAST(v_lot.avail, v_over);
    UPDATE public.diamond_purchase_lots SET consumed = consumed + v_take WHERE id = v_lot.id;
    v_over := v_over - v_take;
    v_cut := v_cut || jsonb_build_object('lot_id', v_lot.id, 'amount', v_take);
  END LOOP;
  RETURN v_cut;
END
$function$;`;

test('a reversal and the packs on PostgreSQL', { timeout: 180000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql } = await startOfferwallPostgres(t);
  for (const file of [HOLD_SCHEMA_MIGRATION, HOLD_MIGRATION]) sql(readMigration(file));
  // The table as production had it when the next one was installed.
  sql(`ALTER TABLE public.offerwall_ledger ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.offerwall_ledger FROM anon, authenticated, service_role;
    GRANT SELECT ON public.offerwall_ledger TO authenticated, service_role;
    CREATE POLICY offerwall_ledger_owner_read ON public.offerwall_ledger FOR SELECT TO authenticated USING (true);`);
  for (const file of [ONCE_MIGRATION, REVIEW_MIGRATION]) sql(readMigration(file));
  const settleMd5 = () => sql(`SELECT md5(pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure))`);
  assert.equal(settleMd5(), LIVE_MD5, 'the rebuilt history is the function production runs');

  let round = 0;
  const settle = (tx, kind, diamonds) => JSON.parse(sql(`SELECT public.fn_offerwall_settle('offerwallgg','${tx}-${round}','${tx}-${round}','${PLAYER}','${kind}',${diamonds},1,NULL,'[]','{}')`));
  const purchased = () => Number(sql(`SELECT LEAST((SELECT diamonds FROM public.profiles WHERE id = '${PLAYER}'),
    (SELECT COALESCE(sum(issued - consumed - refunded - arena_reserved), 0) FROM public.diamond_purchase_lots WHERE user_id = '${PLAYER}'))`));
  const wallet = () => Number(sql(`SELECT diamonds FROM public.profiles WHERE id = '${PLAYER}'`));
  /** 500 Diamonds from a task, `spent` of them gone, and a pack of 200 bought since. */
  const world = (spent) => {
    round += 1;
    sql(`ALTER TABLE public.profiles DISABLE TRIGGER USER;
      DELETE FROM public.diamond_purchase_lots WHERE user_id = '${PLAYER}'; DELETE FROM public.profiles WHERE id = '${PLAYER}';
      INSERT INTO public.profiles VALUES ('${PLAYER}', 0, 0, now());
      ALTER TABLE public.profiles ENABLE TRIGGER USER;`);
    assert.equal(settle('task', 'credit', 500).status, 'credited');
    sql(`ALTER TABLE public.profiles DISABLE TRIGGER USER;
      UPDATE public.profiles SET diamonds = diamonds - ${spent} + 200, diamond_balance = diamond_balance - ${spent} + 200 WHERE id = '${PLAYER}';
      ALTER TABLE public.profiles ENABLE TRIGGER USER;
      INSERT INTO public.diamond_purchase_lots(user_id, issued) VALUES ('${PLAYER}', 200);`);
    return settle('task', 'reversal', 500);
  };

  // Without Club Arena's function the migration refuses, and changes nothing.
  assert.throws(() => sql(readMigration(MIGRATION)), /install Club Arena 20270101034500 first/);
  assert.equal(settleMd5(), LIVE_MD5);
  sql(PACKS);

  // The fault: 200 reward Diamonds were spent, so the reversal took the pack's 200 too.
  assert.equal(world(200).diamonds, -500);
  assert.equal(wallet(), 0);
  settle('next', 'credit', 150);
  assert.equal(purchased(), 150, 'BEFORE: 150 reward Diamonds read as purchased');

  sql(readMigration(MIGRATION));
  assert.throws(() => sql(readMigration(MIGRATION)), /changed since it was read/);
  // Whatever a later migration makes of the settlement is played too, so none can take the line out.
  for (const file of readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((name) => name.endsWith('.sql')).sort()) {
    if (file > MIGRATION && /FUNCTION public\.fn_offerwall_settle\(|'public\.fn_offerwall_settle\(/.test(readMigration(file))) sql(readMigration(file));
  }

  await t.test('a pack gives up what the wallet no longer holds, and the next reward is a reward', () => {
    assert.equal(world(200).diamonds, -500);
    settle('next', 'credit', 150);
    assert.equal(wallet(), 150);
    assert.equal(purchased(), 0);
  });
  await t.test('reward Diamonds go first: a pack the reversal did not reach keeps all of its own', () => {
    assert.equal(world(0).diamonds, -500);
    assert.equal(wallet(), 200);
    assert.equal(purchased(), 200);
  });
  await t.test('a reversal that reaches half of a pack leaves the other half', () => {
    world(100);
    assert.equal(wallet(), 100);
    assert.equal(purchased(), 100);
  });
});
