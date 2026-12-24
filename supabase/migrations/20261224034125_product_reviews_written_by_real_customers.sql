-- ═══════════════════════════════════════════════════════════════════════
-- product_reviews_written_by_real_customers
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive, no table DDL)
-- AFFECTS:     fn_product_review_submit, fn_product_review_moderate,
--              fn_product_review_summary (all new, service_role only)
-- IRREVERSIBLE: no
--
-- WHO MAY REVIEW:
--   smarter_private.sp_real_humans, minus admins. A review is a statement by a
--   customer, so an account the platform operates (staff, probes, certification
--   accounts, horses) may not write one: that would be a fabricated review.
--   It takes nothing from a horse that a player earns by playing.
--
-- Nothing here pays for a review, and a review an operator hid cannot publish
-- itself again by being resubmitted.
--
-- ROLLBACK:
--   DROP FUNCTION public.fn_product_review_submit(uuid,text,smallint,text,text,text,boolean);
--   DROP FUNCTION public.fn_product_review_moderate(uuid,uuid,text,text);
--   DROP FUNCTION public.fn_product_review_summary();
-- ═══════════════════════════════════════════════════════════════════════

CREATE FUNCTION public.fn_product_review_submit(
  p_user uuid, p_product text, p_rating smallint, p_body text,
  p_name text, p_role text, p_passed_moderation boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_row public.product_reviews%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM smarter_private.sp_real_humans h
    JOIN public.profiles p ON p.id = h.id
    WHERE h.id = p_user
      AND NOT COALESCE(p.is_admin, false)
      AND COALESCE(p.role, 'user') NOT IN ('admin','god')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_a_customer');
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.can_review IS FALSE) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'review_restricted');
  END IF;

  v_status := CASE WHEN COALESCE(p_passed_moderation, false) THEN 'published' ELSE 'pending' END;

  INSERT INTO public.product_reviews AS r
    (user_id, product, rating, body, reviewer_name, reviewer_role, status, published_at)
  VALUES
    (p_user, p_product, p_rating, btrim(p_body), btrim(p_name), p_role, v_status,
     CASE WHEN v_status = 'published' THEN now() END)
  ON CONFLICT (user_id, product) DO UPDATE SET
    rating = EXCLUDED.rating,
    body = EXCLUDED.body,
    reviewer_name = EXCLUDED.reviewer_name,
    reviewer_role = EXCLUDED.reviewer_role,
    updated_at = now(),
    hidden_reason = NULL,
    -- A review an operator ever acted on goes back to an operator, whatever the
    -- filter said. moderated_by is kept so a second edit cannot skip that.
    status = CASE WHEN r.moderated_by IS NOT NULL THEN 'pending' ELSE EXCLUDED.status END,
    published_at = CASE
      WHEN r.moderated_by IS NOT NULL OR EXCLUDED.status = 'pending' THEN NULL
      ELSE COALESCE(r.published_at, now()) END
  RETURNING r.* INTO v_row;

  RETURN jsonb_build_object('ok', true, 'id', v_row.id, 'status', v_row.status);
END $$;

CREATE FUNCTION public.fn_product_review_moderate(
  p_operator uuid, p_review uuid, p_action text, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_before public.product_reviews%ROWTYPE;
  v_after  public.product_reviews%ROWTYPE;
BEGIN
  IF p_operator IS NULL OR p_action IS NULL OR p_action NOT IN ('publish','hide') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_action');
  END IF;
  SELECT * INTO v_before FROM public.product_reviews WHERE id = p_review FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  UPDATE public.product_reviews SET
    status = CASE p_action WHEN 'publish' THEN 'published' ELSE 'hidden' END,
    hidden_reason = CASE p_action WHEN 'hide' THEN p_reason END,
    published_at = CASE p_action WHEN 'publish' THEN COALESCE(published_at, now()) ELSE published_at END,
    moderated_by = p_operator,
    updated_at = now()
  WHERE id = p_review RETURNING * INTO v_after;
  RETURN jsonb_build_object('ok', true,
    'before', jsonb_build_object('status', v_before.status, 'hidden_reason', v_before.hidden_reason),
    'after',  jsonb_build_object('status', v_after.status,  'hidden_reason', v_after.hidden_reason),
    'product', v_after.product, 'rating', v_after.rating);
END $$;

-- PostgREST aggregates are disabled on this project, so the totals are a function.
CREATE FUNCTION public.fn_product_review_summary()
RETURNS TABLE (product text, reviews bigint, average numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.product, count(*), round(avg(r.rating), 1)
  FROM public.product_reviews r WHERE r.status = 'published' GROUP BY r.product
$$;

REVOKE ALL ON FUNCTION public.fn_product_review_submit(uuid,text,smallint,text,text,text,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_product_review_moderate(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_product_review_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_product_review_submit(uuid,text,smallint,text,text,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_product_review_moderate(uuid,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_product_review_summary() TO service_role;

DO $$
BEGIN
  IF has_function_privilege('authenticated', 'public.fn_product_review_submit(uuid,text,smallint,text,text,text,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_product_review_moderate(uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_product_review_summary()', 'EXECUTE')
  THEN RAISE EXCEPTION 'a product review function is reachable from a browser role'; END IF;
END $$;

-- Behaviour: every rule is exercised on real accounts inside a subtransaction
-- that always rolls back, so no probe row survives. A wrong answer aborts the
-- whole migration.
DO $$
DECLARE u uuid; h uuid; a uuid; r jsonb; rid uuid; bad text := '';
BEGIN
  SELECT x.id INTO u FROM smarter_private.sp_real_humans x JOIN public.profiles p ON p.id = x.id
    WHERE COALESCE(p.role,'user') = 'user' AND p.can_review IS NOT FALSE LIMIT 1;
  SELECT id INTO h FROM public.profiles WHERE is_horse LIMIT 1;
  SELECT id INTO a FROM public.profiles WHERE is_admin LIMIT 1;
  IF u IS NULL OR h IS NULL OR a IS NULL THEN RAISE EXCEPTION 'product_reviews probe has no accounts to test with'; END IF;
  BEGIN
    r := public.fn_product_review_submit(u,'club-commander',1::smallint,'A low rating with an honest reason in it.','Probe','player',true);
    rid := (r->>'id')::uuid;
    IF r->>'status' IS DISTINCT FROM 'published' THEN bad := bad || ' low-rating-not-published'; END IF;
    IF (public.fn_product_review_submit(h,'club-commander',5::smallint,'A horse must never write a review here.','Probe','player',true))->>'code' IS DISTINCT FROM 'not_a_customer' THEN bad := bad || ' horse-allowed'; END IF;
    IF (public.fn_product_review_submit(a,'club-commander',5::smallint,'An admin must never write a review here.','Probe','player',true))->>'code' IS DISTINCT FROM 'not_a_customer' THEN bad := bad || ' admin-allowed'; END IF;
    BEGIN PERFORM public.fn_product_review_moderate(a,rid,'hide','low-rating'); bad := bad || ' hidden-for-low-rating';
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN PERFORM public.fn_product_review_moderate(a,rid,'hide',NULL); bad := bad || ' hidden-without-reason';
    EXCEPTION WHEN check_violation THEN NULL; END;
    r := public.fn_product_review_submit(u,'club-commander',4::smallint,'Edited to say something a little different.','Probe','player',false);
    IF r->>'status' IS DISTINCT FROM 'pending' OR (r->>'id')::uuid IS DISTINCT FROM rid THEN bad := bad || ' edit-not-held'; END IF;
    PERFORM public.fn_product_review_moderate(a,rid,'hide','spam');
    PERFORM public.fn_product_review_submit(u,'club-commander',5::smallint,'Resubmitted after it had been hidden once.','Probe','player',true);
    r := public.fn_product_review_submit(u,'club-commander',5::smallint,'Resubmitted a second time after being hidden.','Probe','player',true);
    IF r->>'status' IS DISTINCT FROM 'pending' THEN bad := bad || ' hidden-review-republished-itself'; END IF;
    PERFORM public.fn_product_review_moderate(a,rid,'publish',NULL);
    IF (SELECT s.reviews||'/'||s.average FROM public.fn_product_review_summary() s WHERE s.product='club-commander') IS DISTINCT FROM '1/5.0' THEN bad := bad || ' summary-wrong'; END IF;
    RAISE EXCEPTION 'probe rollback' USING ERRCODE = 'P0999';
  EXCEPTION WHEN SQLSTATE 'P0999' THEN NULL;
  END;
  IF bad <> '' THEN RAISE EXCEPTION 'product_reviews probe failed:%', bad; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
