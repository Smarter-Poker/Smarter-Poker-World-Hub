-- From 20261218020023_home_game_feature_switches (Club Arena #13640): the two functions round three builds on.
CREATE FUNCTION smarter_private.hg_feature_on(p_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public AS $$
 SELECT coalesce((SELECT s.enabled FROM public.hg_feature_switches s WHERE s.key = p_key), true)
$$;

CREATE FUNCTION smarter_private.hg_expire_old_rows() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE n_emails int; n_fatigue int; n_claims int; n_trust int; n_drafts int; n_views int;
  n_invites int; n_offers int; n_receipts int;
BEGIN
 UPDATE public.hg_ops_watch_state SET last_expiry = current_date
  WHERE id AND (last_expiry IS NULL OR last_expiry < current_date);
 IF NOT FOUND THEN RETURN jsonb_build_object('ran', false); END IF;
 DELETE FROM public.hg_alert_emails WHERE ctid IN (SELECT ctid FROM public.hg_alert_emails
   WHERE status IN ('sent','failed','skipped') AND created_at < now() - interval '30 days' LIMIT 5000);
 GET DIAGNOSTICS n_emails = ROW_COUNT;
 DELETE FROM public.hg_alert_fatigue WHERE ctid IN (SELECT ctid FROM public.hg_alert_fatigue
   WHERE day < current_date - 14 LIMIT 5000);
 GET DIAGNOSTICS n_fatigue = ROW_COUNT;
 DELETE FROM public.hg_claim_failures_hourly WHERE ctid IN (SELECT ctid FROM public.hg_claim_failures_hourly
   WHERE hour < now() - interval '45 days' LIMIT 5000);
 GET DIAGNOSTICS n_claims = ROW_COUNT;
 DELETE FROM public.hg_trust_events WHERE ctid IN (SELECT ctid FROM public.hg_trust_events
   WHERE at < now() - interval '2 days' LIMIT 5000);
 GET DIAGNOSTICS n_trust = ROW_COUNT;
 DELETE FROM public.hg_setup_drafts WHERE ctid IN (SELECT ctid FROM public.hg_setup_drafts
   WHERE updated_at < now() - interval '90 days' LIMIT 5000);
 GET DIAGNOSTICS n_drafts = ROW_COUNT;
 DELETE FROM public.hg_listing_views WHERE ctid IN (SELECT ctid FROM public.hg_listing_views
   WHERE day < current_date - 400 LIMIT 5000);
 GET DIAGNOSTICS n_views = ROW_COUNT;
 -- An invitation link past its expiry can never be redeemed again.
 DELETE FROM public.hg_invitations WHERE ctid IN (SELECT ctid FROM public.hg_invitations
   WHERE expires_at < now() - interval '1 day' LIMIT 5000);
 GET DIAGNOSTICS n_invites = ROW_COUNT;
 -- Settled seat offers for a game more than 30 days gone. A claimed place is
 -- attendance history and stays. Small batches: each delete signals its board.
 DELETE FROM public.hg_seat_queue WHERE ctid IN (SELECT q.ctid FROM public.hg_seat_queue q
   JOIN public.commander_home_games g ON g.id = q.game_id
   WHERE q.state IN ('expired','declined','cancelled') AND g.scheduled_date < current_date - 30 LIMIT 1000);
 GET DIAGNOSTICS n_offers = ROW_COUNT;
 -- Per-device push receipts; the delivery figures read at most 30 days.
 DELETE FROM public.hg_message_receipts WHERE ctid IN (SELECT ctid FROM public.hg_message_receipts
   WHERE issued < now() - interval '30 days' LIMIT 5000);
 GET DIAGNOSTICS n_receipts = ROW_COUNT;
 RETURN jsonb_build_object('ran', true, 'alert_emails', n_emails, 'fatigue', n_fatigue, 'claim_failures', n_claims,
   'trust_events', n_trust, 'setup_drafts', n_drafts, 'listing_views', n_views,
   'invitations', n_invites, 'seat_offers', n_offers, 'message_receipts', n_receipts);
END $$;
CREATE FUNCTION public.hg_set_feature_switch(p_key text, p_enabled boolean, p_reason text, p_admin uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE r public.hg_feature_switches;
BEGIN
 IF p_key IS NULL OR p_enabled IS NULL OR p_admin IS NULL THEN RAISE EXCEPTION 'INVALID_SWITCH' USING ERRCODE='22023'; END IF;
 IF NOT p_enabled AND length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='22023'; END IF;
 UPDATE public.hg_feature_switches SET enabled = p_enabled, reason = left(nullif(trim(p_reason), ''), 200),
   updated_at = now(), updated_by = p_admin
  WHERE key = p_key RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_SWITCH' USING ERRCODE='22023'; END IF;
 RETURN to_jsonb(r);
END $$;
