-- The blinds' call-or-fold charts against a first-in all-in, with a 1 BB
-- big-blind ante: nine-handed at 8 to 13 BB and three-handed at 6 to 12 BB
-- (2026-11-30 training answer audit).
--
-- Output of scripts/nash-pushfold/solver_multiway.py (multiway_charts.json,
-- its 'facing_jam:<opener>' charts), built by
-- scripts/nash-pushfold/build_facing_jam_migration.py. 82 rows.
--
-- What a row is: villain_action '<seat>_push' means that seat moved all-in
-- first in, every player between it and the hero folded, and nobody has
-- called yet. hero_position 'SB' is the small blind's call with the big
-- blind still to act behind. hero_position 'BB' is the big blind's call
-- after the small blind folded, which closes the action. Equal stacks, chip
-- EV, all-in or fold; a later player may overcall and three-way all-ins use
-- Monte Carlo three-way equity. Nine-handed, a third caller is ignored,
-- which affects at most 0.94% of jams in any chart here; opener seats and
-- depths where it would reach 1% are not included (UTG, MP, MP+1 and CO at
-- 8 BB; UTG+1 and HJ at 8 and 9 BB). Three-handed nothing is ignored.
-- Largest remaining deviation gain 0.00027 BB per decision.
--
-- The seat is lower case with '+' written 'p' (utgp1_push, mpp1_push). The
-- big blind against the small blind's jam stays where it is, 'sb_push' under
-- 'Tournament_bba'. hand_matrix cells are {call, fold}.
--
-- INSTALL ONLY AFTER the code that knows this node is live. The release
-- before it reads every row of these two game types, cannot validate
-- '<seat>_push', and deals no chart question on a draw that lands on one.
--
-- Encoding as in 20261129220507_training_nash_charts_9max_first_in_bb_ante.sql:
-- hands called, near-threshold folds (explicit 0.0 so a drill asks real
-- decisions), and 'HAND:permille' for hands the solve mixes or could not
-- settle (0.11 to 0.89, never asked).
-- Data only. Safe to replay: an existing row is left untouched.
WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY['AA','AKo','AKs','AQo','AQs','AJo','AJs','ATo','ATs','A9o','A9s','A8o','A8s','A7o','A7s','A6o','A6s','A5o','A5s','A4o','A4s','A3o','A3s','A2o','A2s','KK','KQo','KQs','KJo','KJs','KTo','KTs','K9o','K9s','K8o','K8s','K7o','K7s','K6o','K6s','K5o','K5s','K4o','K4s','K3o','K3s','K2o','K2s','QQ','QJo','QJs','QTo','QTs','Q9o','Q9s','Q8o','Q8s','Q7o','Q7s','Q6o','Q6s','Q5o','Q5s','Q4o','Q4s','Q3o','Q3s','Q2o','Q2s','JJ','JTo','JTs','J9o','J9s','J8o','J8s','J7o','J7s','J6o','J6s','J5o','J5s','J4o','J4s','J3o','J3s','J2o','J2s','TT','T9o','T9s','T8o','T8s','T7o','T7s','T6o','T6s','T5o','T5s','T4o','T4s','T3o','T3s','T2o','T2s','99','98o','98s','97o','97s','96o','96s','95o','95s','94o','94s','93o','93s','92o','92s','88','87o','87s','86o','86s','85o','85s','84o','84s','83o','83s','82o','82s','77','76o','76s','75o','75s','74o','74s','73o','73s','72o','72s','66','65o','65s','64o','64s','63o','63s','62o','62s','55','54o','54s','53o','53s','52o','52s','44','43o','43s','42o','42s','33','32o','32s','22']) WITH ORDINALITY AS t(c, ord)
), src(n, stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  (9,8,'SB','btn_push','/////78KXwHgAgAFAAIAASAAAQIhAQ==','AAAAAEDVoFQVrQpaAawAVIACBAgAAA==','K3s:447')
 ,(9,8,'BB','btn_push','/////////1f1rwJXAaoAFaAABQIhAQ==','AAAAAAAAAKgKUKmoVFWqSkEqUqgEAA==','')
 ,(9,9,'SB','utg_push','/xUALgAAAQAgAAABAAIAASAAAQIAAA==','AEpVkAAAFACAAAAAAAAAAAAAAAAhAA==','')
 ,(9,9,'BB','utg_push','/19VvgAAFQAgAAABAAIAASAAAQIhAA==','AKAqQKgCSgFACgAUAAgABAAAAAAAAQ==','A2s:731,K9s:505,JTs:890')
 ,(9,9,'SB','mp_push','/1cVrgAABQAgAAABAAIAASAAAQIhAA==','AKhKUaoAUgCAAAAEAAAAAAAAAAAAAQ==','')
 ,(9,9,'BB','mp_push','//9f/wIAFwCgAAABAAIAASAAAQIhAQ==','AACgAKmqSBVAKgBUACgAFIAABAAAAA==','')
 ,(9,9,'SB','mpp1_push','/19VvwAAFQAgAAABAAIAASAAAQIhAA==','AICqQKoASgHACgAUAAgAAAAAAAAAAQ==','A7o:788')
 ,(9,9,'BB','mpp1_push','/////woAVwCgAgAFAAIAASAAAQIhAQ==','AAAAABWqKFVBqQBSAagAFIAABAgAAA==','K7s:474,K6s:110')
 ,(9,9,'SB','co_push','//9f/woAVwCgAAABAAIAASAAAQIhAQ==','AACAAJWqKFVAKwBWACgAFIAAAAAAAA==','A3o:876,K7s:523')
 ,(9,9,'BB','co_push','/////78qXwXgCgAVAAoABSAAAQIhAQ==','AAAAAEBVgFoVpSpKFbQCUoAKFAgAAA==','K2s:160,Q9o:523')
 ,(9,9,'SB','btn_push','/////68CXwHgAgAFAAIAASAAAQIhAQ==','AAAAAFC9oFQVrQJaAagAFIACBAgAAA==','')
 ,(9,9,'BB','btn_push','//////+v/1XgKwBXACoABSAAAQIhAQ==','AAAAAABAAKoXlKooVZUCUsEKFCgEAA==','K3o:255')
 ,(9,10,'SB','utg_push','/wUACgAAAQAgAAABAAIAASAAAQIAAA==','AFIVpAAAFAAAAAAAAAAAAAAAAAABAA==','')
 ,(9,10,'BB','utg_push','/1UErgAABQAgAAABAAIAASAAAQIBAA==','AChRUQoAUgCAAgAAAAAAAAAAAAAgAQ==','A9o:771')
 ,(9,10,'SB','utgp1_push','/xUALgAAAQAgAAABAAIAASAAAQIAAA==','AEpVkQAAFAAAAAAAAAAAAAAAAAAhAA==','')
 ,(9,10,'BB','utgp1_push','/19VrgAABQAgAAABAAIAASAAAQIhAA==','AKAqUSoAWgCAAgAEAAgAAAAAAAAAAQ==','')
 ,(9,10,'SB','mp_push','/1cErgAAAQAgAAABAAIAASAAAQIBAA==','AChTUQoAFgCAAAAAAAAAAAAAAAAgAQ==','')
 ,(9,10,'BB','mp_push','/39VvwIAFQCgAAABAAIAASAAAQIhAQ==','AICoQKkqSgVACgAUAAgABIAAAAAAAA==','A5o:110')
 ,(9,10,'SB','mpp1_push','/18VvgAABQAgAAABAAIAASAAAQIhAA==','AKBqQaoAWgCAAgAEAAAAAAAAAAAAAQ==','')
 ,(9,10,'BB','mpp1_push','//9X/wIAFQCgAAABAAIAASAAAQIhAQ==','AACoAKmqSBVACgAUACgABIAABAAAAA==','QJo:166')
 ,(9,10,'SB','hj_push','/39VvwIAFQAgAAABAAIAASAAAQIhAQ==','AICqQKkKSgHACgAUAAgABAAAAAAAAA==','')
 ,(9,10,'BB','hj_push','/////yoAXwCgAAABAAIAASAAAQIhAQ==','AAAAAFWqIFVBKQBWAKgAFIACBAgAAA==','K6s:402,J9s:890')
 ,(9,10,'SB','co_push','//9f/wIAFwCgAAABAAIAASAAAQIhAQ==','AACgAK2qaBVAKgBUACgABIAAAAAAAA==','')
 ,(9,10,'BB','co_push','/////6sCXwHgAgAFAAIAASAAAQIhAQ==','AAAAAFSpoFQFrQJaAawAFIACBAgAAA==','')
 ,(9,10,'SB','btn_push','/////6sAXwCgAgABAAIAASAAAQIhAQ==','AAAAAFSvoFVFqQBWAKgAFIAABAAAAA==','')
 ,(9,10,'BB','btn_push','//////+qfxXgCgAVAAoAASAAAQIhAQ==','AAAAAABUgGoVtapqFaQCVoACFAgAAA==','K5o:564')
 ,(9,11,'SB','utg_push','fwEACgAAAQAgAAABAAIAASAAAQAAAA==','gFQFpAAABAAAAAAAAAAAAAAAAAIBAA==','')
 ,(9,11,'BB','utg_push','/xUALgAAAQAgAAABAAIAASAAAQIAAA==','AEJVkQIAFAAAAAAAAAAAAAAAAAAhAA==','')
 ,(9,11,'SB','utgp1_push','/wUACgAAAQAgAAABAAIAASAAAQIAAA==','AFIVpAAAFAAAAAAAAAAAAAAAAAABAA==','')
 ,(9,11,'BB','utgp1_push','/1cELgAAAQAgAAABAAIAASAAAQIBAA==','AKhSUQIAUgCAAAAAAAAAAAAAAAAgAQ==','A6s:110,KTs:755,QJs:110')
 ,(9,11,'SB','mp_push','/xUALgAAAQAgAAABAAIAASAAAQIBAA==','AEpVkQAAFACAAAAAAAAAAAAAAAAgAA==','')
 ,(9,11,'BB','mp_push','/19VrgAABQAgAAABAAIAASAAAQIhAA==','AKAqQaoASgGAAgAEAAgAAAAAAAAAAQ==','KJo:713,QTs:110')
 ,(9,11,'SB','mpp1_push','/1cErgAAAQAgAAABAAIAASAAAQIBAA==','AKhaUQIAFgCAAAAAAAAAAAAAAAAgAQ==','A6s:125')
 ,(9,11,'BB','mpp1_push','/39VvwIAFQAgAAABAAIAASAAAQIhAQ==','AICqQKkqSgFACgAUAAgABAAAAAAAAA==','JTs:815')
 ,(9,11,'SB','hj_push','/39VvgAABQAgAAABAAIAASAAAQIhAA==','AICqQaoAWgHAAgAEAAgAAAAAAAAAAQ==','')
 ,(9,11,'BB','hj_push','//9f/wIAFwCgAAABAAIAASAAAQIhAQ==','AACgAK2qKFVAKgBUACgABIAAAAAAAA==','Q9s:890')
 ,(9,11,'SB','co_push','//9V/wIAFQAgAAABAAIAASAAAQIhAQ==','AACoAK0qSgXACgAUACgABAAAAAAAAA==','A5o:890')
 ,(9,11,'BB','co_push','/////6sAXwCgAgAFAAIAASAAAQIhAQ==','AAAAAFSroFVFqQBSAagAFIACBAgAAA==','')
 ,(9,11,'SB','btn_push','/////ysAXwCgAAABAAIAASAAAQIhAQ==','AAAAANSroFVFKwBWACgAFIAABAAAAA==','')
 ,(9,11,'BB','btn_push','/////7+qfwHgCgAFAAIAASAAAQIhAQ==','AAAAAEBVgH4VpSpaBawAVIACFAgAAA==','')
 ,(9,12,'SB','utg_push','fwEACgAAAQAgAAABAAIAASAAAQAAAA==','gFYFpAAABAAAAAAAAAAAAAAAAAIAAA==','')
 ,(9,12,'BB','utg_push','/wUACgAAAQAgAAABAAIAASAAAQAAAA==','AFJVgAAAFACAAAAAAAAAAAAAAAABAA==','KQo:110,KJs:773,55:359')
 ,(9,12,'SB','utgp1_push','fwEACgAAAQAgAAABAAIAASAAAQAAAA==','AFYFpAAAFAAAAAAAAAAAAAAAAAABAA==','ATo:110,55:110')
 ,(9,12,'BB','utgp1_push','/wUALgAAAQAgAAABAAIAASAAAQIAAA==','AEIVkAIAFACAAAAAAAAAAAAAAAAhAA==','A8s:603')
 ,(9,12,'SB','mp_push','/xUACgAAAQAgAAABAAIAASAAAQIAAA==','AEpVoAAAFAAAAAAAAAAAAAAAAAAhAA==','KQo:825')
 ,(9,12,'BB','mp_push','/1cFLgAAAQAgAAABAAIAASAAAQIBAA==','AKhK0QIAVACAAAAAAAAAAAAAAAAgAQ==','A4s:110')
 ,(9,12,'SB','mpp1_push','/1cALgAAAQAgAAABAAIAASAAAQIBAA==','AChV0QIAFACAAAAAAAAAAAAAAAAgAQ==','')
 ,(9,12,'BB','mpp1_push','/19VvgAABQAgAAABAAIAASAAAQIhAA==','AKCqQKoCWgGAAgAEAAAAAAAAAAAAAQ==','A2s:602')
 ,(9,12,'SB','hj_push','/18FvgAABQAgAAABAAIAASAAAQIhAA==','AKBqQaoAWgCAAgAEAAAAAAAAAAAAAQ==','A4s:446')
 ,(9,12,'BB','hj_push','/39X/wIAFQAgAAABAAIAASAAAQIhAQ==','AICoAKkqahVACgAUAAgABAAAAAAAAA==','JTs:890')
 ,(9,12,'SB','co_push','/39VvwIAFQAgAAABAAIAASAAAQIhAA==','AICqAKkKSgHACgAUAAgAAAAAAAAAAQ==','KTo:229')
 ,(9,12,'BB','co_push','/////yoAVwCgAAABAAIAASAAAQIhAQ==','AAAAANWqKFVBKwBWACgAFIAABAAAAA==','')
 ,(9,12,'SB','btn_push','//9//wsAVwCgAAABAAIAASAAAQIhAQ==','AACAANSrKFVBKwBWACgABIAAAAAAAA==','K7s:201')
 ,(9,12,'BB','btn_push','/////68KXwHgAgAFAAIAASAAAQIhAQ==','AAAAAFD1oF4VrQpSAagAFIACBAAAAA==','')
 ,(9,13,'SB','utg_push','fwEAAgAAAQAgAAABAAIAASAAAAAAAA==','gFQFpAAABAAAAAAAAAAAAAAAAQIAAA==','KQs:110')
 ,(9,13,'BB','utg_push','fwEACgAAAQAgAAABAAIAASAAAQAAAA==','gFIVpAAABAAAAAAAAAAAAAAAAAIAAA==','A9s:419')
 ,(9,13,'SB','utgp1_push','fwEACgAAAQAgAAABAAIAASAAAQAAAA==','gFQFpAAABAAAAAAAAAAAAAAAAAIBAA==','')
 ,(9,13,'BB','utgp1_push','/wUACgAAAQAgAAABAAIAASAAAQIAAA==','AFIVlAAAFAAAAAAAAAAAAAAAAAABAA==','KJs:890')
 ,(9,13,'SB','mp_push','/wUACgAAAQAgAAABAAIAASAAAQIAAA==','AFJVpAAABAAAAAAAAAAAAAAAAAABAA==','')
 ,(9,13,'BB','mp_push','/xUALgAAAQAgAAABAAIAASAAAQIBAA==','ACpVkQAAFACAAAAAAAAAAAAAAAAgAA==','A7s:890')
 ,(9,13,'SB','mpp1_push','/xUALgAAAQAgAAABAAIAASAAAQIBAA==','AEpVkQIAFAAAAAAAAAAAAAAAAAAgAA==','')
 ,(9,13,'BB','mpp1_push','/1cVrgAAAQAgAAABAAIAASAAAQIhAA==','AKhqQaoAUgCAAAAEAAAAAAAAAAAAAQ==','KJo:792,QJs:890')
 ,(9,13,'SB','hj_push','/18ErgAAAQAgAAABAAIAASAAAQIBAA==','AKBaUQoAUgCAAAAAAAAAAAAAAAAgAQ==','A6s:110,QJs:890')
 ,(9,13,'BB','hj_push','/39VvwAAFQAgAAABAAIAASAAAQIhAQ==','AICqQKsqSgHAAgAEAAgAAAAAAAAAAA==','')
 ,(9,13,'SB','co_push','/39VvgAABQAgAAABAAIAASAAAQIhAA==','AICqQasCWgGAAgAEAAAAAAAAAAAAAQ==','')
 ,(9,13,'BB','co_push','//9//wIAFwCgAAABAAIAASAAAQIhAQ==','AACAAL2qaBVAKgBUACgABIAAAAAAAA==','')
 ,(9,13,'SB','btn_push','//9f/woAFwCgAAABAAIAASAAAQIhAQ==','AACgAPWqaFVAKgAUACgABAAAAAAAAA==','')
 ,(9,13,'BB','btn_push','/////6sCXwCgAgABAAIAASAAAQIhAQ==','AAAAAFS9oFUVqQJWASgAFIAABAAAAA==','JTo:439')
 ,(3,6,'SB','btn_push','//////+r/1XgKwAXACoABSAAAQIhAQ==','AAAAAABUACoVlKooVZQCUsEKVCgEAA==','T7s:110')
 ,(3,6,'BB','btn_push','/////////////6//Vf+qX+ErV641AQ==','AAAAAAAAAAAAAFAAqgBVoB7UqFHKAA==','')
 ,(3,7,'SB','btn_push','//////+qfxXgCgAVAAoAASAAAQIhAQ==','AAAAAABVgGoVpSpKFaQCVoAKFCgAAA==','')
 ,(3,7,'BB','btn_push','///////////1v6pfFa4CV6ACFQohAQ==','AAAAAAAAAAAKQFWgSlGpKFWpSrWUAA==','')
 ,(3,8,'SB','btn_push','/////78KXwHgAgAFAAIAASAAAQIhAQ==','AAAAAEDVoFQVrQpaAawAVIACBAgAAA==','K3s:441')
 ,(3,8,'BB','btn_push','/////////1f1rwJXAaoAFaAABQIhAQ==','AAAAAAAAAKgKUKmoVFWqSkEqUqgEAA==','')
 ,(3,9,'SB','btn_push','/////68CXwHgAgAFAAIAASAAAQIhAQ==','AAAAAFC9oFQVrQJaAagAFIACBAgAAA==','')
 ,(3,9,'BB','btn_push','//////+v/1XgKwBXACoABSAAAQIhAQ==','AAAAAABAAKoXlKooVZUCUsEKFCgEAA==','K3o:265')
 ,(3,10,'SB','btn_push','/////6sAXwCgAgABAAIAASAAAQIhAQ==','AAAAAFSvoFVFqQBWAKgAFIAABAAAAA==','')
 ,(3,10,'BB','btn_push','//////+qfxXgCgAVAAoAASAAAQIhAQ==','AAAAAABUgGoVtapqFaQCVoACFAgAAA==','K5o:592')
 ,(3,11,'SB','btn_push','/////ysAXwCgAAABAAIAASAAAQIhAQ==','AAAAANSroFVFKwBWACgAFIAABAAAAA==','')
 ,(3,11,'BB','btn_push','/////7+qfwHgCgAFAAIAASAAAQIhAQ==','AAAAAEBVgH4VpSpaBawAVIACFAgAAA==','')
 ,(3,12,'SB','btn_push','//9//woAVwCgAAABAAIAASAAAQIhAQ==','AACAANSrKFVBKwBUACgABIAAAAAAAA==','K9o:890,K7s:203')
 ,(3,12,'BB','btn_push','/////68KXwHgAgAFAAIAASAAAQIhAQ==','AAAAAFD1oF4VrQpSAagAFIACBAAAAA==','')
), built AS (
  SELECT s.n, s.stack_depth, s.hero_position, s.villain_action,
    (
      SELECT jsonb_object_agg(c.c, jsonb_build_object('call', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ) || coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('call', 0.0, 'fold', 1.0))
      FROM classes c WHERE get_bit(decode(s.folded, 'base64'), c.i) = 1
    ), '{}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(split_part(m, ':', 1), jsonb_build_object(
               'call', split_part(m, ':', 2)::numeric / 1000,
               'fold', 1 - split_part(m, ':', 2)::numeric / 1000))
      FROM unnest(string_to_array(nullif(s.mixed, ''), ',')) AS m
    ), '{}'::jsonb) AS hand_matrix
  FROM src s
)
INSERT INTO public.memory_charts_gold (game_type, stack_depth, hero_position, villain_action, hand_matrix)
SELECT 'Tournament_' || n || 'max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
