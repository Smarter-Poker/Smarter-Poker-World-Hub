-- TIER: 2. Notification and administrative state signals only.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE CONSTRAINT TRIGGER club_join_confirm AFTER INSERT ON public.club_join_admissions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION smarter_private.club_join_confirm();
CREATE TRIGGER join_ticket_insert AFTER INSERT ON public.club_invite_ticket_queue
 FOR EACH ROW EXECUTE FUNCTION smarter_private.club_join_detail_signal();
CREATE TRIGGER join_ticket_update AFTER UPDATE OF ticket_status,auto_payout_status,offer_type,utm_source,utm_campaign ON public.club_invite_ticket_queue
 FOR EACH ROW WHEN ((NEW.ticket_status,NEW.auto_payout_status,NEW.offer_type,NEW.utm_source,NEW.utm_campaign)
     IS DISTINCT FROM (OLD.ticket_status,OLD.auto_payout_status,OLD.offer_type,OLD.utm_source,OLD.utm_campaign))
 EXECUTE FUNCTION smarter_private.club_join_detail_signal();
CREATE TRIGGER join_bonus_update AFTER UPDATE OF status ON public.club_invite_chip_offers
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION smarter_private.club_join_detail_signal();
CREATE TRIGGER join_welcome_delivery AFTER INSERT OR UPDATE OF message_id ON public.messenger_send_requests
 FOR EACH ROW WHEN (NEW.message_id IS NOT NULL) EXECUTE FUNCTION smarter_private.club_join_welcome_signal();
CREATE TRIGGER club_join_opted_in_email
AFTER INSERT OR UPDATE OF state ON public.club_join_deliveries
FOR EACH ROW WHEN (NEW.state='queued') EXECUTE FUNCTION smarter_private.enqueue_club_join_email();
CREATE TRIGGER club_join_compatibility AFTER INSERT OR UPDATE OF state, recipient_role ON public.club_join_deliveries
 FOR EACH ROW WHEN (NEW.recipient_role <> 'admin') EXECUTE FUNCTION smarter_private.club_join_latest_receipt();
DO $post$
BEGIN
  IF (SELECT count(*) FROM pg_trigger WHERE tgname IN ('club_join_confirm','join_ticket_insert',
      'join_ticket_update','join_bonus_update','join_welcome_delivery','club_join_opted_in_email','club_join_compatibility')
      AND tgenabled='O')<>7 THEN RAISE EXCEPTION 'join signals incomplete'; END IF;
END $post$;
COMMIT;
