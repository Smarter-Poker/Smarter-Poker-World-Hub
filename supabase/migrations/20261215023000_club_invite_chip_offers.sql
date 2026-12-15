-- Phase 24: Owner-authorized KINGS CLUB 25-Chip Join Bonus Offers & Auto-Claim RPC
-- Uses plain UUID columns (no FK locks on live profiles/clubs/unions tables) so
-- the migration installs safely without blocking active tables or tournaments.

CREATE TABLE IF NOT EXISTS public.club_invite_chip_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  club_id uuid NOT NULL,
  union_id uuid NOT NULL,
  invite_code text NOT NULL DEFAULT 'ZG9YGMZ',
  amount numeric(12,2) NOT NULL DEFAULT 25.00 CHECK (amount > 0 AND amount <= 100),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'expired', 'cancelled')),
  op_id uuid NOT NULL DEFAULT gen_random_uuid(),
  transaction_id uuid,
  note text,
  invited_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  email_sent_at timestamptz,
  email_error text,
  sms_sent_at timestamptz,
  sms_error text,
  claimed_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, club_id)
);

ALTER TABLE public.club_invite_chip_offers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.club_invite_chip_offers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.club_invite_chip_offers TO authenticated;
GRANT ALL ON TABLE public.club_invite_chip_offers TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'club_invite_chip_offers'
      AND policyname = 'club_invite_chip_offers_self_read'
  ) THEN
    CREATE POLICY club_invite_chip_offers_self_read
      ON public.club_invite_chip_offers
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_club_invite_chip_offers_pending
  ON public.club_invite_chip_offers (club_id, status)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.fn_claim_club_invite_chip_offers(
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_offer record;
  v_club_name text;
  v_payment jsonb;
  v_err text;
  v_claimed jsonb := '[]'::jsonb;
  v_failed jsonb := '[]'::jsonb;
  v_claimed_count integer := 0;
  v_failed_count integer := 0;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_claim_club_invite_chip_offers is service_role only' USING ERRCODE = '42501';
  END IF;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 'frozen',
      'claimed_count', 0,
      'failed_count', 0
    );
  END IF;

  FOR v_offer IN
    SELECT o.*
    FROM public.club_invite_chip_offers o
    INNER JOIN public.club_members cm
      ON cm.club_id = o.club_id
     AND cm.user_id = o.user_id
     AND COALESCE(cm.is_active, true) = true
     AND COALESCE(cm.status, 'active') IN ('active', 'approved')
     AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
    WHERE o.status = 'pending'
      AND (p_user_id IS NULL OR o.user_id = p_user_id)
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    BEGIN
      SELECT name INTO v_club_name FROM public.clubs WHERE id = v_offer.club_id;

      v_payment := public.fn_promo_disburse(
        'union',
        v_offer.union_id,
        'player',
        v_offer.user_id,
        v_offer.amount,
        COALESCE(
          v_offer.note,
          format('KINGS CLUB Invite Welcome Bonus - %s free chips for joining %s', to_char(v_offer.amount, 'FM999999990.##'), COALESCE(v_club_name, 'KINGS CLUB'))
        ),
        v_offer.club_id,
        v_offer.op_id
      );

      IF COALESCE((v_payment ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Promo disbursement refused');
      END IF;

      UPDATE public.club_invite_chip_offers
         SET status = 'claimed',
             claimed_at = clock_timestamp(),
             transaction_id = NULLIF(v_payment ->> 'transaction_id', '')::uuid,
             last_error = NULL,
             updated_at = clock_timestamp()
       WHERE id = v_offer.id;

      BEGIN
        PERFORM public.fn_raise_notification(
          v_offer.user_id,
          'welcome_back_chips',
          format('%s Free Chips Added To Your %s Wallet', to_char(v_offer.amount, 'FM999999990.##'), COALESCE(v_club_name, 'KINGS CLUB')),
          format('Welcome to %s! Your %s free promo chips are ready in your club wallet. Grab a seat and play!', COALESCE(v_club_name, 'KINGS CLUB'), to_char(v_offer.amount, 'FM999999990.##')),
          '/hub/club-arena/?welcome=chips',
          jsonb_build_object(
            'amount', v_offer.amount,
            'club_id', v_offer.club_id,
            'club', COALESCE(v_club_name, 'KINGS CLUB'),
            'op_id', v_offer.op_id,
            'promotion', 'kings_club_invite_25'
          )
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      v_claimed_count := v_claimed_count + 1;
      v_claimed := v_claimed || jsonb_build_object(
        'user_id', v_offer.user_id,
        'club_id', v_offer.club_id,
        'amount', v_offer.amount,
        'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')
      );
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      UPDATE public.club_invite_chip_offers
         SET last_error = v_err,
             updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      v_failed_count := v_failed_count + 1;
      v_failed := v_failed || jsonb_build_object(
        'user_id', v_offer.user_id,
        'error', v_err
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'claimed_count', v_claimed_count,
    'failed_count', v_failed_count,
    'claimed', v_claimed,
    'failed', v_failed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_claim_club_invite_chip_offers(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_claim_club_invite_chip_offers(uuid) TO service_role;

-- Seed the 19 owner-authorized independent non-club players invited to KINGS CLUB (#25450)
INSERT INTO public.club_invite_chip_offers (
  user_id,
  club_id,
  union_id,
  invite_code,
  amount,
  status,
  op_id,
  note,
  notified_at
)
SELECT
  p.id,
  'a41434bb-8d0c-400a-8f0d-e8b3d65afed4'::uuid,
  'fade0000-0000-0000-0000-000000000001'::uuid,
  'ZG9YGMZ',
  25.00,
  'pending',
  md5('kings-club-invite-25:' || p.id::text)::uuid,
  'Owner-authorized KINGS CLUB invite welcome bonus (25 free chips upon joining #25450)',
  now()
FROM public.profiles p
WHERE p.player_number IN (
  '1022207','1021827','1021734','1021505','1021216','1021164','1021146',
  '1020828','1020637','1018786','1018752','1018557','1018355','1018105',
  '1017198','1016445','1015107','1013703','1009603'
)
ON CONFLICT (user_id, club_id) DO NOTHING;
