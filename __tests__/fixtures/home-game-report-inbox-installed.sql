-- The Home Games report route as production runs it (read 2026-12-18 4:37 PM Central).
-- Club Arena owns and installed it: 20261218182000 and 20261218182100. The body is
-- pinned by md5 in home-game-report-inbox-postgres.test.mjs.

CREATE OR REPLACE FUNCTION smarter_private.hg_report_to_inbox()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  -- One body serves four tables, so the row is read by key.
  r jsonb := to_jsonb(NEW);
  grp uuid := (r ->> 'group_id')::uuid;
  sender uuid := coalesce(r ->> 'user_id', r ->> 'reporter')::uuid;
  game_title text;
  group_name text;
  about text;
  what text;
  level text := 'medium';
  note_ text := nullif(btrim(regexp_replace(coalesce(r ->> 'note', ''), '\s+', ' ', 'g')), '');
BEGIN
  IF TG_TABLE_NAME = 'hg_safety_alerts' THEN
    SELECT e.group_id, coalesce(nullif(btrim(regexp_replace(e.title, '\s+', ' ', 'g')), ''), 'Home Game') INTO grp, game_title
      FROM public.commander_home_games e WHERE e.id = (r ->> 'game_id')::uuid;
    level := CASE WHEN r ->> 'kind' = 'other' THEN 'high' ELSE 'critical' END;
    what := CASE r ->> 'kind' WHEN 'emergency' THEN 'Emergency At The Game'
                              WHEN 'unsafe' THEN 'A Player Feels Unsafe' ELSE 'Problem At The Game' END;
  ELSIF TG_TABLE_NAME = 'hg_age_flags' THEN
    sender := (r ->> 'flagged_by')::uuid;
    about := public.fn_hg_caller_display_name((r ->> 'user_id')::uuid);
    level := 'high';
    what := 'Possible Underage Player';
  ELSIF TG_TABLE_NAME = 'hg_reports' THEN
    level := CASE WHEN r ->> 'topic' IN ('safety', 'underage', 'harassment') THEN 'high' ELSE 'medium' END;
    what := initcap(r ->> 'target') || ' Report: ' || initcap(r ->> 'topic');
  ELSE
    SELECT m.group_id, m.user_id INTO grp, sender
      FROM public.commander_home_members m WHERE m.id = (r ->> 'member_id')::uuid;
    what := 'Help Request: ' || (r ->> 'topic');
  END IF;
  SELECT btrim(regexp_replace(g.name, '\s+', ' ', 'g')) INTO group_name FROM public.commander_home_groups g WHERE g.id = grp;

  INSERT INTO public.live_help_tickets (user_id, subject, description, priority, status)
  VALUES (sender,
    left('[BUG] Home Game ' || what || coalesce(' - ' || group_name, ''), 200),
    concat_ws(E'\n',
      'Group: ' || coalesce(group_name, 'Removed'),
      'Game: ' || game_title,
      'Player: ' || about,
      'What Is Wrong: ' || what,
      '',
      coalesce('They Say: ' || note_, 'No Note Was Added.'),
      '',
      CASE TG_TABLE_NAME
        WHEN 'hg_age_flags' THEN 'This Player Cannot Join New Home Games Until You Answer In Safety And Age Review.'
        ELSE 'Answer It On The Home Game Operations Page.' END)
    || E'\n\n---\nPage: https://smarter.poker/hub/admin/home-game-operations'
    || E'\nUser Agent: Home Games' || E'\nReported: ' || now()::text,
    level, 'open');
  RETURN NULL;
END $function$;

REVOKE ALL ON FUNCTION smarter_private.hg_report_to_inbox() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER zz_hg_report_reaches_inbox AFTER INSERT ON public.hg_safety_alerts
  FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_report_to_inbox();
CREATE TRIGGER zz_hg_report_reaches_inbox AFTER INSERT ON public.hg_age_flags
  FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_report_to_inbox();
CREATE TRIGGER zz_hg_report_reaches_inbox AFTER INSERT ON public.hg_reports
  FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_report_to_inbox();
CREATE TRIGGER zz_hg_report_reaches_inbox AFTER INSERT ON public.hg_help
  FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_report_to_inbox();
