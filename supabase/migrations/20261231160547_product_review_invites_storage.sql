-- product_review_invites_storage
-- TIER: 2 (additive). AFFECTS: product_review_invites (new table).
-- ROLLBACK: DROP TABLE public.product_review_invites;
-- WHY: a week after customer reviews opened there were none, because nobody had
-- been asked. This remembers who was asked about what, so a player is asked on at
-- most three days and then left alone. It references the sign-in record only and
-- names no hot table, so it locks nothing a hand, seat or tournament waits on.
SET LOCAL lock_timeout = '4s';

CREATE TABLE public.product_review_invites (
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product     text NOT NULL CHECK (product ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(product) <= 60),
  first_shown date NOT NULL,
  last_shown  date NOT NULL,
  days_shown  smallint NOT NULL DEFAULT 1 CHECK (days_shown BETWEEN 1 AND 3),
  PRIMARY KEY (user_id, product)
);
COMMENT ON TABLE public.product_review_invites IS
  'The days a player was asked, on the World Hub, to review a product. Written only by fn_product_review_invite.';
ALTER TABLE public.product_review_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_review_invites FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.product_review_invites TO service_role;
CREATE POLICY product_review_invites_service_only ON public.product_review_invites FOR SELECT TO service_role USING (true);

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.product_review_invites', 'SELECT')
     OR has_table_privilege('service_role', 'public.product_review_invites', 'TRUNCATE')
  THEN RAISE EXCEPTION 'product_review_invites privileges are not the ones intended'; END IF;
END $$;
NOTIFY pgrst, 'reload schema';
