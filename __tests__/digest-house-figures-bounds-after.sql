-- Native proof for 20261219002145, part 2: same reports, and never a whole-table read.
DO $$ DECLARE v_bad jsonb; BEGIN
 SELECT jsonb_agg(jsonb_build_object('day',b.day,'before',b.report,'after',a.report)) INTO v_bad
 FROM house_figures_before b
 CROSS JOIN LATERAL (SELECT public.fn_sp_digest_house_figures(b.day)-'generated_at' AS report) a
 WHERE a.report IS DISTINCT FROM b.report;
 IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'the figures changed: %', v_bad; END IF;
 IF (public.fn_sp_digest_house_figures(NULL)->'horse_cash') IS DISTINCT FROM '{"day":null,"month":null}'::jsonb THEN
  RAISE EXCEPTION 'a missing date invented figures'; END IF;
END $$;
SELECT pg_stat_force_next_flush();
SELECT pg_stat_reset_single_table_counters('rake_attributions'::regclass),
 pg_stat_reset_single_table_counters('ca_hand_facts'::regclass);
SELECT public.fn_sp_digest_house_figures('2026-11-30') IS NOT NULL AS month_end_reported;
SELECT pg_stat_force_next_flush();
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT relname,seq_scan,idx_scan FROM pg_stat_user_tables WHERE relname IN ('rake_attributions','ca_hand_facts') LOOP
  IF r.seq_scan<>0 OR COALESCE(r.idx_scan,0)=0 THEN
   RAISE EXCEPTION 'the report read all of % (seq scans %, index scans %)',r.relname,r.seq_scan,r.idx_scan; END IF;
 END LOOP;
END $$;
