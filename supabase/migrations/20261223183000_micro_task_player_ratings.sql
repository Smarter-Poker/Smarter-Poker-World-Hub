-- Player-results and player-submitted star ratings for Earn Diamonds micro tasks.
-- Each offer starts with a deterministic baseline of 7-15 ratings (3.5-5.0 stars)
-- blended with real player completion/screen-out outcomes and explicit player
-- star ratings stored in this table.

CREATE TABLE IF NOT EXISTS public.micro_task_player_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_key text NOT NULL,
  provider text NOT NULL,
  offer_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating numeric(2,1) NOT NULL CHECK (rating >= 1.0 AND rating <= 5.0),
  source text NOT NULL DEFAULT 'player_review' CHECK (source IN ('player_review', 'player_result')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offer_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_micro_task_player_ratings_offer_key
  ON public.micro_task_player_ratings (offer_key);

CREATE INDEX IF NOT EXISTS idx_micro_task_player_ratings_user_id
  ON public.micro_task_player_ratings (user_id);

ALTER TABLE public.micro_task_player_ratings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.micro_task_player_ratings FROM PUBLIC;
REVOKE ALL ON TABLE public.micro_task_player_ratings FROM anon;
REVOKE ALL ON TABLE public.micro_task_player_ratings FROM authenticated;
REVOKE ALL ON TABLE public.micro_task_player_ratings FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.micro_task_player_ratings TO service_role;

DROP POLICY IF EXISTS micro_task_player_ratings_service_all ON public.micro_task_player_ratings;
CREATE POLICY micro_task_player_ratings_service_all
  ON public.micro_task_player_ratings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
