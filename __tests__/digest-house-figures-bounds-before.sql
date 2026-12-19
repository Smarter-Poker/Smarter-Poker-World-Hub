-- Native proof for 20261219002145, part 1: the body production held, on a table big
-- enough that the planner has a real choice, and the reports it gives.
ALTER TABLE rake_attributions ADD COLUMN created_at timestamptz;
UPDATE rake_attributions r SET created_at=f.played_at+interval '2 seconds' FROM ca_hand_facts f
 WHERE f.hand_id=r.hand_id AND f.user_id=r.player_id;
CREATE UNIQUE INDEX uq_rake_attributions_hand_player ON rake_attributions(hand_id,player_id);
CREATE INDEX idx_rake_attributions_player_id ON rake_attributions(player_id,created_at DESC);
CREATE INDEX ca_hand_facts_cash_member_time_cover ON ca_hand_facts(user_id,played_at)
 INCLUDE(club_id,hand_id,net) WHERE tournament_id IS NULL;
-- 100 horses in every seat but one: 25 other accounts, 60,000 hands across 40 days.
INSERT INTO profiles SELECT md5('player'||n)::uuid, n<=100 FROM generate_series(1,400) n;
INSERT INTO ca_hand_facts(hand_id,user_id,played_at,club_id,net)
 SELECT md5('hand'||h)::uuid, md5('player'||CASE WHEN s=0 AND h%20=0 THEN 101+(h/20)%25 ELSE 1+(h+s*17)%100 END)::uuid,
 '2026-10-25 06:00Z'::timestamptz+h*interval '57 seconds','c0000000-0000-0000-0000-000000000001',((h*(s+3))%41)-20.25
 FROM generate_series(1,60000) h, generate_series(0,5) s;
INSERT INTO rake_attributions(hand_id,player_id,club_id,rake_amount,bbj_attributed_contribution,created_at)
 SELECT f.hand_id,f.user_id,CASE WHEN get_byte(uuid_send(f.hand_id),1)%50=0 THEN NULL ELSE f.club_id END,
 (get_byte(uuid_send(f.hand_id),2)%70)/100.0,(get_byte(uuid_send(f.hand_id),3)%20)/100.0,
 -- Some rows are written days late; they must still count.
 f.played_at+CASE WHEN get_byte(uuid_send(f.hand_id),4)%40=0 THEN interval '9 days' ELSE interval '3 seconds' END
 FROM ca_hand_facts f JOIN profiles p ON p.id=f.user_id AND f.hand_id NOT IN (SELECT hand_id FROM rake_attributions)
 WHERE f.tournament_id IS NULL AND get_byte(uuid_send(f.hand_id),0)%3<>0;
ANALYZE;
CREATE TABLE house_figures_before AS
 SELECT d::date AS day, public.fn_sp_digest_house_figures(d::date)-'generated_at' AS report
 FROM generate_series('2026-10-30'::date,'2026-12-02'::date,interval '1 day') d;
DO $$ BEGIN
 IF (SELECT count(DISTINCT report#>>'{horse_cash,month,vs_others}') FROM house_figures_before)<5 THEN
  RAISE EXCEPTION 'the fixture does not exercise the report'; END IF;
END $$;
