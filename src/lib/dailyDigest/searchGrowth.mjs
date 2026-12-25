/**
 * Search Growth: where new players came from, once a month.
 *
 * On the first of the month (the digest for the last day of the month before)
 * it counts the real people who signed up in the 30 days to that morning, by
 * how they found us: Google, AI assistants, Bing, player links, campaigns.
 * Those counts are saved with the digest, and the next month's are set beside
 * them. Counts only: no name, email or id is read into the digest. Google's
 * ranking positions are not here, because only Search Console has them.
 *
 * It rides the daily digest's own run, so there is no schedule to forget. A
 * card, never a Needs Your Attention item, and never able to stop the digest.
 */
import { summarizeSignupAttribution } from '../acquisition/attributionSummary.mjs';

const WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
const CHANNELS = Object.freeze([
  ['organic_google', 'Google Search'],
  ['organic_ai', 'AI Assistants'],
  ['organic_bing', 'Bing Search'],
  ['referral', 'Player And Site Links'],
  ['paid_or_utm', 'Campaigns And Social Posts'],
  ['direct', 'Direct Or Unknown'],
]);
const ENGINE_NAMES = Object.freeze({ chatgpt: 'ChatGPT', perplexity: 'Perplexity', claude: 'Claude', gemini: 'Gemini', copilot: 'Copilot', grok: 'Grok', meta_ai: 'Meta AI', other_ai: 'Other' });
const SEARCH_CHANNELS = Object.freeze(['organic_google', 'organic_ai', 'organic_bing']);
const int = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');
const nextDay = (day) => new Date(Date.parse(`${day}T12:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

/** True for the last day of a month, whose digest is sent on the first. */
export function isSearchGrowthDay(day) {
  return /^\d{4}-\d\d-\d\d$/.test(String(day)) && nextDay(day).endsWith('-01');
}

function lastDayOfPreviousMonth(day) {
  return new Date(Date.parse(`${day.slice(0, 7)}-01T12:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

/** The counts of one 30 day window. A search landing is a page a search or an AI answer opened. */
export function countSearchGrowth(data) {
  const users = Array.isArray(data?.users) ? data.users : [];
  const all = summarizeSignupAttribution(users);
  const fromSearch = users.filter((user) => {
    const one = summarizeSignupAttribution([user]).channels;
    return SEARCH_CHANNELS.some((channel) => one[channel] > 0);
  });
  return {
    total: all.totalSignups,
    channels: all.channels,
    ai_engines: all.aiEngines,
    search_pages: summarizeSignupAttribution(fromSearch, { topLimit: 5 }).landingPages,
  };
}

export async function loadSearchGrowth(sb, day, { now = Date.now() } = {}) {
  if (!isSearchGrowthDay(day)) return null;
  // The report counts back from this moment, so an old day run again by hand
  // would show today's players under last month's name.
  if (now - Date.parse(`${nextDay(day)}T12:00:00Z`) > 2 * DAY_MS) return null;
  try {
    const { data, error } = await sb.rpc('fn_real_human_signup_activity', { p_window_days: WINDOW_DAYS, p_recent_limit: 1 });
    if (error) return { error: error.message };
    if (!data?.counts) return { error: 'Report unavailable' };
    const current = countSearchGrowth(data);
    const before = await sb.from('sp_daily_digest_runs').select('digest').eq('day', lastDayOfPreviousMonth(day)).maybeSingle();
    const saved = before.error ? null : before.data?.digest?.search_growth;
    return {
      window_days: WINDOW_DAYS,
      ...current,
      prior_total: Number.isFinite(Number(data.counts.prior_7d)) ? Number(data.counts.prior_7d) : null,
      prior: saved?.channels ? { channels: saved.channels } : null,
    };
  } catch (error) { return { error: String(error?.message || error) }; }
}

const known = (value, when) => (value === null || value === undefined ? '' : `${int(value)} ${when}`);

/** [label, value, detail, red] rows; none on any other day. */
export function searchGrowthRows(digest) {
  const growth = digest?.search_growth;
  if (!growth) return [];
  if (growth.error) return [['Search Growth', 'Unavailable', String(growth.error).slice(0, 160), true]];
  const rows = [['New Players', int(growth.total), known(growth.prior_total, 'In The 30 Days Before'), false]];
  for (const [key, label] of CHANNELS) {
    const engines = key === 'organic_ai'
      ? Object.entries(growth.ai_engines || {}).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${ENGINE_NAMES[name] || 'Other'} ${int(count)}`).join(', ')
      : '';
    rows.push([label, int(growth.channels?.[key]), [known(growth.prior?.channels?.[key], 'Last Month'), engines].filter(Boolean).join(' · '), false]);
  }
  const pages = (growth.search_pages || []).map((page) => `${page.path} (${int(page.count)})`).join(', ');
  rows.push(['Pages That Won Them', int((growth.search_pages || []).length), pages || 'No Search Signup Recorded Its First Page', false]);
  return rows;
}
