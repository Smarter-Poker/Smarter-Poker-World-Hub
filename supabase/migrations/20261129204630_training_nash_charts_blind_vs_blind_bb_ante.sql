-- Push/fold Nash charts for the blind-versus-blind node with a 1 BB
-- big-blind ante (2026-11-29 training answer audit).
--
-- The charts already here ('Cash' and 'Tournament') are one 6-max, no-ante
-- solve. Training served them under tournament tables that display a
-- big-blind ante, so the answer did not belong to the pot on screen.
--
-- These 40 rows are scripts/nash-pushfold/solver_v2.py output: action folds
-- to the small blind, who jams or folds, and the big blind calls or folds,
-- with the ante in the pot. Two players remain, so nothing is approximated;
-- largest remaining deviation gain 1e-05 BB per hand. Seats with several
-- players still to act are deliberately absent (see the solver's header).
--
-- game_type 'Tournament_bba' is new, so every existing reader that asks for
-- 'Cash' or 'Tournament' (horses, the memory game, the hand matcher) reads
-- exactly what it read before.
--
-- Each row carries the hands the equilibrium plays, the hands nearest the
-- threshold on the fold side (explicit 0.0, so a drill asks real decisions),
-- and the few hands it mixes. Encoding: two base64 bitmaps over the 169 hand
-- classes in the order below (bit n is the n%8 least-significant bit of byte
-- n/8), plus 'HAND:permille' for mixed hands.
-- Data only. Safe to replay: an existing row is left untouched.
WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY['AA','AKo','AKs','AQo','AQs','AJo','AJs','ATo','ATs','A9o','A9s','A8o','A8s','A7o','A7s','A6o','A6s','A5o','A5s','A4o','A4s','A3o','A3s','A2o','A2s','KK','KQo','KQs','KJo','KJs','KTo','KTs','K9o','K9s','K8o','K8s','K7o','K7s','K6o','K6s','K5o','K5s','K4o','K4s','K3o','K3s','K2o','K2s','QQ','QJo','QJs','QTo','QTs','Q9o','Q9s','Q8o','Q8s','Q7o','Q7s','Q6o','Q6s','Q5o','Q5s','Q4o','Q4s','Q3o','Q3s','Q2o','Q2s','JJ','JTo','JTs','J9o','J9s','J8o','J8s','J7o','J7s','J6o','J6s','J5o','J5s','J4o','J4s','J3o','J3s','J2o','J2s','TT','T9o','T9s','T8o','T8s','T7o','T7s','T6o','T6s','T5o','T5s','T4o','T4s','T3o','T3s','T2o','T2s','99','98o','98s','97o','97s','96o','96s','95o','95s','94o','94s','93o','93s','92o','92s','88','87o','87s','86o','86s','85o','85s','84o','84s','83o','83s','82o','82s','77','76o','76s','75o','75s','74o','74s','73o','73s','72o','72s','66','65o','65s','64o','64s','63o','63s','62o','62s','55','54o','54s','53o','53s','52o','52s','44','43o','43s','42o','42s','33','32o','32s','22']) WITH ORDINALITY AS t(c, ord)
), src(stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  (2,'SB','fold_to_hero','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(2,'BB','sb_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(3,'SB','fold_to_hero','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(3,'BB','sb_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(4,'SB','fold_to_hero','//////////////////////+/f7+1AQ==','AAAAAAAAAAAAAAAAAAAAAABAgEBKAA==','')
 ,(4,'BB','sb_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(5,'SB','fold_to_hero','//////////////////////UrVyolAQ==','AAAAAAAAAAAAAAAAAAAAAArUqNXaAA==','')
 ,(5,'BB','sb_push','//////////////////////+/f7+3AQ==','AAAAAAAAAAAAAAAAAAAAAABAgEBIAA==','')
 ,(6,'SB','fold_to_hero','//////////////////+rf/UrVyolAQ==','AAAAAAAAAAAAAAAAAABUgArUqNXaAA==','')
 ,(6,'BB','sb_push','//////////////////+rf/UrVyolAQ==','AAAAAAAAAAAAAAAAAABUgArUqNXaAA==','')
 ,(7,'SB','fold_to_hero','////////////////f/+rf+UrVyolAQ==','AAAAAAAAAAAAAAAAgABUgBrUqNXaAA==','')
 ,(7,'BB','sb_push','////////////////X/+qX+EKFQohAQ==','AAAAAAAAAAAAAAAAoABVoB716vXeAA==','')
 ,(8,'SB','fold_to_hero','////////////////V/+qX+ErVyolAQ==','AAAAAAAAAAAAAAAAqABVoB7UqFXaAA==','52s:540')
 ,(8,'BB','sb_push','/////////////6//Vb4CV6ACBQIhAQ==','AAAAAAAAAAAAAEAAqkH9qFWtWr2WAA==','J3o:832')
 ,(9,'SB','fold_to_hero','////////////////Vf+qX+EqV6olAQ==','AAAAAAAAAAAAAAAAqgBVoB7UqFXaAA==','75o:783')
 ,(9,'BB','sb_push','/////////////6t/Fa4AFaAAAQIhAQ==','AAAAAAAAAAAAAFSA6kGvalUrVq0UAA==','97o:206')
 ,(10,'SB','fold_to_hero','/////////////6//Vf+qX+EqV6olAQ==','AAAAAAAAAAAAAEAAqgBVoB7UqFXaAA==','J3o:81,75o:149')
 ,(10,'BB','sb_push','///////////3vypfAa4ABSAAAQIhAQ==','AAAAAAAAAAAAQNWAflGresUrVCgEAA==','Q2o:117,T7o:369')
 ,(11,'SB','fold_to_hero','/////////////6t/Vf8qX+EKVyolAQ==','AAAAAAAAAAAAAFSAqgDVoB71qNXaAA==','')
 ,(11,'BB','sb_push','///////////1vwJfASoABSAAAQIhAQ==','AAAAAAAAAAAKQP2gXtWqWsEKFCgEAA==','')
 ,(12,'SB','fold_to_hero','/////////////6p/Vb8qX+EKVyolAQ==','AAAAAAAAAAAAAFWAqgDVoB71qNXaAA==','96o:803')
 ,(12,'BB','sb_push','/////////3/1rwBXACoAASAAAQIhAQ==','AAAAAAAAAIAKUP+gV9UqXoEKFAgAAA==','T8o:102')
 ,(13,'SB','fold_to_hero','///////////3v6p/Vb4KX+EKVSolAQ==','AAAAAAAAAAAIQFWAqkH1oBa1KNWaAA==','65o:964')
 ,(13,'BB','sb_push','/////////1flLwBXAAoAASAAAQIhAQ==','AAAAAAAAAKAa0L+oVfUKXoACFAgAAA==','Q6o:755')
 ,(14,'SB','fold_to_hero','///////////1v6p/Vb4CV+EKVSolAQ==','AAAAAAAAAAAKQFWAqkG9oBS1KtWSAA==','86o:923')
 ,(14,'BB','sb_push','//////+//1fhKwAXAAoAASAAAQIhAQ==','AAAAAAAAAKge1K/oVbUKVoACBAgAAA==','K2o:809')
 ,(15,'SB','fold_to_hero','/////////3/1v6p/Vb4CX+EKVSolAQ==','AAAAAAAAAIAKQFWAqkG9oBS1KNWSAA==','65o:461')
 ,(15,'BB','sb_push','//////+//1XgKwAVAAIAASAAAQIhAQ==','AAAAAABAAKof1KtoVbwCVoACBAgAAA==','T9o:201')
 ,(16,'SB','fold_to_hero','/////////3/1r6p/Fb4CV+EKFSolAQ==','AAAAAAAAAIAKUFWAakGtqBSlKpWSAA==','63s:900')
 ,(16,'BB','sb_push','//////+v/xXgCwAFAAIAASAAAQIhAQ==','AAAAAABQAOof9KpqFbwCVIACBAAAAA==','T8s:864')
 ,(17,'SB','fold_to_hero','/////////1/1ryp/Fb4CV+EKVSolAQ==','AAAAAAAAAKAKUNWAKkGpqBSlKpWSAA==','T3s:214')
 ,(17,'BB','sb_push','//////+r/wXgCgAFAAIAASAAAQIhAQ==','AAAAAABUAOoX9ap6FawCVIAABAAAAA==','Q6s:168')
 ,(18,'SB','fold_to_hero','/////////1f1ryp/Fb4CV+EKFSolAQ==','AAAAAAAAAKAKUJWASkGpqBSlapWSAA==','Q6o:666')
 ,(18,'BB','sb_push','//////+qfwXgCgAFAAIAASAAAQIhAQ==','AAAAAABUgPoX9ap6FawAFIAABAAAAA==','K5o:58')
 ,(19,'SB','fold_to_hero','/////////1X1rypfFb4CV+AKFSohAQ==','AAAAAAAAAKoKUIWgQkGpKBWlSpWUAA==','')
 ,(19,'BB','sb_push','//////8qfwHgAgAFAAIAASAAAQIhAQ==','AAAAAADVgP4VvSp6BawAFIAAAAAAAA==','')
 ,(20,'SB','fold_to_hero','/////////1X1rwpfBa4CV+AKFSohAQ==','AAAAAAAAAKoKUIWgQkGpKBWlSpWUAA==','J3s:111,T4s:859,97o:41')
 ,(20,'BB','sb_push','/////78KXwHgAgABAAIAASAAAQIhAQ==','AAAAAED1gH4VvSpaAawAFIAAAAAAAA==','Q9o:791,T9s:433')
 ,(25,'SB','fold_to_hero','//////+rf1XhqwJfAa4CV6ACFQohAQ==','AAAAAABUgCoUFKigVFGoKEUpQqQUAA==','')
 ,(25,'BB','sb_push','/////ysAXwCgAAABAAIAASAAAQIhAA==','AAAAANSvoFVFLwBWACgAAAAAAAAAAQ==','')
), built AS (
  SELECT s.stack_depth, s.hero_position, s.villain_action,
    (
      SELECT jsonb_object_agg(c.c, jsonb_build_object(
               CASE WHEN s.villain_action = 'sb_push' THEN 'call' ELSE 'push' END, 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object(
               CASE WHEN s.villain_action = 'sb_push' THEN 'call' ELSE 'push' END, 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               CASE WHEN s.villain_action = 'sb_push' THEN 'call' ELSE 'push' END,
               split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
