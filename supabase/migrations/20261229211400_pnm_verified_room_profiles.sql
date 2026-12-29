-- TIER: 1 (public room facts only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore audited prior fields only while the reviewed values still match.
-- A verified profile confirms the listing identity/contact, never a game or pin.
-- Keep partial schedules literal. No schedule scrape or event time is inferred.
with reviewed(id,room,region,town,street,telephone,site,prior_hours,wd,we,listing,checked,proof) as (values
  (1934, 'Parkwest Casino Cordova', 'CA', 'Rancho Cordova', '2801 Prospect Park Dr.', '(888) 693-9808', null, null, '10:00am - 2:00am', '10:00am - 4:00am', '1/3 NLH Fri after 6pm (call to confirm)', false, 'https://www.pokeratlas.com/poker-cash-game/cordova-casino-rancho-cordova-no-limit-holdem-1-3'),
  (1980, 'Legends Poker Place of Metamora', 'MI', 'Metamora', '3546 S Lapeer Rd', '(810) 678-3801', 'https://www.facebook.com/LegendsPoker/', null, '24/7', null, 'Wed-Sat 6pm-2am, Sun-Tue Closed', false, 'https://www.pokeratlas.com/poker-room/legends-poker-place-metamora'),
  (2262, 'Prime Social', 'TX', 'Houston', '7801 Westheimer Road', '(832) 377-7770', 'https://primesocialtx.com', null, '24/7', null, 'Mon-Sat 12pm-4am', false, 'https://www.pokeratlas.com/poker-room/prime-social-houston/tournaments'),
  (2491, 'Spirit Lake Casino', 'ND', 'St Michael', '7889 Highway 57 South', '(701) 766-4747 ext. 279', 'http://www.spiritlakecasino.com/', null, '24/7', null, 'Fri-Sat 6pm-12am', false, 'https://spiritlakecasino.com/casino/table-games/'),
  (2803, 'Windy City Poker Championship', 'IL', 'Country Club Hills', '4201 W. 167th Street', '(708) 506-2677', 'https://windycity.poker', null, null, null, '1/2 cash noon-2am on event days (verify host)', false, 'https://pokeratlas.com/poker-cash-game/windy-city-oak-forest-no-limit-holdem-1-2'),
  (2805, 'Central Illinois Charitable Games', 'IL', 'Bloomington', '614 IAA Drive ', '(630) 901-9797', 'http://www.cicgpoker.com/', null, null, null, 'Sat events 2pm-midnight (confirm host and date)', false, 'https://www.pokeratlas.com/poker-room/c-ill-charitable-bloomington'),
  (2808, 'Big Stack Poker Club', 'OH', 'Wickliffe', null, null, 'https://bigstackpokerclub.com', null, '5pm daily', null, '5pm-4am', true, 'https://bigstackpokerclub.com/contact-us'),
  (2811, 'Queens Club Inc.', 'NC', 'Raleigh', '1205 Inlet Place', null, 'https://queensclubinc.org', null, null, null, null, true, 'https://www.queensclubinc.org/'),
  (2812, 'Kontenders Poker League', 'NC', 'Multiple Locations', null, null, 'https://kontenderspoker.com', null, null, null, null, true, 'https://kontenderspoker.com/location/break-time-billiards-cary-nc/'),
  (2815, 'Pop''s Poker', 'VA', 'Richmond', '210 Giant Dr', null, 'https://popspoker.com', null, null, null, 'Thu-Mon 2pm-2am, Tue-Wed Closed', false, 'https://www.pokeratlas.com/poker-room/pops-poker-richmond'),
  (2823, 'Play Poker Chicago', 'IL', 'Joliet', '1416 West Jefferson Street', '(630) 452-3416', 'https://playpokerchicago.com', null, null, null, 'Most events 1pm-2am (confirm location and date)', false, 'https://www.playpokerchicago.com/faq'),
  (2825, 'High Stax Poker', 'NC', 'Jacksonville', null, null, 'https://highstaxpoker.net', null, null, null, 'Jacksonville games Mon-Sat 7pm (confirm host and date)', true, 'https://www.highstaxpoker.net/venues/nc'),
  (2851, 'Fallon Nugget', 'NV', 'Fallon', '70 S. Maine St.', '(775) 423-3111', null, null, '10:00am - 2:00am', '10:00am - 4:00am', 'Thu/Fri from 5:30pm (confirm closing time)', false, 'https://www.pokeratlas.com/poker-room/fallon-nugget/tournaments'),
  (2906, 'Monte Carlo Poker Social Club', 'TX', 'Austin', '9600 N Interstate Hwy 35, Ste A', '(512) 795-7777', 'https://www.atxmontecarlopokersocialclub.com/', null, '10:00am - 2:00am', '10:00am - 4:00am', 'Mon-Wed Closed, Thu/Fri 4pm-2am, Sat/Sun 2pm-2am', false, 'https://www.pokeratlas.com/poker-room/monte-carlo-poker-social-club-austin/tournaments'),
  (2908, 'Broadway Social Club', 'TX', 'Richmond', '640 Crabb River Road', '(832) 746-9698', null, 'Listed opening 6:30pm (call for days and closing)', null, null, null, true, 'https://www.pokeratlas.com/poker-room/broadway-social-club-richmond'),
  (2928, 'PrymeTyme Poker House', 'TX', 'Canton', '17445 FM 17', '(848) 203-1370', null, 'Mon-Thu Closed, Fri-Sat 5pm-1am, Sun 2pm-1am', null, null, null, true, 'https://pokerlog.app/poker-rooms/texas/prymetyme-poker-house-poker-room'),
  (2930, 'Rustlers Poker Club', 'TX', 'San Antonio', '6436 NW Loop 410', '(210) 957-1550', 'https://rustlersclub.cardopz.com/', 'Sun-Mon Closed, Tue-Sat 12pm-2am', null, null, null, true, 'https://rustlersclub.cardopz.com/'),
  (2932, 'Sportsbook Bishop Arts', 'TX', 'Dallas', '233 W 7th St #100', '(214) 831-6110', 'https://www.sportsbookba.com/', 'Venue hours Mon-Thu 3pm-2am, Fri-Sun 11am-2am', null, null, null, true, 'https://www.sportsbookba.com/contact'),
  (2934, 'Texas Double Deuce Social Club', 'TX', 'Burleson', '309 W Hidden Creek Pkwy', '(817) 717-2222', 'https://www.txdoubledeuce.com/', null, null, null, null, true, 'https://www.txdoubledeuce.com/'),
  (2939, 'The Office Card House', 'TX', 'San Antonio', '23535 W I-10, Suite 3002', '(210) 481-4266', 'https://pokerattheoffice.com/', 'Daily 10am-4am', null, null, null, true, 'https://www.casinocity.com/texas/san-antonio/the-office-card-house/'),
  (2945, 'The Speakeasy Card Room', 'TX', 'Gordon', '76500 I-20', '(940) 329-3282', 'https://thespeakeasycardroom.com/', 'Mon-Wed Closed, Thu-Sun 3pm until last card', null, null, null, true, 'https://thespeakeasycardroom.com/'),
  (2948, 'The White Rabbit', 'TX', 'San Antonio', '20626 Stone Oak Pkwy', '(210) 257-9929', 'http://www.thewhiterabbitsa.com', 'Listed 9am-2am (confirm days)', null, null, null, true, 'https://thewhiterabbitsa.com/'),
  (2973, 'Owosso Poker', 'MI', 'Owosso', '201 E. Mason St.', '(989) 277-6702', null, null, '10:00am - 2:00am', '10:00am - 4:00am', 'Wed-Fri 2pm-2am, Sat-Tue Closed', false, 'https://www.pokeratlas.com/poker-room/owosso-poker-poker-room-at-american-legion-57'),
  (2986, 'The Club House', 'OR', 'Roseburg', '1244 Walnut St.', '(541) 784-5354', null, null, '10:00am - 2:00am', '10:00am - 4:00am', 'Sun 3pm-12am, Mon/Wed/Thu 5pm-2am, Tue Closed, Fri 6:30pm-5am, Sat 4:30pm-2am', false, 'https://www.pokeratlas.com/poker-room/the-club-house-roseburg/tournaments'),
  (2996, 'Broadway Grill & Pizzeria', 'WA', 'Everett', '3121 Broadway', '(425) 595-4144', 'https://www.facebook.com/profile.php?id=61570888414421', null, '10:00am - 2:00am', '10:00am - 4:00am', 'Sat/Sun poker starts 11am (confirm closing time)', false, 'https://www.pokeratlas.com/poker-room/broadway-grill-pizzeria-everett/tournaments'),
  (3003, 'Buzz Inn Steakhouse Smokey Point', 'WA', 'Arlington', '5200 172nd St NE', '(360) 658-1529', 'https://buzzinnsteakhouse.com/', null, '10:00am - 2:00am', '10:00am - 4:00am', 'Thu/Fri tournaments 7pm (confirm dates)', false, 'https://dirtystackpoker.com/rooms/buzz-inn-smokey-point'),
  (3070, 'Paragon Casino', 'LA', 'Marksville', '711 Paragon Place', '(800) 946-1946', 'http://www.paragoncasinoresort.com/', null, '24/7', null, 'Wed/Thu from 5pm, Fri-Sun from 4pm, Mon/Tue closed (confirm closing time)', false, 'https://www.pokeratlas.com/poker-room/paragon-casino-marksville'),
  (3085, 'Nickels Gaming Parlour', 'MT', 'Helena', '2100 North Last Chance Gulch', '(406) 449-7013', 'http://nickelsgaming.com', null, '10:00am - 2:00am', '10:00am - 4:00am', 'Operator lists poker nightly from 6pm (call to confirm)', false, 'https://nickelsgaming.com/poker-gaming'),
  (3096, 'Wind Creek Chicago Southland', 'IL', 'East Hazel Crest', '17300 S. Halsted St.', '(866) 946-3361', 'https://windcreek.com/chicagosouthland/casino/poker', null, '24/7', null, '24/7', false, 'https://www.worldcasinodirectory.com/poker-room/wind-creek-chicago-southland-poker-room'),
  (3415, 'Crystal Park Casino', 'CA', 'Compton', '123 E Artesia Blvd, Compton, CA 90220', null, 'https://www.thecrystalcasino.com/', null, null, null, '24/7', false, 'https://crystalcasino.cardopz.com/'),
  (3475, 'PokerHub', 'OH', 'Riverside', ' 5520 Burkhardt Road', null, 'https://www.facebook.com/profile.php?id=100089373606837', null, null, null, 'Tournament starts Mon-Thu 6pm, Fri 7pm, Sat/Sun 5pm (confirm dates)', false, 'https://www.pokeratlas.com/poker-room/pokerhub-riverside'),
  (3479, 'CCG Poker', 'IL', 'Willowbrook', '7800 Kingery Hwy', '(630) 901-9797', 'https://www.chicagocharitablegames.com/', null, null, null, 'First tournaments Fri/Sat 2pm, Sun noon (confirm host and date)', false, 'https://www.chicagocharitablegames.com/mtt/'),
  (3644, 'Northern Winz Hotel & Casino', 'MT', 'Box Elder', '11275 US-87', '(406) 395-5420', 'http://www.northernwinzhotelcasino.com', null, null, null, 'Thu-Sat cash games from 6pm (call to confirm)', false, 'https://www.worldcasinodirectory.com/casino/northern-winz-hotel-casino'),
  (3655, 'Seat Open at the Korner Klub', 'MT', 'Bozeman', '8191 Huffine Lane', '(406) 577-2104', 'http://seatopen.com/locations/korner-klub/', null, null, null, 'Wed/Fri 6pm-2am', false, 'https://www.pokeratlas.com/poker-room/seat-open-at-the-korner-klub-bozeman/tournaments'),
  (3670, 'Westside Lanes & Fun Center', 'MT', 'Missoula', '1615 Wyoming St', '(406) 721-5263', 'http://missoulabowling.com', null, null, null, 'Thu spread-limit Hold’em starts 9pm (call to confirm)', false, 'https://www.pokeratlas.com/poker-cash-game/westside-lanes-mt-missoula-spread-limit-holdem-2-10'),
  (3690, 'Alamo Casino', 'NV', 'Sparks', '1950 E Greg Street', '(775) 355-8888', 'http://www.thealamo.com/alamo-casino-sparks-petro/casino/', null, null, null, 'Daily from 3:30pm (confirm closing time)', false, 'https://www.pokeratlas.com/poker-room/alamo-casino-sparks'),
  (3697, 'Garth''s Place', 'WY', 'Casper', '1650 English Ave.', '(307) 267-3583', null, null, null, null, 'Mon-Wed 7pm-11:30pm, Fri/Sat 7pm-11:30pm, Sun 2pm-8pm', false, 'https://dirtystackpoker.com/rooms/garths-place'),
  (3704, 'Sky Dancer Casino', 'ND', 'Belcourt', '3965 North Dakota 5', '(701) 244-2400', 'http://www.skydancercasino.com/', null, null, null, 'Mon/Wed/Fri from 4pm, Sat/Sun from noon, Tue/Thu closed', false, 'https://www.pokeratlas.com/poker-room/sky-dancer-casino-belcourt/tournaments')
), eligible as materialized (
  select v.id,s.listing,s.checked,s.proof,
    jsonb_build_object('hours',v.hours,'hours_weekday',v.hours_weekday,
      'hours_weekend',v.hours_weekend,'last_verified_at',v.last_verified_at) prior
  from reviewed s join public.poker_venues v on v.id=s.id and v.name=s.room
    and v.city=s.town and v.state=s.region and v.country='US'
    and v.address is not distinct from s.street and v.website is not distinct from s.site
    and v.phone is not distinct from s.telephone
    and v.hours is not distinct from s.prior_hours
    and v.hours_weekday is not distinct from s.wd
    and v.hours_weekend is not distinct from s.we
  where v.is_active and not v.is_suppressed and not v.is_sandbox
    and not v.is_claimed and not v.commander_enabled
    and v.retired_at is null and v.canonical_venue_id is null
    and (not s.checked or v.last_verified_at is null)
    and (s.checked or s.listing is not null)
    and (s.listing is null or length(s.listing) between 1 and 80)
    and not exists (select 1 from public.data_audit_log a
      where a.batch_id='cb30a410-f83b-41b6-a010-202612292114'::uuid
        and a.record_id='poker_venues:'||v.id)
  for update of v
), changed as (
  update public.poker_venues v
  set hours=coalesce(e.listing,v.hours),
      hours_weekday=case when e.listing is null then v.hours_weekday end,
      hours_weekend=case when e.listing is null then v.hours_weekend end,
      last_verified_at=case when e.checked then timestamptz '2026-12-29 21:12:00+00' else v.last_verified_at end
  from eligible e where v.id=e.id
  returning v.id,e.prior,e.proof,e.checked,v.hours,v.hours_weekday,v.hours_weekend,v.last_verified_at
)
insert into public.data_audit_log
 (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
 'cb30a410-f83b-41b6-a010-202612292114'::uuid,'PNM ROOM PROFILE REVIEW',prior,
 jsonb_build_object('hours',hours,'hours_weekday',hours_weekday,
   'hours_weekend',hours_weekend,'last_verified_at',last_verified_at),
 jsonb_build_object('source_url',proof,'reviewed_on_utc','2026-12-29',
   'profile_checked',checked,'basis','public listing and local schedule')
from changed;
