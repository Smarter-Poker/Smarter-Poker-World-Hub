-- 20261203024716_digest_rakeback_invoices_split_by_side
-- TIER 3 (read-only report): the daily digest's Rakeback And Invoices report
-- now says which scope each figure covers, so it reconciles with the union
-- Balance Board and the rakeback run log (Dec 2 2026).
--   * Invoices: open totals are split by who owes whom: clubs owe the union
--     (union square-ups, matches fn_union_balance_board owed_to_union to the
--     cent), the union owes clubs (including the union's own house club), and
--     agents owe clubs (agent credit bills). The all-open total stays for reference.
--   * Rakeback: adds the union's player rakeback accounts closed for the week
--     (member clubs only; test clubs outside the union are not counted), how
--     many of those owed nothing, and the club and agent payee counts, beside
--     the players actually paid chips in round 3.
--   * first_payout_ct names what started_ct always was: the time round 1 paid.
-- Same grants as before: service_role only.
BEGIN;
CREATE OR REPLACE FUNCTION public.fn_sp_digest_rakeback_invoices(p_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp
SET statement_timeout='45s' AS $$
DECLARE
 v_day_start timestamptz := p_day::timestamp AT TIME ZONE 'America/Chicago';
 v_day_end timestamptz := (p_day+1)::timestamp AT TIME ZONE 'America/Chicago';
 v_as_of timestamptz := least(now(), (p_day+1)::timestamp AT TIME ZONE 'America/Chicago' + interval '12 hours');
 v_week_end timestamptz; v_week_start timestamptz; v_due timestamptz;
 v_reader uuid := '00000000-0000-0000-0000-000000000000';
 v_rake jsonb; v_inv jsonb;
BEGIN
 v_week_end := public.fn_union_week_start(v_as_of);
 v_week_start := public.fn_union_week_start(v_week_end - interval '1 day');
 v_due := public.fn_union_accounting_run_at(v_week_end);

 WITH u AS (
  SELECT un.id, un.name FROM public.unions un
  WHERE EXISTS (SELECT FROM public.union_settlement_rounds r WHERE r.union_id=un.id AND r.period_end>=v_week_end-interval '35 days')
     OR EXISTS (SELECT FROM public.union_accounting_runs a WHERE a.union_id=un.id AND a.scope_kind='union' AND a.period_end>=v_week_end-interval '35 days')
 ), rounds AS (
  SELECT r.union_id, r.round_no, r.round_name, r.amount, r.payers, r.payees, r.shortfalls, r.executed_at
  FROM public.union_settlement_rounds r JOIN u ON u.id=r.union_id
  WHERE r.period_end=v_week_end AND r.executed_at<=v_as_of
 ), per AS (
  SELECT u.id, u.name,
   (SELECT jsonb_agg(jsonb_build_object('round',r.round_no,'name',r.round_name,'amount',r.amount,'payees',r.payees,
      'shortfalls',r.shortfalls,'executed_at',r.executed_at,
      'executed_ct',to_char(r.executed_at AT TIME ZONE 'America/Chicago','Mon FMDD FMHH12:MI AM')) ORDER BY r.round_no, r.executed_at)
    FROM rounds r WHERE r.union_id=u.id) rounds,
   (SELECT count(DISTINCT r.round_no) FROM rounds r WHERE r.union_id=u.id AND r.round_no BETWEEN 1 AND 3) rounds_done,
   (SELECT min(r.executed_at) FROM rounds r WHERE r.union_id=u.id AND r.round_no=1) started_at,
   (SELECT max(r.executed_at) FROM rounds r WHERE r.union_id=u.id AND r.round_no BETWEEN 1 AND 3) last_round_at,
   (SELECT r.amount FROM rounds r WHERE r.union_id=u.id AND r.round_no=3 ORDER BY r.executed_at DESC LIMIT 1) players_paid,
   (SELECT r.payees FROM rounds r WHERE r.union_id=u.id AND r.round_no=3 ORDER BY r.executed_at DESC LIMIT 1) players,
   (SELECT r.amount FROM rounds r WHERE r.union_id=u.id AND r.round_no=1 ORDER BY r.executed_at DESC LIMIT 1) clubs_paid,
   (SELECT r.amount FROM rounds r WHERE r.union_id=u.id AND r.round_no=2 ORDER BY r.executed_at DESC LIMIT 1) agents_paid,
   (SELECT sum(r.shortfalls) FROM rounds r WHERE r.union_id=u.id) shortfalls,
   (SELECT min(r.executed_at) FROM rounds r WHERE r.union_id=u.id AND r.round_no=4) square_ups_at,
   (SELECT count(*) FROM public.rakeback_periods rp
     WHERE rp.period_start=(v_week_start AT TIME ZONE 'America/Chicago')::date AND rp.status='paid' AND rp.paid_at<=v_as_of
       AND rp.club_id IN (SELECT uc.club_id FROM public.union_clubs uc WHERE uc.union_id=u.id)) player_accounts_closed,
   (SELECT count(*) FROM public.rakeback_periods rp
     WHERE rp.period_start=(v_week_start AT TIME ZONE 'America/Chicago')::date AND rp.status='paid' AND rp.paid_at<=v_as_of
       AND coalesce(rp.rakeback_amount,0)<=0
       AND rp.club_id IN (SELECT uc.club_id FROM public.union_clubs uc WHERE uc.union_id=u.id)) player_accounts_zero,
   -- the union books as they stood at as_of, so a back-dated digest never shows a later close
   CASE WHEN a.finished_at IS NOT NULL AND a.finished_at>v_as_of THEN 'running' ELSE a.status END books_status,
   a.attempts books_attempts,
   CASE WHEN a.finished_at<=v_as_of THEN a.finished_at END books_finished_at
  FROM u LEFT JOIN public.union_accounting_runs a
   ON a.union_id=u.id AND a.scope_kind='union' AND a.period_end=v_week_end
 )
 SELECT jsonb_build_object(
  'week_start',v_week_start,'week_end',v_week_end,'due_at',v_due,
  'week_label',to_char(v_week_start AT TIME ZONE 'America/Chicago','Mon FMDD')||' to '||to_char((v_week_end - interval '1 day') AT TIME ZONE 'America/Chicago','Mon FMDD'),
  'due_ct',to_char(v_due AT TIME ZONE 'America/Chicago','Dy Mon FMDD FMHH12:MI AM'),
  'next_due_ct',to_char(public.fn_union_accounting_run_at(v_week_end+interval '7 days') AT TIME ZONE 'America/Chicago','Dy Mon FMDD FMHH12:MI AM'),
  'run_due_yet',v_as_of>=v_due,
  'run_in_window',v_due>=v_day_end AND v_due<=v_as_of,
  'unions',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'union_id',p.id,'union',p.name,'rounds',coalesce(p.rounds,'[]'::jsonb),'rounds_done',p.rounds_done,
    'complete',p.rounds_done=3,
    'started_ct',to_char(p.started_at AT TIME ZONE 'America/Chicago','FMHH12:MI AM'),
    'finished_ct',to_char(p.last_round_at AT TIME ZONE 'America/Chicago','FMHH12:MI AM'),
    'start_minutes_late',CASE WHEN p.started_at IS NOT NULL THEN greatest(floor(extract(epoch FROM p.started_at-v_due)/60),0)::int END,
    'first_payout_ct',to_char(p.started_at AT TIME ZONE 'America/Chicago','FMHH12:MI AM'),
    'clubs_paid',p.clubs_paid,'agents_paid',p.agents_paid,'players_paid',p.players_paid,'players',p.players,
    'clubs',(SELECT r.payees FROM public.union_settlement_rounds r WHERE r.union_id=p.id AND r.period_end=v_week_end AND r.round_no=1 AND r.executed_at<=v_as_of ORDER BY r.executed_at DESC LIMIT 1),
    'agents',(SELECT r.payees FROM public.union_settlement_rounds r WHERE r.union_id=p.id AND r.period_end=v_week_end AND r.round_no=2 AND r.executed_at<=v_as_of ORDER BY r.executed_at DESC LIMIT 1),
    'player_accounts_closed',p.player_accounts_closed,'player_accounts_zero',p.player_accounts_zero,
    'shortfalls',coalesce(p.shortfalls,0),
    'books_status',coalesce(p.books_status,'not_started'),'books_attempts',p.books_attempts,
    'books_closed_ct',to_char(p.books_finished_at AT TIME ZONE 'America/Chicago','Dy Mon FMDD FMHH12:MI AM'),
    'books_hours_after_due',CASE WHEN p.books_finished_at IS NOT NULL THEN round(extract(epoch FROM p.books_finished_at-v_due)/3600,1) END,
    'square_ups_ct',to_char(p.square_ups_at AT TIME ZONE 'America/Chicago','Dy Mon FMDD FMHH12:MI AM')) ORDER BY p.name) FROM per p),'[]'::jsonb)
 ) INTO v_rake;

 WITH rows AS (
  SELECT public.fn_messenger_invoice_row(v_reader, i.id) r,
   CASE WHEN i.source_credit_invoice_id IS NOT NULL THEN 'agents_owe_clubs'
        WHEN i.breakdown->>'direction'='union owes club' THEN 'union_owes_clubs'
        ELSE 'clubs_owe_union' END side,
   (i.source_credit_invoice_id IS NULL AND i.club_id::text=i.breakdown->>'union_id') own_club
  FROM public.settlement_invoices i
  WHERE i.status IS DISTINCT FROM 'cancelled'
    AND (i.invoice_type='union_weekly_squareup' OR i.source_credit_invoice_id IS NOT NULL)
 ), live AS (
  SELECT r, side, own_club, r->>'kind' kind, r->>'payer_name' payer, r->>'payee_name' payee, r->>'status' st,
   coalesce((r->>'remaining')::numeric,0) rem, (r->>'due_at')::timestamptz due
  FROM rows WHERE r IS NOT NULL
 ), open AS (
  SELECT * FROM live WHERE rem>0 AND st IN ('unpaid','partial','overdue')
 ), receipts AS (
  SELECT l.r->>'number' num, l.payer, l.payee, l.kind, (x->>'amount')::numeric amount, (x->>'received_at')::timestamptz at, x->>'by_name' by_name
  FROM live l, jsonb_array_elements(coalesce(l.r->'receipts','[]'::jsonb)) x
  WHERE (x->>'received_at') IS NOT NULL AND coalesce((x->>'amount')::numeric,0)>0
 )
 SELECT jsonb_build_object(
  'as_of',now(),
  'as_of_ct',to_char(now() AT TIME ZONE 'America/Chicago','Mon FMDD FMHH12:MI AM'),
  'open_count',(SELECT count(*) FROM open),
  'open_remaining',coalesce((SELECT sum(rem) FROM open),0),
  'overdue_count',(SELECT count(*) FROM open WHERE st='overdue'),
  'overdue_remaining',coalesce((SELECT sum(rem) FROM open WHERE st='overdue'),0),
  'oldest_overdue_ct',(SELECT to_char(min(due) AT TIME ZONE 'America/Chicago','Mon FMDD') FROM open WHERE st='overdue'),
  'by_side',coalesce((SELECT jsonb_object_agg(x.side,jsonb_build_object('count',x.n,'remaining',x.rem,'overdue',x.od,'overdue_remaining',x.odr)) FROM (
    SELECT o.side,count(*) n,sum(o.rem) rem,count(*) FILTER (WHERE o.st='overdue') od,coalesce(sum(o.rem) FILTER (WHERE o.st='overdue'),0) odr
    FROM open o GROUP BY o.side) x),'{}'::jsonb),
  'groups',coalesce((SELECT jsonb_agg(g ORDER BY (g->>'remaining')::numeric DESC) FROM (
    SELECT jsonb_build_object('kind',o.kind,'side',o.side,'own_club',bool_or(o.own_club),'payer',o.payer,'payee',o.payee,'open',count(*),'remaining',sum(o.rem),
     'overdue',count(*) FILTER (WHERE o.st='overdue'),
     'overdue_remaining',coalesce(sum(o.rem) FILTER (WHERE o.st='overdue'),0),
     'oldest_due_ct',to_char(min(o.due) AT TIME ZONE 'America/Chicago','Mon FMDD'),
     'next_due_ct',to_char(min(o.due) FILTER (WHERE o.st<>'overdue') AT TIME ZONE 'America/Chicago','Dy Mon FMDD FMHH12:MI AM')) g
    FROM open o GROUP BY o.kind,o.side,o.payer,o.payee) s),'[]'::jsonb),
  'paid_day',jsonb_build_object('count',(SELECT count(*) FROM receipts WHERE at>=v_day_start AND at<v_day_end),
    'amount',coalesce((SELECT sum(amount) FROM receipts WHERE at>=v_day_start AND at<v_day_end),0),
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object('number',num,'payer',payer,'payee',payee,'amount',amount,'by',by_name,
       'at_ct',to_char(at AT TIME ZONE 'America/Chicago','FMHH12:MI AM')) ORDER BY at) FROM receipts WHERE at>=v_day_start AND at<v_day_end),'[]'::jsonb)),
  'paid_week',jsonb_build_object('count',(SELECT count(*) FROM receipts WHERE at>=v_day_end-interval '7 days' AND at<v_day_end),
    'amount',coalesce((SELECT sum(amount) FROM receipts WHERE at>=v_day_end-interval '7 days' AND at<v_day_end),0))
 ) INTO v_inv;

 RETURN jsonb_build_object('day',p_day,'generated_at',now(),
  'basis','Rakeback: the weekly run due 4:00 AM Chicago the Monday after the week; unions only; player counts cover the union member clubs. Invoices: every union square-up and agent credit bill that is not cancelled, read through the Messenger invoice reader; open and overdue are as of when the digest was built, payments are those recorded on the digest day. Totals are split by who owes whom: clubs owe the union, the union owes clubs, agents owe clubs.',
  'rakeback',v_rake,'invoices',v_inv);
END $$;

REVOKE ALL ON FUNCTION public.fn_sp_digest_rakeback_invoices(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_digest_rakeback_invoices(date) TO service_role;
COMMIT;
