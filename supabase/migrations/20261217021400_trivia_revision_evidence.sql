-- Tier 2. Hash-bound review of the remaining Trivia revisions plus whole-dollar pot errors.
-- See docs/trivia/revision-review-20261217.tsv. Unresolved claims also require review.
-- Reversible via trivia_release_question_quarantine_v1 after corrected approval.
-- No change to submitted grades, past scores or financial records.
DO $review$
DECLARE
    held integer;
BEGIN
    IF to_regclass('public.trivia_question_quarantine') IS NULL
       OR to_regclass('public.trivia_eligible_question_pool_v1') IS NULL THEN
        RAISE EXCEPTION 'Trivia curation is required';
    END IF;
    WITH flagged(digest, correction) AS (
        VALUES
            ('00c55a35ad837c9e759519eb3733ef6d8cede33abeb182fe887d3e3a836c05fc', 'Pot from the displayed raise is $74. Fractional raises were rounded only in the prompt.'),
            ('03aa555647af18941555ee7b6c82d99cad6f9f43a075358ecc8063c47eb02009', 'Pot from the displayed raise is $39. Fractional raises were rounded only in the prompt.'),
            ('0418a4e1e975bc7b8651fc7381d3f9d71b075743d854a02fe262c49e978e6172', 'Final total $61,044,921 absent. Key reflects preliminary allocation $61,043,600 before November final table.'),
            ('05454a3c9a9822c491226c9bc9b5f0f70eefc0c9b954ab229da2fc77a50c2b4d', 'Splashing chips can require reconstruction or a floor decision. A dealer count is reasonable when amounts remain identifiable, not universally guaranteed.'),
            ('083962928c07a3d931b676824c035202a40434aa3d1a5007407cf828844102ea', 'Pot from the displayed raise is $38. Fractional raises were rounded only in the prompt.'),
            ('08f3cce89ba93fde8e237edfb03b3354225ecfea5a96dee923e0f4d32ba3173d', 'Rule 60 makes the fold binding. Dealing the flop requires at least two hands to remain, which is not specified.'),
            ('15a2b04bbe9766119cf443f3279c9cbf12a720f8caebd225a1d0f0274dc44aed', 'Higher sets are a risk, but unconditional folding needs estimates for competing ranges, pot size and remaining stacks.'),
            ('1627289f4c7942d2fcfb970325f71c40762518886fc2c4961cfe247576003948', '800 is a full raise over 400 when made in multiple chips. TDA 46 makes a silent single overchip a call. Specify denominations.'),
            ('1dbae61f012475cc0d8fb44f637ec8d3a1146d5a62c466cc6ded44d2501e49ad', 'Pot from the displayed raise is $56. Fractional raises were rounded only in the prompt.'),
            ('26205a66159987d564262caef964a3609a908b8c667677a64db74550c0888db9', 'Dry textures and aggression can favor a trap. Correct play also depends on stacks, ranges and action history.'),
            ('2962a49efa19f61219a548f6088df03ec71036f7950007b5e2fa25e55b87a9b2', 'Indirect only. Annual report pp 34,89 gives worldwide 38% vs 13% and US group revenue, no US-only ranking.'),
            ('3510770198ddeec200bacf186361d6de059d5b1f1cd9d7d8820258bcdf6246b8', 'A high-frequency small continuation bet is plausible. No solve, opening size, rake or betting tree is supplied for the claimed exact solver preference.'),
            ('384f13174bcee3e8a9cbc02cc9e8505a625319a9eb5ddca24cd46edf252e21d7', 'High SPR and no strong redraw lend weight to caution. A precise optimal action facing unspecified multiway aggression needs actual ranges and sizes.'),
            ('3bc540ac7e4f2bfd68469458db1b243952a4f9954a3d4d53d27c29271e8c7796', 'Pot from the displayed raise is $38. Fractional raises were rounded only in the prompt.'),
            ('4efd274d400ede15c796d3f75df3d03806a8cc1f2621addcc320a827fbf027af', 'Winning cards were offsuit, not suited.'),
            ('4fdb3c978d325014f84863f35889da726e0f7e3adef1eb347d4f7b5453b087de', 'Preflop betting must close for players with an action due. An all-in blind can remain eligible without acting. Reword beyond counting players.'),
            ('5281c632526c8001481f0433ec306027dd2a6e63624c08bc39d91a6de73a4b31', 'Pot from the displayed raise is $52. Fractional raises were rounded only in the prompt.'),
            ('624635a4c38563d978dcab8324f84bf6be69db543aead9e0eef7de33c92350a9', 'The theoretical defense is 100/150 or 67 percent. The button acts last heads-up after the flop and cannot check-call against the cutoff as written.'),
            ('656ce798ce0334119624e1fab3fe0e86741640aed021fb0bc81b6179cf9abfdd', 'Only derivative reporting located for the precise payout. Verify the operator, currency, amount and date against a contemporaneous report before release.'),
            ('67997accd40a28a6e68a18a6946bfaaab9504051e9e4a2e805887cc973613972', 'A small bet can leverage a range edge, but the claimed preferred PLO frequency depends on ranges, rake and competing sizes. No reproducible solution specified.'),
            ('6817d716acd50fe570d8589f50c23c91fc53c33f41115027678ddc737468d342', 'Pot from the displayed raise is $44. Fractional raises were rounded only in the prompt.'),
            ('6a8e6c9594f98ad4bc25f9199229f78cc535a6c706d3d8a64006076514248e5c', 'Diaconis and Ethier date Malmuth’s article to 1986 and its reprint to 1987. None of the options gives the original publication year.'),
            ('6c17d2f929756fd748c8c3c06f40d6fff1d1eb3736bcefeb39820e20dbcec323', 'Winning hand was two pair on flop but a full house at showdown. Specify street.'),
            ('712dd40e9fce10fcb6f07f5fcfcac8932d0b1feb883e278c4fc1be4791c369ef', 'Pot from the displayed raise is $28. Fractional raises were rounded only in the prompt.'),
            ('7293ee06dfc57d3c353e48a23680058194f1a03783baaebce992203302c28fcc', 'PokerListings and Jim Bechtel biography disagree on the two suits.'),
            ('85208dae1ec455e6347745884b68bcb2cd44526bc9d1e700901c250fc2f45c09', 'Table stakes forbid adding chips to a live hand. The question concerns requesting a purchase, which may be allowed between actions under local procedure.'),
            ('85406b8e14cf115e6ab6177b3861ecf48cdb7035811a6572499ecae3127e31e2', 'Alpine Palace in Hinterglemm hosted the event, not Salzburg city. No option is correct.'),
            ('8704163b430cf524cd4446099b4260087eabf3bcfe6428c05fac11030d83d7fd', 'A vacant button alone does not establish the next two seats are occupied. Blind progression depends on who owes the big blind and other vacancies.'),
            ('8bdd32bc148e94383532e16056e10e0f56d144683caaf7245d218070b289205b', 'WSOP identifies 1983 as the satellite champion milestone, but dates Drache’s idea earlier. A precise introduction date needs independent archival support.'),
            ('8fa0542ac39948c1833f6a4e621c15fab19f1e94159d6381ca04f7d743cdb0e8', 'Satellite survival pressure makes folding plausible, but the remaining stacks, blind schedule and exact spot are needed to establish optimality.'),
            ('987f59cd72de129c1b2c770829d327c4e25a3b0151d016c05dcf0f90753f69c9', 'Pot from the displayed raise is $41. Fractional raises were rounded only in the prompt.'),
            ('9df85298c73f7ba60db11bd37fa2706a82564211727174e29462f9d028802617', 'Ivey held two hearts. Jackson folded on the flop. Incorrect suits and later streets.'),
            ('a4b13fe1a85891e53850f6982ff6d77e24281c42c37e735a2e2cffa25a4c4b29', 'Call binds first under TDA 42, but rule 58 defines a string wager by multiple chip movements. A phrase alone does not establish those movements.'),
            ('a5b8ed02af0d7c382ac1ef9e3d9a53e213b18b5e903e9ee3b56dcd3257dc50ec', 'The club nine is correct but the paired flop means nines full of jacks, not merely a set. A second report explicitly identifies the full house.'),
            ('a8396d3e3a8edc882a9d12939d180491c54f774acc8f67d17016a31ae5bc8f66', 'Pot from the displayed raise is $28. Fractional raises were rounded only in the prompt.'),
            ('abc1b180e95c842cf58deaa2316288be1e409243a463b755e7716f5f81ab1701', 'Pot from the displayed raise is $77. Fractional raises were rounded only in the prompt.'),
            ('af07e771f453434a563af1d13a04d6921339a4e9c7e06a5918227caf22c6f159', 'The ten pair is correct and both flops made a set. Both final boards paired, so the final hands were full houses. Clarify street in explanation.'),
            ('b0468f669a9529c62abb0eb9f192d144eea94549bb90c20b13ea72b2f9ede5ca', 'The river queen is right but named players’ hands are reversed. The third-place live report gives Eychenne AhJc against Zaffagnini 5s5h on KT87Q.'),
            ('b0e7763fb6f08f762a5fd63bd412c145845b05d314fe2d7020cc40222d3bcaf8', 'The reported kings belonged to Tony G and the aces to Tsang. Clarify the ambiguous subject of holding what.'),
            ('b11c3e6873a1f05a0951e2340ffe9b85da761eced2b144caf39b0bc18e99edf8', 'The flush completed on the turn but Giannetti called. The phrase got through implies a fold and should be replaced.'),
            ('b1703cd2b6006bca5457e293d4d104346b3d99de83619ab7d52a99da92ecef0e', 'The 35 total is arithmetically right, but action cannot fold to UTG in an ordinary unstraddled hand because UTG is first to act.'),
            ('b451f0ea1b04fc97e85f933b72b140e9508393ff99ede4b7e22f31ea753a0585', 'Pot from the displayed raise is $54. Fractional raises were rounded only in the prompt.'),
            ('bf43d936af2646de6f0a8232dee690693d7e723818de5c03277ad081d06fa6fb', 'The intended free-entry plus optional paid rebuy is plausible. Confirm the specific operator format, as freebuy is not standardized by the general tournament rules.'),
            ('c71a264d276010ef55471bba75c9e8cb99b91f71246ff8f8cc0e88a55002bcfd', 'Pot from the displayed raise is $54. Fractional raises were rounded only in the prompt.'),
            ('cdf57dc45d68ef08d542ebc760dd4c148c70b0496700cecb7ad8c2222b982c1d', 'Pot from the displayed raise is $33. Fractional raises were rounded only in the prompt.'),
            ('ce306ce52563dc8988f09a3c9df54cda49948b344ddac147be9c7aa34555a861', 'The diamond ten won the pot but the explanation reverses finishes. Hand 66 places Salomon fourth and Kaverman fifth.'),
            ('d72d41785dc9dbe1ced4bd3eaef4e2854fe4dcade2c1e999bdd58a40ffeef648', 'Closest choice omits words from the quoted statement. Rephrase as a paraphrase.'),
            ('d7db71af1a3a2e9f3ad7c624402d93a2894fc8410fcf468d139598a54efc027e', 'Low SPR favors commitment but the texture, opposing ranges and exact action matter. No supported universal stack-off threshold.'),
            ('e8216b8fb6a2524f0c856428127099bca908a3cb50b37013af93033c733818e6', 'A short all-in is legal, but unmatched excess is returned. A side pot needs at least two other players to contest excess chips. Player count is unspecified.'),
            ('ea0c423cdc17419385fc1dbb8b73b1d816097f0e42aa0c5c03145d179550375d', 'Pot from the displayed raise is $74. Fractional raises were rounded only in the prompt.'),
            ('eaa52a953751a086d56c09be4c638dd7d24d925bc78389558c9c877ed0654e3a', 'Low set vulnerability is real, but 6654 has coordinated side cards. No implied odds or raise size justify an unconditional fold.'),
            ('f2433a82ca1ab03fd689a426239455b8ebf01aba56c76990dd7975f9662dc9b3', 'Double-suited AAKK offers set and nut flush potential. A universal number-one ranking across all opponents and ranges requires an explicit metric and simulation.'),
            ('f2c4b5e546ef7a954335a8822e88a7547bff1892fafe3bb6e46c53df2d5c3891', 'The pair is correct but the interval is wrong. Seiver doubled on hand 142 and Drinan busted on 146, four hands later.'),
            ('f8b782d6ca67ab592b4f1e5b7098edec380f573e2e7ebd6f7a9a69a29582d836', 'A medium stack often bears bubble pressure. Actual incentive depends on stacks, prizes, positions and opponent behavior, which are unspecified.'),
            ('fb81fe8227c0d39abab747e880beedb01d8f6aff4271055d14d9a9f5da3c9126', 'Pot from the displayed raise is $90. Fractional raises were rounded only in the prompt.')
    )
    INSERT INTO public.trivia_question_quarantine
        (question_id, reason_code, source, detail, created_by)
    SELECT e.question_id, 'revision_evidence_failed', 'structural',
           jsonb_build_object('revision_id', e.revision_id, 'content_hash', r.content_hash,
                              'correction', f.correction),
           'migration:trivia_revision_evidence'
    FROM public.trivia_eligible_question_pool_v1 e
    JOIN public.trivia_question_revisions r ON r.id = e.revision_id AND r.question_id = e.question_id
    JOIN flagged f ON f.digest = r.content_hash
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS held = ROW_COUNT;
    IF held > 55 THEN
        RAISE EXCEPTION 'Unexpected Trivia review scope: %', held;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.trivia_question_quarantine q
        JOIN public.trivia_eligible_question_pool_v1 e ON e.question_id = q.question_id
        WHERE q.created_by = 'migration:trivia_revision_evidence' AND q.released_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Question pending evidence review is still eligible';
    END IF;
END
$review$;
