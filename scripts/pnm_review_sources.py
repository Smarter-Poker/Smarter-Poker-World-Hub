"""Source-linked private review only. No inferred coordinates, opening times or event rows."""
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from html import unescape

# Catalog ID, current name/city/state and matched source name/city/URL.
# Never apply a decision to a moved, renamed or different branch.
REVIEWED_ROOMS = (
    (3662, 'The OG Clubhouse Social Club', 'Oak Grove', 'KY', 'The OG Clubhouse', 'Oak Grove', 'https://chipguide.themogh.org/cg_chip2.php?id=KYOGOC'),
    (1947, 'Ebro Poker Room', 'Ebro', 'FL', 'Ebro Greyhound Park (Shuffles Card Room)', 'Ebro', 'https://chipguide.themogh.org/cg_chip2.php?id=FLEBSH'),
    (1827, 'bestbet Jacksonville', 'Jacksonville', 'FL', 'bestbet', 'Jacksonville', 'https://chipguide.themogh.org/cg_chip2.php?id=FLJABE'),
    (3355, 'bestbet Orange Park', 'Orange Park', 'FL', 'bestbet', 'Orange Park', 'https://chipguide.themogh.org/cg_chip2.php?id=FLOPBE'),
    (2891, 'Card House Port St. Lucie', 'Port St. Lucie', 'FL', 'Card House', 'Port St. Lucie', 'https://chipguide.themogh.org/cg_chip2.php?id=FLPSCH'),
    (1952, 'bestbet St. Augustine', 'St. Augustine', 'FL', 'bestbet', 'St Augustine', 'https://chipguide.themogh.org/cg_chip2.php?id=FLSABE'),
    (2468, 'Del Lago Resort', 'Waterloo', 'NY', 'del Lago Resort & Casino', 'Waterloo', 'https://www.pokeratlas.com/poker-room/del-lago-waterloo'),
    (3477, 'Spades Social', 'West Chester', 'OH', 'Spades Social Club', 'Cincinnati', 'https://chipguide.themogh.org/cg_chip2.php?id=OHCI15'),
    (3476, 'Ruggles Social Club', 'West Chester', 'OH', 'Ruggles Blue Poker Club', 'West Chester', 'https://chipguide.themogh.org/cg_chip2.php?id=OHWCRB'),
    (2860, '19th Hole Casino', 'Antioch', 'CA', '19th Hole Casino & Lounge', 'Antioch', 'https://chipguide.themogh.org/cg_chip2.php?id=CAAN19'),
    (1928, 'Stones Gambling Hall', 'Citrus Heights', 'CA', 'Stones Gambling Hall - The Saloon Room', 'Citrus Heights', 'https://chipguide.themogh.org/cg_chip2.php?id=CACHSG'),
    (1928, 'Stones Gambling Hall', 'Citrus Heights', 'CA', 'Stones Gambling Hall - The Tavern Room', 'Citrus Heights', 'https://chipguide.themogh.org/cg_chip2.php?id=CACHS1'),
    (3349, 'Commerce Casino', 'Commerce', 'CA', 'Commerce Casino & Hotel', 'Commerce', 'https://chipguide.themogh.org/cg_chip2.php?id=CACOCO'),
    (3415, 'Crystal Park Casino', 'Compton', 'CA', 'Crystal Casino', 'Compton', 'https://chipguide.themogh.org/cg_chip2.php?id=CACOCP'),
    (2872, 'El Dorado Hills Casino', 'El Dorado Hills', 'CA', 'EDH Casino', 'El Dorado Hills', 'https://chipguide.themogh.org/cg_chip2.php?id=CAEDED'),
    (2876, "Larry Flynt's Lucky Lady Casino", 'Gardena', 'CA', 'Lucky Lady Casino', 'Gardena', 'https://chipguide.themogh.org/cg_chip2.php?id=CAGALL'),
    (2887, 'Towers Casino', 'Grass Valley', 'CA', 'Towers Casino & Card Room', 'Grass Valley', 'https://chipguide.themogh.org/cg_chip2.php?id=CAGVTC'),
    (2881, 'Palace Poker Casino', 'Hayward', 'CA', 'The Palace Card Club', 'Hayward', 'https://chipguide.themogh.org/cg_chip2.php?id=CAHAPC'),
    (3621, 'Casino Monterey - The Marina Club', 'Marina', 'CA', 'Marina Club', 'Marina', 'https://chipguide.themogh.org/cg_chip2.php?id=CAMAMC'),
    (2862, 'Ace & Vine', 'Napa', 'CA', 'Ace & Vine Cardroom', 'Napa', 'https://chipguide.themogh.org/cg_chip2.php?id=CANAA'),
    (2878, "Ocean's 11 Casino", 'Oceanside', 'CA', "Ocean's Eleven Casino", 'Oceanside', 'https://chipguide.themogh.org/cg_chip2.php?id=CAOCOE'),
    (3617, "Artichoke Joe's Casino", 'San Bruno', 'CA', "Artichoke Joe's", 'San Bruno', 'https://chipguide.themogh.org/cg_chip2.php?id=CASBAJ'),
    (2879, 'Oceanview Casino', 'Santa Cruz', 'CA', 'Oceanview Poker Room', 'Santa Cruz', 'https://chipguide.themogh.org/cg_chip2.php?id=CASCOP'),
    (1919, 'Spades Poker House Baytown', 'Baytown', 'TX', 'Spades Poker House', 'Baytown', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBASP'),
    (2943, 'The Royal Card Club', 'Brownwood', 'TX', 'The Royal Card Club (Brownwood)', 'Brownwood', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBRRC'),
    (2923, 'Lucky Lodge Card House', 'Bryan', 'TX', 'The Lucky Lodge Card House', 'Bryan', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBRLL'),
    (1911, 'Lone Star Social', 'Cedar Park', 'TX', 'Lone Star Social Club', 'Cedar Park', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCPLS'),
    (3088, 'Jokers of Aggieland Poker Club', 'College Station', 'TX', 'Jokers of Aggieland', 'College Station', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCSJO'),
    (2907, 'Bluefelt El Paso Card Club', 'El Paso', 'TX', 'Bluefelt Card Club', 'El Paso', 'https://chipguide.themogh.org/cg_chip2.php?id=TXXXAT'),
    (2936, 'The Club EPTX', 'El Paso', 'TX', 'Club EPTX', 'El Paso', 'https://chipguide.themogh.org/cg_chip2.php?id=TXXXA2'),
    (2439, 'Palace Poker Grand Prairie', 'Grand Prairie', 'TX', 'Palace Poker', 'Grand Prairie', 'https://www.pokeratlas.com/poker-room/palace-poker-grand-prairie'),
    (1921, 'TCH Social Las Colinas', 'Irving', 'TX', 'Texas Card House - Las Colinas', 'Irving', 'https://chipguide.themogh.org/cg_chip2.php?id=TXIRTC'),
    (3626, 'Elite Poker Lounge Mcallen', 'Mcallen', 'TX', 'Elite Poker Lounge', 'McAllen', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOE1'),
    (1828, 'Lodge Poker Club', 'Round Rock', 'TX', 'The Lodge Poker Club', 'Round Rock', 'https://chipguide.themogh.org/cg_chip2.php?id=TXRRLP'),
    (2433, 'Lodge Card Club San Antonio', 'San Antonio', 'TX', 'Lodge Card Club', 'San Antonio', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSALC'),
    (2944, 'The Royal Card House of San Antonio', 'San Antonio', 'TX', 'The Royal Card House', 'San Antonio', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSATR'),
    (1923, 'Texas Card House Spring', 'Spring', 'TX', 'Texas Card House - North Houston', 'Spring', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSPTC'),
    # PokerYeti sweep, December 30, 2026: same address, phone or operator site.
    (3029, 'Gila River Casino', 'Chandler', 'AZ', 'Gila River Casino – Lone Butte', 'Chandler', 'https://pokeryeti.com/rooms/gila-river-lone-butte-poker-room'),
    (3027, 'Desert Diamond Casino', 'Glendale', 'AZ', 'Desert Diamond Casino West Valley', 'Glendale', 'https://pokeryeti.com/rooms/desert-diamond-west-valley-poker-room'),
    (1853, 'Talking Stick Resort', 'Scottsdale', 'AZ', 'Talking Stick Resort – Arena Poker Room', 'Scottsdale', 'https://pokeryeti.com/rooms/talking-stick-resort-poker-room'),
    (2860, '19th Hole Casino', 'Antioch', 'CA', 'The Nineteenth Hole', 'Antioch', 'https://pokeryeti.com/rooms/the-nineteenth-hole-poker-room'),
    (2505, 'The Bicycle Casino', 'Bell Gardens', 'CA', 'Parkwest Bicycle Casino', 'Bell Gardens', 'https://pokeryeti.com/rooms/parkwest-bicycle-casino-poker-room'),
    (2878, "Ocean's 11 Casino", 'Oceanside', 'CA', "Ocean's Eleven Casino", 'Oceanside', 'https://pokeryeti.com/rooms/oceans-eleven-casino-poker-room'),
    (2867, 'Casino Club Casino', 'Redding', 'CA', 'Casino Club', 'Redding', 'https://pokeryeti.com/rooms/casino-club-poker-room'),
    (2899, 'The Casino', 'Dania', 'FL', 'The Casino at Dania Beach', 'Dania Beach', 'https://pokeryeti.com/rooms/casino-dania-beach'),
    (2889, 'Big Easy Casino', 'Hallandale', 'FL', 'The Big Easy Casino', 'Hallandale Beach', 'https://pokeryeti.com/rooms/big-easy-casino'),
    (2893, 'Club 52 Melbourne Greyhound Park', 'Melbourne', 'FL', 'Melbourne Greyhound Park', 'Melbourne', 'https://pokeryeti.com/rooms/melbourne-greyhound-park'),
    (1955, 'Pensacola Greyhound', 'Pensacola', 'FL', 'Pensacola Greyhound Track & Poker Room', 'Pensacola', 'https://pokeryeti.com/rooms/pensacola-greyhound-track-poker-room'),
    (1943, 'Win! Derby (Derby Lane)', 'St. Petersburg', 'FL', 'Derby Lane', 'St. Petersburg', 'https://pokeryeti.com/rooms/derby-lane'),
    (3119, 'TGT Poker Room', 'Tampa', 'FL', 'TGT Poker and Racebook', 'Tampa', 'https://pokeryeti.com/rooms/tgt-poker-racebook'),
    (3454, 'Silks Poker Room', 'Tampa', 'FL', 'Tampa Bay Downs', 'Tampa', 'https://pokeryeti.com/rooms/tampa-bay-downs'),
    (3622, 'Great River Casino Resort', 'Burlington', 'IA', 'Great River Casino Resort', 'Burlington', 'https://pokeryeti.com/rooms/great-river-casino-poker-room'),
    (3096, 'Wind Creek Chicago Southland', 'East Hazel Crest', 'IL', 'Wind Creek Chicago Southland', 'Hazel Crest', 'https://pokeryeti.com/rooms/wind-creek-chicago-southland-poker-room'),
    (3069, "L'Auberge Casino Baton Rouge", 'Baton Rouge', 'LA', 'L’Auberge Casino Hotel Baton Rouge — Red Stick Poker', 'Baton Rouge', 'https://pokeryeti.com/rooms/lauberge-baton-rouge-red-stick-poker'),
    (3374, 'Soaring Eagle', 'Mt Pleasant', 'MI', 'Soaring Eagle Casino & Resort', 'Mount Pleasant', 'https://pokeryeti.com/rooms/soaring-eagle-casino-poker-room'),
    (2973, 'Owosso Poker', 'Owosso', 'MI', 'Owosso Poker Room at American Legion 57', 'Owosso', 'https://pokeryeti.com/rooms/owosso-poker-poker-room-at-american-legion-57'),
    (3039, 'Running Aces Casino', 'Forest Lake', 'MN', 'Running Aces Casino, Hotel & Racetrack', 'Columbus', 'https://pokeryeti.com/rooms/running-aces-poker-room'),
    (3633, "Harrah's Kansas City", 'Kansas City', 'MO', "Harrah's Kansas City", 'North Kansas City', 'https://pokeryeti.com/rooms/harrahs-kansas-city'),
    (3062, 'Pearl River Resort', 'Philadelphia', 'MS', 'Pearl River Resort – Golden Moon', 'Choctaw', 'https://pokeryeti.com/rooms/pearl-river-resort-poker-room'),
    (2032, 'Horseshoe Casino Tunica', 'Robinsonville', 'MS', 'Horseshoe Casino Tunica', 'Tunica Resorts', 'https://pokeryeti.com/rooms/horseshoe-casino-tunica-poker-room'),
    (1941, 'Seat Open Poker Room', 'Bozeman', 'MT', "Seat Open at The Cat's Paw", 'Bozeman', 'https://pokeryeti.com/rooms/seat-open-cats-paw-bozeman'),
    (2490, '4 Bears Casino', 'New Town', 'ND', '4 Bears Casino & Lodge', 'New Town', 'https://pokeryeti.com/rooms/4-bears-casino-new-town-poker-room'),
    (2491, 'Spirit Lake Casino', 'St Michael', 'ND', 'Spirit Lake Casino & Resort', 'Saint Michael', 'https://pokeryeti.com/rooms/spirit-lake-casino-st-michael-poker-room'),
    (3461, 'Revo Casino Dover', 'Dover', 'NH', 'Revo Casino & Social House Dover', 'Dover', 'https://pokeryeti.com/rooms/revo-casino-dover'),
    (3460, 'Revo Casino Manchester', 'Manchester', 'NH', 'Revo Casino & Social House Manchester', 'Manchester', 'https://pokeryeti.com/rooms/revo-casino-manchester'),
    (3462, 'Revo Casino Lebanon', 'Lebanon', 'NH', 'Revo Casino & Social House Lebanon', 'West Lebanon', 'https://pokeryeti.com/rooms/revo-casino-lebanon'),
    (2956, 'Seneca Gaming & Entertainment Salamanca', 'Salamanca', 'NY', 'Seneca Salamanca Casino', 'Salamanca', 'https://pokeryeti.com/rooms/seneca-salamanca-poker-room'),
    (3624, 'Cherokee Casino West Siloam Springs', 'Colcord', 'OK', 'Cherokee Casino & Hotel West Siloam Springs', 'West Siloam Springs', 'https://pokeryeti.com/rooms/cherokee-casino-west-siloam-springs-poker-room'),
    (3426, 'Hollywood Casino Penn National', 'Grantville', 'PA', 'Hollywood Casino at Penn National Race Course', 'Grantville', 'https://pokeryeti.com/rooms/hollywood-casino-penn-national-poker-room'),
    (2953, 'Live! Casino', 'Greensburg', 'PA', 'Live! Casino Pittsburgh', 'Greensburg', 'https://pokeryeti.com/rooms/live-casino-pittsburgh-poker-room'),
    (2307, 'Meadows Casino', 'Washington', 'PA', 'Hollywood Casino at The Meadows', 'Washington', 'https://pokeryeti.com/rooms/hollywood-casino-meadows-poker-room'),
    (2281, 'SA Card House', 'San Antonio', 'TX', 'SA Card House', 'San Antonio', 'https://pokeryeti.com/rooms/sa-card-house-poker-room'),
    (2997, 'Buzz Inn Casino', 'East Wenatchee', 'WA', 'Buzz Inn Steakhouse East Wenatchee', 'East Wenatchee', 'https://pokeryeti.com/rooms/buzz-inn-east-wenatchee-poker-room'),
    (3010, 'Fortune Lacey Casino', 'Olympia', 'WA', 'Fortune Casino Lacey', 'Lacey', 'https://pokeryeti.com/rooms/fortune-casino-lacey-poker-room'),
    (2995, 'Black Pearl Casino', 'Spokane', 'WA', 'Black Pearl Casino', 'Spokane Valley', 'https://pokeryeti.com/rooms/black-pearl-casino-poker-room'),
    (2993, "Ace's Poker Yakima", 'Yakima', 'WA', 'Casino Caribbean Yakima', 'Yakima', 'https://pokeryeti.com/rooms/casino-caribbean-yakima-poker-room'),
    (2477, 'Wheeling Island', 'Wheeling', 'WV', 'Wheeling Island Hotel-Casino-Racetrack', 'Wheeling', 'https://pokeryeti.com/rooms/wheeling-island-casino-poker-room'),
    (2276, 'Fort Worth Poker Club', 'Fort Worth', 'TX', 'Poker House Fort Worth', 'Burleson', 'https://pokeryeti.com/rooms/poker-house-fort-worth-poker-room'),
    # Review queue, December 30, 2026. The Illinois hosts travel: their latest town
    # is another page for the same operator, never another room.
    (3719, 'Aces & Arrows Poker Room', 'Killeen', 'TX', 'Aces & Arrows Poker and Darts', 'Killeen', 'https://chipguide.themogh.org/cg_chip2.php?id=TXKIA'),
    (2270, 'Champions Poker', 'Houston', 'TX', 'Champions Poker Club', 'Houston', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOCC'),
    (1906, 'Empire Poker Club', 'Houston', 'TX', 'Empire Poker Club - Westheimer', 'Houston', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOEP'),
    (2276, 'Fort Worth Poker Club', 'Fort Worth', 'TX', 'Poker House Fort Worth', 'Fort Worth', 'https://chipguide.themogh.org/cg_chip2.php?id=TXFWPH'),
    (2945, 'The Speakeasy Card Room', 'Gordon', 'TX', 'SpeakEasy Card Room', 'Gordon', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSPR3'),
    (3736, 'Motor Head Reds Poker Club', 'West Alexandria', 'OH', 'MotorHead Reds', 'West Alexandria', 'https://chipguide.themogh.org/cg_chip2.php?id=OHWAMR'),
    (3738, 'The Diamond Social Club', 'Corbin', 'KY', 'Diamond Social Club', 'Corbin', 'https://chipguide.themogh.org/cg_chip2.php?id=KYCODS'),
    (2823, 'Play Poker Chicago', 'Joliet', 'IL', 'Play Poker Chicago', 'Worth', 'https://www.pokeratlas.com/poker-room/play-poker-chicago-worth'),
    (3479, 'CCG Poker', 'Willowbrook', 'IL', 'Chicago Charitable Games', 'Darien', 'https://www.pokeratlas.com/poker-room/ccg-poker-darien'),
    (3480, 'Chicagoland Charity Poker', 'Schaumburg', 'IL', 'Chicagoland Charity Poker', 'Streamwood', 'https://www.pokeratlas.com/poker-room/chicagoland-poker-streamwood'),
    (3724, 'The Tule Room at Running Creek Casino', 'Upper Lake', 'CA', 'Running Creek Casino', 'Upper Lake', 'https://pokeryeti.com/rooms/running-creek-casino-poker-room'),
    (3725, 'Revo Casino Conway', 'Conway', 'NH', 'Revo Casino & Social House Conway', 'Conway', 'https://pokeryeti.com/rooms/revo-casino-conway'),
    (3726, 'Revo Casino Keene', 'Keene', 'NH', 'Revo Casino & Social House Keene', 'Keene', 'https://pokeryeti.com/rooms/revo-casino-keene'),
    (2803, 'Windy City Poker Championship', 'Crete', 'IL', 'Windy City Poker Championship', 'Homewood', 'https://pokeryeti.com/rooms/windy-city-poker-homewood'),
    (3479, 'CCG Poker', 'Willowbrook', 'IL', 'Chicago Charitable Games (CCG Poker)', 'Warrenville', 'https://pokeryeti.com/rooms/chicago-charitable-games-warrenville'),
)

# Directory entries that must not become a listed room: the operator or its
# regulator says there is none, or it is part of one already listed. Other directories keep advertising them for years. A decision lapses
# after REJECTION_DAYS so a room that opens or returns is reviewed again.
REJECTION_DAYS = 180
REJECTED_ROOMS = (
    ('2026-12-30', 'Muckleshoot Casino Resort', 'Auburn', 'WA', 'muckleshoot-casino-poker-room', 'https://muckleshootcasino.com/gaming-faq', 'The operator states it has no poker room.'),
    ('2026-12-30', 'Ocala Gainesville Poker', 'Citra', 'FL', 'ocala-gainesville-poker', 'https://flgaming.gov/pmw/statistics/docs/cardroom/Cardroom2025-2026.pdf', 'Closed October 2023; the regulator lists it as not operating.'),
    ('2026-12-30', 'ilani Casino Resort', 'Ridgefield', 'WA', 'ilani-casino-poker-room', 'https://ilaniresort.com/gaming/', 'The operator lists house-banked tables only.'),
    ('2026-12-30', 'Lucky Eagle Casino & Hotel', 'Rochester', 'WA', 'lucky-eagle-casino-poker-room', 'https://www.luckyeagle.com/play/table-games/', 'The operator lists house-banked tables only.'),
    ('2026-12-30', 'Suquamish Clearwater Casino Resort', 'Suquamish', 'WA', 'clearwater-casino-resort-poker-room', 'https://clearwatercasino.com/hours-of-operation/', 'The operator lists house-banked tables only.'),
    ('2026-12-30', 'Emerald Queen Casino', 'Tacoma', 'WA', 'emerald-queen-casino-poker-room', 'https://www.emeraldqueen.com/gaming', 'The operator lists house-banked tables only.'),
    # Review queue, December 30, 2026. A name missing from other directories is not
    # evidence of closure; those stay pending.
    ('2026-12-30', "Mike's Card Casino", 'Oakdale', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CAOAMC', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'The state licence list shows it licensed but not operating.'),
    ('2026-12-30', 'Old Cayucos Tavern & Cardroom', 'Cayucos', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CACAOC', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'The state licence list shows it licensed but not operating.'),
    ('2026-12-30', 'Parkwest Casino Sonoma', 'Petaluma', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CAPEP2', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'The state licence list shows it licensed but not operating.'),
    ('2026-12-30', 'Pinnacle Casino', 'Soledad', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CASOTP', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'The state licence list shows it licensed but not operating.'),
    ('2026-12-30', 'Parkwest Casino 580', 'Livermore', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CALIPC', 'https://parkwestcasino580.com/', 'The operator lists house-banked style table games only, no live poker.'),
    ('2026-12-30', 'The Back Alley', 'Bishop', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CABIBA', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'Not on the state list of licensed cardrooms.'),
    ('2026-12-30', 'Gustine Club', 'Gustine', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CAGUG1', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'Not on the state list of licensed cardrooms.'),
    ('2026-12-30', "Tony's Place", 'Walnut Grove', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CAWGTP', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'Not on the state list of licensed cardrooms.'),
    ('2026-12-30', 'WW (underlined) (Woodie Wilson)', 'Dorris', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CADOWU', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'Not on the state list of licensed cardrooms.'),
    ('2026-12-30', 'Bohemian Club', 'San Francisco', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CASFB', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'A private members club, not on the state list of licensed cardrooms.'),
    ('2026-12-30', 'Pacific-Union Club', 'San Francisco', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CASFPP', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'A private members club, not on the state list of licensed cardrooms.'),
    ('2026-12-30', "Empire Sportsmen's Association Game Room", 'Stockton', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CAMOES', 'https://www.cgcc.ca.gov/?pageID=ActiveGEGE', 'The state licence is for Modesto; no Stockton cardroom of this name is licensed.'),
    ('2026-12-30', 'Westlane Card Room', 'Stockton', 'CA', 'https://chipguide.themogh.org/cg_chip2.php?id=CASTWC', 'https://westlanecardroom.squarespace.com/', 'The operator presents it with Kings Card Club as one club of two rooms; that club is listed.'),
    ('2026-12-30', 'Red Star Social Club', 'Austin', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXAURS', 'https://redstarcardroom.com/', 'The owner reports its permanent closure.'),
    ('2026-12-30', 'Cypress Poker Club', 'Cypress', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCYCP', 'https://www.doghousepokerclub.com/', 'Its own address now opens Doghouse Poker Club in Cypress, which is listed.'),
    ('2026-12-30', 'World Series of Poker', 'Las Vegas', 'NV', 'https://www.pokeratlas.com/poker-room/world-series-of-poker-las-vegas', 'https://www.pokeratlas.com/poker-room/world-series-of-poker-las-vegas', 'A yearly series held inside listed casinos, not a room of its own.'),
    ('2026-12-30', 'Ameristar Casino East Chicago', 'East Chicago', 'IN', 'https://www.pokeratlas.com/poker-tournament-series/mspt-27-chicago-winter-showdown-ameristar-e-chicago-east-chicago-2027', 'https://www.pokeratlas.com/poker-room/ameristar-e-chicago-east-chicago', 'The poker room closed; it only hosts visiting MSPT events in a ballroom.'),
    ('2026-12-30', 'Chances Casino Kelowna', 'Kelowna', 'BC', 'https://www.pokeratlas.com/poker-tournament-series/kelowna-cup-chances-casino-kelowna-2026', 'https://www.pokeratlas.com/poker-tournament-series/kelowna-cup-chances-casino-kelowna-2026', 'Outside the United States, which is all the room directory covers. Its series stay listed.'),
    ('2026-12-30', 'Pure Casino Edmonton', 'Edmonton', 'AB', 'https://www.pokeratlas.com/poker-tournament-series/ppp-cash-edition-2027-pure-edmonton-2027', 'https://www.pokeratlas.com/poker-tournament-series/ppp-cash-edition-2027-pure-edmonton-2027', 'Outside the United States, which is all the room directory covers. Its series stay listed.'),
    ('2026-12-30', 'Playground Poker Club', 'Kahnawake', 'QC', 'https://www.pokeratlas.com/poker-tournament-series/world-cup-of-cards-2027-playground-poker-kahnawake-2027', 'https://www.pokeratlas.com/poker-tournament-series/world-cup-of-cards-2027-playground-poker-kahnawake-2027', 'Outside the United States, which is all the room directory covers. Its series stay listed.'),
    ('2026-12-30', 'Casino Niagara', 'Niagara Falls', 'ON', 'https://www.pokeratlas.com/poker-tournament-series/2026-winter-main-event-casino-niagara-niagara-falls-2027', 'https://www.pokeratlas.com/poker-tournament-series/2026-winter-main-event-casino-niagara-niagara-falls-2027', 'Outside the United States, which is all the room directory covers. Its series stay listed.'),
    ('2026-12-30', 'Pechanga Resort Casino', 'Temecula', 'CA', 'https://www.pokeratlas.com/poker-room/pechanga-temecula', 'https://www.pechanga.com/play/table-games', 'The operator offers dealer-less electronic poker tables only, no poker room.'),
    ('2026-12-30', 'Quinault Beach Resort & Casino', 'Ocean Shores', 'WA', 'quinault-beach-resort-casino-poker-room', 'https://www.quinaultbeach.com/hours.html', 'The operator lists house-banked tables only and no poker room hours.'),
    ('2026-12-30', 'The Point Casino & Hotel', 'Kingston', 'WA', 'the-point-casino-poker-room', 'https://thepointcasinoandhotel.com/table-games/', 'The operator lists house-banked tables only.'),
    ('2026-12-30', 'Atlas Bishop Arts', 'Dallas', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXDAAB', 'https://directory.dmagazine.com/bars-and-clubs/atlas/', 'A cocktail bar, not a poker room.'),
)


# Names reviewed with no proof either way: nothing dated shows the room dealing
# poker, and nothing shows it closed. A chip collectors' catalogue lists clubs that
# made chips, not clubs that are open. They stay private and off the queue until
# HELD_DAYS pass or any other directory lists the same name in the same town.
HELD_DAYS = 60
HELD_ROOMS = tuple(('2026-12-30', *row) for row in (
    ('The Poker Room', 'Caddo Mills', 'TX', 'https://www.pokeratlas.com/poker-room/the-poker-room-caddo-mills-11640'),
    ('4 Suits Social Club', 'Humble', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHU4S'),
    ('5220 Social', 'Burleson', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBU5S'),
    ('Aces (Social Club)', 'Port Lavaca', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXPLAS'),
    ('Babaloo Social Club', 'Katy', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXKABS'),
    ('Bad Beat Poker Room', 'Angleton', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXANBB'),
    ('Bluff RGV', 'Mission', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXMIBR'),
    ('The Draft 2488', 'Magnolia', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXMAD2'),
    ('Flaming Aces Card Club', 'El Paso', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXEPFA'),
    ('Game On Social Club', 'College Station', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCSGO'),
    ('H-Town Card House', 'Spring', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSPHC'),
    ('The Hideaway Poker Club', 'Carrollton', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCAHP'),
    ("Hold'em Haus", 'McQueeney', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXMCHH'),
    ('House of Cards Poker Club', 'Beaumont', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBEHO'),
    ("Irish Mike's", 'Dallas', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXDAIM'),
    ("Let's Run It Social Club", 'Corpus Christi', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCCLR'),
    ('The Line Shack', 'Fort Worth', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXFWLS'),
    ('Lucky Aces Social Club', 'Houston', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOL4'),
    ('Lucky Aces Social Club (2)', 'Houston', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOL3'),
    ('The Office', 'Dallas', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXDAOT'),
    ("Player's Club", 'Beeville', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXVICC'),
    ('Premier Social Club', 'Victoria', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXODP1'),
    ('Pro-Poker Social', 'Conroe', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCOPS'),
    ('Rio Raton Card Room', 'Alpine', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXAUR1'),
    ('Rock Social', 'Round Rock', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSPR2'),
    ('Rounders Poker & Casino Club', 'Pharr', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXPHRP'),
    ('Vegas Texas Casino', 'Cypress', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCYVT'),
    ('WIN Poker Social Club', 'San Antonio', 'TX', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSAWP'),
    ("Bulldog's Poker Cage", 'Marion', 'OH', 'https://chipguide.themogh.org/cg_chip2.php?id=OHMABP'),
    ('Deep Stax', 'Holland', 'OH', 'https://chipguide.themogh.org/cg_chip2.php?id=OHHODS'),
    ('Gemini Players Club', 'Columbus', 'OH', 'https://chipguide.themogh.org/cg_chip2.php?id=OHCOGE'),
    ('The River Poker Club', 'Tiffin', 'OH', 'https://chipguide.themogh.org/cg_chip2.php?id=OHTIRP'),
    ('The Poker Club', 'Rochester', 'NY', 'https://chipguide.themogh.org/cg_chip2.php?id=NYRORP'),
    ('The Lounge', 'Idaho Falls', 'ID', 'https://chipguide.themogh.org/cg_chip2.php?id=IDIFTL'),
    ('Ken-Tenn Poker (Social Club)', 'Fulton', 'KY', 'https://chipguide.themogh.org/cg_chip2.php?id=KYFUKS'),
    ("Coyote Bob's Casino", 'Kennewick', 'WA', 'https://pokeryeti.com/rooms/coyote-bobs-kennewick-poker-room'),
    ("Empire Sportsmen's Association", 'Modesto', 'CA', 'https://pokeryeti.com/rooms/empire-sportsmens-association-poker-room'),
))



def held_keys(normalize, today=None, current=True):
    """Reviewed, unproven names whose hold is still running (or has run out)."""
    today = today or datetime.now(timezone.utc).date()
    return {(url, normalize(name), normalize(city), normalize(state))
            for reviewed, name, city, state, url in HELD_ROOMS
            if (0 <= (today - datetime.fromisoformat(reviewed).date()).days <= HELD_DAYS) == current}


def _rejections(normalize, today, current):
    today = today or datetime.now(timezone.utc).date()
    keys = held_keys(normalize, today, current)
    for reviewed, name, city, state, slug, proof, reason in REJECTED_ROOMS:
        age = (today - datetime.fromisoformat(reviewed).date()).days
        if proof and reason and (0 <= age <= REJECTION_DAYS) == current:
            url = slug if slug.startswith("https://") else "https://pokeryeti.com/rooms/" + slug
            keys.add((url, normalize(name), normalize(city), normalize(state)))
    return keys


def lapsed_rejections(normalize, today=None):
    """Rejected entries due for another look: they return to the review queue."""
    return _rejections(normalize, today, False)


def reviewed_keys(rooms, normalize, today=None):
    by_id = {str(r.get("id")): r for r in rooms}
    keys = _rejections(normalize, today, True)
    for vid, name, city, state, source, town, url in REVIEWED_ROOMS:
        room = by_id.get(str(vid), {})
        if (room.get("name"), room.get("city"), room.get("state")) == (name, city, state):
            keys.add((url, normalize(source), normalize(town), normalize(state)))
    return keys


# These publishers do not supply a permanent, single-room calendar. Changes
# require reviewing the date, eligibility and host, not just the organizer.
CALENDARS = {
    2810: ("https://pokersoup.com/league/show/980", "OP Social Club", "Lafayette"),
    2811: ("https://www.queensclubinc.org/all-in-tournament", "Queens Club", "Raleigh"),
    2812: ("https://kontenderspoker.com/upcoming-events/?region_id=154", "Kontenders", "Cary"),
    2825: ("https://www.highstaxpoker.net/events/nc", "High Stax", "NC"),
    2827: ("https://monroeboatclub.org/MBC-A-Charity-Poker", "MBC-A", "poker"),
    2829: ("https://www.evloscharitypoker.com/", "Evlos", "Poker"),
}


def inspect_calendar(session, venue_id):
    url, name, area = CALENDARS[venue_id]
    r = session.fetch(url, google_search=False, timeout=10000, wait_until="domcontentloaded")
    if r.status != 200 or r.url != url or not 0 < len(r.body) <= 4000000:
        return None
    html = r.body.decode("utf-8")
    visible = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html, flags=re.I | re.S)
    text = " ".join(unescape(re.sub("<[^>]+>", " ", visible)).split())
    if not all(token.casefold() in text.casefold() for token in (name, area)):
        return None
    return hashlib.sha256(text.encode()).hexdigest()


def monitor_calendars(session, directory):
    if directory.is_symlink():
        raise ValueError("unsafe review directory")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / "calendar-review.json"
    if path.is_symlink():
        raise ValueError("unsafe review path")
    previous = json.loads(path.read_text()) if path.is_file() else {}
    checks = {}
    for vid, (url, _, _) in CALENDARS.items():
        prior = previous.get(str(vid), {})
        if prior.get("url") != url:
            prior = {}
        try:
            digest = inspect_calendar(session, vid)
        except Exception:
            digest = None
        now = datetime.now(timezone.utc).isoformat()
        old = prior.get("last_hash")
        checks[str(vid)] = {
            "url": url, "last_attempt": now, "read": bool(digest),
            "last_success": now if digest else prior.get("last_success"),
            "last_hash": digest or old,
            "changed_at": now if digest and digest != old else prior.get("changed_at"),
        }
    tmp = path.with_suffix(".tmp")
    if tmp.is_symlink():
        raise ValueError("unsafe review path")
    tmp.write_text(json.dumps(checks, indent=2))
    tmp.chmod(0o600)
    os.replace(tmp, path)
    return {"read": sum(c["read"] for c in checks.values()), "unavailable": [
        key for key, c in checks.items() if not c["read"]]}
