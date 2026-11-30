-- Very short stack push/fold charts with a 1 BB big-blind ante, for Chip &
-- Chair (2 to 6 BB) and the same seats up to where the installed rows begin
-- (2026-11-30 training answer audit). 38 rows. Equal stacks, chip EV, all-in
-- or fold. Built by scripts/nash-pushfold/build_chip_chair_migration.py.
--
-- A. The blinds against a first-in BUTTON jam (18 rows), villain_action
--    'btn_push': 'Tournament_9max_bba' at 2 to 7 BB and 'Tournament_3max_bba'
--    at 2 to 5 BB. Source: multiway_charts.json (solver_multiway.py). Only two
--    players sit behind the button, so its overcall model with three-way
--    Monte Carlo equity covers every all-in: nothing is ignored.
-- B. The CUTOFF first in, nine-handed, 2 to 8 BB (20 rows):
--    'fold_to_hero' / hero CO is the cutoff's jam ({push, fold} cells), and
--    'co_push' / hero SB or BB is that blind's call. Source:
--    fourway_charts.json (solver_fourway.py), written for this migration.
--    Three players sit behind the cutoff; the older three-way model dropped
--    the big blind's call after two callers, which is 3.8% of jams at 6 BB
--    and 78% at 2 BB, so these depths were withheld. The new solve models
--    that four-way all-in (13,520,000 sampled real deals per seed) and
--    lets every caller act on exactly who has called, so nothing is ignored
--    here either. Four-way all-ins are 0.8% of cutoff jams at 8 BB
--    and 39.5% at 2 BB.
--
-- What a call row is: '<seat>_push' means that seat moved all-in first in,
-- every player between it and the hero folded, and nobody has called yet.
-- hero 'SB' calls with the big blind still to act; hero 'BB' calls after the
-- small blind folded. The big blind at 2 BB has no row: after the ante he has
-- only his blind and is already all-in. At 3 BB his chart is "call with
-- every hand" (he is getting better than 4 to 1).
--
-- Measured. Largest remaining deviation gain 0.00025 BB per decision at
-- every node these rows come from (standard so far: about 0.0003 to 0.0005).
-- One node of the cutoff solve does NOT meet that: the big blind after two
-- callers, a rare spot the sampled deals pin down least (0.0075 BB per
-- time it arises at worst). It is not a row here. Its unsettled hands were
-- played all-call and all-fold: no published answer changed sign (largest
-- margin change 0.058 BB). Two independent Monte Carlo seeds were solved
-- separately; a hand is pure only if both seeds play it the same way and its
-- margin is more than 3 standard errors from zero (largest 0.0055 BB).
--
-- THE FOLDED-CARDS GUARD. Like every chart of this family the solve treats
-- the hands of players who folded as independent of the live hands. A
-- real-card simulation (scripts/nash-pushfold/simcheck_fourway.py) measured
-- what that costs: nine-handed, with five early seats holding hands they
-- fold, marginal jams and calls were worth up to 0.85 BB less at 2 BB and
-- 0.40 to 0.50 BB less at 3 to 8 BB than the solve says (small pairs and
-- suited connectors most, ace-high hands almost nothing); with no early
-- folders, at most 0.11 BB. So in these rows a jam or call is stored as pure
-- only when its margin clears that figure (0.12 BB for the three-handed
-- rows). Every hand inside the guard, mixed by the solve, or different
-- between seeds is stored 0.11 to 0.89 and is never asked (1090 hand
-- entries across all rows). Folds are kept: the effect only makes them
-- clearer. The early seats' folding ranges in that simulation are the older
-- model's and are themselves approximate at these depths. The installed
-- nine-handed rows at deeper stacks carry no such guard.
-- All-in or fold is a fair stand-in for real play at these depths.
--
-- NOT included, because it cannot be done honestly yet: first-in jams from
-- the hijack and earlier at 8 BB and under (four or more players behind;
-- five-way all-ins are not modelled), and the button's own call against a
-- cutoff jam (solved, but the drill only seats the caller in a blind).
--
-- Install order: either. The live code already reads 'btn_push', 'co_push'
-- and 'fold_to_hero' under these game types, and a release without these
-- rows simply deals the charts it has. Encoding as in
-- 20261130004313_training_nash_charts_blinds_facing_first_in_jam.sql.
-- Data only. Safe to replay: an existing row is left untouched.
WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY['AA','AKo','AKs','AQo','AQs','AJo','AJs','ATo','ATs','A9o','A9s','A8o','A8s','A7o','A7s','A6o','A6s','A5o','A5s','A4o','A4s','A3o','A3s','A2o','A2s','KK','KQo','KQs','KJo','KJs','KTo','KTs','K9o','K9s','K8o','K8s','K7o','K7s','K6o','K6s','K5o','K5s','K4o','K4s','K3o','K3s','K2o','K2s','QQ','QJo','QJs','QTo','QTs','Q9o','Q9s','Q8o','Q8s','Q7o','Q7s','Q6o','Q6s','Q5o','Q5s','Q4o','Q4s','Q3o','Q3s','Q2o','Q2s','JJ','JTo','JTs','J9o','J9s','J8o','J8s','J7o','J7s','J6o','J6s','J5o','J5s','J4o','J4s','J3o','J3s','J2o','J2s','TT','T9o','T9s','T8o','T8s','T7o','T7s','T6o','T6s','T5o','T5s','T4o','T4s','T3o','T3s','T2o','T2s','99','98o','98s','97o','97s','96o','96s','95o','95s','94o','94s','93o','93s','92o','92s','88','87o','87s','86o','86s','85o','85s','84o','84s','83o','83s','82o','82s','77','76o','76s','75o','75s','74o','74s','73o','73s','72o','72s','66','65o','65s','64o','64s','63o','63s','62o','62s','55','54o','54s','53o','53s','52o','52s','44','43o','43s','42o','42s','33','32o','32s','22']) WITH ORDINALITY AS t(c, ord)
), src(n, stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  (9,2,'SB','btn_push','/////68KfwHgAgAFAAIAASAAAQIBAA==','AAAAAAAAAAAAAAAAAAAAAApAgABIAA==','K7o:890,K6o:890,K5o:890,K4o:890,K3o:890,K3s:890,K2o:890,K2s:890,Q8o:890,Q7o:890,Q7s:890,Q6o:890,Q6s:890,Q5o:890,Q5s:890,Q4o:890,Q4s:890,Q3o:890,Q3s:890,Q2o:890,Q2s:890,J9o:890,J8o:890,J8s:890,J7o:890,J7s:890,J6o:890,J6s:890,J5o:890,J5s:890,J4o:890,J4s:890,J3o:890,J3s:890,J2o:890,J2s:890,T9o:890,T8o:890,T8s:890,T7o:890,T7s:890,T6o:890,T6s:890,T5o:890,T5s:890,T4o:890,T4s:890,T3o:890,T3s:890,T2o:890,T2s:890,98o:890,98s:890,97o:890,97s:890,96o:890,96s:890,95o:890,95s:890,94o:890,94s:890,93o:890,93s:890,92o:890,92s:890,87o:890,87s:890,86o:890,86s:890,85o:890,85s:890,84o:890,84s:890,83s:890,82s:890,76o:890,76s:890,75o:890,75s:890,74o:890,74s:890,73o:890,73s:890,72s:890,65o:890,65s:890,64o:890,64s:890,63o:890,63s:890,62s:890,54o:890,54s:890,53o:890,53s:890,52o:110,52s:890,43o:890,43s:890,42s:890,33:890,32s:890,22:890')
 ,(9,3,'SB','btn_push','//////+v/1XhKwBXACoABSAAAQIhAQ==','AAAAAAAAAAAAAFQAqgDVoB71qNXaAA==','K3o:890,K2o:890,Q7o:890,Q6o:890,Q5o:890,Q4o:890,Q3o:890,Q3s:890,Q2o:890,Q2s:890,J8o:890,J7o:890,J6o:890,J6s:890,J5o:890,J5s:890,J4s:890,J3s:890,J2s:890,T8o:890,T7o:890,T6o:890,T6s:890,T5s:890,T4s:890,T3s:890,T2s:890,98o:890,97o:890,96o:890,96s:890,95s:890,94s:890,93s:890,87o:890,86o:890,86s:890,85s:890,84s:890,76o:890,76s:890,75s:890,74s:890,65o:890,65s:890,64s:890,63s:890,54s:890,53s:890,43s:890')
 ,(9,3,'BB','btn_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(9,4,'SB','btn_push','//////+q/1XgKwBXACoABSAAAQIhAQ==','AAAAAAAAAKAKQJWgUlGpKFUpSqWUAA==','K5o:890,K4o:890,K3o:890,K2o:890,Q7o:890,Q6o:890,Q4s:890,Q3s:890,Q2s:890,J8o:890,J7o:890,J6s:890,J5s:890,J4s:890,J3s:890,T8o:890,T6s:890,T5s:890,98o:890,96s:890,95s:890,87o:890,86s:890,85s:890,76s:890,75s:890,65s:890,64s:890,54s:890')
 ,(9,4,'BB','btn_push','//////////////////+///Wvf7+3AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','92o:890,83o:890,82o:890,73o:890,72o:890,62o:890,52o:890,42o:890,32o:890')
 ,(9,5,'SB','btn_push','//////+qfwXgCwAVAAoAASAAAQIhAQ==','AAAAAABAAKoSUKqgVFUqSkEqUqgEAA==','K5o:890,K4o:890,K3o:890,Q8o:890,Q6s:890,Q5s:890,Q4s:890,Q3s:890,J8o:890,J7s:890,J6s:890,T9o:890,T8o:890,T7s:890,T6s:890,97s:890,96s:890,87s:890,86s:890,76s:890,65s:890')
 ,(9,5,'BB','btn_push','/////////////6t/Vb8KV+EKVSolAQ==','AAAAAAAAAAAAAAAAAABAAApAgABIAA==','J4o:890,J3o:890,J2o:890,T6o:890,T5o:890,T4o:890,T3o:890,T2o:890,96o:890,95o:890,94o:890,93o:890,93s:890,92s:890,86o:890,85o:890,84o:890,83s:890,82s:890,75o:890,74o:890,73o:890,73s:890,72s:890,65o:890,64o:890,63o:890,62s:890,54o:890,53o:890,52o:890,52s:890,43o:890,42s:890,32s:890')
 ,(9,6,'SB','btn_push','/////68KXwHgAgAFAAIAASAAAQIhAQ==','AAAAAABUACoVlKooVZQCUsEKVCgEAA==','K7o:890,K6o:890,K5o:890,K3s:890,K2s:890,Q9o:890,Q8o:890,Q7s:890,Q6s:890,Q5s:890,J9o:890,J8s:890,J7s:890,T9o:890,T8s:890,T7s:110,98s:890,97s:890,87s:890')
 ,(9,6,'BB','btn_push','/////////1/1rwJXACoAFaAABQIhAQ==','AAAAAAAAAAAAAFAAqgBVoB7UqFHKAA==','Q5o:890,Q4o:890,Q3o:890,Q2o:890,J7o:890,J6o:890,J5o:890,J4o:890,J4s:890,J3s:890,J2s:890,T8o:890,T7o:890,T6o:890,T6s:890,T5s:890,T4s:890,T3s:890,T2s:890,98o:890,97o:890,96o:890,96s:890,95s:890,94s:890,93s:890,92s:890,87o:890,86o:890,85s:890,84s:890,76o:890,75o:890,75s:890,74s:890,73s:890,65o:890,64s:890,63s:890,54o:890,54s:890,53s:890,52s:890,43s:890,42s:890')
 ,(9,7,'SB','btn_push','/////6sAXwCgAgABAAIAASAAAQIhAQ==','AAAAAABVgGoVpSpKFaQCVoAKFCgAAA==','K8o:890,K7o:890,K6o:890,K5s:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8s:890,Q7s:890,Q6s:890,JTo:890,J8s:890,T9s:890,T8s:890,98s:890')
 ,(9,7,'BB','btn_push','//////+//1XgCwAVAAoAASAAAQIhAQ==','AAAAAAAAAAAKQFWgSlGpKFWpSrWUAA==','K2o:890,Q7o:890,Q6o:890,Q5o:890,Q4o:890,Q4s:890,Q3s:890,Q2s:890,J8o:890,J7o:890,J7s:890,J6s:890,J5s:890,J4s:890,J3s:890,J2s:890,T9o:890,T8o:890,T7s:890,T6s:890,T5s:890,T4s:890,98o:890,97s:890,96s:890,95s:890,87o:890,87s:890,86s:890,85s:890,76s:890,75s:890,65s:890,64s:890,54s:890')
 ,(9,2,'SB','co_push','//9//6sAXwCgAgABAAIAASAAAQIBAA==','AAAAAAAAAAAAAAAAAABAAApQgEBIAA==','A2o:890,K8o:890,K7o:890,K6o:890,K5o:890,K5s:890,K4o:890,K4s:890,K3o:890,K3s:890,K2o:890,K2s:890,Q9o:890,Q8o:890,Q8s:890,Q7o:890,Q7s:890,Q6o:890,Q6s:890,Q5o:890,Q5s:890,Q4o:890,Q4s:890,Q3o:890,Q3s:890,Q2o:890,Q2s:890,JTo:890,J9o:890,J8o:890,J8s:890,J7o:890,J7s:890,J6o:890,J6s:890,J5o:890,J5s:890,J4o:890,J4s:890,J3o:890,J3s:890,J2o:890,J2s:890,T9o:890,T9s:890,T8o:890,T8s:890,T7o:890,T7s:890,T6o:890,T6s:890,T5o:890,T5s:890,T4o:890,T4s:890,T3o:890,T3s:890,T2o:890,T2s:890,98o:890,98s:890,97o:890,97s:890,96o:890,96s:890,95o:890,95s:890,94o:890,94s:890,93o:890,93s:890,92s:890,87o:890,87s:890,86o:890,86s:890,85o:890,85s:890,84o:890,84s:890,83s:890,82s:890,76o:890,76s:890,75o:890,75s:890,74o:890,74s:890,73s:890,72s:890,65o:890,65s:890,64o:890,64s:890,63o:890,63s:890,62s:890,54o:890,54s:890,53o:890,53s:890,52s:890,43o:890,43s:890,42s:890,33:890,32s:890,22:890')
 ,(9,3,'SB','co_push','//////+q/1XgKwBXAAoABSAAAQIhAQ==','AAAAAAAAAAAIAFWAqkD1oBa1qtWaAA==','K5o:890,K4o:890,K3o:890,K2o:890,Q7o:890,Q6o:890,Q5o:890,Q4o:890,Q4s:890,Q3o:890,Q3s:890,Q2s:890,J8o:890,J7o:890,J6o:890,J6s:890,J5s:890,J4s:890,J3s:890,J2s:890,T8o:890,T7o:890,T6s:890,T5s:890,T4s:890,T3s:890,T2s:890,98o:890,97o:890,97s:890,96s:890,95s:890,94s:890,87o:890,86o:890,86s:890,85s:890,84s:890,76o:890,76s:890,75s:890,74s:890,65s:890,64s:890,63s:890,54s:890,53s:890,43s:890')
 ,(9,3,'BB','co_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(9,4,'SB','co_push','/////68qfwXgCgAVAAoAASAAAQIhAA==','AAAAAABQAKgKUKGgVFGqCkUpUqQUAA==','K7o:890,K6o:890,K5o:890,K4o:890,K2s:890,Q8o:890,Q7o:501,Q6s:890,Q5s:890,Q4s:890,Q3s:890,Q2s:890,J9o:890,J8o:890,J7s:890,J6s:890,J5s:890,J4s:890,T9o:890,T8o:890,T7s:890,T6s:890,98o:890,97s:890,96s:890,87s:890,86s:890,85s:890,76s:890,75s:890,65s:890,54s:890,22:890')
 ,(9,4,'BB','co_push','////////////////f/+r//Wvf7+3AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','T2o:890,94o:890,93o:890,92o:890,83o:890,82o:890,73o:890,72o:890,62o:890,52o:890,42o:890,32o:890')
 ,(9,5,'SB','co_push','/////6sCXwHgAgAFAAIAASAAAQIhAQ==','AAAAAABVgAoVlKooFZQCQgAKFCgEAA==','K8o:890,K7o:890,K6o:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q7s:890,Q6s:890,Q5s:890,J9o:890,J8s:890,J7s:890,T9o:890,T8s:890,T7s:890,98s:890,97s:890,87s:890,86s:890,76s:890')
 ,(9,5,'BB','co_push','///////////1v6pfFa4CV6AKFSolAQ==','AAAAAAAAAAAAAAAAgABUAApQgEBIAA==','Q3o:890,Q2o:890,J6o:890,J5o:890,J4o:890,J3o:890,J2o:890,T7o:890,T6o:890,T5o:890,T4o:890,T3o:890,T3s:890,T2s:890,97o:890,96o:890,95o:890,94s:890,93s:890,92s:890,86o:890,85o:890,84o:890,84s:890,83s:890,82s:890,76o:890,75o:890,74o:890,73s:890,72s:890,65o:890,64o:890,63o:890,63s:890,62s:890,54o:890,53o:890,52s:890,43o:890,42s:890,32s:890')
 ,(9,6,'SB','co_push','//9//ysAXwCgAAABAAIAASAAAQIhAA==','AAAAAFCFgFAVpQpKAaAAVIACFAgAAA==','A2o:890,K8o:890,K6s:890,K5s:890,K4s:890,K3s:890,Q9o:890,Q8s:890,Q7s:890,JTo:890,J9s:890,J8s:890,T9s:890,T8s:890,98s:890,22:890')
 ,(9,6,'BB','co_push','//////+v/1XlKwBXACoABaAAAQIhAQ==','AAAAAAAAAAAIQFWAqkD1oBa1qFXaAA==','K3o:890,K2o:890,Q7o:890,Q6o:890,Q5o:890,Q4o:890,Q3o:890,Q2s:890,J8o:890,J7o:890,J6s:890,J5s:890,J4s:890,J3s:890,J2s:890,T8o:890,T7o:890,T6s:890,T5s:890,T4s:890,T3s:890,T2s:890,98o:890,97o:890,96s:890,95s:890,94s:890,87o:890,86o:890,86s:890,85s:890,84s:890,76o:890,75s:890,74s:890,65o:890,65s:890,64s:890,63s:890,54s:890,53s:890,52s:890,43s:890')
 ,(9,7,'SB','co_push','//9f/woAFwCgAAABAAIAASAAAQIhAA==','AAAAAFChoFQFKQBSAagAFIACBAgAAA==','A3o:890,A2o:890,K9o:890,K8o:110,K7s:890,K6s:890,K5s:890,K4s:156,QTo:890,Q9s:890,Q8s:890,JTo:890,J9s:890,T9s:890,22:890')
 ,(9,7,'BB','co_push','/////7+qfwHgAgAFAAIAASAAAQIhAQ==','AAAAAAAAAKgKUKGgVFGqKkUpUqQUAA==','K6o:890,K5o:890,K4o:890,K3o:890,K2o:890,Q8o:890,Q7o:252,Q7s:890,Q6s:890,Q5s:890,Q4s:890,Q3s:890,Q2s:890,J9o:890,J8o:890,J8s:890,J7s:890,J6s:890,J5s:890,J4s:890,T9o:890,T8o:890,T8s:890,T7s:890,T6s:890,98o:890,98s:890,97s:890,96s:890,87s:890,86s:890,85s:890,76s:890,75s:890,65s:890,54s:890')
 ,(9,8,'SB','co_push','//9X/wIAFQAgAAABAAIAASAAAQIhAA==','AAAAAFSqIFVAKQBSACgAFIAABAAAAA==','A4o:890,A3o:890,A2o:890,K9o:890,K8s:890,K7s:890,K6s:890,QJo:890,QTo:890,Q9s:890,JTs:890,J9s:890,T9s:890,22:890')
 ,(9,8,'BB','co_push','/////6sCXwCgAgAFAAIAASAAAQIhAQ==','AAAAAABUgAoVlKooFZQCUgAKFCgAAA==','K8o:890,K7o:890,K6o:890,K5o:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8s:890,Q7s:890,Q6s:890,Q5s:890,JTo:890,J9o:661,J8s:890,J7s:890,T9o:679,T8s:890,T7s:890,98s:890,97s:890,87s:890,76s:890')
 ,(3,2,'SB','btn_push','////////////////f/+rf/WrX6+1AQ==','AAAAAAAAAAAAAAAAAAAAAApAgABIAA==','T2o:890,94o:890,93o:890,92o:890,84o:890,74o:890,73o:890,63o:890,53o:890,52o:110,43o:890')
 ,(3,3,'SB','btn_push','///////////1v6p/Vb4CV6AKFSohAQ==','AAAAAAAAAAAAAFQAqgDVoB71qNXaAA==','Q3o:890,Q2o:890,J6o:890,J5o:890,T6o:890,T2s:890,96o:890,94s:890,93s:890,86o:890,84s:890,76o:890,65o:890,63s:890,43s:890')
 ,(3,3,'BB','btn_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(3,4,'SB','btn_push','//////+//1f1rwJfAa4AFaACBQohAQ==','AAAAAAAAAKAKQJWgUlGpKFUpSqWUAA==','K2o:890,Q6o:890,J7o:890,J4s:890,J3s:890,T5s:890,95s:890,87o:890,85s:890,64s:890')
 ,(3,4,'BB','btn_push','////////////////////////////AQ==','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','')
 ,(3,5,'SB','btn_push','//////+r/1XhKwBXACoABaAAAQIhAQ==','AAAAAABAAKoSUKqgVFUqSkEqUqgEAA==','K4o:890,K3o:890,Q3s:890,J8o:890,J6s:890,T8o:890,T6s:890,96s:890,86s:890,65s:890')
 ,(3,5,'BB','btn_push','////////////////f/+rf/WvX7+3AQ==','AAAAAAAAAAAAAAAAAABAAApAgABIAA==','T2o:890,94o:890,93o:890,84o:890,73o:890,63o:890,52o:890')
), built AS (
  SELECT s.n, s.stack_depth, s.hero_position, s.villain_action,
    coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('call', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ), '{}'::jsonb) || coalesce((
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

WITH classes AS (
  SELECT c, (ord - 1)::int AS i
  FROM unnest(ARRAY['AA','AKo','AKs','AQo','AQs','AJo','AJs','ATo','ATs','A9o','A9s','A8o','A8s','A7o','A7s','A6o','A6s','A5o','A5s','A4o','A4s','A3o','A3s','A2o','A2s','KK','KQo','KQs','KJo','KJs','KTo','KTs','K9o','K9s','K8o','K8s','K7o','K7s','K6o','K6s','K5o','K5s','K4o','K4s','K3o','K3s','K2o','K2s','QQ','QJo','QJs','QTo','QTs','Q9o','Q9s','Q8o','Q8s','Q7o','Q7s','Q6o','Q6s','Q5o','Q5s','Q4o','Q4s','Q3o','Q3s','Q2o','Q2s','JJ','JTo','JTs','J9o','J9s','J8o','J8s','J7o','J7s','J6o','J6s','J5o','J5s','J4o','J4s','J3o','J3s','J2o','J2s','TT','T9o','T9s','T8o','T8s','T7o','T7s','T6o','T6s','T5o','T5s','T4o','T4s','T3o','T3s','T2o','T2s','99','98o','98s','97o','97s','96o','96s','95o','95s','94o','94s','93o','93s','92o','92s','88','87o','87s','86o','86s','85o','85s','84o','84s','83o','83s','82o','82s','77','76o','76s','75o','75s','74o','74s','73o','73s','72o','72s','66','65o','65s','64o','64s','63o','63s','62o','62s','55','54o','54s','53o','53s','52o','52s','44','43o','43s','42o','42s','33','32o','32s','22']) WITH ORDINALITY AS t(c, ord)
), src(n, stack_depth, hero_position, villain_action, played, folded, mixed) AS (VALUES
  (9,2,'CO','fold_to_hero','/xUArgAABQAgAAABAAIAASAAAAAAAA==','AAAAAAAAAIACQAGAQAEIAkEIEAgAAA==','A9o:890,A8o:890,A7o:890,A7s:890,A6o:890,A6s:890,A5o:890,A5s:890,A4o:890,A4s:890,A3o:890,A3s:890,A2o:890,A2s:890,KJo:890,KTo:890,K9o:890,K9s:890,K8o:890,K8s:890,K7o:890,K7s:890,K6o:890,K6s:890,K5o:890,K5s:890,K4o:890,K4s:890,K3o:890,K3s:890,K2o:890,K2s:890,QJo:890,QTo:890,QTs:890,Q9o:890,Q9s:890,Q8o:890,Q8s:890,Q7o:890,Q7s:890,Q6o:890,Q6s:890,Q5o:890,Q5s:890,Q4s:890,Q3s:890,Q2s:890,JTo:890,JTs:890,J9o:890,J9s:890,J8o:890,J8s:890,J7o:890,J7s:890,J6s:890,J5s:890,J4s:890,J3s:890,J2s:890,T9o:890,T9s:890,T8o:890,T8s:890,T7o:890,T7s:890,T6s:890,T5s:890,T4s:500,98o:890,98s:890,97o:110,97s:890,96s:890,95s:110,87s:890,86s:890,85s:500,76s:890,75s:890,66:890,65s:890,55:890,44:890,33:890,22:890')
 ,(9,3,'CO','fold_to_hero','//9f/6sAXwHgAgAFAAIAASAAAQIBAA==','AAAAAABQAKgCUKmgVBEKSkEKFCgAAA==','A3o:890,A2o:890,K8o:890,K7o:890,K6o:890,K5o:890,K5s:890,K4o:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8o:890,Q7o:890,Q7s:890,Q6s:890,Q5s:890,Q4s:890,Q3s:890,Q2s:890,J9o:890,J8o:890,J8s:890,J7s:890,J6s:890,J5s:890,T9o:890,T8o:890,T8s:890,T7s:890,T6s:890,98o:890,98s:890,97s:890,96s:890,87s:890,86s:890,76s:890,33:890,22:890')
 ,(9,4,'CO','fold_to_hero','//9//6sCXwHgCgAFAAIAASAAAQIBAA==','AAAAAABUAKoSUKigVJUCSkEKFAgAAA==','A2o:890,K8o:890,K7o:890,K6o:890,K5o:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8o:890,Q7s:890,Q6s:890,Q5s:890,Q4s:890,Q3s:890,J9o:890,J8o:890,J7s:890,J6s:890,J5s:110,T9o:890,T8o:110,T8s:890,T7s:890,T6s:499,98s:890,97s:890,87s:890,86s:110,76s:890,33:890,22:890')
 ,(9,5,'CO','fold_to_hero','//9//6sCXwHgAgAFAAIAASAAAQIhAA==','AAAAAABUAKoUlKooVZQCUoACFAgAAA==','A2o:890,K8o:890,K7o:890,K6o:890,K5o:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8o:890,Q7s:890,Q6s:890,Q5s:890,Q4s:890,J9o:890,J8s:890,J7s:890,T9o:890,T8s:890,T7s:890,98s:890,97s:890,87s:890,22:890')
 ,(9,6,'CO','fold_to_hero','//9//6sAXwCgAgAFAAIAASAAAQIhAA==','AAAAAABVgAoVlCooFYQCUoACFAgAAA==','A2o:890,K8o:890,K7o:890,K6o:890,K5s:890,K4s:890,K3s:890,K2s:890,Q9o:890,Q8s:890,Q7s:890,Q6s:890,Q5s:890,JTo:890,J9o:890,J8s:890,J7s:890,T9o:890,T8s:890,T7s:890,98s:890,97s:890,87s:890,22:890')
 ,(9,7,'CO','fold_to_hero','//9//yoAVwCgAAABAAIAASAAAQIhAQ==','AAAAAABVgAoVhCoIBYQCUgAKFCgAAA==','A2o:890,K9o:890,K8o:890,K7o:890,K6o:843,K6s:890,K5s:890,K4s:890,K3s:890,K2s:890,QTo:890,Q9o:890,Q8s:890,Q7s:890,Q6s:890,Q5s:431,JTo:890,J9o:890,J9s:890,J8s:890,J7s:890,T9o:197,T9s:890,T8s:890,T7s:890,98s:890,97s:890,87s:890,76s:890')
 ,(9,8,'CO','fold_to_hero','//9//wIAFwCgAAABAAIAASAAAQIhAQ==','AAAAAFAFgEAVhQoKAYQCQgAKFCgAAA==','A2o:890,K9o:890,K8o:890,K8s:890,K7s:890,K6s:890,K5s:890,K4s:890,K3s:890,K2s:890,QTo:890,Q9o:890,Q9s:890,Q8s:890,Q7s:890,Q6s:890,JTo:890,J9s:890,J8s:890,J7s:473,T9s:890,T8s:890,T7s:890,98s:890,97s:890,87s:890,86s:635,76s:890')
), built AS (
  SELECT s.n, s.stack_depth, s.hero_position, s.villain_action,
    coalesce((
      SELECT jsonb_object_agg(c.c, jsonb_build_object('push', 1.0, 'fold', 0.0))
      FROM classes c WHERE get_bit(decode(s.played, 'base64'), c.i) = 1
    ), '{}'::jsonb) || coalesce((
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
SELECT 'Tournament_' || n || 'max_bba', stack_depth, hero_position, villain_action, hand_matrix
FROM built
ON CONFLICT (game_type, stack_depth, hero_position, villain_action) DO NOTHING;
