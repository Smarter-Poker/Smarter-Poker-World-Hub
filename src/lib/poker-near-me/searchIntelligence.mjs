/**
 * Poker Near Me — Search Intelligence (Nicknames, Rebrands, Airports, Metros & 5-Digit US ZIPs)
 * Pure zero-dependency module safe in both Next.js API routes and browser components.
 */

export const POKER_ROOM_ALIASES = {
  'the bike': 'The Bicycle Casino',
  'bike': 'The Bicycle Casino',
  'bicycle': 'The Bicycle Casino',
  'bicycle casino': 'The Bicycle Casino',
  'parkwest bicycle': 'The Bicycle Casino',
  'ballys': 'Horseshoe Las Vegas',
  "bally's": 'Horseshoe Las Vegas',
  'ballys las vegas': 'Horseshoe Las Vegas',
  "bally's las vegas": 'Horseshoe Las Vegas',
  'tch': 'Texas Card House',
  'tch austin': 'Texas Card House',
  'tch dallas': 'Texas Card House',
  'tch houston': 'Texas Card House',
  'the lodge': 'Lodge',
  'lodge': 'Lodge',
  'gardens': 'Gardens Casino',
  'the gardens': 'Gardens Casino',
  'hawaiian gardens': 'Gardens Casino',
  'hcl': 'Hustler Casino',
  'hustler': 'Hustler Casino',
  'hard rock hollywood': 'Seminole Hard Rock',
  'shrpo': 'Seminole Hard Rock',
  'hard rock tampa': 'Seminole Hard Rock',
  'commerce': 'Commerce Casino',
  'bay 101': 'Bay 101',
  'lucky chances': 'Lucky Chances',
  'foxwoods': 'Foxwoods',
  'mohegan': 'Mohegan Sun',
  'borgata': 'Borgata',
  'parx': 'Parx Casino',
  'bestbet': 'bestbet',
  'best bet': 'bestbet',
  'gvr': 'Green Valley Ranch',
  'rw': 'Resorts World',
  'rwlv': 'Resorts World',
  'resorts world': 'Resorts World',
  'aria': 'ARIA',
  'bellagio': 'Bellagio',
  'wynn': 'Wynn',
  'encore': 'Wynn',
  'venetian': 'Venetian',
  'south point': 'South Point',
  'southpoint': 'South Point',
  'orleans': 'Orleans',
  'the orleans': 'Orleans',
  'nugget': 'Golden Nugget',
  'golden nugget': 'Golden Nugget',
  'md live': 'Live! Casino',
  'maryland live': 'Live! Casino',
  'mgm nh': 'MGM National Harbor',
  'national harbor': 'MGM National Harbor',
  'winstar': 'WinStar',
  'choctaw': 'Choctaw',
  'talking stick': 'Talking Stick',
  'thunder valley': 'Thunder Valley',
  'graton': 'Graton',
  'canterbury': 'Canterbury Park',
  'running aces': 'Running Aces',
  'potawatomi': 'Potawatomi',
  'turning stone': 'Turning Stone',
  'rivers': 'Rivers Casino',
  'isle': 'Harrah',
  'isle pompano': 'Harrah',
  'pompano': 'Harrah',
};

export const POKER_AIRPORT_COORDS = {
  LAS: { lat: 36.084, lng: -115.1537, label: 'Las Vegas (LAS)', radiusMi: 35 },
  LAX: { lat: 33.9416, lng: -118.4085, label: 'Los Angeles (LAX)', radiusMi: 45 },
  BUR: { lat: 34.2007, lng: -118.3585, label: 'Burbank (BUR)', radiusMi: 40 },
  SNA: { lat: 33.6757, lng: -117.8682, label: 'Orange County (SNA)', radiusMi: 40 },
  ONT: { lat: 34.056, lng: -117.6012, label: 'Ontario CA (ONT)', radiusMi: 45 },
  SAN: { lat: 32.7338, lng: -117.1933, label: 'San Diego (SAN)', radiusMi: 45 },
  SFO: { lat: 37.6213, lng: -122.379, label: 'San Francisco (SFO)', radiusMi: 45 },
  SJC: { lat: 37.3639, lng: -121.9289, label: 'San Jose (SJC)', radiusMi: 40 },
  OAK: { lat: 37.7126, lng: -122.2197, label: 'Oakland (OAK)', radiusMi: 40 },
  SMF: { lat: 38.6957, lng: -121.5908, label: 'Sacramento (SMF)', radiusMi: 45 },
  MIA: { lat: 25.7959, lng: -80.287, label: 'Miami (MIA)', radiusMi: 40 },
  FLL: { lat: 26.0742, lng: -80.1506, label: 'Fort Lauderdale (FLL)', radiusMi: 40 },
  PBI: { lat: 26.6832, lng: -80.0956, label: 'West Palm Beach (PBI)', radiusMi: 40 },
  TPA: { lat: 27.9755, lng: -82.5332, label: 'Tampa (TPA)', radiusMi: 45 },
  MCO: { lat: 28.4312, lng: -81.3081, label: 'Orlando (MCO)', radiusMi: 55 },
  JAX: { lat: 30.4941, lng: -81.6879, label: 'Jacksonville (JAX)', radiusMi: 45 },
  DFW: { lat: 32.8998, lng: -97.0403, label: 'Dallas-Fort Worth (DFW)', radiusMi: 50 },
  DAL: { lat: 32.8471, lng: -96.8518, label: 'Dallas Love Field (DAL)', radiusMi: 45 },
  IAH: { lat: 29.9902, lng: -95.3368, label: 'Houston Bush (IAH)', radiusMi: 45 },
  HOU: { lat: 29.6454, lng: -95.2789, label: 'Houston Hobby (HOU)', radiusMi: 45 },
  AUS: { lat: 30.1975, lng: -97.6664, label: 'Austin (AUS)', radiusMi: 45 },
  SAT: { lat: 29.5337, lng: -98.4698, label: 'San Antonio (SAT)', radiusMi: 45 },
  PHX: { lat: 33.4373, lng: -112.0078, label: 'Phoenix (PHX)', radiusMi: 45 },
  ORD: { lat: 41.9742, lng: -87.9073, label: 'Chicago O-Hare (ORD)', radiusMi: 55 },
  MDW: { lat: 41.7868, lng: -87.7522, label: 'Chicago Midway (MDW)', radiusMi: 55 },
  PHL: { lat: 39.8744, lng: -75.2424, label: 'Philadelphia (PHL)', radiusMi: 50 },
  ACY: { lat: 39.4576, lng: -74.5772, label: 'Atlantic City (ACY)', radiusMi: 35 },
  EWR: { lat: 40.6895, lng: -74.1745, label: 'Newark / NYC (EWR)', radiusMi: 80 },
  JFK: { lat: 40.6413, lng: -73.7781, label: 'New York JFK (JFK)', radiusMi: 90 },
  LGA: { lat: 40.7769, lng: -73.874, label: 'New York LaGuardia (LGA)', radiusMi: 90 },
  BOS: { lat: 42.3656, lng: -71.0096, label: 'Boston (BOS)', radiusMi: 65 },
  PVD: { lat: 41.724, lng: -71.4282, label: 'Providence (PVD)', radiusMi: 55 },
  BDL: { lat: 41.9389, lng: -72.6832, label: 'Hartford (BDL)', radiusMi: 65 },
  DCA: { lat: 38.8512, lng: -77.0402, label: 'Washington DC (DCA)', radiusMi: 45 },
  IAD: { lat: 38.9531, lng: -77.4565, label: 'Washington Dulles (IAD)', radiusMi: 50 },
  BWI: { lat: 39.1774, lng: -76.6684, label: 'Baltimore (BWI)', radiusMi: 45 },
  DTW: { lat: 42.2162, lng: -83.3554, label: 'Detroit (DTW)', radiusMi: 45 },
  MSP: { lat: 44.8848, lng: -93.2223, label: 'Minneapolis-St. Paul (MSP)', radiusMi: 45 },
  DEN: { lat: 39.8561, lng: -104.6737, label: 'Denver (DEN)', radiusMi: 60 },
  SEA: { lat: 47.4502, lng: -122.3088, label: 'Seattle (SEA)', radiusMi: 45 },
  PDX: { lat: 45.5898, lng: -122.5951, label: 'Portland (PDX)', radiusMi: 45 },
  MSY: { lat: 29.9934, lng: -90.258, label: 'New Orleans (MSY)', radiusMi: 55 },
  RNO: { lat: 39.4991, lng: -119.7681, label: 'Reno (RNO)', radiusMi: 45 },
  STL: { lat: 38.7487, lng: -90.37, label: 'St. Louis (STL)', radiusMi: 45 },
  MCI: { lat: 39.2976, lng: -94.7139, label: 'Kansas City (MCI)', radiusMi: 45 },
  CLE: { lat: 41.4058, lng: -81.8539, label: 'Cleveland (CLE)', radiusMi: 45 },
  CVG: { lat: 39.0488, lng: -84.6678, label: 'Cincinnati (CVG)', radiusMi: 45 },
  PIT: { lat: 40.4915, lng: -80.2329, label: 'Pittsburgh (PIT)', radiusMi: 45 },
  TUL: { lat: 36.1984, lng: -95.8881, label: 'Tulsa (TUL)', radiusMi: 50 },
  OKC: { lat: 35.3931, lng: -97.6007, label: 'Oklahoma City (OKC)', radiusMi: 55 },
};

export const POKER_METRO_ALIASES = {
  'vegas': { lat: 36.1147, lng: -115.1728, label: 'Las Vegas, NV', radiusMi: 35 },
  'the strip': { lat: 36.1147, lng: -115.1728, label: 'Las Vegas Strip, NV', radiusMi: 25 },
  'lv': { lat: 36.1147, lng: -115.1728, label: 'Las Vegas, NV', radiusMi: 35 },
  'ac': { lat: 39.3643, lng: -74.4229, label: 'Atlantic City, NJ', radiusMi: 35 },
  'la': { lat: 34.0522, lng: -118.2437, label: 'Los Angeles, CA', radiusMi: 45 },
  'socal': { lat: 33.8366, lng: -117.9143, label: 'Southern California', radiusMi: 65 },
  'oc': { lat: 33.7175, lng: -117.8311, label: 'Orange County, CA', radiusMi: 45 },
  'bay area': { lat: 37.5485, lng: -122.059, label: 'San Francisco Bay Area, CA', radiusMi: 55 },
  'sf': { lat: 37.7749, lng: -122.4194, label: 'San Francisco, CA', radiusMi: 45 },
  'dfw': { lat: 32.8998, lng: -97.0403, label: 'Dallas-Fort Worth, TX', radiusMi: 50 },
  'htx': { lat: 29.7604, lng: -95.3698, label: 'Houston, TX', radiusMi: 45 },
  'atx': { lat: 30.2672, lng: -97.7431, label: 'Austin, TX', radiusMi: 45 },
  'sofla': { lat: 26.0112, lng: -80.1495, label: 'South Florida', radiusMi: 50 },
  'south florida': { lat: 26.0112, lng: -80.1495, label: 'South Florida', radiusMi: 50 },
  'tampa bay': { lat: 27.9506, lng: -82.4572, label: 'Tampa Bay, FL', radiusMi: 45 },
  'philly': { lat: 39.9526, lng: -75.1652, label: 'Philadelphia, PA', radiusMi: 45 },
  'chicagoland': { lat: 41.8781, lng: -87.6298, label: 'Chicagoland', radiusMi: 60 },
  'dmv': { lat: 38.9072, lng: -77.0369, label: 'Washington DC / Maryland / Virginia', radiusMi: 50 },
  'dc': { lat: 38.9072, lng: -77.0369, label: 'Washington, DC', radiusMi: 50 },
  'twin cities': { lat: 44.9537, lng: -93.1899, label: 'Minneapolis-St. Paul, MN', radiusMi: 45 },
  'new england': { lat: 41.824, lng: -71.4128, label: 'New England', radiusMi: 85 },
  'nola': { lat: 29.9511, lng: -90.0715, label: 'New Orleans, LA', radiusMi: 55 },
  'black hawk': { lat: 39.7969, lng: -105.4939, label: 'Black Hawk, CO', radiusMi: 40 },
  'biloxi': { lat: 30.396, lng: -88.8853, label: 'Biloxi, MS', radiusMi: 40 },
  'tunica': { lat: 34.6845, lng: -90.3829, label: 'Tunica, MS', radiusMi: 50 },
  'tahoe': { lat: 39.0968, lng: -120.0324, label: 'Lake Tahoe', radiusMi: 50 },
  'scottsdale': { lat: 33.4942, lng: -111.9261, label: 'Scottsdale, AZ', radiusMi: 40 },
};

// 3-digit US ZIP Sectional Center Facility (SCF) centroids for major US metros & poker hubs.
// Allows instant offline/zero-latency 5-digit ZIP search without external geocoding calls.
const ZIP3_CENTROIDS = {
  // New England & Northeast
  '010': [42.10, -72.59, 'Western MA'], '018': [42.63, -71.31, 'Lowell, MA'], '021': [42.36, -71.06, 'Boston, MA'],
  '028': [41.70, -71.45, 'Rhode Island'], '029': [41.82, -71.41, 'Providence, RI'],
  '030': [42.88, -71.32, 'Southern NH'], '031': [42.99, -71.45, 'Manchester, NH'], '038': [43.07, -70.76, 'Portsmouth, NH'],
  '060': [41.76, -72.68, 'Hartford, CT'], '061': [41.76, -72.67, 'Hartford, CT'], '063': [41.45, -72.09, 'SE Connecticut'],
  '064': [41.40, -72.90, 'New Haven, CT'], '065': [41.31, -72.92, 'New Haven, CT'], '068': [41.14, -73.40, 'Stamford, CT'],
  '070': [40.78, -74.20, 'Northern NJ'], '071': [40.74, -74.17, 'Newark, NJ'], '073': [40.72, -74.07, 'Jersey City, NJ'],
  '080': [39.85, -74.95, 'South Jersey, NJ'], '082': [39.32, -74.60, 'Atlantic County, NJ'], '084': [39.36, -74.42, 'Atlantic City, NJ'],
  '100': [40.75, -73.98, 'New York, NY'], '104': [40.85, -73.87, 'Bronx, NY'], '112': [40.65, -73.95, 'Brooklyn, NY'],
  '113': [40.75, -73.83, 'Queens, NY'], '117': [40.80, -73.20, 'Long Island, NY'], '122': [42.65, -73.76, 'Albany, NY'],
  '130': [43.05, -76.15, 'Syracuse, NY'], '132': [43.05, -76.15, 'Syracuse, NY'], '142': [42.89, -78.88, 'Buffalo, NY'],
  '152': [40.44, -80.00, 'Pittsburgh, PA'], '171': [40.27, -76.89, 'Harrisburg, PA'], '180': [40.62, -75.37, 'Lehigh Valley, PA'],
  '190': [40.06, -75.08, 'Philadelphia Suburbs, PA'], '191': [39.95, -75.17, 'Philadelphia, PA'], '198': [39.74, -75.55, 'Wilmington, DE'],
  // Mid-Atlantic & South
  '200': [38.90, -77.04, 'Washington, DC'], '207': [38.85, -76.90, 'Prince Georges, MD'], '208': [39.08, -77.15, 'Montgomery, MD'],
  '210': [39.18, -76.70, 'Anne Arundel, MD'], '212': [39.29, -76.61, 'Baltimore, MD'], '220': [38.85, -77.30, 'Northern VA'],
  '222': [38.88, -77.10, 'Arlington, VA'], '232': [37.54, -77.44, 'Richmond, VA'], '253': [38.35, -81.63, 'Charleston, WV'],
  '282': [35.23, -80.84, 'Charlotte, NC'], '287': [35.48, -83.31, 'Cherokee / Western NC'],
  '303': [33.75, -84.39, 'Atlanta, GA'],
  // Florida
  '322': [30.33, -81.66, 'Jacksonville, FL'], '325': [30.42, -87.22, 'Pensacola, FL'], '327': [28.70, -81.35, 'Central FL'],
  '328': [28.54, -81.38, 'Orlando, FL'], '329': [28.10, -80.65, 'Space Coast, FL'], '330': [26.01, -80.20, 'Hollywood / Broward, FL'],
  '331': [25.77, -80.22, 'Miami, FL'], '333': [26.12, -80.14, 'Fort Lauderdale, FL'], '334': [26.68, -80.09, 'Palm Beach, FL'],
  '335': [27.95, -82.30, 'Tampa Suburbs, FL'], '336': [27.96, -82.46, 'Tampa, FL'], '337': [27.82, -82.70, 'St. Petersburg, FL'],
  '339': [26.56, -81.87, 'Fort Myers, FL'], '341': [26.14, -81.79, 'Naples, FL'], '342': [27.34, -82.53, 'Sarasota, FL'],
  '347': [28.30, -81.45, 'Kissimmee, FL'],
  // Midwest
  '372': [36.16, -86.78, 'Nashville, TN'], '381': [35.15, -90.05, 'Memphis, TN'], '395': [30.40, -88.89, 'Biloxi / Gulfport, MS'],
  '402': [38.25, -85.76, 'Louisville, KY'], '432': [39.96, -83.00, 'Columbus, OH'], '441': [41.50, -81.69, 'Cleveland, OH'],
  '452': [39.10, -84.51, 'Cincinnati, OH'], '462': [39.77, -86.16, 'Indianapolis, IN'], '463': [41.55, -87.35, 'NW Indiana'],
  '480': [42.50, -83.15, 'Metro Detroit, MI'], '481': [42.28, -83.50, 'Ann Arbor / West Detroit, MI'], '482': [42.33, -83.05, 'Detroit, MI'],
  '495': [42.96, -85.66, 'Grand Rapids, MI'], '503': [41.59, -93.62, 'Des Moines, IA'], '532': [43.04, -87.91, 'Milwaukee, WI'],
  '551': [44.95, -93.09, 'St. Paul, MN'], '553': [44.85, -93.55, 'SW Twin Cities, MN'], '554': [44.98, -93.27, 'Minneapolis, MN'],
  '600': [42.15, -87.95, 'North Chicagoland, IL'], '601': [41.90, -88.10, 'West Chicagoland, IL'], '604': [41.55, -87.85, 'South Chicagoland, IL'],
  '605': [41.78, -88.15, 'Naperville / Aurora, IL'], '606': [41.88, -87.63, 'Chicago, IL'], '631': [38.63, -90.20, 'St. Louis, MO'],
  '641': [39.10, -94.58, 'Kansas City, MO'], '681': [41.26, -95.93, 'Omaha, NE'],
  // South Central & Texas
  '701': [29.95, -90.07, 'New Orleans, LA'], '706': [30.23, -93.22, 'Lake Charles, LA'], '708': [30.45, -91.19, 'Baton Rouge, LA'],
  '711': [32.52, -93.75, 'Shreveport, LA'], '731': [35.47, -97.52, 'Oklahoma City, OK'], '734': [34.00, -97.14, 'Southern Oklahoma'],
  '741': [36.15, -95.99, 'Tulsa, OK'], '747': [33.99, -96.38, 'Durant / SE Oklahoma'],
  '750': [33.05, -96.80, 'North Dallas, TX'], '752': [32.78, -96.80, 'Dallas, TX'], '760': [32.75, -97.10, 'Arlington / DFW, TX'],
  '761': [32.75, -97.33, 'Fort Worth, TX'], '770': [29.76, -95.40, 'Houston, TX'], '773': [30.15, -95.45, 'North Houston, TX'],
  '774': [29.70, -95.75, 'West Houston, TX'], '775': [29.55, -95.10, 'SE Houston, TX'],
  '782': [29.42, -98.49, 'San Antonio, TX'], '786': [30.45, -97.70, 'Austin Metro, TX'], '787': [30.27, -97.74, 'Austin, TX'],
  '799': [31.76, -106.49, 'El Paso, TX'],
  // Mountain & Southwest
  '802': [39.74, -104.99, 'Denver, CO'], '804': [39.75, -105.50, 'Black Hawk / Front Range, CO'], '809': [38.83, -104.82, 'Colorado Springs, CO'],
  '841': [40.76, -111.89, 'Salt Lake City, UT'], '850': [33.45, -112.07, 'Phoenix, AZ'], '852': [33.48, -111.88, 'Scottsdale / Tempe, AZ'],
  '853': [33.55, -112.25, 'West Phoenix, AZ'], '857': [32.22, -110.97, 'Tucson, AZ'], '871': [35.08, -106.65, 'Albuquerque, NM'],
  '890': [36.04, -115.05, 'Henderson / Clark County, NV'], '891': [36.14, -115.16, 'Las Vegas, NV'],
  '894': [39.30, -119.70, 'Northern Nevada / Tahoe'], '895': [39.53, -119.81, 'Reno, NV'],
  // West Coast
  '900': [34.05, -118.25, 'Los Angeles, CA'], '902': [33.94, -118.30, 'LA South Bay, CA'], '906': [33.88, -118.06, 'SE Los Angeles, CA'],
  '907': [33.83, -118.18, 'Long Beach / Hawaiian Gardens, CA'], '908': [33.77, -118.19, 'Long Beach, CA'],
  '910': [34.15, -118.13, 'Pasadena / SGV, CA'], '913': [34.20, -118.55, 'San Fernando Valley, CA'],
  '917': [34.07, -117.75, 'Inland Empire West, CA'], '920': [33.15, -117.20, 'North San Diego, CA'],
  '921': [32.72, -117.16, 'San Diego, CA'], '922': [33.78, -116.40, 'Palm Springs / Coachella, CA'],
  '923': [34.15, -117.30, 'San Bernardino, CA'], '925': [33.70, -117.20, 'Riverside / Temecula, CA'],
  '926': [33.65, -117.85, 'Orange County, CA'], '928': [33.84, -117.91, 'Anaheim / OC, CA'],
  '937': [36.74, -119.79, 'Fresno, CA'], '940': [37.55, -122.30, 'SF Peninsula, CA'], '941': [37.77, -122.42, 'San Francisco, CA'],
  '945': [37.80, -122.05, 'East Bay, CA'], '946': [37.80, -122.27, 'Oakland, CA'], '949': [38.10, -122.60, 'Marin / Sonoma, CA'],
  '950': [37.30, -121.95, 'Silicon Valley, CA'], '951': [37.34, -121.89, 'San Jose, CA'], '954': [38.44, -122.71, 'Santa Rosa, CA'],
  '956': [38.68, -121.30, 'Sacramento Metro, CA'], '958': [38.58, -121.49, 'Sacramento, CA'],
  '972': [45.52, -122.68, 'Portland, OR'], '980': [47.55, -122.20, 'Seattle Metro, WA'], '981': [47.61, -122.33, 'Seattle, WA'],
  '984': [47.25, -122.44, 'Tacoma, WA'], '992': [47.66, -117.43, 'Spokane, WA'],
};

/**
 * Resolve a raw user search string into normalized alias rewrites and/or geo coordinates.
 * Never throws; always returns a deterministic plain object.
 */
export function resolvePokerSearchQuery(rawQuery) {
  const original = String(rawQuery || '').trim();
  if (!original) {
    return {
      original: '',
      normalizedQuery: '',
      rewrittenSearch: '',
      aliasMatched: null,
      geoHint: null,
      zipMatched: null,
      airportMatched: null,
      metroMatched: null,
    };
  }

  const lower = original.toLowerCase().replace(/\s+/g, ' ');

  // 1. Check 5-digit US ZIP code (e.g. "89109" or "89109-1234")
  const zipMatch = original.match(/^(\d{5})(?:-\d{4})?$/);
  if (zipMatch) {
    const zip5 = zipMatch[1];
    const prefix3 = zip5.slice(0, 3);
    const hit = ZIP3_CENTROIDS[prefix3];
    if (hit) {
      return {
        original,
        normalizedQuery: zip5,
        rewrittenSearch: '',
        aliasMatched: null,
        geoHint: { lat: hit[0], lng: hit[1], label: `ZIP ${zip5} (${hit[2]})`, radiusMi: 50 },
        zipMatched: zip5,
        airportMatched: null,
        metroMatched: null,
      };
    }
  }

  // 2. Check Airport IATA code ("LAS", "near LAX", "airport MIA")
  const airportMatch = original.match(/^(?:(?:near|by|around|airport)\s+)?([A-Za-z]{3})(?:\s+airport)?$/i);
  if (airportMatch) {
    const code = airportMatch[1].toUpperCase();
    const airport = POKER_AIRPORT_COORDS[code];
    if (airport) {
      return {
        original,
        normalizedQuery: code,
        rewrittenSearch: '',
        aliasMatched: null,
        geoHint: { ...airport },
        zipMatched: null,
        airportMatched: code,
        metroMatched: null,
      };
    }
  }

  // 3. Check Metro / Region nickname ("vegas", "ac", "dfw", "sofla", "philly")
  const strippedNear = lower.replace(/^(?:near|in|around)\s+/, '');
  if (POKER_METRO_ALIASES[strippedNear]) {
    const metro = POKER_METRO_ALIASES[strippedNear];
    return {
      original,
      normalizedQuery: strippedNear,
      rewrittenSearch: '',
      aliasMatched: null,
      geoHint: { ...metro },
      zipMatched: null,
      airportMatched: null,
      metroMatched: strippedNear,
    };
  }

  // 4. Check Poker Room Nickname / Rebrand Alias ("the bike", "ballys", "tch", "the lodge")
  if (POKER_ROOM_ALIASES[lower]) {
    const target = POKER_ROOM_ALIASES[lower];
    return {
      original,
      normalizedQuery: lower,
      rewrittenSearch: target,
      aliasMatched: { from: original, to: target },
      geoHint: null,
      zipMatched: null,
      airportMatched: null,
      metroMatched: null,
    };
  }

  return {
    original,
    normalizedQuery: lower,
    rewrittenSearch: original,
    aliasMatched: null,
    geoHint: null,
    zipMatched: null,
    airportMatched: null,
    metroMatched: null,
  };
}

function quickHaversineMiles(lat1, lng1, lat2, lng2) {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Zero-result self-healing fallback: returns the closest venues to a geoHint
 * or highest-trust venues when a user query returns 0 matches.
 */
export function findNearestFallbackVenues(venues, geoHint, limit = 6) {
  const list = Array.isArray(venues) ? venues : [];
  if (list.length === 0) return [];
  const cap = Math.max(1, Math.min(20, Number(limit) || 6));

  if (geoHint && Number.isFinite(Number(geoHint.lat)) && Number.isFinite(Number(geoHint.lng))) {
    const lat = Number(geoHint.lat);
    const lng = Number(geoHint.lng);
    return list
      .filter((v) => Number.isFinite(Number(v?.latitude)) && Number.isFinite(Number(v?.longitude)))
      .map((v) => ({
        ...v,
        distance_mi: Math.round(quickHaversineMiles(lat, lng, Number(v.latitude), Number(v.longitude)) * 10) / 10,
      }))
      .sort((a, b) => a.distance_mi - b.distance_mi)
      .slice(0, cap);
  }

  return [...list]
    .sort((a, b) => Number(b?.trust_score || 0) - Number(a?.trust_score || 0))
    .slice(0, cap);
}
