-- Poker Near Me: a logo for every listed room that showed a monogram.
--
-- 2026-12-01: 170 of the 536 listed rooms had no logo in our storage. 74 were
-- PokerAtlas rooms listed that day, others were relisted after suppression
-- (Caesars Palace, MGM Grand, Mohegan Sun, Beau Rivage, Horseshoe Baltimore),
-- and nothing produced a logo when a room was added.
--
-- Each logo below is the venue's own mark from its official website or its
-- PokerAtlas listing image, checked by eye (data/venue-logo-sources.json),
-- normalised to PNG and mirrored by scripts/mirror_venue_logos.py under a
-- content-hashed name in the public venue-logos bucket. The plates the site
-- draws are built from these by scripts/build_venue_logo_plates.py.
--
-- Only rows still without a logo are touched, so a logo set since (for
-- example by an owner who claimed the room) is never overwritten.

UPDATE public.poker_venues v
   SET logo_url = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/'
                  || s.id || '-' || s.h || '.png'
  FROM (VALUES
    (1863,'ca20ad59'), (1878,'42fbfc22'), (1930,'aa2b9904'), (2032,'dc8ae185'), (2120,'d86bb347'), (2809,'1161e858'), (2873,'e44c9066'), (3002,'e9080566'),
    (3088,'8b827d9a'), (3096,'15bff35e'), (3109,'c0dbcb3e'), (3122,'172a36c3'), (3123,'ad2fcbaf'), (3348,'5cb146da'), (3349,'a3d6ec4e'), (3350,'e0c75642'),
    (3352,'9ccb98f9'), (3353,'f750cf94'), (3355,'c18ab059'), (3359,'fba34c00'), (3361,'6df702a6'), (3362,'edfced67'), (3366,'b81b0b84'), (3367,'a1674229'),
    (3372,'cfcd696f'), (3374,'c55fe21e'), (3378,'af51282e'), (3383,'a2adf311'), (3386,'80036a59'), (3391,'64bb44e9'), (3392,'eb6c5263'), (3393,'02bf8d98'),
    (3394,'4dd276dc'), (3397,'44062544'), (3398,'39405522'), (3400,'7eefc919'), (3402,'17e8e8de'), (3403,'f225fc40'), (3404,'a686c7db'), (3405,'f225fc40'),
    (3407,'97ddec43'), (3408,'d7474cd5'), (3409,'fcc96bfe'), (3412,'7088979f'), (3413,'b2a0b76d'), (3415,'9c922ddf'), (3416,'7dc63c81'), (3417,'00aab822'),
    (3418,'824eb65f'), (3419,'5c6a8598'), (3420,'698dfcaf'), (3426,'d61f2f5b'), (3431,'9a2a255d'), (3433,'bbbeac5e'), (3447,'35471e8f'), (3448,'f0975977'),
    (3449,'3625a880'), (3450,'0fcd17da'), (3451,'09ed6586'), (3452,'5f4cd4dc'), (3453,'3cabda4a'), (3454,'6508dc2b'), (3455,'42f731bd'), (3456,'95f4fef4'),
    (3457,'b3678b83'), (3458,'699d4567'), (3459,'958a8791'), (3460,'df84ce1b'), (3461,'fccbedd7'), (3462,'5192692f'), (3463,'bac380af'), (3464,'49972aae'),
    (3465,'782f118b'), (3466,'4d4b6038'), (3467,'e4108eb6'), (3468,'3ca5a669'), (3469,'8500dd5e'), (3470,'1430d359'), (3471,'d0f5dd7b'), (3472,'67401136'),
    (3473,'16bc167b'), (3474,'d9015639'), (3475,'b78c742d'), (3476,'65657ab8'), (3477,'3f04d64b'), (3478,'46344b3f'), (3479,'01352b16'), (3480,'b97dcccb'),
    (3481,'3b1540c0'), (3482,'305bcb44'), (3483,'dac7bbe6'), (3499,'e2932067'), (3614,'ad09da71'), (3615,'9a981cfa'), (3616,'5e113ec2'), (3617,'94c3c581'),
    (3618,'8f39308a'), (3619,'be2ae148'), (3620,'fd912962'), (3621,'f5c0f29e'), (3622,'f07365b2'), (3623,'d1d87fc5'), (3624,'d63af514'), (3625,'f806f7a4'),
    (3626,'f16ed514'), (3627,'6b682ca5'), (3628,'128b35d0'), (3629,'29b79d99'), (3630,'87a79bdc'), (3631,'d743d43d'), (3632,'bc9d6e29'), (3633,'91449e38'),
    (3634,'4d9d14f0'), (3635,'05c16f09'), (3636,'ccb6bcc8'), (3637,'cf372bde'), (3638,'5f70b787'), (3639,'ce1e694f'), (3640,'08c0b711'), (3641,'cffbd72a'),
    (3642,'200b2c45'), (3643,'985410d3'), (3644,'73565f24'), (3645,'1a6ac294'), (3646,'300c1c70'), (3647,'06c2fd0f'), (3648,'062333e0'), (3649,'9f27fc44'),
    (3652,'373fc8d6'), (3653,'f745f5c2'), (3654,'69f79159'), (3655,'c0b85388'), (3656,'3b513e06'), (3657,'c0735412'), (3658,'8f949274'), (3659,'2131896b'),
    (3660,'c456face'), (3661,'d11b0542'), (3662,'623c382d'), (3663,'e1ee9081'), (3664,'2bcbafca'), (3665,'1a531766'), (3667,'e39efcaa'), (3668,'9bc6de7a'),
    (3669,'8dfecee1'), (3670,'35ef28df'), (3688,'0bad5f6b'), (3689,'ef46a48b'), (3690,'3e9ababc'), (3691,'7441c98d'), (3692,'7441c98d'), (3693,'51e0cd16'),
    (3694,'ff9e197b'), (3695,'d6f71240'), (3696,'9e945211'), (3698,'ae801e0c'), (3699,'e297e8c9'), (3700,'543d347f'), (3701,'1242c56c'), (3702,'1242c56c'),
    (3703,'9954801f'), (3704,'235eea84')
  ) AS s(id, h)
 WHERE v.id = s.id
   AND (v.logo_url IS NULL OR btrim(v.logo_url) = '');
