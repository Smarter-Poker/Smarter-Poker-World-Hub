-- product_reviews_are_asked_for_and_waiting_ones_are_announced
-- TIER: 2 (new functions only, no table DDL).
-- AFFECTS: fn_product_review_invite, fn_tell_owner_review_waiting (both new).
-- ROLLBACK: DROP FUNCTION public.fn_product_review_invite(uuid); DROP FUNCTION public.fn_tell_owner_review_waiting();
--
-- WHY:
--   1. Reviews opened on 2026-12-24 and a week later there were none. 161 players
--      with 100 hands or more had never been asked.
--   2. A review the language filter does not clearly pass waits for an operator,
--      and nobody was told one was waiting.
--
-- WHO IS ASKED: a customer (smarter_private.sp_real_humans, not an admin) a week or
-- more old, about one product they have really used and not reviewed, on at most
-- three days. After that, or after a review, never again for that product. How they
-- did is never looked at: winners and losers are asked alike. Nothing is offered.

CREATE FUNCTION public.fn_product_review_invite(p_user uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/Chicago')::date;
  v_product text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM smarter_private.sp_real_humans h JOIN public.profiles p ON p.id = h.id
     WHERE h.id = p_user AND h.created_at < now() - interval '7 days'
       AND NOT COALESCE(p.is_admin, false) AND COALESCE(p.role, 'user') NOT IN ('admin', 'god')
       AND p.can_review IS NOT FALSE
  ) THEN RETURN NULL; END IF;
  -- One question at a time: a product asked about in the last 60 days closes the
  -- subject for every other product.
  SELECT u.product INTO v_product
    FROM (VALUES
      ('private-poker-clubs', 1, (SELECT COALESCE(sum(s.hands_played), 0) FROM public.player_stats s WHERE s.user_id = p_user) >= 100),
      ('poker-training-games', 2, (SELECT count(*) FROM public.training_sessions s WHERE s.user_id = p_user) >= 3),
      ('bankroll-tax-tracker', 3, (SELECT count(*) FROM public.bankroll_ledger s WHERE s.user_id = p_user) >= 5),
      ('poker-trivia', 4, (SELECT count(*) FROM public.trivia_sessions s WHERE s.user_id = p_user AND s.submitted_at IS NOT NULL) >= 5),
      ('poker-dealer-toke-tracker', 5, (SELECT count(*) FROM public.toke_downs s WHERE s.user_id = p_user) >= 5)
    ) AS u(product, place, used)
   WHERE u.used
     AND NOT EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.user_id = p_user AND r.product = u.product)
     AND NOT EXISTS (SELECT 1 FROM public.product_review_invites i WHERE i.user_id = p_user AND i.product = u.product
                      AND i.days_shown >= 3 AND i.last_shown < v_today)
     AND NOT EXISTS (SELECT 1 FROM public.product_review_invites i WHERE i.user_id = p_user AND i.product <> u.product
                      AND i.last_shown > v_today - 60)
   ORDER BY u.place LIMIT 1;
  IF v_product IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.product_review_invites AS i (user_id, product, first_shown, last_shown)
  VALUES (p_user, v_product, v_today, v_today)
  ON CONFLICT (user_id, product) DO UPDATE
     SET days_shown = i.days_shown + 1, last_shown = EXCLUDED.last_shown
   WHERE i.last_shown < EXCLUDED.last_shown AND i.days_shown < 3;
  RETURN v_product;
END $$;

CREATE FUNCTION public.fn_tell_owner_review_waiting() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE cfg public.bug_report_routing%ROWTYPE;
BEGIN
  SELECT * INTO cfg FROM public.bug_report_routing WHERE id;
  IF NOT FOUND OR cfg.conversation_id IS NULL THEN
    RAISE WARNING 'review % is waiting and was not announced: no owner conversation', NEW.id; RETURN NULL;
  END IF;
  -- One notice a day for a review, however often its author edits it.
  IF EXISTS (SELECT 1 FROM public.social_messages m WHERE m.conversation_id = cfg.conversation_id
              AND m.created_at > now() - interval '1 day' AND m.media_metadata ->> 'kind' = 'product_review_waiting'
              AND m.media_metadata ->> 'source_id' = NEW.id::text) THEN RETURN NULL; END IF;
  INSERT INTO public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
  VALUES (cfg.conversation_id, cfg.sender_user_id,
          'Customer Review Waiting' || E'\nProduct: ' || initcap(replace(NEW.product, '-', ' ')) || E'\nRating: ' || NEW.rating || ' Out Of 5'
          || E'\nFrom: ' || NEW.reviewer_name || E'\n\n' || left(NEW.body, 1500)
          || E'\n\nPublish Or Hide: https://smarter.poker/admin?tab=reviews',
          'text', jsonb_build_object('kind', 'product_review_waiting', 'source_table', 'product_reviews', 'source_id', NEW.id));
  INSERT INTO public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
  VALUES (cfg.recipient_user_id, 'Customer Review Waiting', NEW.rating || ' Out Of 5 For ' || initcap(replace(NEW.product, '-', ' ')),
          '/hub/messenger?conversation=' || cfg.conversation_id::text, 'bug_report', 'product_review:' || NEW.id, 'pending', NEW.id);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- The review itself is always kept.
  RAISE WARNING 'review % is waiting and was not announced: %', NEW.id, SQLERRM;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.fn_product_review_invite(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_tell_owner_review_waiting() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_product_review_invite(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
