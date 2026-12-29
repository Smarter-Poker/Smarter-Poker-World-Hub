-- TIER: 1 (reviewed venue directory data)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore prior fields from this batch only if still unchanged.
-- Only unclaimed rooms and absent or known bulk defaults. Never advance a
-- schedule freshness clock from opening times or infer unspecified days.
with reviewed(id,name,city,state,address,site,source_url,local_hours,publisher) as (values
    (1830, 'Texas Card House Dallas', 'Dallas', 'TX', '11834 Harry Hines Blvd., #135', 'https://texascardhouse.com/dallas/', 'https://texascardhouse.com/dallas/', '24/7', 'operator'),
    (1855, 'Hon-Dah Casino', 'Pinetop', 'AZ', '777 Highway 260', 'https://www.hon-dah.com/service-b', 'https://pokerlog.app/poker-rooms/arizona/hon-dah-casino-poker-room', 'Listed opening 4pm (call for days and closing)', 'pokerlog'),
    (1865, 'Parkwest Casino Lodi', 'Lodi', 'CA', '1800 S. Cherokee Lane', null, 'https://pokerlog.app/poker-rooms/california/parkwest-casino-lodi-poker-room', 'Listed opening 9am (call for days and closing)', 'pokerlog'),
    (1957, 'Medford Social Club Poker Room', 'Medford', 'OR', '322 E Main St', 'https://www.medford.poker', 'https://www.medford.poker', 'Mon-Sat opens 5pm, Sun opens 11:30am (call for closing)', 'operator'),
    (1965, 'Burton Eagles Poker Room', 'Burton', 'MI', '3317 E Bristol Rd', 'https://www.facebook.com/BurtonEaglesPoker/', 'https://pokerlog.app/poker-rooms/michigan/burton-eagles-poker-room', 'Thu-Sat 4pm-2am', 'pokerlog'),
    (1994, 'Grand Sierra Resort', 'Reno', 'NV', '2500 E. Second Street', 'http://www.grandsierraresort.com/casino/casino-floor/poker', 'https://pokerlog.app/poker-rooms/nevada/grand-sierra-resort-poker-room', 'Listed opening 9am (call for days and closing)', 'pokerlog'),
    (2019, 'House of Kings Card Club', 'El Paso', 'TX', '10705 Gateway Blvd. West, Suite E', 'https://www.houseofkingscardclubep.com/', 'https://www.houseofkingscardclubep.com/', 'Daily 8am-4am', 'operator'),
    (2053, 'Riverside Casino', 'Riverside', 'IA', '3184 Highway 22', 'http://www.riversidecasinoandresort.com/casino/tournaments.html', 'https://pokerlog.app/poker-rooms/iowa/riverside-casino-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (2281, 'SA Poker Club', 'San Antonio', 'TX', '13400 San Pedro Avenue', null, 'https://pokerlog.app/poker-rooms/texas/sa-card-house-poker-room', '24/7', 'pokerlog'),
    (2307, 'Meadows Casino', 'Washington', 'PA', '210 Racetrack Rd', 'https://www.pennentertainment.com/hollywood-meadows/', 'https://pokerlog.app/poker-rooms/pennsylvania/hollywood-casino-at-the-meadows-poker-room', 'Listed 1pm-2am (confirm days)', 'pokerlog'),
    (2419, 'River Room Social Club', 'Houston', 'TX', '2730 Fondren Road', 'https://riverroomtexas.com', 'https://riverroomtexas.com', '24/7', 'operator'),
    (2439, 'Palace Poker Grand Prairie', 'Grand Prairie', 'TX', '401 E Palace Pkwy', 'https://www.palacepoker.com/', 'https://www.palacepoker.com/', '24/7', 'operator'),
    (2440, 'Oak Cliff Card Club', 'Dallas', 'TX', '4121 Jefferson Blvd, Cockrell Hill', 'https://www.oakcliffcardclub.com/', 'https://www.oakcliffcardclub.com/', 'Mon-Fri opens 6pm, Sat-Sun opens noon (call for closing)', 'operator'),
    (2806, 'Shark Tank Poker Club', 'Columbus', 'OH', '1510 Bethel Road', 'https://sharktankpokerclub.com', 'https://sharktankpokerclub.com', 'Daily 12pm-2am', 'operator'),
    (2814, 'Gate City Casino', 'Nashua', 'NH', '55 Northeastern Boulevard', 'https://thegatecitycasino.com', 'https://pokerlog.app/poker-rooms/new-hampshire/gate-city-casino-poker-room', 'Listed 9am-1am (confirm days)', 'pokerlog'),
    (2859, 'Wendover Nugget Casino', 'West Wendover', 'NV', '101 Wendover Blvd.', 'https://www.maverickgaming.com/wendover-nugget/play-aces-poker/', 'https://pokerlog.app/poker-rooms/nevada/wendover-nugget-poker-room', '24/7', 'pokerlog'),
    (2860, '19th Hole Casino', 'Antioch', 'CA', '2746 West Tregallas Rd.', 'http://www.19thholeantioch.com/', 'https://pokerlog.app/poker-rooms/california/19th-hole-casino-poker-room', 'Listed opening 5:30pm (call for days and closing)', 'pokerlog'),
    (2861, '500 Club Casino', 'Clovis', 'CA', '771 W Shaw Avenue', 'https://500clubcasino.com/games/', 'https://pokerlog.app/poker-rooms/california/500-club-casino-poker-room', '24/7', 'pokerlog'),
    (2880, 'Outlaws Card Parlour', 'Atascadero', 'CA', '9850 East Front Road', 'https://www.outlawspoker.com/', 'https://www.outlawspoker.com/', 'Daily 2pm-4am', 'operator'),
    (2888, 'Wanaaha Casino', 'Bishop', 'CA', '2742 North Sierra Highway', 'https://wanaaha.com/casino/', 'https://pokerlog.app/poker-rooms/california/wanaaha-casino-poker-room', 'Fri-Sat opens 6pm, Sun opens 3pm, Mon-Thu closed (call for closing)', 'pokerlog'),
    (2896, 'OcalaBetS', 'Ocala', 'FL', '1781 SW 60th Ave', 'https://www.ocalabets.com/', 'https://www.ocalabets.com/', 'Sun-Thu 9am-2am, Fri-Sat 9am-4am', 'operator'),
    (2900, '52 Pick Up Social', 'Caddo Mills', 'TX', '3277 County Road 2500, Building 4', 'https://www.52pickupsocial.com/', 'https://pokerlog.app/poker-rooms/texas/52-pick-up-social-poker-room', 'Listed opening 2pm (call for days and closing)', 'pokerlog'),
    (2901, '9 Dragons Social Club', 'Houston', 'TX', '6821 S Gessner Road', null, 'https://pokerlog.app/poker-rooms/texas/9-dragons-social-club-poker-room', 'Listed opening 2pm (call for days and closing)', 'pokerlog'),
    (2904, 'Alpha Social Card Club', 'Wichita Falls', 'TX', '105 E Scott Ave.', 'https://www.facebook.com/alphacardclub', 'https://pokerlog.app/poker-rooms/texas/alpha-social-card-club-poker-room', 'Listed opening 6pm (call for days and closing)', 'pokerlog'),
    (2908, 'Broadway Social Club', 'Richmond', 'TX', '640 Crabb River Road', null, 'https://pokerlog.app/poker-rooms/texas/broadway-social-club-poker-room', 'Listed opening 6:30pm (call for days and closing)', 'pokerlog'),
    (2910, 'Celebrity Card Club Odessa', 'Odessa', 'TX', '4803 Plaza Blvd., Suite 202', 'https://www.pokerodessa.com/', 'https://www.pokerodessa.com/', 'Sun-Fri opens 4pm (call for closing)', 'operator'),
    (2913, 'Comal Card Haus', 'New Braunfels', 'TX', '2124 Gabriels Place', null, 'https://pokerlog.app/poker-rooms/texas/comal-card-house-poker-room', 'Listed opening 12pm (call for days and closing)', 'pokerlog'),
    (2914, 'Crossroads Card House', 'Victoria', 'TX', '3706 North Navarro Street, Suite 400', null, 'https://pokerlog.app/poker-rooms/texas/crossroads-card-house-poker-room', 'Listed opening 1:30pm (call for days and closing)', 'pokerlog'),
    (2919, 'Johny''s Social Card Club', 'Wichita Falls', 'TX', '2444 Sierra Dr., Suite 300', 'https://www.facebook.com/p/Johnys-Social-Card-Club-61562468185032/', 'https://pokerlog.app/poker-rooms/texas/johny-s-social-card-club-poker-room', 'Listed opening 3pm (call for days and closing)', 'pokerlog'),
    (2927, 'Poker 1', 'Odessa', 'TX', '2113 Kermit Highway', 'https://www.facebook.com/poker1.odessatx/', 'https://pokerlog.app/poker-rooms/texas/poker-1-odessa-poker-room', 'Listed opening 6pm (call for days and closing)', 'pokerlog'),
    (2935, 'Texline Card House', 'Texarkana', 'TX', '4218 Gibson Lane', null, 'https://pokerlog.app/poker-rooms/texas/texline-card-house-poker-room', 'Listed opening 4pm (call for days and closing)', 'pokerlog'),
    (2941, 'The River Poker Club', 'Spring', 'TX', '19770 I-45', 'https://theriverpoker.com/home/', 'https://pokerlog.app/poker-rooms/texas/the-river-poker-club-poker-room', 'Listed opening 3pm (call for days and closing)', 'pokerlog'),
    (2948, 'The White Rabbit', 'San Antonio', 'TX', '20626 Stone Oak Pkwy', 'http://www.thewhiterabbitsa.com', 'https://pokerlog.app/poker-rooms/texas/the-white-rabbit-poker-room', 'Listed 9am-2am (confirm days)', 'pokerlog'),
    (2949, 'VIP Social Club', 'Amarillo', 'TX', '2300 Bell Street, Suite 21', null, 'https://pokerlog.app/poker-rooms/texas/vip-social-club-poker-room', 'Listed opening 11:30am (call for days and closing)', 'pokerlog'),
    (2978, 'Action''s Card House', 'Ontario', 'OR', '490 East Lane, Suite 9', 'https://www.actionscardhouse.com/', 'https://pokerlog.app/poker-rooms/oregon/action-s-card-house-poker-room', 'Listed 5pm-2am (confirm days)', 'pokerlog'),
    (2980, 'Grants Pass Poker Room', 'Grants Pass', 'OR', '120 SW J Street', 'http://www.grantspasspokerroom.com/', 'https://pokerlog.app/poker-rooms/oregon/grants-pass-poker-room', 'Listed opening 4pm (call for days and closing)', 'pokerlog'),
    (2982, 'Legends Poker Lounge & Social Club', 'Medford', 'OR', '980 Biddle Rd.', 'https://www.legendspokerlounge.com/', 'https://pokerlog.app/poker-rooms/oregon/legends-poker-lounge-and-social-club-poker-room', 'Listed opening 12pm (call for days and closing)', 'pokerlog'),
    (2995, 'Black Pearl Casino', 'Spokane', 'WA', '2104 N Pines', 'http://blackpearlspokane.com/', 'https://pokerlog.app/poker-rooms/washington/black-pearl-casino-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3016, 'Lilac Lanes & Casino', 'Spokane', 'WA', '1112 East Magnesium Road', 'https://www.lilaclanes.net/casino-poker-room/casino', 'https://pokerlog.app/poker-rooms/washington/lilac-lanes-and-casino-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3017, 'Little Creek Casino', 'Shelton', 'WA', '91 West State Route 108', 'https://littlecreek.com/', 'https://pokerlog.app/poker-rooms/washington/little-creek-casino-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3018, 'Mac''s Bar & Cardroom', 'Aberdeen', 'WA', '210 East Heron Street', null, 'https://pokerlog.app/poker-rooms/washington/mac-s-bar-and-cardroom-poker-room', 'Daily 9am-2am', 'pokerlog'),
    (3019, 'Oak Harbor Card Room', 'Oak Harbor', 'WA', '531 SE Midway Blvd. ', 'http://oakbowl.com/', 'https://pokerlog.app/poker-rooms/washington/oak-harbor-card-room-poker-room', 'Listed opening 7pm (call for days and closing)', 'pokerlog'),
    (3025, 'Wild Goose Casino', 'Ellensburg', 'WA', '1600 Currier Street', 'http://www.wildgoosecasino.com/', 'https://pokerlog.app/poker-rooms/washington/wild-goose-casino-poker-room', 'Wed-Sun opens 3pm, Mon-Tue closed (call for closing)', 'pokerlog'),
    (3031, 'Horseshoe Black Hawk', 'Black Hawk', 'CO', '401 Main St.', 'https://www.caesars.com/horseshoe-black-hawk/casino', 'https://pokerlog.app/poker-rooms/colorado/horseshoe-black-hawk-poker-room', 'Thu-Sun opens 9am until last game, Mon-Wed closed', 'pokerlog'),
    (3037, 'Fortune Bay Casino', 'Tower', 'MN', '1430 Bois Forte Road', 'https://fortunebay.com/index.php/casino/tablegames', 'https://fortunebay.com/index.php/casino/tablegames', 'Fri opens 4pm, Sat opens 2pm (call for closing)', 'operator'),
    (3040, 'Seven Clans Casino', 'Warroad', 'MN', '1012 Lake Street NE', 'https://www.sevenclanscasino.com/casino/warroad/games/', 'https://www.sevenclanscasino.com/casino/warroad/games/', 'Thu-Sat opens 6pm, Sun opens 5pm (call for closing)', 'operator'),
    (3042, 'Choctaw Casino Pocola', 'Pocola', 'OK', '3400 Choctaw Road', 'http://www.choctawcasinos.com/', 'https://pokerlog.app/poker-rooms/oklahoma/choctaw-casino-pocola-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3054, 'Four Winds South Bend', 'South Bend', 'IN', '3000 Prairie Ave', null, 'https://pokerlog.app/poker-rooms/indiana/four-winds-south-bend-poker-room', 'Listed 10am-6am (confirm days)', 'pokerlog'),
    (3055, 'Horseshoe Indianapolis', 'Shelbyville', 'IN', '4300 N. Michigan Road', 'https://www.caesars.com/indiana-grand', 'https://pokerlog.app/poker-rooms/indiana/horseshoe-indianapolis-poker-room', '24/7', 'pokerlog'),
    (3061, 'Magnolia Bluffs Casino', 'Natchez', 'MS', '7 Roth Hill Rd', 'http://www.magnoliabluffscasino.com', 'https://pokerlog.app/poker-rooms/mississippi/magnolia-bluffs-casino-poker-room', 'Thu-Sat opens 5:30pm until last hand, Sun-Wed closed', 'pokerlog'),
    (3102, 'Bally''s Black Hawk Casino', 'Black Hawk', 'CO', '300 Main Street', 'https://casinos.ballys.com/black-hawk/', 'https://pokerlog.app/poker-rooms/colorado/bally-s-black-hawk-casino-poker-room', 'Listed 9am-2am (confirm days)', 'pokerlog'),
    (3109, 'Grand Victoria Casino', 'Elgin', 'IL', '250 South Grove Avenue', null, 'https://pokerlog.app/poker-rooms/illinois/grand-victoria-casino-poker-room', 'Listed 10am-4am (confirm days)', 'pokerlog'),
    (3123, 'Horseshoe Las Vegas', 'Las Vegas', 'NV', '3645 Las Vegas Blvd South', 'https://www.caesars.com/horseshoe-las-vegas', 'https://pokerlog.app/poker-rooms/nevada/horseshoe-las-vegas-poker-room', '24/7', 'pokerlog'),
    (3349, 'Commerce Casino', 'Commerce', 'CA', '6131 East Telegraph Rd.', null, 'https://pokerlog.app/poker-rooms/california/commerce-casino-poker-room', '24/7', 'pokerlog'),
    (3352, 'Jamul Casino', 'Jamul', 'CA', '14145 Campo Road', 'https://www.jamulcasino.com/casino/poker-room/', 'https://pokerlog.app/poker-rooms/california/jamul-casino-poker-room', '24/7', 'pokerlog'),
    (3359, 'Downstream Casino', 'Quapaw', 'OK', '69300 East Nee Road', 'http://www.downstreamcasino.com/', 'https://pokerlog.app/poker-rooms/oklahoma/downstream-casino-poker-room', 'Listed 10am-4am (confirm days)', 'pokerlog'),
    (3367, 'Bay 101', 'San Jose', 'CA', '1788 North First Street', 'https://bay101.com/', 'https://bay101.com/', '24/7', 'operator'),
    (3372, 'Wind Creek Bethlehem', 'Bethlehem', 'PA', '77 Wind Creek Blvd.', 'https://windcreek.com/bethlehem', 'https://pokerlog.app/poker-rooms/pennsylvania/wind-creek-bethlehem-poker-room', '24/7', 'pokerlog'),
    (3386, 'Red Rock', 'Las Vegas', 'NV', '11011 W. Charleston Blvd.', 'http://www.stationcasinospoker.com/casinos/red-rock.php', 'https://pokerlog.app/poker-rooms/nevada/red-rock-poker-room', '24/7', 'pokerlog'),
    (3455, 'Harrah''s Atlantic City', 'Atlantic City', 'NJ', '777 Harrah''s Boulevard', null, 'https://pokerlog.app/poker-rooms/new-jersey/harrah-s-atlantic-city-poker-room', 'Listed 11am-6am (confirm days)', 'pokerlog'),
    (3457, 'Hollywood Casino Perryville', 'Perryville', 'MD', '1201 Chesapeake Overlook Pkwy', 'https://www.pennentertainment.com/hollywood-perryville/casino/poker-room', 'https://pokerlog.app/poker-rooms/maryland/hollywood-casino-perryville-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3462, 'Revo Casino Lebanon', 'Lebanon', 'NH', '369 Miracle Mile', 'https://revocasino.com/poker/', 'https://pokerlog.app/poker-rooms/new-hampshire/revo-casino-and-social-house-lebanon-poker-room', 'Listed 8am-1am (confirm days)', 'pokerlog'),
    (3465, 'Ocean Gaming at Hampton Beach', 'Hampton', 'NH', '81 Ocean Blvd, 2nd Floor', 'https://www.facebook.com/oceancasino/', 'https://pokerlog.app/poker-rooms/new-hampshire/ocean-gaming-at-hampton-beach-poker-room', 'Listed 12pm-1am (confirm days)', 'pokerlog'),
    (3471, 'Harrington Raceway & Casino', 'Harrington', 'DE', '15 West Rider Road', 'http://www.harringtonraceway.com/', 'https://pokerlog.app/poker-rooms/delaware/harrington-raceway-and-casino-poker-room', '24/7', 'pokerlog'),
    (3481, 'Potawatomi Hotel & Casino', 'Milwaukee', 'WI', '1721 West Canal Street', 'https://www.potawatomi.com/', 'https://pokerlog.app/poker-rooms/wisconsin/potawatomi-hotel-and-casino-poker-room', 'Listed 8am-4am (confirm days)', 'pokerlog'),
    (3619, 'Casino Chico', 'Chico', 'CA', '325 Broadway St.', 'http://casinochico.com/', 'https://pokerlog.app/poker-rooms/california/casino-chico-poker-room', 'Listed opening 1pm (call for days and closing)', 'pokerlog'),
    (3621, 'Casino Monterey - The Marina Club', 'Marina', 'CA', '204 Carmel Ave.', 'http://www.casinomonterey.com/', 'https://pokerlog.app/poker-rooms/california/casino-monterey-the-marina-club-poker-room', 'Listed opening 10am (call for days and closing)', 'pokerlog'),
    (3635, 'Hollywood Casino Gulf Coast', 'Bay St. Louis', 'MS', '711 Hollywood Blvd.', 'http://www.hollywoodgulfcoast.com/', 'https://pokerlog.app/poker-rooms/mississippi/hollywood-casino-gulf-coast-poker-room', 'Tue-Sat opens 9:30am until last hand, Sun-Mon closed', 'pokerlog'),
    (3643, 'Moneymaker Social Club', 'Louisville', 'KY', '6510 Signature Dr', null, 'https://pokerlog.app/poker-rooms/kentucky/moneymaker-social-club-poker-room', 'Listed opening 5pm (call for days and closing)', 'pokerlog'),
    (3663, 'The Royal Social Club', 'London', 'KY', '124 Black Road', 'https://theroyalsocialclub.com/', 'https://pokerlog.app/poker-rooms/kentucky/the-royal-social-club-poker-room', 'Listed opening 5pm (call for days and closing)', 'pokerlog'),
    (3665, 'Tri-State Social', 'Henderson', 'KY', '1900 Highway 41N', null, 'https://pokerlog.app/poker-rooms/kentucky/tri-state-social-poker-room', 'Listed opening 1pm (call for days and closing)', 'pokerlog'),
    (3666, 'Tropicana Casino', 'Atlantic City', 'NJ', '2831 Boardwalk', 'https://www.caesars.com/tropicana-ac/casino', 'https://pokerlog.app/poker-rooms/new-jersey/tropicana-atlantic-city-poker-room', 'Listed 11am-5am (confirm days)', 'pokerlog'),
    (3669, 'Westgate Las Vegas Resort & Casino', 'Las Vegas', 'NV', '3000 Paradise Road', 'https://www.westgatedestinations.com/nevada/las-vegas/westgate-las-vegas-hotel-casino/casino/poker', 'https://www.westgatedestinations.com/nevada/las-vegas/westgate-las-vegas-hotel-casino/casino/poker', 'Mon-Fri noon, Sat-Sun 10am until last game', 'operator'),
    (3701, 'Seat Open 49er Diner', 'Livingston', 'MT', '404 E. Park St.', 'https://www.seatopen.com/locations/49er/', 'https://www.seatopen.com/locations/49er/', 'Sun/Thu/Fri 6pm game start (call for closing)', 'operator')
), eligible as materialized (
  select v.id, v.hours_weekday, v.hours_weekend, s.local_hours, s.source_url, s.publisher
    from public.poker_venues v join reviewed s on s.id=v.id and s.name=v.name
     and s.city=v.city and s.state=v.state and s.address=v.address
     and s.site is not distinct from v.website
   where v.is_active and v.is_suppressed is false and v.is_sandbox is false
     and v.retired_at is null and v.canonical_venue_id is null
     and v.is_claimed is false and v.commander_enabled is false and v.country='US'
     and v.hours is null and (
       (v.hours_weekday is null and v.hours_weekend is null) or
       (v.hours_weekday='24/7' and v.hours_weekend is null) or
       (v.hours_weekday='10:00am - 2:00am' and v.hours_weekend='10:00am - 4:00am'))
   for update of v
), changed as (
  update public.poker_venues v
     set hours=e.local_hours, hours_weekday=null, hours_weekend=null
    from eligible e where v.id=e.id
  returning v.id,v.hours,e.hours_weekday,e.hours_weekend,e.source_url,e.publisher
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE',
       'cb30a410-f83b-41b6-a010-202612291300'::uuid, 'PNM ROOM DIRECTORY REVIEW',
       jsonb_build_object('hours',null,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend),
       jsonb_build_object('hours',hours,'hours_weekday',null,'hours_weekend',null),
       jsonb_build_object('source_url',source_url,'reviewed_on_utc','2026-12-29',
                          'basis','venue_local','source',publisher)
  from changed;

-- Sanders County Chamber member listing, reviewed against Rimrock Lodge's
-- own address and phone. Provenance and reviewed image in venue-logo-sources.
update public.poker_venues
   set logo_url='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3651-c596b5b5.png'
 where id=3651 and name='Rimrock Lodge Poker Room' and state='MT' and country='US'
   and address='6 Rimrock Lane' and city='Thompson Falls' and phone='(406) 481-5365'
   and pokeratlas_slug='rimrock-lodge-poker-room-thompson-falls'
   and website='https://www.rimrocklodgemontana.com/poker' and logo_url is null
   and is_active and not is_suppressed and not is_sandbox and not is_claimed
   and not commander_enabled and canonical_venue_id is null and retired_at is null;
