-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.test_merch_reservation() (service-only regression probe)
-- IRREVERSIBLE: no
-- WHY: Retiring the final active apparel row made CHECK 10 omit two cases.
-- HOW: Use isolated plain and size-specific rows, never existing inventory.
-- An empty or preview-only store must still exercise every reservation case.
-- A separate rollback boundary per case covers fixture creation, success,
-- refusal (including a missing variant) and any erroneous stock mutation.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.test_merch_reservation()'::regprocedure))
       IS DISTINCT FROM 'b3c901e76bed0d37b8a350a510d6211f' THEN
        RAISE EXCEPTION 'pre-flight failed: test_merch_reservation changed since review';
    END IF;
END;
$pre$;

CREATE OR REPLACE FUNCTION public.test_merch_reservation()
RETURNS TABLE(test_name text, ok boolean, detail text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $probe$
DECLARE
    cases CONSTANT text[] := ARRAY[
        'purchase_decrements_stock', 'oversell_refused', 'partial_failure_takes_nothing',
        'dry_run_takes_no_stock', 'release_restores_stock',
        'variant_required_for_apparel', 'variant_purchase_decrements_variant'
    ];
    item_key text;
    option_key uuid;
    request_lines jsonb;
    reservation jsonb;
    released jsonb;
    remaining integer;
    option_remaining integer;
BEGIN
    FOR probe_no IN 1..array_length(cases, 1) LOOP
        test_name := cases[probe_no];
        ok := false;
        detail := 'probe did not finish';
        BEGIN
            item_key := 'reservation-probe-' || gen_random_uuid()::text;
            option_key := gen_random_uuid();
            INSERT INTO public.merchandise_items
                (id, name, category, price_usd, price_diamonds, stock, has_variants, is_active)
            VALUES (item_key, 'Reservation test', 'apparel', 10, 1000,
                    CASE WHEN probe_no <= 5 THEN 4 ELSE NULL END, probe_no > 5, true);
            IF probe_no > 5 THEN
                INSERT INTO public.merchandise_item_variants
                    (id, item_id, sku, size, color, stock, is_active, price_usd, price_diamonds)
                VALUES (option_key, item_key, item_key || '-m', 'M', 'Black', 4, true, 10, 1000);
            END IF;

            request_lines := jsonb_build_array(jsonb_build_object(
                'id', item_key, 'qty', CASE probe_no WHEN 1 THEN 2 WHEN 2 THEN 5 WHEN 5 THEN 3 ELSE 1 END
            ));
            IF probe_no = 3 THEN
                request_lines := request_lines || jsonb_build_array(
                    jsonb_build_object('id', item_key || '-missing', 'qty', 1)
                );
            ELSIF probe_no = 7 THEN
                request_lines := jsonb_set(request_lines, '{0,variant_id}', to_jsonb(option_key));
            END IF;

            reservation := public.reserve_merch_order(request_lines, probe_no = 4);
            SELECT stock INTO STRICT remaining FROM public.merchandise_items WHERE id = item_key;
            IF probe_no > 5 THEN
                SELECT stock INTO STRICT option_remaining FROM public.merchandise_item_variants
                WHERE id = option_key;
            END IF;

            CASE probe_no
                WHEN 1 THEN
                    ok := reservation @> '{"success":true}' AND remaining = 2;
                WHEN 2 THEN
                    ok := reservation @> '{"success":false,"error":"insufficient_stock","available":4}'
                          AND remaining = 4;
                WHEN 3 THEN
                    ok := reservation @> '{"success":false,"error":"item_unavailable"}'
                          AND remaining = 4;
                WHEN 4 THEN
                    ok := reservation @> '{"success":true,"total_usd":10,"dry_run":true}'
                          AND remaining = 4;
                WHEN 5 THEN
                    IF reservation @> '{"success":true}' AND remaining = 1 THEN
                        released := public.release_merch_order(reservation->'lines');
                        SELECT stock INTO STRICT remaining FROM public.merchandise_items WHERE id = item_key;
                        ok := released @> '{"success":true}' AND remaining = 4;
                    END IF;
                WHEN 6 THEN
                    ok := reservation @> '{"success":false,"error":"variant_required"}'
                          AND remaining IS NULL AND option_remaining = 4;
                WHEN 7 THEN
                    ok := reservation @> '{"success":true}'
                          AND remaining IS NULL AND option_remaining = 3;
            END CASE;
            ok := ok IS TRUE;
            detail := format('success=%s error=%s stock=%s variant_stock=%s',
                reservation->>'success', reservation->>'error', remaining,
                CASE WHEN probe_no > 5 THEN option_remaining ELSE NULL END);
            RAISE SQLSTATE 'ZP701' USING MESSAGE = 'discard reservation fixture';
        EXCEPTION
            WHEN SQLSTATE 'ZP701' THEN NULL;
            WHEN OTHERS THEN
                ok := false;
                detail := SQLSTATE || ': ' || SQLERRM;
        END;
        RETURN NEXT;
    END LOOP;
END;
$probe$;

REVOKE EXECUTE ON FUNCTION public.test_merch_reservation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.test_merch_reservation() TO service_role;
COMMENT ON FUNCTION public.test_merch_reservation() IS
    'Seven rollback-only reservation probes with disposable catalog fixtures. No live inventory required.';

DO $post$
DECLARE
    passed boolean;
BEGIN
    IF has_function_privilege('anon', 'public.test_merch_reservation()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.test_merch_reservation()', 'EXECUTE')
       OR NOT has_function_privilege('service_role', 'public.test_merch_reservation()', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: invalid reservation test privileges';
    END IF;

    SELECT count(*) = 7 AND count(DISTINCT test_name) = 7 AND bool_and(ok IS TRUE)
      INTO passed FROM public.test_merch_reservation();
    IF passed IS NOT TRUE THEN
        RAISE EXCEPTION 'post-apply failed: all seven reservation probes must pass';
    END IF;
END;
$post$;
COMMIT;
