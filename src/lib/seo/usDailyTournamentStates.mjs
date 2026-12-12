/**
 * Canonical U.S. State Metadata & Live Nightly/Daily Poker Tournament Loaders
 * Shared by /daily-tournaments, /daily-tournaments/[state], /api/ai/daily-tournaments,
 * and sitemap-tournaments.xml.
 */

export const US_STATE_REGISTRY = [
  { code: 'AL', slug: 'alabama', name: 'Alabama' },
  { code: 'AK', slug: 'alaska', name: 'Alaska' },
  { code: 'AZ', slug: 'arizona', name: 'Arizona' },
  { code: 'AR', slug: 'arkansas', name: 'Arkansas' },
  { code: 'CA', slug: 'california', name: 'California' },
  { code: 'CO', slug: 'colorado', name: 'Colorado' },
  { code: 'CT', slug: 'connecticut', name: 'Connecticut' },
  { code: 'DE', slug: 'delaware', name: 'Delaware' },
  { code: 'DC', slug: 'district-of-columbia', name: 'District Of Columbia' },
  { code: 'FL', slug: 'florida', name: 'Florida' },
  { code: 'GA', slug: 'georgia', name: 'Georgia' },
  { code: 'HI', slug: 'hawaii', name: 'Hawaii' },
  { code: 'ID', slug: 'idaho', name: 'Idaho' },
  { code: 'IL', slug: 'illinois', name: 'Illinois' },
  { code: 'IN', slug: 'indiana', name: 'Indiana' },
  { code: 'IA', slug: 'iowa', name: 'Iowa' },
  { code: 'KS', slug: 'kansas', name: 'Kansas' },
  { code: 'KY', slug: 'kentucky', name: 'Kentucky' },
  { code: 'LA', slug: 'louisiana', name: 'Louisiana' },
  { code: 'ME', slug: 'maine', name: 'Maine' },
  { code: 'MD', slug: 'maryland', name: 'Maryland' },
  { code: 'MA', slug: 'massachusetts', name: 'Massachusetts' },
  { code: 'MI', slug: 'michigan', name: 'Michigan' },
  { code: 'MN', slug: 'minnesota', name: 'Minnesota' },
  { code: 'MS', slug: 'mississippi', name: 'Mississippi' },
  { code: 'MO', slug: 'missouri', name: 'Missouri' },
  { code: 'MT', slug: 'montana', name: 'Montana' },
  { code: 'NE', slug: 'nebraska', name: 'Nebraska' },
  { code: 'NV', slug: 'nevada', name: 'Nevada' },
  { code: 'NH', slug: 'new-hampshire', name: 'New Hampshire' },
  { code: 'NJ', slug: 'new-jersey', name: 'New Jersey' },
  { code: 'NM', slug: 'new-mexico', name: 'New Mexico' },
  { code: 'NY', slug: 'new-york', name: 'New York' },
  { code: 'NC', slug: 'north-carolina', name: 'North Carolina' },
  { code: 'ND', slug: 'north-dakota', name: 'North Dakota' },
  { code: 'OH', slug: 'ohio', name: 'Ohio' },
  { code: 'OK', slug: 'oklahoma', name: 'Oklahoma' },
  { code: 'OR', slug: 'oregon', name: 'Oregon' },
  { code: 'PA', slug: 'pennsylvania', name: 'Pennsylvania' },
  { code: 'RI', slug: 'rhode-island', name: 'Rhode Island' },
  { code: 'SC', slug: 'south-carolina', name: 'South Carolina' },
  { code: 'SD', slug: 'south-dakota', name: 'South Dakota' },
  { code: 'TN', slug: 'tennessee', name: 'Tennessee' },
  { code: 'TX', slug: 'texas', name: 'Texas' },
  { code: 'UT', slug: 'utah', name: 'Utah' },
  { code: 'VT', slug: 'vermont', name: 'Vermont' },
  { code: 'VA', slug: 'virginia', name: 'Virginia' },
  { code: 'WA', slug: 'washington', name: 'Washington' },
  { code: 'WV', slug: 'west-virginia', name: 'West Virginia' },
  { code: 'WI', slug: 'wisconsin', name: 'Wisconsin' },
  { code: 'WY', slug: 'wyoming', name: 'Wyoming' },
];

// States with active verified live nightly/daily poker schedules in venue_daily_tournaments
export const ACTIVE_DAILY_TOURNAMENT_STATE_CODES = [
  'NV', 'CA', 'WA', 'TX', 'FL', 'MI', 'OR', 'AZ', 'PA', 'OH',
  'MN', 'CO', 'MD', 'VA', 'IL', 'OK', 'NJ', 'KY', 'IN', 'MS',
  'SD', 'IA', 'NC', 'NY', 'NH', 'CT', 'MO', 'MT', 'NM', 'LA',
  'MA', 'KS', 'ND', 'WV', 'WI', 'RI', 'GA', 'WY',
];

const BY_SLUG = new Map(US_STATE_REGISTRY.map((s) => [s.slug, s]));
const BY_CODE = new Map(US_STATE_REGISTRY.map((s) => [s.code, s]));

export function findUsStateByParam(raw) {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  if (BY_SLUG.has(clean)) return BY_SLUG.get(clean);
  const upper = clean.toUpperCase();
  if (BY_CODE.has(upper)) return BY_CODE.get(upper);
  return null;
}

export function getActiveDailyTournamentStates() {
  return ACTIVE_DAILY_TOURNAMENT_STATE_CODES
    .map((code) => BY_CODE.get(code))
    .filter(Boolean);
}

export function dailyTournamentsStatePath(stateOrCode) {
  const entry = typeof stateOrCode === 'string'
    ? findUsStateByParam(stateOrCode)
    : stateOrCode;
  return entry ? `/daily-tournaments/${entry.slug}` : '/daily-tournaments';
}

export function formatVenueTypeLabel(rawType) {
  if (!rawType) return 'Poker Room';
  const normalized = String(rawType).trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (normalized === 'casino') return 'Casino Poker Room';
  if (normalized === 'card room') return 'Card Room';
  if (normalized === 'poker club') return 'Poker Club';
  if (normalized === 'charity') return 'Charity Room';
  if (normalized === 'home game') return 'Home Game';
  return normalized.replace(/\b\w/g, (c) => c.toUpperCase());
}
