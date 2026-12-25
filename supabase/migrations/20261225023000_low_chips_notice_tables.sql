-- LOW CHIPS NOTICE, 1 OF 2: its two own tables (Dan, 2026-12-24).
-- Alone because the live-table DDL guard reads a whole message: the functions in
-- 2 of 2 read player and club relations, these two are new and empty.
-- No foreign key: an orphan row in a notice log is harmless, a lock is not.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.low_chip_notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL,
  club_id     uuid NOT NULL,
  stage       text NOT NULL CHECK (stage IN ('out', 'low', 'promo')),
  bust_key    uuid NOT NULL,
  -- 48 random bits: short enough for a text, far too many to guess.
  code        text NOT NULL UNIQUE DEFAULT left(replace(gen_random_uuid()::text, '-', ''), 12),
  channels    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (user_id, stage, bust_key)
);
CREATE INDEX low_chip_notices_user_created ON public.low_chip_notices (user_id, created_at DESC);
ALTER TABLE public.low_chip_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.low_chip_notices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.low_chip_notices TO service_role;

CREATE TABLE public.player_text_choices (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         uuid NOT NULL,
  topic           text NOT NULL CHECK (topic IN ('low_chips')),
  opted_in        boolean NOT NULL,
  wording_version text NOT NULL CHECK (length(wording_version) BETWEEN 1 AND 40),
  phone           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT opted_in OR phone IS NOT NULL)
);
CREATE INDEX player_text_choices_latest ON public.player_text_choices (user_id, topic, id DESC);
ALTER TABLE public.player_text_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_text_choices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.player_text_choices TO service_role;

COMMIT;
