-- Tier 3. AUTHOR: Home Games. AFFECTS: optional club tools, nonfinancial season points, host and support summaries.
-- Existing seat, membership, session, push and game lifecycle authorities remain responsible for their writes.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regprocedure('public.hg_night(uuid,text,jsonb)') IS NULL OR
    to_regprocedure('public.hg_plan_ops()') IS NULL OR
    EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('hg_game_desk','hg_desk_ops','hg_close_help'))
 THEN RAISE EXCEPTION 'game desk prerequisite or function drift'; END IF;
END $pre$;

CREATE TABLE public.hg_decisions(
 game_id uuid PRIMARY KEY REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 lead_minutes int NOT NULL DEFAULT 180 CHECK(lead_minutes BETWEEN 0 AND 10080),
 confirmed_at timestamptz, recap_at timestamptz, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.hg_tools(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('Food','Drinks','Supplies','Lost And Found','Dealer')),
 item text NOT NULL CHECK(length(item) BETWEEN 1 AND 80),
 member_id uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL,
 done boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX hg_tools_unique ON public.hg_tools(game_id,category,lower(item));
CREATE INDEX hg_tools_person ON public.hg_tools(member_id);
CREATE TABLE public.hg_chapters(
 group_id uuid PRIMARY KEY REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 60),
 first_day date NOT NULL,last_day date NOT NULL, CHECK(last_day BETWEEN first_day AND first_day+366),
 points integer NOT NULL CHECK(points BETWEEN 1 AND 100), qualify integer NOT NULL CHECK(qualify BETWEEN 1 AND 10000)
);
CREATE TABLE public.hg_badges(
 member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 listed boolean NOT NULL DEFAULT false,introduction text NOT NULL DEFAULT '' CHECK(length(introduction)<=200),
 birthday text NOT NULL DEFAULT '' CHECK(length(birthday)<=5), referred_by uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL
);
CREATE INDEX hg_badges_referrer ON public.hg_badges(referred_by);
CREATE TABLE public.hg_results(
 game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 bonus int NOT NULL CHECK(bonus BETWEEN 0 AND 1000),PRIMARY KEY(game_id,member_id)
);
CREATE INDEX hg_results_member ON public.hg_results(member_id);
ALTER TABLE public.hg_results ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.hg_help(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),member_id uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 topic text NOT NULL CHECK(topic IN ('Joining','Invitations','Seat Reservation','Push Alerts','Streaming','Membership Dispute','Listing Accuracy','Host Conduct')),
 created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, resolved_by uuid
);
CREATE UNIQUE INDEX hg_help_open ON public.hg_help(member_id,topic) WHERE resolved_at IS NULL;
CREATE INDEX hg_help_created ON public.hg_help(created_at DESC);
ALTER TABLE public.hg_tools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_help ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_tools,public.hg_decisions,public.hg_chapters,public.hg_badges,public.hg_help,public.hg_results FROM PUBLIC,anon,authenticated,service_role;

DO $post$
BEGIN
 IF has_table_privilege('authenticated','public.hg_tools','SELECT') OR
    (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relrowsecurity AND relname IN
    ('hg_tools','hg_decisions','hg_chapters','hg_badges','hg_help','hg_results'))<>6 THEN RAISE EXCEPTION 'desk storage boundary'; END IF;
END $post$;
COMMIT;
-- Rollback after the API is removed:
-- BEGIN;
-- DROP TABLE public.hg_tools,public.hg_decisions,public.hg_chapters,public.hg_badges,public.hg_help,public.hg_results;
-- COMMIT;
