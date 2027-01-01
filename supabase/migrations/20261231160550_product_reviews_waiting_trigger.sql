-- product_reviews_waiting_trigger
-- TIER: 2 (additive). AFFECTS: a trigger on product_reviews only.
-- ROLLBACK: DROP TRIGGER trg_product_review_waiting ON public.product_reviews;
-- WHY: see product_reviews_are_asked_for_and_waiting_ones_are_announced.
SET LOCAL lock_timeout = '4s';
CREATE TRIGGER trg_product_review_waiting AFTER INSERT OR UPDATE OF status, body ON public.product_reviews
  FOR EACH ROW WHEN (NEW.status = 'pending') EXECUTE FUNCTION public.fn_tell_owner_review_waiting();
