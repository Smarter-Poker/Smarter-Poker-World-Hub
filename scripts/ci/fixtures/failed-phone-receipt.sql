-- PostgreSQL-only fixture around the real Mint and first-verification checks.
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
ALTER TABLE profiles ADD COLUMN phone text, ADD COLUMN created_at timestamptz DEFAULT '2026-12-20 19:02:40.849689+00',
 ADD COLUMN phone_verified boolean DEFAULT true, ADD COLUMN diamond_balance numeric GENERATED ALWAYS AS (diamonds) STORED;
CREATE VIEW smarter_private.sp_real_humans AS SELECT id FROM profiles;
CREATE TABLE ca_signup_promo_verified_phones(user_id uuid,phone_hash text);
CREATE TABLE ca_manual_adjustments(target_id uuid,asset text);
CREATE TABLE financial_alerts(severity text,source text,message text,context jsonb,resolved boolean,resolved_at timestamptz,resolution text);
-- QUEUE AND PHONE CONTRACTS
INSERT INTO profiles(id,username,phone,diamonds) VALUES('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','tom5274','+12025550123',100);
INSERT INTO arena_phone_bindings SELECT id,encode(extensions.digest('signup-phone:12025550123','sha256'),'hex') FROM profiles WHERE username='tom5274';
INSERT INTO arena_onboarding_deliveries(user_id,kind,variant,created_at,due_at,attempts,status,reason,decided_at)
 SELECT id,'arena_phone_reward','A','2026-12-20 19:07:00.670997+00',now(),3,'failed','PAM01','2026-12-20 19:15:01.83319+00' FROM profiles WHERE username='tom5274';
