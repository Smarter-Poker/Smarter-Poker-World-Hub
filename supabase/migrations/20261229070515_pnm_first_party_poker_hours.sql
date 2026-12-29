-- TIER: 1 (public, unclaimed poker room hours only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore old_data from this batch for unchanged schedules only.
-- First-party room schedules, local time, reviewed 2026-12-29 UTC.
-- Do not alter owner records, newer scraper observations or freshness clocks.
-- The two legacy defaults are ignored by reliableVenueHours in every client.
with verified(id,name,city,state,source_url,local_hours) as (values
    (1828, 'Lodge Poker Club', 'Round Rock', 'TX', 'https://thelodgepokerclub.com', '24/7'),
    (2433, 'Lodge Card Club San Antonio', 'San Antonio', 'TX', 'https://thelodgepokerclub.com/san-antonio/', '24/7'),
    (1827, 'bestbet Jacksonville', 'Jacksonville', 'FL', 'https://bestbetjax.com/', 'Mon-Fri 10am-4am, Sat-Sun 24 hours'),
    (1889, 'Rivers Casino Pittsburgh', 'Pittsburgh', 'PA', 'https://www.riverscasino.com/pittsburgh/casino/poker-room', 'Mon-Wed 10am-6am, Thu 10am through Mon 6am'),
    (2958, 'American Place Casino', 'Waukegan', 'IL', 'https://americanplace.com/gaming/harbor-poker-room/', 'Daily 10am-4am'),
    (3499, 'Ameristar Casino Resort Spa St. Charles', 'St. Charles', 'MO', 'https://ameristarstcharles.boydgaming.com/play/poker-room', 'Mon 8am-6am, Tue 8am-4am, Wed 8am through Mon 6am'),
    (3063, 'Bally''s Shreveport', 'Shreveport', 'LA', 'https://casinos.ballys.com/shreveport/poker.htm', 'Mon-Thu 10am-2am, Fri 10am-4am, Sat-Sun 8am-4am'),
    (2889, 'Big Easy Casino', 'Hallandale', 'FL', 'https://thebigeasycasino.com/', 'Daily 10am-4am'),
    (2890, 'Bonita Springs Poker Room', 'Bonita Springs', 'FL', 'https://www.bonitapoker.com/', 'Sun-Thu 9:30am-2am, Fri-Sat 9:30am-3am'),
    (2891, 'Card House Port St. Lucie', 'Port St. Lucie', 'FL', 'https://www.cardhousepsl.com/', 'Mon-Wed 9am-5am, Thu 9am through Mon 5am (closed Christmas)'),
    (2892, 'Casino Miami Jai-Alai Casino', 'Miami', 'FL', 'https://www.playcasinomiami.com/poker/', 'Sun-Thu 10am-2am, Fri-Sat 10am-6am'),
    (2893, 'Club 52 Melbourne Greyhound Park', 'Melbourne', 'FL', 'https://www.club52poker.com/', 'Sun-Thu 9:45am-2am, Fri-Sat 9:45am-4am'),
    (3695, 'Elite Poker Lounge Brownsville', 'Brownsville', 'TX', 'https://www.elitepokerlounge.com/', 'Daily 5pm-5am'),
    (3626, 'Elite Poker Lounge Mcallen', 'Mcallen', 'TX', 'https://elitepokerlounge.com/', 'Daily 12pm-5am'),
    (3628, 'Gin Mill Card Club Lubbock', 'Lubbock', 'TX', 'https://www.ginmillcardclub.com/', 'Mon-Thu 6pm-2am, Fri-Sat 2pm-4am, Sun 2pm-12am (subject to play)'),
    (1962, 'High Mountain Poker', 'Eugene', 'OR', 'https://highmountainpoker.com', 'Daily 11am-2:30am'),
    (2967, 'Island Resort & Casino', 'Harris', 'MI', 'http://www.islandresortandcasino.com/gaming/poker', 'Mon-Tue Closed, Wed-Thu 6pm-2am, Fri 11am-3am, Sat 6pm-3am, Sun 4pm-2am'),
    (3069, 'L''Auberge Casino Baton Rouge', 'Baton Rouge', 'LA', 'https://www.lbatonrouge.com/casino/red-stick-poker', 'Mon Closed, Tue 2pm-10pm, Wed-Thu 9am-3am, Fri-Sat 9am-5am, Sun 9am-3am'),
    (3464, 'Lilac Club Casino', 'Rochester', 'NH', 'https://www.lilacclubcasino.com/poker', 'Sun-Thu 9am-1am, Fri-Sat 9am-2am'),
    (1871, 'MGM Grand Detroit', 'Detroit', 'MI', 'http://www.mgmgranddetroit.com/casino/table-games.aspx', '24/7'),
    (3038, 'Northern Lights Casino', 'Walker', 'MN', 'https://northernlightscasino.com/gaming/', 'Thu-Sat 10am-4am, Sun-Wed by request'),
    (1927, 'Oaks Card Club', 'Emeryville', 'CA', 'http://www.oakscardclub.com/', '24/7'),
    (2972, 'Odawa Casino', 'Petoskey', 'MI', 'https://www.odawacasino.com/game-type/poker/', 'Fri-Sat 4pm-1am'),
    (1917, 'Shuffle 512', 'Austin', 'TX', 'https://shuffle512.com/', 'Daily 11am until late'),
    (2942, 'The Rose Social Club', 'Wilmer', 'TX', 'https://www.therosesocial.com/', 'Thu-Mon 4pm-4am'),
    (2945, 'The Speakeasy Card Room', 'Gordon', 'TX', 'https://thespeakeasycardroom.com/', 'Mon-Wed Closed, Thu-Sun 3pm until last card'),
    (2957, 'Tioga Downs Casino', 'Nichols', 'NY', 'https://www.tiogadowns.com/gaming/#pokerroom', 'Mon-Tue Closed, Wed-Sun 10am-2am'),
    (3664, 'Treasure Island Casino', 'Welch', 'MN', 'https://www.ticasino.com/casino/poker-room', 'Thu 12pm-12am, Fri-Sat 12pm-4am'),
    (2468, 'Del Lago Resort', 'Waterloo', 'NY', 'https://dellagoresort.com/poker/', 'Thu 9am-2am, Fri-Sat 9am-4am, Sun-Mon 9am-2am'),
    (2286, 'Ace 1 Social Club', 'Corpus Christi', 'TX', 'https://ace1socialclub.com/', 'Daily 11am-5am')
), eligible as materialized (
  select v.id, v.hours_weekday, v.hours_weekend, s.local_hours, s.source_url
    from public.poker_venues v join verified s on s.id=v.id and s.name=v.name
     and s.city=v.city and s.state=v.state and s.source_url=v.website
   where v.is_active and v.is_suppressed is false and v.is_sandbox is false
     and v.retired_at is null and v.canonical_venue_id is null
     and v.is_claimed is false and v.commander_enabled is false
     and v.hours is null and (
       (v.hours_weekday is null and v.hours_weekend is null) or
       (v.hours_weekday='24/7' and v.hours_weekend is null) or
       (v.hours_weekday='10:00am - 2:00am' and v.hours_weekend='10:00am - 4:00am'))
   for update of v
), changed as (
  update public.poker_venues v
     set hours=e.local_hours, hours_weekday=null, hours_weekend=null
    from eligible e where v.id=e.id
  returning v.id,v.hours,e.hours_weekday,e.hours_weekend,e.source_url
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE',
       'cb30a410-f83b-41b6-a010-202612290705'::uuid, 'PNM OFFICIAL ROOM HOURS REVIEW',
       jsonb_build_object('hours', null,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend),
       jsonb_build_object('hours', hours,'hours_weekday',null,'hours_weekend',null),
       jsonb_build_object('source_url',source_url,'reviewed_on_utc','2026-12-29',
                          'basis','venue_local','source','official_poker_room')
  from changed;
