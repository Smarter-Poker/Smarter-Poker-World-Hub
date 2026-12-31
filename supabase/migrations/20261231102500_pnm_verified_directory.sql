-- TIER: 1 (public directory)
-- AFFECTS: public.poker_venues, public.venue_tournament_schedules, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold every prior value and the page each fact was read on.
--
-- 371 rooms with no verification date were read one by one on December 30 and
-- 31, 2026. A room is dated as verified only when its operator's own page shows
-- poker (237 rooms). A directory listing alone never sets that date.
-- Hours, table counts, phones, websites and addresses change only where the
-- operator's page states them. 22 of those rooms were read a second time, and
-- every value matched.
--   1944 Oxford Downs and 1956 Final Table linked to dictionaries, from the old
--     website finder. 3663 The Royal Social Club's address now belongs to an
--     unrelated site.
--   1829 is the old name of 1920: Texas Card House moved across US 183 to 13530
--     and reopened as TCH Social (Community Impact, November 2024). Both listings
--     carried the same address and phone.
--   Four rooms whose own listing says they run no tournaments stop being marked
--     as running them. Nine rooms state a weekly schedule on their website: those
--     are saved as usual games, never as dates.
begin;
set local lock_timeout = '5s';

create temporary table pnm_read(id int primary key, name text, source text, facts jsonb) on commit drop;
insert into pnm_read select id, name, source, facts::jsonb from (values
(1824,'Thunder Valley Casino','https://thundervalleyresort.com/casino/poker','{"phone":"(916) 408-9095","website":"https://thundervalleyresort.com/casino/poker","poker_tables":28,"verified":true}'),
(1826,'Seminole Hard Rock Tampa','https://casino.hardrock.com/tampa/casino/poker','{"poker_tables":44,"verified":true}'),
(1835,'Foxwoods Resort Casino','https://www.foxwoods.com/poker','{"hours":"Sun-Thu 8am-2am, Fri-Sat 8am-4am","verified":true}'),
(1853,'Talking Stick Resort','https://www.talkingstickresort.com/phoenix-scottsdale-casino/poker/','{"address":"9800 E Talking Stick Way","poker_tables":69,"verified":true}'),
(1854,'Casino Del Sol','https://www.casinodelsol.com/casino-games/poker','{"hours":"Sun-Mon 10am-4am, Tue-Wed 12pm-4am, Thu-Sat 10am until last game","verified":true}'),
(1856,'Saracen Casino Resort','https://www.saracenresort.com/gaming/poker-room/','{"hours":"Sun-Mon 10am-4am, Tue-Wed Closed, Thu 10am-4am, Fri-Sat 10am until last game","verified":true}'),
(1868,'Rivers Casino Des Plaines','https://www.riverscasino.com/desplaines/casino/poker-room','{"poker_tables":22,"verified":true}'),
(1876,'Resorts World Catskills','https://rwcatskills.com/casino/poker/','{"poker_tables":16,"verified":true}'),
(1877,'Rivers Casino Schenectady','https://www.riverscasino.com/schenectady/casino/poker-room','{"hours":"Daily 9am-3am","verified":true}'),
(1878,'Harrah''s Cherokee','https://www.caesars.com/harrahs-cherokee/casino/poker','{"poker_tables":32,"verified":true}'),
(1890,'Mount Airy Casino','https://mountairycasino.com/casino/poker/','{"hours":"Daily 12pm-4am","phone":"(570) 243-5184","poker_tables":12,"verified":true}'),
(1896,'Northern Quest Casino','https://www.northernquest.com/casino/poker','{"phone":"(509) 481-2188","verified":true}'),
(1904,'Doghouse Poker Club','https://doghousepokerclub.com/','{"hours":"Daily opens 8:30am (call for closing)","verified":true}'),
(1920,'TCH Social Austin','https://texascardhouse.com/austin','{"hours":"24/7","verified":true}'),
(1925,'The Hangar Poker House','https://www.hangarpokerhouse.com/','{"hours":"Daily opens 12pm (call for closing)","verified":true}'),
(1937,'Turlock Poker Room','http://www.turlockpoker.com/','{"hours":"Sun-Thu 8am-4am, Fri-Sat 24 hours","verified":true}'),
(1943,'Win! Derby (Derby Lane)','https://www.win-derby.com/poker','{"hours":"Mon-Wed 10am-4am, Thu 10am through Mon 4am","verified":true}'),
(1944,'Oxford Downs Poker Room','http://betoxford.com','{"hours":"24/7","website":"http://betoxford.com","verified":true}'),
(1945,'Orange City Racing & Card Club','https://orangecitypoker.com/','{"hours":"Mon-Tue 10am-6am, Wed-Sun 24 hours","verified":true}'),
(1950,'One-Eyed Jacks Poker','https://betatjacks.com/','{"hours":"Sun 12pm-12am, Mon-Thu 10am-2am, Fri-Sat 9am-3am","verified":true}'),
(1956,'Final Table Poker Club','https://www.pokerportland.com/about-final-table-poker-club-portland','{"hours":"Daily opens 10:30am (call for closing)","website":"https://www.pokerportland.com/","verified":true}'),
(1982,'Ace High Poker Club','https://www.acehighpokerclub.com/','{"hours":"Mon-Fri opens 6pm, Sat-Sun opens 3pm (call for closing)","verified":true}'),
(1987,'South Point Casino','https://southpointcasino.com/casino/poker-room','{"poker_tables":30,"verified":true}'),
(1988,'Orleans Casino','https://orleans.boydgaming.com/play/poker-room','{"poker_tables":35,"verified":true}'),
(1993,'Peppermill Resort Spa Casino','http://www.peppermillreno.com/gaming/poker/','{"poker_tables":19,"verified":true}'),
(2120,'Hard Rock Hotel Casino Bristol','https://casino.hardrock.com/bristol/casino/poker','{"poker_tables":14,"verified":true}'),
(2157,'Boulder Station','https://boulderstation.com/play/table-games/poker-room/','{"poker_tables":10,"verified":true}'),
(2159,'Santa Fe Station','https://santafestation.com/play/poker-room/','{"poker_tables":14,"verified":true}'),
(2225,'Elk Valley Casino','http://www.elkvalleycasino.com/cardroom','{"hours":"Sun-Mon Closed, Tue-Fri opens 6pm, Sat opens 4pm (call for closing)","verified":true}'),
(2305,'Mohegan Sun Pocono','https://moheganpa.com/playing/table-games/poker.html','{"poker_tables":9,"verified":true}'),
(2307,'Meadows Casino','https://www.pennentertainment.com/hollywood-meadows/casino','{"hours":"Sun 2pm-2am, Mon Closed, Tue 2pm-2am, Wed-Thu Closed, Fri-Sat 2pm-4am","verified":true}'),
(2468,'Del Lago Resort','https://dellagoresort.com/poker/','{"poker_tables":14,"verified":true}'),
(2472,'Sandia Resort Casino','https://www.sandiacasino.com/poker','{"poker_tables":14,"verified":true}'),
(2809,'River Room Players Club','https://riverroompoker.net/','{"poker_tables":4,"verified":true}'),
(2814,'Gate City Casino','https://thegatecitycasino.com/poker','{"hours":"Sun-Thu 9am-1am, Fri-Sat 9am-2am","verified":true}'),
(2850,'Carson Valley Inn','https://carsonvalleyinn.com/casino/poker-room','{"poker_tables":3,"verified":true}'),
(2857,'Riverside Resort & Casino','https://www.riversideresort.com/riverside-resort-casino-gaming-riverside-resort-casino-promotions/gaming/poker-room-riverside/','{"poker_tables":10,"verified":true}'),
(2865,'Blue Lake Casino','https://www.bluelakecasino.com/play/poker/','{"hours":"Sun-Tue Closed, Wed-Sat opens 6pm (call for closing)","verified":true}'),
(2895,'Miccosukee Casino','https://www.miccosukee.com/mcr/poker','{"poker_tables":20,"verified":true}'),
(2910,'Celebrity Card Club Odessa','https://www.pokerodessa.com/','{"hours":"Sun-Fri opens 4pm, Sat opens 2:30pm (call for closing)","verified":true}'),
(2923,'Lucky Lodge Card House','https://theluckylodgecardhouse.com/','{"address":"4301 South Texas Ave Ste 4303","verified":true}'),
(2938,'The Fort Card Room','https://thefortcardroom.com/','{"hours":"Daily opens 10am (call for closing)","poker_tables":16,"verified":true}'),
(2942,'The Rose Social Club','https://www.therosesocial.com/','{"hours":"Tue-Wed Closed, Thu-Mon 4pm-4am","phone":"(888) 358-7673","verified":true}'),
(2945,'The Speakeasy Card Room','https://thespeakeasycardroom.com/','{"poker_tables":10,"verified":true}'),
(2953,'Live! Casino','https://www.livech.com/pittsburgh/casino-and-gaming/poker','{"poker_tables":6,"verified":true}'),
(2955,'Rivers Casino','https://www.riverscasino.com/philadelphia/casino/poker-room','{"poker_tables":28,"verified":true}'),
(2956,'Seneca Gaming & Entertainment Salamanca','https://www.senecagames.com/salamanca-poker','{"phone":"(716) 945-4080","verified":true}'),
(2957,'Tioga Downs Casino','https://www.tiogadowns.com/gaming/','{"poker_tables":6,"verified":true}'),
(2958,'American Place Casino','https://americanplace.com/gaming/harbor-poker-room/','{"poker_tables":6,"verified":true}'),
(2962,'Hard Rock Casino','https://casino.hardrock.com/rockford/casino/poker','{"hours":"Sun-Thu 8am-4am, Fri-Sat 8am-6am","poker_tables":6,"verified":true}'),
(2967,'Island Resort & Casino','http://www.islandresortandcasino.com/gaming/poker','{"phone":"(906) 399-2923","verified":true}'),
(2979,'Bend Poker Room','http://bendpokerroom.com','{"poker_tables":7,"verified":true}'),
(3012,'Jamestown Saloon','https://www.jamestownsaloon.com/','{"hours":"Sun-Thu 10am-2am, Fri-Sat 24 hours","verified":true}'),
(3017,'Little Creek Casino','https://littlecreek.com/casino/poker','{"hours":"Mon-Fri opens 10am, Sat-Sun opens 9am (call for closing)","verified":true}'),
(3023,'Slo Pitch Sports Grill & Casino','http://www.slopitchcasino.com/','{"poker_tables":4,"verified":true}'),
(3027,'Desert Diamond Casino','https://www.ddcaz.com/west-valley/gaming/poker','{"hours":"24/7","poker_tables":36,"verified":true}'),
(3029,'Gila River Casino','https://playatgila.com/casino-game/poker/','{"poker_tables":36,"verified":true}'),
(3042,'Choctaw Casino Pocola','https://www.choctawcasinos.com/pocola/','{"hours":"Sun opens 12pm, Mon-Sat opens 10am (call for closing)","poker_tables":5,"verified":true}'),
(3044,'Indigo Sky Casino','https://indigoskycasino.com/play/poker/','{"hours":"Sun 10am-2am, Mon-Tue Closed, Wed-Thu 10am-2am, Fri-Sat 10am-4am","poker_tables":8,"verified":true}'),
(3054,'Four Winds South Bend','https://fourwindscasino.com/southbend/casino/poker/','{"hours":"Sun-Thu 10am-6am, Fri-Sat 24 hours","website":"https://fourwindscasino.com/southbend/casino/poker/","poker_tables":12,"verified":true}'),
(3058,'Boomtown Casino Biloxi','https://www.boomtownbiloxi.com/casino/poker-room','{"hours":"Mon-Tue Closed, Wed-Sun opens 9am (call for closing)","verified":true}'),
(3060,'IP Casino Biloxi','https://ipbiloxi.boydgaming.com/play/poker-room','{"hours":"Daily opens 11am (call for closing)","verified":true}'),
(3062,'Pearl River Resort','http://www.pearlriverresort.com','{"poker_tables":14,"verified":true}'),
(3064,'Boomtown Casino New Orleans','http://www.boomtownneworleans.com/casino/poker','{"phone":"(504) 364-8848","poker_tables":7,"verified":true}'),
(3065,'Coushatta Casino Resort','https://www.coushattacasinoresort.com/gaming/poker/','{"poker_tables":10,"verified":true}'),
(3066,'Golden Nugget Lake Charles','https://www.goldennugget.com/lake-charles/casino/poker-room/','{"poker_tables":7,"verified":true}'),
(3068,'Jena Choctaw Pines Casino','https://choctawpines.com/','{"phone":"(318) 648-7773","address":"149 Chahta Trails","verified":true}'),
(3069,'L''Auberge Casino Baton Rouge','https://www.pennentertainment.com/lauberge-baton-rouge/casino','{"website":"https://www.pennentertainment.com/lauberge-baton-rouge/casino","verified":true}'),
(3078,'Silverado Franklin Casino','https://www.silveradofranklin.com/casino/poker/','{"poker_tables":5,"verified":true}'),
(3085,'Nickels Gaming Parlour','http://nickelsgaming.com/poker-gaming','{"phone":"(406) 443-5554","verified":true}'),
(3096,'Wind Creek Chicago Southland','https://windcreek.com/chicagosouthland/casino/poker','{"poker_tables":10,"verified":true}'),
(3350,'Hustler Casino','https://hustlercasino.com/','{"phone":"(310) 719-9800","verified":true}'),
(3366,'Morongo','https://www.morongocasinoresort.com/gaming/poker','{"phone":"(951) 755-5500","address":"49750 Seminole Dr","poker_tables":31,"verified":true}'),
(3431,'Hollywood Casino St. Louis','https://www.pennentertainment.com/hollywood-st-louis/casino/poker','{"poker_tables":20,"verified":true}'),
(3476,'Ruggles Social Club','https://www.rugglesclub.com/blue/','{"phone":"(513) 889-1441","verified":true}'),
(3499,'Ameristar Casino Resort Spa St. Charles','https://ameristarstcharles.boydgaming.com/play/poker-room','{"phone":"(636) 940-4400","verified":true}'),
(3663,'The Royal Social Club','https://www.pokeratlas.com/poker-room/the-royal-social-club-london/tournaments','{"website":""}'),
(3731,'Poker Knights Card House','https://pokerknightscc.com/','{"poker_tables":7,"verified":true}')
) as v(id, name, source, facts);
-- Verified with nothing else to change: room=page (w: is https://www. and s: is https://).
insert into pnm_read
select v.id, v.name, regexp_replace(regexp_replace(substr(e, position('=' in e) + 1), '^w:', 'https://www.'), '^s:', 'https://'), '{"verified":true}'
from regexp_split_to_table('1827=s:bestbetjax.com/ 1828=s:thelodgepokerclub.com/ 1830=s:texascardhouse.com/dallas/ 1833=w:parxcasino.com/bensalem/poker 1837=w:livech.com/maryland/casino-and-gaming/poker 1839=w:turningstone.com/gaming/poker-room 1840=w:choctawcasinos.com/durant/ 1844=w:caesars.com/horseshoe-hammond/casino/poker 1855=w:hon-dah.com/service-b 1863=http://www.chumashcasino.com/ 1879=s:casino.hardrock.com/cincinnati/casino/poker 1882=w:riverspirittulsa.com/casino/poker/ 1884=w:chinookwindscasino.com/wp-content/uploads/2026/08/Fall_Coast_Classic_Poker_Tournament_2026_Program_Packet.pdf 1887=w:livech.com/philadelphia/casino-and-gaming/poker 1889=w:riverscasino.com/pittsburgh/casino/poker-room 1903=s:bulletscardclub.com/ 1906=w:empirepokerclub.com/ 1909=w:kojackspokerclub.com/ 1917=s:shuffle512.com/ 1918=http://spadespokerhouse.com/ 1919=w:spadespokerhouse.com/contact-us-in-baytown 1921=s:texascardhouse.com/las-colinas/ 1923=s:texascardhouse.com/spring/ 1924=s:thebigblindsa.com/ 1926=http://www.bankerscasino.net/ 1927=http://www.oakscardclub.com/ 1928=w:stonesgamblinghall.com/ 1930=http://www.luckychances.com/ 1931=http://www.capitol-casino.com/ 1933=http://www.kingscardclub.com/ 1934=s:parkwestcasinocordova.com/casino/games/ 1936=http://www.casino99chico.com/home.html 1939=w:californiagrandcasino.com/poker/ 1940=s:livermore-gaming-hub.lovable.app/ 1941=http://seatopen.com/locations/cats-paw/ 1947=http://www.goebro.com/ 1952=s:bestbetjax.com/bestbet-st-augustine 1953=s:pbkennelclub.com/ 1954=http://www.creekentertainment.com/ 1955=w:pensacolagreyhoundtrack.com/poker-calendar-2 1957=w:medford.poker 1961=s:thegamepdx.wixsite.com/the-game-pdx 1962=s:highmountainpoker.com 1964=w:livefreeandplay.com/casino/table-games-poker 1983=http://www.canterburypark.com/ 1994=w:grandsierraresort.com/casino/casino-floor/poker 2017=w:sycuan.com/casino/san-diego-poker-room-at-sycuan-casino/ 2019=w:houseofkingscardclubep.com/ 2033=s:portlandmeadows.com/ 2038=w:caesars.com/caesars-virginia/casino/wsop-poker-room 2051=w:grandfallscasinoresort.com/casino-poker.html 2059=w:caesars.com/caesars-new-orleans/casino/poker 2186=w:thegardenscasino.com 2215=http://www.clubonecasino.com/ 2220=w:redhawkcasino.com/casino/gaming/poker/ 2235=http://www.magiccitycasino.com/casino/poker 2243=s:casino.hardrock.com/coconut-creek/casino/poker 2284=http://luckyeagletexas.com/ 2286=s:ace1socialclub.com/ 2433=s:thelodgepokerclub.com/san-antonio/ 2439=w:palacepoker.com/ 2440=w:oakcliffcardclub.com/ 2461=w:caesars.com/harrahs-cherokee-valley-river/casino/poker-room 2477=w:wheelingisland.com/casino/poker/ 2483=w:cadillacjacksgaming.com/casino/table-games/ 2490=s:4bearscasino.com/casino 2505=http://thebike.com/ 2804=s:rcgpoker.com 2806=s:sharktankpokerclub.com 2807=s:thereservepoker.com 2808=s:bigstackpokerclub.com 2815=s:popspoker.com/ 2816=s:rvacharitypoker.org/ 2817=s:acescharitypoker.org 2823=s:playpokerchicago.com 2826=s:lionspoker.org 2853=w:caesars.com/harrahs-laughlin/casino/poker 2860=http://www.19thholeantioch.com/ 2861=s:500clubcasino.com/games/ 2862=http://aceandvine.com/gaming 2864=s:bearrivercasino.com/poker/ 2867=http://reddingpoker.com/ 2868=s:casinomerced.com/ 2870=w:slo-poker.com/ 2872=w:edhcasino.com/ 2873=s:goldenwestcasino.com/ 2876=http://www.luckyladyla.com/ 2877=http://www.napavalleycasino.com/ 2878=http://www.oceans11.com/ 2879=s:ovcardroom.com/ 2880=w:outlawspoker.com/ 2882=s:parkwestcasinomanteca.com/texas-holdem/ 2883=s:petes881club.com/ 2884=w:pcventura.com/ 2887=http://towerscasino.com/ 2888=s:wanaaha.com/casino/ 2889=s:thebigeasycasino.com/ 2890=w:bonitapoker.com/ 2891=w:cardhousepsl.com/ 2892=w:playcasinomiami.com/poker/ 2893=w:club52poker.com/ 2896=w:ocalabets.com/ 2899=s:casinodaniabeach.com/poker-room 2905=s:amarillosocialclub.com/ 2907=s:bluefeltcardclub.com/ 2911=s:championsdallas.com/ 2929=w:riverratspokerclub.com/ 2930=s:rustlersclub.cardopz.com/ 2933=s:suncitycardclubs.com/ 2934=w:txdoubledeuce.com/ 2940=http://theriverleague.com/ 2943=s:theroyalcardclub.com/ 2948=http://www.thewhiterabbitsa.com/ 2965=w:baymillscasinos.com/gaming/table-games/ 2972=w:odawacasino.com/game-type/poker/ 2980=http://www.grantspasspokerroom.com/ 2982=w:legendspokerlounge.com/ 2988=w:threeriverscasino.com/poker 2995=http://blackpearlspokane.com/ 2997=s:buzzinnsteakhouse.com/east-wenatchee-buzz-inn-steakhouse-smokey-point-events-e-wenatchee-casino 3009=s:tricitiespoker.com/ 3011=http://www.fortunepokerroom.com/ 3013=http://atomicbowl.com/casino/ 3014=http://www.lancerlanesandcasino.com/ 3015=s:legendscasino.com/gaming/poker 3016=w:lilaclanes.net/casino-poker-room/casino 3022=http://roxburylanesbowl.com/ 3025=http://www.wildgoosecasino.com/ 3026=w:ddcaz.com/tucson/gaming/poker 3031=w:caesars.com/horseshoe-black-hawk/casino 3033=s:monarchblackhawk.com/ 3037=s:fortunebay.com/index.php/casino/tablegames 3038=s:northernlightscasino.com/gaming/ 3039=http://runaces.com/cards/poker/ 3040=w:sevenclanscasino.com/casino/warroad/games/ 3041=w:starcasino.com/mahnomen/casino/poker/ 3043=http://www.grandresortok.com/ 3045=w:riverwind.com/poker 3048=w:mardigrascasinowv.com/casino/poker/ 3053=w:caesars.com/caesars-southern-indiana/casino/poker 3055=w:caesars.com/horseshoe-indianapolis/casino/wsop-poker-room 3056=w:terrehautecasino.com/gaming/ 3061=http://www.magnoliabluffscasino.com 3063=s:casinos.ballys.com/shreveport/poker.htm 3070=s:paragoncasinoresort.com/visit 3072=w:isleta.com/casino/poker/ 3077=http://www.saloon10.com/ 3102=s:casinos.ballys.com/black-hawk/ 3119=s:tgtpoker.com 3479=w:chicagocharitablegames.com/ 3626=s:elitepokerlounge.com/ 3660=s:texascardhouse.com/rio-grande-valley/ 3695=w:elitepokerlounge.com/ 3718=w:georgetownpokerclub.com/ 3721=s:nccpoker.com/poker/ 3723=s:goldeneaglecasino.com/table-games/ 3730=w:northernwaterscasino.com/ 3734=s:rivercitiesroyale.com/ 3735=s:shipitpokerclub.com/ 3736=s:motorheadreds.com/', ' ') e join public.poker_venues v on v.id = split_part(e, '=', 1)::int;

with eligible as materialized (
  select v.id, to_jsonb(v) as before, r.source, r.facts from public.poker_venues v join pnm_read r on r.id = v.id and r.name = v.name
  where v.is_active and not v.is_suppressed and v.is_sandbox is not true and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set
    hours = coalesce(x.facts->>'hours', v.hours),
    hours_weekday = case when x.facts ? 'hours' then null else v.hours_weekday end,
    hours_weekend = case when x.facts ? 'hours' then null else v.hours_weekend end,
    phone = coalesce(x.facts->>'phone', v.phone),
    website = case when x.facts ? 'website' then nullif(x.facts->>'website', '') else v.website end,
    address = coalesce(x.facts->>'address', v.address),
    poker_tables = coalesce((x.facts->>'poker_tables')::int, v.poker_tables),
    last_verified_at = case when x.facts ? 'verified' then '2026-12-31 06:00:00+00'::timestamptz else v.last_verified_at end
  from eligible x where v.id = x.id returning v.id, x.before, x.source, to_jsonb(v) as after
)
insert into public.data_audit_log(table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE', 'b7d0c1de-5a44-4b0e-9a51-202612310900'::uuid, 'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k, before->k) from unnest(array['hours','hours_weekday','hours_weekend','phone','website','address','poker_tables','last_verified_at']) k),
  (select jsonb_object_agg(k, after->k) from unnest(array['hours','hours_weekday','hours_weekend','phone','website','address','poker_tables','last_verified_at']) k),
  jsonb_build_object('source', source) from changed;

with changed as (
  update public.poker_venues set is_active = false, is_suppressed = true, canonical_venue_id = 1920, retired_at = now(),
    retired_reason = 'Retired duplicate of 1920 TCH Social Austin: Texas Card House moved to 13530 US-183 Suite 100 and was renamed. Same address and phone. Verified 2026-12-31.'
  where id = 1829 and name = 'Texas Card House Austin' and phone = '(512) 428-6393' and is_active and not is_claimed returning id
)
insert into public.data_audit_log(table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE', 'b7d0c1de-5a44-4b0e-9a51-202612310900'::uuid, 'PNM DIRECTORY REVIEW',
  '{"is_active":true,"canonical_venue_id":null}'::jsonb, '{"is_active":false,"canonical_venue_id":1920}'::jsonb,
  '{"source":"https://communityimpact.com/cedar-park-far-northwest-austin/business/poker-club-texas-card-house-relocates-rebrands-as-tch-social-in-far-northwest-austin/"}'::jsonb from changed;

with changed as (
  update public.poker_venues v set has_tournaments = false
  where v.id in (1863, 2936, 3061, 3350) and v.has_tournaments and v.is_active
    and not exists (select from public.venue_daily_tournaments t where t.venue_id = v.id and t.is_active and t.event_date >= current_date)
  returning v.id, v.pokeratlas_slug
)
insert into public.data_audit_log(table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE', 'b7d0c1de-5a44-4b0e-9a51-202612310900'::uuid, 'PNM DIRECTORY REVIEW',
  '{"has_tournaments":true}'::jsonb, '{"has_tournaments":false}'::jsonb,
  jsonb_build_object('source', 'https://www.pokeratlas.com/poker-room/' || pokeratlas_slug || '/tournaments') from changed;

insert into public.venue_tournament_schedules(venue_id, name, days_of_week, start_time, total_buyin, is_recurring, source)
select venue_id, name, days, start_time, buyin, true, source from (values
  (1854,'Sunday Bounty NLH',array['Sunday'],'13:00'::time,60,'https://www.casinodelsol.com/casino-games/poker'),
  (1854,'Turbo NLH',array['Tuesday','Wednesday'],'13:00'::time,40,'https://www.casinodelsol.com/casino-games/poker'),
  (3721,'Tournament Series',array['Monday','Tuesday'],'18:30'::time,null,'https://nccpoker.com/poker/'),
  (2804,'$60 NLH',array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],'13:00'::time,60,'https://rcgpoker.com'),
  (2804,'$125 NLH',array['Monday','Wednesday','Saturday'],'17:00'::time,125,'https://rcgpoker.com'),
  (2804,'Player Rewards Tournament (Qualified Players)',array['Tuesday'],'18:00'::time,null,'https://rcgpoker.com'),
  (2804,'Late Bird NLH',array['Friday'],'20:00'::time,60,'https://rcgpoker.com'),
  (3479,'Early Bird',array['Thursday','Friday','Saturday','Sunday'],'14:00'::time,20,'https://www.chicagocharitablegames.com/'),
  (3479,'2nd Chance',array['Thursday','Friday'],'16:00'::time,40,'https://www.chicagocharitablegames.com/'),
  (3479,'Rotating Deepstack',array['Thursday'],'18:30'::time,null,'https://www.chicagocharitablegames.com/'),
  (3479,'Deepstack',array['Friday'],'18:30'::time,120,'https://www.chicagocharitablegames.com/'),
  (3479,'Night Owl',array['Thursday','Friday'],'20:30'::time,50,'https://www.chicagocharitablegames.com/'),
  (3479,'Deepstack',array['Saturday'],'16:00'::time,150,'https://www.chicagocharitablegames.com/'),
  (3479,'Saturday Special',array['Saturday'],'19:30'::time,80,'https://www.chicagocharitablegames.com/'),
  (3479,'Rotating Deepstack',array['Sunday'],'12:00'::time,null,'https://www.chicagocharitablegames.com/'),
  (3479,'Sunday Special',array['Sunday'],'16:00'::time,50,'https://www.chicagocharitablegames.com/'),
  (3479,'Mixed Game',array['Sunday'],'18:30'::time,60,'https://www.chicagocharitablegames.com/'),
  (2817,'NLH At SportsLine Bar & Grille, Lawrenceville',array['Monday'],'19:00'::time,null,'https://acescharitypoker.org'),
  (2817,'PLO At Del Rio Mexican Grill, Dacula',array['Tuesday'],'19:00'::time,null,'https://acescharitypoker.org'),
  (2817,'Tournament At Atmosphere Sports Bar, Loganville',array['Wednesday','Friday'],'20:00'::time,null,'https://acescharitypoker.org'),
  (2817,'Tournament At Del Rio Mexican Grill, Dacula',array['Thursday','Saturday'],'19:00'::time,null,'https://acescharitypoker.org'),
  (2817,'PLO At Del Rio Mexican Grill, Dacula',array['Saturday'],'13:00'::time,null,'https://acescharitypoker.org'),
  (2817,'NLH At Del Rio Mexican Grill, Dacula',array['Sunday'],'13:00'::time,null,'https://acescharitypoker.org'),
  (3723,'Saturday Poker Tournament',array['Saturday'],'15:00'::time,100,'https://goldeneaglecasino.com/table-games/'),
  (3064,'Thursday NLH',array['Thursday'],'19:00'::time,100,'http://www.boomtownneworleans.com/casino/poker'),
  (3736,'Freeze Out',array['Monday'],'18:00'::time,100,'https://motorheadreds.com/'),
  (3736,'Sit & Go Hold''em And Omaha',array['Wednesday'],'18:00'::time,20,'https://motorheadreds.com/'),
  (2933,'1K GTD Freeroll',array['Monday','Wednesday','Thursday'],'19:00'::time,0,'https://suncitycardclubs.com/'),
  (2933,'1K ROE Freeroll',array['Tuesday'],'19:00'::time,0,'https://suncitycardclubs.com/'),
  (2933,'Super Saturday 1K GTD Freeroll',array['Saturday'],'17:00'::time,0,'https://suncitycardclubs.com/'),
  (2933,'Gear Up Sundayz Freeroll',array['Sunday'],'17:00'::time,0,'https://suncitycardclubs.com/')
) as w(venue_id, name, days, start_time, buyin, source);

do $check$
begin
  if (select count(*) from public.data_audit_log where batch_id = 'b7d0c1de-5a44-4b0e-9a51-202612310900'::uuid) <> 239 + 
      (select count(*) from public.data_audit_log where batch_id = 'b7d0c1de-5a44-4b0e-9a51-202612310900'::uuid and old_data ? 'has_tournaments')
    or (select count(*) from public.poker_venues where last_verified_at = '2026-12-31 06:00:00+00') <> 237
    or (select count(*) from public.venue_tournament_schedules) <> 31
    or exists (select from public.poker_venues where website ~* 'oxfordlearnersdictionaries|iciba\.com|theroyalsocialclub\.com')
    or not exists (select from public.poker_venues where id = 1829 and canonical_venue_id = 1920 and not is_active)
  then raise exception 'PNM verified directory post-check failed'; end if;
end $check$;
commit;
