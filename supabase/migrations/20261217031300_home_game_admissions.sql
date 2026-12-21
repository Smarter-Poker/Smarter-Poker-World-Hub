-- Tier 3. AUTHOR: Home Games. AFFECTS: group admission policy, private review history and event fill times.
-- IRREVERSIBLE: no. Existing groups have no new admission restrictions by default.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_claim_failures') IS NOT NULL OR to_regclass('public.hg_badges') IS NULL OR to_regclass('public.hg_admissions') IS NOT NULL
 OR to_regclass('public.hg_member_changes') IS NOT NULL OR to_regclass('public.hg_first_fill') IS NOT NULL
 THEN RAISE EXCEPTION 'admission schema drift'; END IF;
END $pre$;
CREATE TABLE public.hg_admissions(
 group_id uuid PRIMARY KEY REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 referral boolean NOT NULL, mutual boolean NOT NULL
);
CREATE TABLE public.hg_member_changes(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 member_id uuid NOT NULL, state text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
 review_after timestamptz
);
CREATE INDEX hg_member_changes_recent ON public.hg_member_changes(group_id,id DESC);
CREATE INDEX hg_member_changes_member ON public.hg_member_changes(member_id,id DESC);
CREATE TABLE public.hg_claim_failures(
 day date NOT NULL, category text NOT NULL, attempts bigint NOT NULL DEFAULT 1,
 PRIMARY KEY(day,category)
);
ALTER TABLE public.hg_claim_failures ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_only ON public.hg_claim_failures FOR ALL USING(false) WITH CHECK(false);
REVOKE ALL ON TABLE public.hg_claim_failures FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.hg_first_fill(
 game_id uuid PRIMARY KEY REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 filled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.hg_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_member_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_first_fill ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_only ON public.hg_admissions FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_member_changes FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_first_fill FOR ALL USING(false) WITH CHECK(false);
REVOKE ALL ON TABLE public.hg_admissions,public.hg_member_changes,public.hg_first_fill FROM PUBLIC,anon,authenticated,service_role;
DO $post$
BEGIN
 IF has_table_privilege('authenticated','public.hg_member_changes','SELECT') THEN RAISE EXCEPTION 'history boundary'; END IF;
END $post$;
COMMIT;
-- Rollback after dependent functions and triggers are removed, only if no retained history.
-- BEGIN;
-- DROP TABLE public.hg_claim_failures,public.hg_first_fill,public.hg_member_changes,public.hg_admissions;
-- COMMIT;
