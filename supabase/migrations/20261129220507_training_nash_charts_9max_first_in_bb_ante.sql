-- First-in push/fold charts for a 9-handed table with a 1 BB big-blind ante,
-- seats UTG through BTN (2026-11-29 training answer audit).
--
-- Output of scripts/nash-pushfold/solver_multiway.py: jam-or-fold equilibrium,
-- chip EV, callers may overcall, three-way all-ins use Monte Carlo three-way
-- equity. 54 charts (depths 2 to 15 BB; deeper stacks are solved in multiway_charts.json but jam-or-fold stops being a fair stand-in for real play there). Largest remaining deviation gain 0.00055 BB per hand.
-- A third caller is ignored; that affects at most 0.94% of jams in any
-- chart here. Seats and depths where it would exceed 1% are not included
-- (early seats below 9-10 BB) and stay unserved.
--
-- The small blind's jam and the big blind's call are already installed as
-- 'Tournament_bba' (exact, two players). This game_type is new, so readers
-- that ask for 'Cash' or 'Tournament' read what they always read.
--
-- A hand the solve mixes, or that changed between seeds or sits inside three
-- standard errors of the threshold, is stored with a frequency between 0.11
-- and 0.89, which the drill never asks. Encoding as in
-- 20261129204630_training_nash_charts_blind_vs_blind_bb_ante.sql.
-- Data only. Safe to replay: an existing row is left untouched.
WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY['AA','AKo','AKs','AQo','AQs','AJo','AJs','ATo','ATs','A9o','A9s','A8o','A8s','A7o','A7s','A6o','A6s','A5o','A5s','A4o','A4s','A3o','A3s','A2o','A2s','KK','KQo','KQs','KJo','KJs','KTo','KTs','K9o','K9s','K8o','K8s','K7o','K7s','K6o','K6s','K5o','K5s','K4o','K4s','K3o','K3s','K2o','K2s','QQ','QJo','QJs','QTo','QTs','Q9o','Q9s','Q8o','Q8s','Q7o','Q7s','Q6o','Q6s','Q5o','Q5s','Q4o','Q4s','Q3o','Q3s','Q2o','Q2s','JJ','JTo','JTs','J9o','J9s','J8o','J8s','J7o','J7s','J6o','J6s','J5o','J5s','J4o','J4s','J3o','J3s','J2o','J2s','TT','T9o','T9s','T8o','T8s','T7o','T7s','T6o','T6s','T5o','T5s','T4o','T4s','T3o','T3s','T2o','T2s','99','98o','98s','97o','97s','96o','96s','95o','95s','94o','94s','93o','93s','92o','92s','88','87o','87s','86o','86s','85o','85s','84o','84s','83o','83s','82o','82s','77','76o','76s','75o','75s','74o','74s','73o','73s','72o','72s','66','65o','65s','64o','64s','63o','63s','62o','62s','55','54o','54s','53o','53s','52o','52s','44','43o','43s','42o','42s','33','32o','32s','22']) WITH ORDINALITY AS t(c, ord)
), src(stack_depth, hero_position, played, folded, mixed) AS (VALUES
  (2,'BTN','/////////////6//Vf8CV6ACBQIhAQ==','AAAAAAAAAAAAAFAAqgD1qFe9er2UAA==','94s:294')
 ,(3,'BTN','///////////1v6p/Fb4CFaAAAQIhAQ==','AAAAAAAAAAAIAFWA6kGpalUrVq0UAA==','Q3o:509,J6o:110')
 ,(4,'BTN','/////////3/1vypfAa4AFaAAAQIhAQ==','AAAAAAAAAIAKQNWgXlGrSkErVigEAA==','')
 ,(5,'BTN','/////////3/1vwpfAa4ABSAAAQIhAQ==','AAAAAAAAAIAKQPWgVlGqWkErVigEAA==','76s:890')
 ,(6,'BTN','/////////1/1rwJfASoABaAAAQIhAQ==','AAAAAAAAAKAKUK2gVNWqWkEKVigEAA==','')
 ,(7,'BTN','/////////1X1rwJXAaoAFaAABQIhAQ==','AAAAAAAAAKgKUKmoVFWqSkEqUqgEAA==','Q7o:890')
 ,(8,'BTN','//////+//1XlqwBXAaoAFaACBQIhAQ==','AAAAAABAAKoSVKqoVFUqSkEoUqAEAA==','54s:814')
 ,(9,'UTG','/1UUrgIAVQCgAgAFAAIAASAAAQIhAA==','AApAQagKCgFACABQACgABIAAAAAAAQ==','A6s:362,KJo:401')
 ,(9,'MP','/19VvwIAVwCgAgAVAAoAASAAAQIhAQ==','AKAqQKkKCBVAKQBCAKAAFIAABAAAAA==','')
 ,(9,'MP+1','/39X/woAVwCgCgAVAAoABSAAAQIhAQ==','AACoAKGqKFUAoQBCAaQAUIACBAgAAA==','A6o:169,JTo:110')
 ,(9,'CO','/////6sqXwXgCgBVACoAFaAABQIhAQ==','AAAAAFSFoEAVpSoqFZQCQkEKUCgEAA==','Q6s:751')
 ,(9,'BTN','//////+v/1XhKwBXAKoAFaACBQohAQ==','AAAAAABQAKoQlKooVVUqSkEoUqAEAA==','Q3s:680')
 ,(10,'UTG','/xUErgIAVQCgAAAFAAIAASAAAQIBAA==','AAJRUagACgFACAAQAAgABAAAAAAAAQ==','A7s:694,J9s:890,33:503')
 ,(10,'UTG+1','/1UVvgIAVQCgAgAFAAIAASAAAQIhAA==','AAoAQagKCgVAKABQACgABIAAAAAAAQ==','A3s:890')
 ,(10,'MP','/1dVvwIAVQCgAgAFAAoAASAAAQIhAQ==','AKgKQKgKCBVAKABCAKAAFIAABAAAAA==','QJo:875,T8s:890')
 ,(10,'MP+1','/39VvwIAVwCgAgAVAAoAASAAAQIhAQ==','AICoAKkqCFVAIQBCAKAAEIACBAgAAA==','A5o:110,KTo:564,J8s:827,87s:802')
 ,(10,'HJ','//9f/yoAXwDgCgAVAAoABSAAAQIhAQ==','AACAAAWqIFUFoQJKAaQCUoACFAgAAA==','A3o:890,K6s:281')
 ,(10,'CO','/////6sKXwHgCgBVACoAFaAABQIhAQ==','AAAAAFShoFQVpSoKFZQCQkEKECgEAA==','')
 ,(10,'BTN','//////+rf1XhKwBXAaoAFaACBQohAQ==','AAAAAABUgCoUFKooVFUqCkEpUqAEAA==','J6s:110,85s:554')
 ,(11,'UTG','fxUErgIAVQCgAAAFAAIAASAAAQIBAA==','AEBRUagCCgFACAAQAAgAAAAAAAAAAQ==','ATo:770,J9s:110,33:173')
 ,(11,'UTG+1','/1UUrgIAVQCgAgAFAAIAASAAAQIhAA==','AApBQagKCgFACABQACgABAAAAAAAAQ==','KJo:550')
 ,(11,'MP','/1VVvgIAVQCgAgAFAAoAASAAAQIhAQ==','ACgCQagKCBVAKQBCACAAFIAABAAAAA==','A9o:805,QJo:336,T8s:110')
 ,(11,'MP+1','/19VvwoAVwCgCgAVAAoAASAAAQIhAQ==','AKCqAKEqKFVAIQBCAKAAEIACBAAAAA==','KTo:456,87s:167')
 ,(11,'HJ','//9f/woAVwDgCgAVAAoABSAAAQIhAQ==','AACgAIGqIFUBoQJKAaQCUIACFAgAAA==','K7s:110,QTo:110')
 ,(11,'CO','/////6oCXwHgCgBVACoABaAAAQIhAQ==','AAAAAFWooFQVpQoKFZQCQkAKFCgAAA==','86s:110')
 ,(11,'BTN','//////+qf1XgKwBXAKoAFaACBQohAQ==','AAAAAABVgAoVlKooVRQKSkEoUqAEAA==','')
 ,(12,'UTG','fxUArgIAFQCgAAAFAAIAASAAAQIAAA==','gEBRUSgACgBAAAAQAAgAAAAAAAAgAQ==','A5s:890,Q9s:110,J9s:878,44:822')
 ,(12,'UTG+1','/xUErgIAVQCgAgAFAAIAASAAAQIBAA==','AABRUagCCgFACAAQACgABAAAAAAAAQ==','A7s:255,33:890')
 ,(12,'MP','/1VVvgIAVQCgAgAFAAIAASAAAQIhAA==','AAoAQagKChVAKABCACAAFIAAAAAAAA==','T8s:255,98s:890,22:364')
 ,(12,'MP+1','/1dVvwIAVwCgAgAVAAoAASAAAQIhAQ==','AKgKQKEqCBVAIQBCAKAAFIAABAAAAA==','K8s:667,J8s:890')
 ,(12,'HJ','/39X/wIAVwDgCgAVAAoABSAAAQIhAQ==','AICoAKEqKFUAoQBCAaQAUIACBAgAAA==','K8s:253')
 ,(12,'CO','/////6oCXwHgCgBVACoABaAAAQIhAQ==','AAAAAFWooFQVpQoKFZQCQkAKFCgAAA==','86s:623')
 ,(12,'BTN','/////6+qf1XgKgBXAKoAFaACBQohAQ==','AAAAAFAVgAoVlKooVRQKSkEIUqAEAA==','J9o:836')
 ,(13,'UTG','fwUErgIAFQCgAAABAAIAASAAAQIAAA==','gEBRUQgASgBAAAAQAAAAAAAAAAAgAQ==','A8s:541,J9s:110,T9s:890,44:169')
 ,(13,'UTG+1','fxUErgIAVQCgAgAFAAIAASAAAQIBAA==','AEBRUagCCgFACAAQAAgAAAAAAAAAAQ==','ATo:615,33:184')
 ,(13,'MP','/1UUvgIAVQCgAgAFAAIAASAAAQIhAA==','AApBQagKCgFACABQACgABAAAAAAAAQ==','')
 ,(13,'MP+1','/1dVvgIAVwCgAgAVAAoAASAAAQIhAQ==','ACgCQKEqCBVAKQBCAKAAFIAABAAAAA==','A2s:110,K8s:460')
 ,(13,'HJ','/39XvwIAVwCgCgAVAAoAASAAAQIhAQ==','AICoAKEqKFUAoQBCAaAAEIACBAgAAA==','KTo:634,K8s:412,JTo:890,87s:890')
 ,(13,'CO','/////6oAXwHgCgAVACoABaAAAQIhAQ==','AAAAABWqoFQFpQpKBZQCUgAKFCgAAA==','')
 ,(13,'BTN','/////6+qXxXgKgBXAKoAFaACBQohAQ==','AAAAAFAVgEoVlKooVRQKSkEIUiAEAA==','Q9o:738,J9o:609')
 ,(14,'UTG','fwUErgAAFQCgAAABAAIAASAAAQIAAA==','gFBRUQIAQgAAAgAEAAAAAAAAAAAhAA==','')
 ,(14,'UTG+1','fxUErgIAFQCgAAAFAAIAASAAAQIAAA==','gEBRQSgACgBACAAQAAgAAAAAAAAgAQ==','KJo:110,Q9s:174,J9s:890,44:890')
 ,(14,'MP','/1UErgIAVQCgAgAFAAIAASAAAQIhAA==','AAJRQagKCgFACAAQACgABAAAAAAAAQ==','KJo:412')
 ,(14,'MP+1','/1VVvgIAVQCgAgAFAAoAASAAAQIhAQ==','ACgCQakKCBVAKQBCACAAFIAAAAAAAA==','A9o:110,QJo:488,T8s:890')
 ,(14,'HJ','/19VvwoAVwCgCgAVAAoABSAAAQIhAQ==','AICqAKEqKFQAoQBCAaAAEIACBAgAAA==','A7o:284,KTo:405,Q8s:442,JTo:795')
 ,(14,'CO','//9//yoAXwHgCgAVACoABSAAAQIhAQ==','AACAAIWqIFQFpQpKBYQCUgAKFAgAAA==','76s:558')
 ,(14,'BTN','/////6sqXxXgKgBXAKoAFaACBQIhAQ==','AAAAAFSFoEAVhaooVRQCSkEIUigEAA==','')
 ,(15,'UTG','fwUEqgAAFQCgAAABAAIAASAAAQAAAA==','gFBREQIAQAAAAgAEAAAAAAAAAAAhAA==','KQo:110,55:890')
 ,(15,'UTG+1','fwUErgIAFQCgAAABAAIAASAAAQIAAA==','gEBRUQgASgBAAgAAAAAAAAAAAAAgAQ==','A8s:110,T9s:890,44:450')
 ,(15,'MP','/xUArgIAVQCgAgAFAAIAASAAAQIBAA==','AEBRQagCCgFACAAQAAgABAAAAAAAAQ==','A5s:890,KJo:110,33:726')
 ,(15,'MP+1','/1UVvgIAVQCgAgAFAAoAASAAAQIhAA==','AAoAQakKCBVAKABCACAAFIAAAAAAAA==','A3s:110,QJo:734,T8s:110,22:424')
 ,(15,'HJ','/19VvwoAVwCgCgAVAAoAASAAAQIhAQ==','AKAqQKEqKFQAIQBCAaAAFIACBAAAAA==','Q8s:110,JTo:532')
 ,(15,'CO','//9f/woAXwHgCgAVAAoABSAAAQIhAQ==','AACAAIGqIFQFpQpKAYQCUoACFAgAAA==','A3o:212,K7s:855,97s:528')
 ,(15,'BTN','/////6sKXxXgKgBXAKoAFaAABQIhAQ==','AAAAAFShoEAVhaooVRQCSkEIUigEAA==','75s:636')
), built AS (
  SELECT s.stack_depth, s.hero_position,
    (
      SELECT jsonb_object_agg(c.c, jsonb_build_object('push', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('push', 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               'push', split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_9max_bba', stack_depth, hero_position, 'fold_to_hero', hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
