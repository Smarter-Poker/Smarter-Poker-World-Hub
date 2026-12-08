/**
 * Multi-Currency Formatting for US & International Poker Tours / Series.
 * Supports USD, CAD, EUR, GBP, and AUD without assuming "$" for non-US stops.
 */

const CURRENCY_SYMBOLS = {
  USD: '$',
  CAD: 'CA$',
  EUR: '€',
  GBP: '£',
  AUD: 'A$',
};

const CANADA_TOKENS = /\b(canada|ontario|quebec|british columbia|alberta|montreal|toronto|vancouver|calgary|niagara falls,\s*on|playground poker|kahnawake|winnipeg|edmonton|ottawa)\b/i;
const CANADA_PROVINCES = new Set(['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE']);
const EURO_TOKENS = /\b(monte carlo|monaco|barcelona|prague|paris|malta|dublin|cyprus|rozvadov|madrid|vienna|amsterdam|berlin|italy|spain|france|germany|ireland|czech|ept\b|wsope|wsop europe|€|eur)\b/i;
const GBP_TOKENS = /\b(london|nottingham|manchester|edinburgh|birmingham|united kingdom|england|scotland|wales|ukipt|£|gbp)\b/i;
const AUD_TOKENS = /\b(melbourne|sydney|gold coast|brisbane|perth|australia|aussie millions|aud)\b/i;

export function inferCurrencyForEvent(item) {
  if (!item || typeof item !== 'object') return 'USD';
  const explicit = String(item.currency || item.buy_in_currency || '').trim().toUpperCase();
  if (explicit && CURRENCY_SYMBOLS[explicit]) return explicit;

  const state = String(item.state || '').trim().toUpperCase();
  const country = String(item.country || '').trim().toUpperCase();
  const blob = [
    item.name,
    item.series_name,
    item.stop_name,
    item.venue,
    item.venue_name,
    item.city,
    item.location,
    item.tour,
    item.tour_code,
    item.country,
  ].filter(Boolean).join(' ');

  if (country === 'CA' || country === 'CANADA' || (CANADA_PROVINCES.has(state) && !/\b(oregon|oklahoma|ohio)\b/i.test(blob) && (state !== 'ON' || /canada|toronto|niagara|ottawa|ontario|fallsview|caesars windsor|woodbine|great canadian/i.test(blob)))) {
    if (country === 'CA' || country === 'CANADA' || CANADA_TOKENS.test(blob)) return 'CAD';
  }
  if (CANADA_TOKENS.test(blob)) return 'CAD';
  if (country === 'GB' || country === 'UK' || GBP_TOKENS.test(blob)) return 'GBP';
  if (country === 'AU' || AUD_TOKENS.test(blob)) return 'AUD';
  if (EURO_TOKENS.test(blob)) return 'EUR';
  return 'USD';
}

export function formatPokerMoney(amount, options = {}) {
  const {
    currency = 'USD',
    compact = false,
    freeLabel = 'Free',
    emptyLabel = 'N/A',
  } = options;
  if (amount === null || amount === undefined || amount === '') return emptyLabel;
  const num = Number(amount);
  if (!Number.isFinite(num)) return emptyLabel;
  if (num === 0) return freeLabel;
  const sym = CURRENCY_SYMBOLS[String(currency || 'USD').toUpperCase()] || '$';
  if (compact) {
    if (Math.abs(num) >= 1_000_000) {
      const m = num / 1_000_000;
      return `${sym}${Number.isInteger(m) ? m : m.toFixed(1)}M`;
    }
    if (Math.abs(num) >= 1_000) {
      const k = num / 1_000;
      return `${sym}${Number.isInteger(k) ? k : Math.round(k)}K`;
    }
  }
  return `${sym}${Math.round(num).toLocaleString('en-US')}`;
}
