-- Kings Club Ad Offer Auto-Payout Hardening — Part 2: Trigger Update
-- Extends trg_ca_union_promo_ticket_expiry_guard to guard BOTH 'redeemed'
-- (30-day expiry refusal) and 'cancelled' (blocks manual cancellation that
-- would misroute Midway Union promo escrow to issued_by's player wallet).

DROP TRIGGER IF EXISTS trg_ca_union_promo_ticket_expiry_guard ON public.tournament_tickets;
CREATE TRIGGER trg_ca_union_promo_ticket_expiry_guard
  BEFORE UPDATE OF status ON public.tournament_tickets
  FOR EACH ROW
  WHEN (OLD.status = 'issued' AND NEW.status IN ('redeemed', 'cancelled'))
  EXECUTE FUNCTION public.fn_ca_union_promo_ticket_expiry_guard();
