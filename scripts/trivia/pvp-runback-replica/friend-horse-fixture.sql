-- Extra replica surface for the friend-challenge-to-a-horse qualification
-- (ledger 187). The create, get, list, accept and cancel functions are the
-- shipped ones (friend-horse-extract.mjs); the table matches production. It may
-- already exist in reduced form (summoned-fixture.sql), so it is widened here.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS full_name text;
CREATE TABLE IF NOT EXISTS trivia_friend_challenges(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), challenge_code text,
    challenger_id uuid NOT NULL, challenged_user_id uuid, stake_amount integer, status text, match_id uuid);
ALTER TABLE trivia_friend_challenges ALTER COLUMN status SET DEFAULT 'open',
    ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS trivia_friend_challenges_code ON trivia_friend_challenges(challenge_code);
