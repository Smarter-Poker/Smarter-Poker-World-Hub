-- Wave 7 Training Games Scale Indexes, Real-Time PvP Blitz Tables, and VIP Custom Solve Queue
-- Additive-only migration (safe, idempotent, strict RLS).

-- 1. Covering indexes for 100k+ solver & cache scale
CREATE INDEX IF NOT EXISTS idx_solved_spots_gold_type_stack_hash
  ON public.solved_spots_gold (game_type, stack_depth, scenario_hash)
  WHERE quality_status = 'validated';

CREATE INDEX IF NOT EXISTS idx_training_question_cache_game_quality_engine
  ON public.training_question_cache (game_id, quality_status, engine_type);

CREATE INDEX IF NOT EXISTS idx_training_answers_user_answered_at
  ON public.training_answers (user_id, answered_at DESC);

-- 2. Real-Time PvP GTO Blitz Ranked Ratings
CREATE TABLE IF NOT EXISTS public.training_pvp_ratings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  elo_rating integer NOT NULL DEFAULT 1200 CHECK (elo_rating BETWEEN 100 AND 3500),
  matches_played integer NOT NULL DEFAULT 0 CHECK (matches_played >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws integer NOT NULL DEFAULT 0 CHECK (draws >= 0),
  total_ev_loss_bb numeric(10,4) NOT NULL DEFAULT 0 CHECK (total_ev_loss_bb >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.training_pvp_ratings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'training_pvp_ratings' AND policyname = 'training_pvp_ratings_public_read'
  ) THEN
    CREATE POLICY training_pvp_ratings_public_read ON public.training_pvp_ratings
      FOR SELECT TO authenticated, anon USING (true);
  END IF;
END $$;

-- 3. Real-Time PvP GTO Blitz Match Rooms
CREATE TABLE IF NOT EXISTS public.training_pvp_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_code text UNIQUE NOT NULL,
  game_id text NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed', 'cancelled')),
  challenger_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opponent_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  hand_count integer NOT NULL DEFAULT 10 CHECK (hand_count BETWEEN 5 AND 20),
  shot_clock_sec integer NOT NULL DEFAULT 15 CHECK (shot_clock_sec BETWEEN 5 AND 60),
  duel_token text,
  challenger_score integer NOT NULL DEFAULT 0,
  opponent_score integer NOT NULL DEFAULT 0,
  challenger_ev_loss numeric(10,4) NOT NULL DEFAULT 0,
  opponent_ev_loss numeric(10,4) NOT NULL DEFAULT 0,
  winner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_training_pvp_matches_status_created
  ON public.training_pvp_matches (status, created_at DESC);

ALTER TABLE public.training_pvp_matches ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'training_pvp_matches' AND policyname = 'training_pvp_matches_auth_read'
  ) THEN
    CREATE POLICY training_pvp_matches_auth_read ON public.training_pvp_matches
      FOR SELECT TO authenticated
      USING (status = 'waiting' OR auth.uid() = challenger_id OR auth.uid() = opponent_id);
  END IF;
END $$;

-- 4. VIP On-Demand M1/M2 PioSOLVER 3.8.0 Custom Solve Queue
CREATE TABLE IF NOT EXISTS public.training_custom_solve_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hero_position text NOT NULL,
  villain_position text NOT NULL,
  stack_depth integer NOT NULL CHECK (stack_depth BETWEEN 10 AND 300),
  pot_type text NOT NULL DEFAULT 'srp' CHECK (pot_type IN ('srp', '3bet', '4bet', 'straddle')),
  board_cards text[] NOT NULL,
  rake_pct numeric(5,4) NOT NULL DEFAULT 0 CHECK (rake_pct >= 0 AND rake_pct <= 0.1),
  rake_cap_bb numeric(6,2) NOT NULL DEFAULT 0 CHECK (rake_cap_bb >= 0 AND rake_cap_bb <= 10),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  result_artifact_id uuid REFERENCES public.solved_spots_gold(id) ON DELETE SET NULL,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_training_custom_solve_queue_user_status
  ON public.training_custom_solve_queue (user_id, status, created_at DESC);

ALTER TABLE public.training_custom_solve_queue ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'training_custom_solve_queue' AND policyname = 'training_custom_solve_queue_own_read'
  ) THEN
    CREATE POLICY training_custom_solve_queue_own_read ON public.training_custom_solve_queue
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;
