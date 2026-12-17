-- Tier 2. Pure, bounded evaluation of the same visible material supplied to a seat.
-- No relation, network, state, actor ID or grade is an input. Unknown returns NULL.
-- Rollback requires removing the consuming planner in a separately pinned migration.
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE FUNCTION public.trivia_pvp__blind_rank(cards integer[]) RETURNS integer[]
LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $rank$
DECLARE
    freq integer[]:=array_fill(0,array[14]);
    suits integer[]:=array_fill(0,array[4]);
    suited integer[]:=array_fill(0,array[14]);
    singles integer[]:='{}'; pairs integer[]:='{}'; trips integer[]:='{}'; flushes integer[]:='{}';
    quad int; fs int; r int; s int; c int; run int:=0; sf int:=0; top int:=0;
BEGIN
    IF cardinality(cards)<>7 THEN RETURN NULL; END IF;
    FOREACH c IN ARRAY cards LOOP
        IF c IS NULL OR c<0 OR c>51 THEN RETURN NULL; END IF;
        r:=2+c/4; s:=1+c%4;
        freq[r]:=freq[r]+1; suits[s]:=suits[s]+1;
        IF suits[s]=5 THEN fs:=s; END IF;
    END LOOP;
    IF fs IS NOT NULL THEN
        FOREACH c IN ARRAY cards LOOP
            IF 1+c%4=fs THEN suited[2+c/4]:=1; END IF;
        END LOOP;
    END IF;
    freq[1]:=freq[14]; suited[1]:=suited[14];
    FOR r IN REVERSE 14..1 LOOP
        IF freq[r]>0 THEN run:=run+1; ELSE run:=0; END IF;
        IF run=5 AND top=0 THEN top:=r+4; END IF;
        IF suited[r]>0 THEN sf:=sf+1; ELSE sf:=0; END IF;
        IF sf=5 THEN RETURN array[8,r+4]; END IF;
        IF r=1 THEN EXIT; END IF;
        IF suited[r]>0 THEN flushes:=array_append(flushes,r); END IF;
        IF freq[r]>0 THEN singles:=array_append(singles,r); END IF;
        IF freq[r]>=2 THEN pairs:=array_append(pairs,r); END IF;
        IF freq[r]>=3 THEN trips:=array_append(trips,r); END IF;
        IF freq[r]=4 THEN quad:=r; END IF;
    END LOOP;
    IF quad IS NOT NULL THEN RETURN array[7,quad,(array_remove(singles,quad))[1]]; END IF;
    IF trips[1] IS NOT NULL AND pairs[2] IS NOT NULL THEN
        RETURN array[6,trips[1],(array_remove(pairs,trips[1]))[1]];
    END IF;
    IF fs IS NOT NULL THEN RETURN array[5]||flushes[1:5]; END IF;
    IF top>0 THEN RETURN array[4,top]; END IF;
    IF trips[1] IS NOT NULL THEN RETURN array[3,trips[1]]||(array_remove(singles,trips[1]))[1:2]; END IF;
    IF pairs[2] IS NOT NULL THEN
        RETURN array[2,pairs[1],pairs[2],(array_remove(array_remove(singles,pairs[1]),pairs[2]))[1]];
    END IF;
    IF pairs[1] IS NOT NULL THEN RETURN array[1,pairs[1]]||(array_remove(singles,pairs[1]))[1:3]; END IF;
    RETURN array[0]||singles[1:5];
END $rank$;

CREATE FUNCTION public.trivia_pvp__blind_solve(p_question text, p_options jsonb) RETURNS integer
LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $solve$
DECLARE
    q text:=replace(p_question,',','');
    n numeric[]; chips numeric[]; prizes numeric[]; chips_total numeric; hero int;
    v numeric; answer text; label text; candidate text; pos int; found_index int;
    cards int[]; ranks text:='23456789TJQKA'; hand int[]; best int[]; other int[];
    names text[]:=array['one','two','three','four','five','six','seven','eight','nine','ten','jack','queen','king','ace'];
    plural text[]:=array['ones','twos','threes','fours','fives','sixes','sevens','eights','nines','tens','jacks','queens','kings','aces'];
    i int; j int; base numeric; c int; mask text; x int; y int; winners int:=0; ties int:=0;
BEGIN
    IF length(q)>1200 OR jsonb_typeof(p_options)<>'array' THEN RETURN NULL; END IF;
    IF jsonb_array_length(p_options) NOT BETWEEN 2 AND 8 THEN RETURN NULL; END IF;
    SELECT array_agg(m[1]::numeric) INTO n FROM regexp_matches(q,'[0-9]+(?:\.[0-9]+)?','g') m;
    IF q LIKE 'Blinds are %big blinds is your stack?' THEN v:=n[3]/n[2];
    ELSIF q LIKE 'Blinds are %What is your M %' THEN
        v:=n[cardinality(n)]/(n[1]+n[2]+n[3]*CASE WHEN q LIKE '%ante from each%' THEN n[4] ELSE 1 END);
    ELSIF q LIKE 'A freezeout tournament had %average stack?' THEN v:=n[1]*n[2]/n[3];
    ELSIF q LIKE 'The flop pot is %stack-to-pot ratio%' THEN v:=n[2]/n[1];
    ELSIF q LIKE 'In a %no-limit hold%no ante or rake%flop is dealt?' THEN
        v:=n[3]*(1+regexp_count(q,' calls')) + CASE WHEN q LIKE '%small blind folds%' THEN n[1] ELSE 0 END
           + CASE WHEN q LIKE '%big blind folds%' THEN n[2] ELSE 0 END;
    ELSIF q LIKE 'Blinds are %expected stack at the end of the hand?' THEN
        v:=(1-n[4]/100)*(n[3]+n[2])+n[4]*n[5]*2*n[3]/10000;
    ELSIF q LIKE 'Blinds are %highest calling frequency%' THEN
        v:=100*(n[1]+n[2])/(n[3]+n[2]-2*n[3]*n[4]/100);
    ELSIF q LIKE 'The pot is %share of the time must your call win%' THEN v:=100*n[2]/(n[1]+2*n[2]);
    ELSIF q LIKE 'On the river you bet %polarized range%' THEN v:=100*n[1]/(n[2]+2*n[1]);
    ELSIF q LIKE 'On the river the pot is %minimum defense frequency%' THEN v:=100*n[1]/(n[1]+n[2]);
    ELSIF q LIKE 'The pot is %pure bluff%' THEN v:=100*n[2]/(n[1]+n[2]);
    ELSIF q LIKE '%Using the Malmuth-Harville ICM model%' THEN
        SELECT array_agg(m[1]::numeric) INTO prizes FROM regexp_matches(q,'\$([0-9]+)','g') m;
        IF q LIKE '%chips each.%' THEN
            SELECT sum(t) INTO v FROM unnest(prizes) t;
            v:=v/(CASE split_part(q,' ',1) WHEN 'Two' THEN 2 WHEN 'Three' THEN 3 WHEN 'Four' THEN 4 WHEN 'Five' THEN 5 WHEN 'Six' THEN 6 END);
        ELSE
            SELECT array_agg(m[1]::numeric),sum(m[1]::numeric) INTO chips,chips_total FROM regexp_matches(q,'Player [A-Z] ([0-9]+)','g') m;
            hero:=strpos('ABCDEFGH',substring(q from 'what is Player ([A-Z])'));
            IF cardinality(chips)>6 OR hero IS NULL OR chips[hero] IS NULL THEN RETURN NULL; END IF;
            IF q LIKE '%each pay%' THEN v:=prizes[2]+(prizes[1]-prizes[2])*chips[hero]/chips_total;
            ELSIF cardinality(prizes)<=3 OR (cardinality(prizes)=4 AND cardinality(chips)=4) THEN
                -- A guaranteed fourth prize is common to every finish.
                base:=coalesce(prizes[4],0);
                v:=base+chips[hero]*(prizes[1]-base)/chips_total;
                FOR i IN 1..cardinality(chips) LOOP
                    IF i=hero OR prizes[2] IS NULL THEN CONTINUE; END IF;
                    v:=v+(prizes[2]-base)*chips[i]*chips[hero]/(chips_total*(chips_total-chips[i]));
                    FOR j IN 1..cardinality(chips) LOOP
                        IF j=i OR j=hero OR prizes[3] IS NULL THEN CONTINUE; END IF;
                        v:=v+(prizes[3]-base)*chips[i]*chips[j]*chips[hero]/(chips_total*(chips_total-chips[i])*(chips_total-chips[i]-chips[j]));
                    END LOOP;
                END LOOP;
            END IF;
        END IF;
    ELSIF q LIKE 'The board is %' OR q LIKE 'The turn board is %' OR q LIKE 'You hold %How many combinations%' THEN
        SELECT array_agg((strpos(ranks,m[1])-1)*4+strpos('cdhs',m[2])-1) INTO cards
          FROM regexp_matches(q,'\m([2-9TJQKA])([cdhs])\M','g') m;
        IF cards IS NULL OR cardinality(cards)<>(SELECT count(DISTINCT z) FROM unnest(cards) z) THEN RETURN NULL; END IF;
        IF cardinality(cards)=8 AND q LIKE 'The turn board is %' THEN
            FOR c IN 0..51 LOOP
                IF c=ANY(cards) THEN CONTINUE; END IF;
                hand:=public.trivia_pvp__blind_rank(cards[1:6]||c);
                other:=public.trivia_pvp__blind_rank(cards[1:4]||cards[7:8]||c);
                IF hand>other THEN winners:=winners+1; ELSIF hand=other THEN ties:=ties+1; END IF;
            END LOOP;
            IF q LIKE '%outright winning hand?' THEN v:=winners;
            ELSIF q LIKE '%chance to win%' AND ties=0 THEN v:=100.0*winners/44; END IF;
        ELSIF cardinality(cards)=13 AND q LIKE '%Which player wins the pot?' THEN
            FOR i IN 0..3 LOOP
                hand:=public.trivia_pvp__blind_rank(cards[1:5]||cards[6+2*i:7+2*i]);
                IF best IS NULL OR hand>best THEN best:=hand; answer:='Player '||chr(65+i);
                ELSIF hand=best THEN answer:=NULL; END IF;
            END LOOP;
        ELSIF cardinality(cards)=7 AND q LIKE '%best five-card hand?' THEN
            hand:=public.trivia_pvp__blind_rank(cards);
            label:=(array['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'])[hand[1]+1];
            answer:=CASE
                WHEN hand=array[8,14] THEN 'Royal flush'
                WHEN hand[1]=0 THEN label||', '||names[hand[2]]
                WHEN hand[1]=2 THEN label||', '||plural[hand[2]]||' and '||plural[hand[3]]
                WHEN hand[1]=6 THEN label||', '||plural[hand[2]]||' full of '||plural[hand[3]]
                WHEN hand[1] IN (1,3,7) THEN label||', '||plural[hand[2]]
                ELSE label||', '||names[hand[2]]||'-high' END;
        ELSIF cardinality(cards)=5 AND q LIKE '%How many combinations%' THEN
            mask:=substring(q from 'combinations of ([2-9TJQKA]{2}[so]?) ');
            IF mask IS NULL THEN mask:=substring(q from 'combinations of pocket [a-z]+ [(]([2-9TJQKA]{2})[)]'); END IF;
            IF mask IS NULL THEN RETURN NULL; END IF;
            x:=4*(strpos(ranks,left(mask,1))-1); y:=4*(strpos(ranks,substr(mask,2,1))-1); v:=0;
            FOR i IN 0..3 LOOP
                FOR j IN 0..3 LOOP
                    IF x+i=ANY(cards) OR y+j=ANY(cards) OR (x=y AND j<=i) THEN CONTINUE; END IF;
                    IF (right(mask,1)='s' AND i<>j) OR (right(mask,1)='o' AND i=j) THEN CONTINUE; END IF;
                    v:=v+1;
                END LOOP;
            END LOOP;
        END IF;
    END IF;
    IF v IS NULL AND answer IS NULL AND label IS NULL THEN RETURN NULL; END IF;
    FOR candidate,pos IN SELECT value,ordinality-1 FROM jsonb_array_elements_text(p_options) WITH ORDINALITY LOOP
        IF candidate=answer
           OR (v IS NOT NULL AND CASE WHEN candidate ~ '^\$?[0-9,]+(\.[0-9]+)?%?$'
             THEN translate(candidate,'$,%','')::numeric=round(v,CASE WHEN q LIKE '%your M %' OR q LIKE '%big blinds is your stack?' OR q LIKE '%stack-to-pot ratio%' THEN 1 ELSE 0 END)
             ELSE false END) THEN
            IF found_index IS NOT NULL THEN RETURN NULL; END IF;
            found_index:=pos;
        END IF;
    END LOOP;
    RETURN found_index;
EXCEPTION WHEN division_by_zero OR numeric_value_out_of_range OR invalid_text_representation THEN RETURN NULL;
END $solve$;
REVOKE ALL ON FUNCTION public.trivia_pvp__blind_rank(integer[]),public.trivia_pvp__blind_solve(text,jsonb)
FROM PUBLIC,anon,authenticated,service_role;
DO $check$
BEGIN
    IF public.trivia_pvp__blind_solve('The flop pot is 100 chips and the effective stack behind is 300 chips. What is the stack-to-pot ratio (SPR)?','["2","3","4","5"]') IS DISTINCT FROM 1
       OR EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('trivia_pvp__blind_rank','trivia_pvp__blind_solve')
          AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('service_role',oid,'EXECUTE'))) THEN
        RAISE EXCEPTION 'Invalid private solver contract';
    END IF;
END $check$;
COMMIT;
