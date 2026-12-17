-- ═══════════════════════════════════════════════════════════════════════
-- 20261217154054_home_game_setup_drafts.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new table, three new RPCs; no existing object changes)
-- AUTHOR:      Home Games UI lane
-- AFFECTS:     public.hg_setup_drafts, public.hg_setup_draft_save(jsonb),
--              public.hg_setup_draft_load(), public.hg_setup_draft_clear()
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   The host setup wizard kept its draft only in the browser's localStorage,
--   so a host who started on a phone and finished on a laptop started over,
--   and the description (the longest thing to type) was never kept at all.
--
-- HOW:
--   One row per account. The draft is written and read only through these
--   SECURITY DEFINER functions, which key every statement on auth.uid(), so a
--   user can only ever reach their own row (the table itself has RLS on, owner
--   policies, and no grants to anon). The save function strips every precise
--   location field (street address, directions, ZIP, coordinates,
--   neighbourhood) at the top level and inside tournament rows, and drops a
--   logo or cover URL unless it points into the caller's own
--   social-pages/<uid>/ upload folder. 16 KB cap, enforced by a CHECK and by
--   the function before writing. The wizard clears the row after a confirmed
--   creation.
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout='3s';

CREATE TABLE public.hg_setup_drafts (
  owner uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  draft jsonb NOT NULL CHECK (jsonb_typeof(draft)='object' AND octet_length(draft::text)<=16384),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.hg_setup_drafts IS
 'One server-side Home Game setup wizard draft per account. No street address, coordinates or foreign media. Read and written through hg_setup_draft_* only.';
ALTER TABLE public.hg_setup_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_setup_drafts FROM PUBLIC,anon,authenticated;
CREATE POLICY hg_setup_drafts_own_read ON public.hg_setup_drafts FOR SELECT TO authenticated USING (owner=auth.uid());
CREATE POLICY hg_setup_drafts_own_write ON public.hg_setup_drafts FOR ALL TO authenticated USING (owner=auth.uid()) WITH CHECK (owner=auth.uid());

-- Precise-location keys never kept in a draft.
CREATE FUNCTION smarter_private.hg_setup_draft_clean(p_fields jsonb, p_owner uuid) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'pg_catalog' AS $$
DECLARE
  hidden text[]:=ARRAY['address','street','street_address','location_notes','directions','zip_code','zip','postal_code',
    'approximate_lat','approximate_lng','latitude','longitude','lat','lng','neighborhood','location_name'];
  clean jsonb; k text; own text:='/social-pages/'||p_owner::text||'/';
BEGIN
  IF p_fields IS NULL OR jsonb_typeof(p_fields)<>'object' THEN RETURN '{}'::jsonb; END IF;
  clean:=p_fields-hidden;
  FOREACH k IN ARRAY ARRAY['profile_photo_url','cover_photo_url'] LOOP
    IF clean ? k AND NOT (jsonb_typeof(clean->k)='string'
        AND clean->>k ~ '^https://[A-Za-z0-9.-]+/storage/v1/object/public/'
        AND position(own IN clean->>k)>0) THEN
      clean:=clean-k;
    END IF;
  END LOOP;
  IF jsonb_typeof(clean->'tournaments')='array' THEN
    clean:=jsonb_set(clean,'{tournaments}',(SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(t)='object' THEN t-hidden ELSE t END),'[]'::jsonb)
      FROM jsonb_array_elements(clean->'tournaments') t));
  END IF;
  IF jsonb_typeof(clean->'tables')='array' THEN
    clean:=jsonb_set(clean,'{tables}',(SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(t)='object' THEN t-hidden ELSE t END),'[]'::jsonb)
      FROM jsonb_array_elements(clean->'tables') t));
  END IF;
  RETURN clean;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_setup_draft_clean(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hg_setup_draft_save(p_draft jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $$
DECLARE viewer uuid:=auth.uid(); step int; clean jsonb; saved timestamptz;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_draft IS NULL OR jsonb_typeof(p_draft)<>'object' OR jsonb_typeof(p_draft->'step') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_draft->'fields') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DRAFT'; END IF;
  step:=(p_draft->>'step')::numeric::int;
  IF step NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'INVALID_DRAFT'; END IF;
  clean:=jsonb_build_object('step',step,'fields',smarter_private.hg_setup_draft_clean(p_draft->'fields',viewer));
  IF octet_length(clean::text)>16384 THEN RAISE EXCEPTION 'DRAFT_TOO_LARGE'; END IF;
  INSERT INTO public.hg_setup_drafts(owner,draft,updated_at) VALUES(viewer,clean,now())
    ON CONFLICT(owner) DO UPDATE SET draft=excluded.draft,updated_at=excluded.updated_at
    RETURNING updated_at INTO saved;
  RETURN jsonb_build_object('saved_at',saved);
END $$;

CREATE FUNCTION public.hg_setup_draft_load() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','extensions' AS $$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT d.draft||jsonb_build_object('saved_at',d.updated_at) INTO result FROM public.hg_setup_drafts d WHERE d.owner=viewer;
  RETURN result;
END $$;

CREATE FUNCTION public.hg_setup_draft_clear() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $$
DECLARE viewer uuid:=auth.uid();
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  DELETE FROM public.hg_setup_drafts WHERE owner=viewer;
  RETURN jsonb_build_object('cleared',true);
END $$;

REVOKE ALL ON FUNCTION public.hg_setup_draft_save(jsonb),public.hg_setup_draft_load(),public.hg_setup_draft_clear() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_setup_draft_save(jsonb),public.hg_setup_draft_load(),public.hg_setup_draft_clear() TO authenticated;
COMMIT;

-- ROLLBACK:
-- BEGIN;
-- DROP FUNCTION public.hg_setup_draft_save(jsonb), public.hg_setup_draft_load(), public.hg_setup_draft_clear();
-- DROP FUNCTION smarter_private.hg_setup_draft_clean(jsonb,uuid);
-- DROP TABLE public.hg_setup_drafts;
-- COMMIT;
