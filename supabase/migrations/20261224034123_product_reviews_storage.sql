-- ═══════════════════════════════════════════════════════════════════════
-- product_reviews_storage
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive)
-- AFFECTS:     product_reviews (new table, 2 indexes, row level security)
-- IRREVERSIBLE: no.  ROLLBACK: DROP TABLE public.product_reviews;
--
-- WHY:
--   Smarter.Poker had no place for a customer to review a product: reviews
--   existed for card rooms, clubs and home games only, and the outside
--   listings cover Club Commander alone. Dan asked where customer reviews go
--   (2026-12-23).
--
-- user_id references the sign-in record only. This DDL ships alone and names no
-- hot table, so it locks nothing a hand, seat or tournament waits on; the rules
-- that read a member live in the next migration.
--
-- HONEST BY CONSTRUCTION: one review per member per product, and a review can
-- be hidden only for a listed conduct reason. A low rating is not on the list.
-- ═══════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '4s';

CREATE TABLE public.product_reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product        text NOT NULL CHECK (product ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(product) <= 60),
  rating         smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body           text NOT NULL CHECK (length(btrim(body)) BETWEEN 20 AND 2000),
  reviewer_name  text NOT NULL CHECK (length(btrim(reviewer_name)) BETWEEN 2 AND 40),
  reviewer_role  text NOT NULL CHECK (reviewer_role IN ('player','dealer','home-game-host','room-operator')),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
  hidden_reason  text CHECK (hidden_reason IN ('spam','abusive-language','private-information','not-about-the-product','not-a-real-customer')),
  moderated_by   uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz,
  CONSTRAINT product_reviews_one_per_member UNIQUE (user_id, product),
  CONSTRAINT product_reviews_hidden_needs_reason CHECK ((status = 'hidden') = (hidden_reason IS NOT NULL)),
  CONSTRAINT product_reviews_published_has_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);

CREATE INDEX product_reviews_public_idx ON public.product_reviews (product, published_at DESC) WHERE status = 'published';
CREATE INDEX product_reviews_queue_idx ON public.product_reviews (status, created_at DESC);

COMMENT ON TABLE public.product_reviews IS
  'Customer reviews of Smarter.Poker products. Written only through fn_product_review_submit; read by the server only.';

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_reviews TO service_role;
CREATE POLICY product_reviews_service_only ON public.product_reviews
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.product_reviews', 'SELECT')
     OR has_table_privilege('authenticated', 'public.product_reviews', 'SELECT')
     OR has_table_privilege('authenticated', 'public.product_reviews', 'INSERT')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_reviews'::regclass)
  THEN RAISE EXCEPTION 'product_reviews is reachable from a browser role'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
