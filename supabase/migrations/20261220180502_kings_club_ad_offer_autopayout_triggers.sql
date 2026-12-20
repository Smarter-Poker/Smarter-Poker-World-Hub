-- Kings Club Ad Offer Auto-Payout — Part 3: Ticket Triggers
-- Installs the 30-day expiry guard and promo play-through triggers on
-- public.tournament_tickets without altering hash-pinned cashier RPCs.

DROP TRIGGER IF EXISTS trg_ca_union_promo_ticket_expiry_guard ON public.tournament_tickets;
CREATE TRIGGER trg_ca_union_promo_ticket_expiry_guard
  BEFORE UPDATE OF status ON public.tournament_tickets
  FOR EACH ROW
  WHEN (OLD.status = 'issued' AND NEW.status = 'redeemed')
  EXECUTE FUNCTION public.fn_ca_union_promo_ticket_expiry_guard();

DROP TRIGGER IF EXISTS trg_ca_union_promo_ticket_play_through ON public.tournament_tickets;
CREATE TRIGGER trg_ca_union_promo_ticket_play_through
  AFTER UPDATE OF status ON public.tournament_tickets
  FOR EACH ROW
  WHEN (OLD.status = 'issued' AND NEW.status = 'redeemed')
  EXECUTE FUNCTION public.fn_ca_union_promo_ticket_play_through();
