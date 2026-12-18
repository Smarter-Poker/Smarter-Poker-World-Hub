-- Extra replica surface for the summoned-seat qualification: the friend
-- challenge table, reduced to the columns settlement reads.
CREATE TABLE trivia_friend_challenges(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), challenge_code text,
    challenger_id uuid NOT NULL, challenged_user_id uuid, stake_amount integer, status text, match_id uuid);
