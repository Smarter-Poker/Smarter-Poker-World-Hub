-- Tier 3. Both Messenger's payment action and its invoice cards consult this predicate.
-- A union overseer previously qualified in either direction. An agent who also
-- managed the club could qualify to acknowledge their own personal debt.
BEGIN;
DO $$ BEGIN
 IF md5(pg_get_functiondef('public.fn_accounting_receiving_authority(uuid,uuid)'::regprocedure)) <> '4bd0021502a640198cea607baa6adc09'
 THEN RAISE EXCEPTION 'Unexpected receiving authority predecessor'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.fn_accounting_receiving_authority(p_user uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT FROM public.settlement_invoices i
  WHERE i.id=p_invoice AND (
   (i.invoice_type='union_weekly_squareup' AND i.breakdown->>'direction'='club owes union' AND public.fn_is_union_overseer((i.breakdown->>'union_id')::uuid,p_user))
   OR (i.invoice_type='union_weekly_squareup' AND i.breakdown->>'direction'='union owes club' AND EXISTS(
    SELECT FROM public.club_members m WHERE m.club_id=i.club_id AND m.user_id=p_user
     AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin')))
   OR (i.source_credit_invoice_id IS NOT NULL AND EXISTS(
    SELECT FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
    WHERE ci.id=i.source_credit_invoice_id AND a.club_id=i.club_id AND a.user_id<>p_user AND (
     EXISTS(SELECT FROM public.club_members m WHERE m.club_id=a.club_id AND m.user_id=p_user
      AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'))
     OR EXISTS(SELECT FROM public.agents parent WHERE parent.id=a.parent_agent_id AND parent.club_id=a.club_id
      AND parent.user_id=p_user AND parent.status='active' AND parent.role IN('super_agent','agent'))
    )
   ))
  )
 )
$$;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.fn_accounting_receiving_authority(uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.fn_accounting_receiving_authority(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected receiving authority grants'; END IF;
END $$;
COMMIT;

-- Rollback as a new migration if required.
/*
CREATE OR REPLACE FUNCTION public.fn_accounting_receiving_authority(p_user uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT FROM public.settlement_invoices i
  WHERE i.id=p_invoice AND (
   (i.invoice_type='union_weekly_squareup' AND public.fn_is_union_overseer((i.breakdown->>'union_id')::uuid,p_user))
   OR (i.invoice_type='union_weekly_squareup' AND i.breakdown->>'direction'='union owes club' AND EXISTS(
    SELECT FROM public.club_members m WHERE m.club_id=i.club_id AND m.user_id=p_user
     AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin')))
   OR (i.source_credit_invoice_id IS NOT NULL AND EXISTS(
    SELECT FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
    WHERE ci.id=i.source_credit_invoice_id AND a.club_id=i.club_id AND (
     EXISTS(SELECT FROM public.club_members m WHERE m.club_id=a.club_id AND m.user_id=p_user
      AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'))
     OR EXISTS(SELECT FROM public.agents parent WHERE parent.id=a.parent_agent_id AND parent.club_id=a.club_id
      AND parent.user_id=p_user AND parent.status='active' AND parent.role IN('super_agent','agent'))
    )
   ))
  )
 )
$$;
*/
