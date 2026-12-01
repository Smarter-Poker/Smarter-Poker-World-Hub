-- First-in push/fold charts for 6-handed and 3-handed tables with a 1 BB
-- big-blind ante (2026-11-29 training answer audit).
--
-- A first-in jam depends on how many players are still to act, not on how
-- many seats the table has: the dead money and every stack are the same. A
-- 6-max UTG jam has five players behind it, exactly like the nine-handed
-- MP+1 jam already installed; 6-max MP matches HJ; CO and BTN match
-- themselves; the 3-max BTN is the BTN. The 6-max and 3-max solves were also
-- run separately (scripts/nash-pushfold/multiway_charts.json): across 78
-- charts, no hand that is pure in one is pure the other way in its twin;
-- they differ only in which borderline hands are flagged mixed.
--
-- So these 48 rows are the installed 'Tournament_9max_bba' rows under the
-- seat names of the smaller tables. Data only. Safe to replay.
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT m.game_type, c.stack_depth, m.seat, 'fold_to_hero', c.hand_matrix
FROM public.memory_charts_gold c
JOIN (VALUES
  ('Tournament_6max_bba', 'MP+1', 'UTG'),
  ('Tournament_6max_bba', 'HJ',   'MP'),
  ('Tournament_6max_bba', 'CO',   'CO'),
  ('Tournament_6max_bba', 'BTN',  'BTN'),
  ('Tournament_3max_bba', 'BTN',  'BTN')
) AS m(game_type, source_seat, seat) ON c.hero_position = m.source_seat
WHERE c.game_type = 'Tournament_9max_bba'
  AND c.villain_action = 'fold_to_hero'
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
