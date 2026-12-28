-- Atomic 1-query freshness-checked upsert for Poker Academy reader-position bookmarks.
-- Replaces the 2-query (upsert ignoreDuplicates + conditional update) path in
-- pages/api/training/tool-records.js so out-of-order keepalives never overwrite
-- a newer reading position and each save costs a single database round-trip.

CREATE OR REPLACE FUNCTION public.fn_upsert_academy_reader_position(
  p_user_id uuid,
  p_data jsonb,
  p_updated_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.training_tool_records (
    user_id, tool_id, record_key, record_type, data, updated_at
  )
  VALUES (
    p_user_id,
    'academy-study-notes',
    'reader-position',
    'reader-position',
    p_data,
    p_updated_at
  )
  ON CONFLICT (user_id, tool_id, record_key)
  DO UPDATE SET
    data = EXCLUDED.data,
    updated_at = EXCLUDED.updated_at
  WHERE public.training_tool_records.updated_at < EXCLUDED.updated_at;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_upsert_academy_reader_position(uuid, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_upsert_academy_reader_position(uuid, jsonb, timestamptz) TO service_role;
