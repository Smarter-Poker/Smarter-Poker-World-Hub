/**
 * GET /api/offerwalls/feed
 * One signed-in feed of every enabled offerwall adapter.
 * Ledger and activity reads use the player's own session, because the
 * service role cannot select those tables.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { readDailyCap } from '../../../src/lib/offerwall/money.mjs';
import { loadProviderOffers, presentFeed } from '../../../src/lib/offerwall/feed/aggregate.mjs';

function chicagoDate(value) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

function userClient(token) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );
}

async function readActivity(supabase, userId) {
  const { data, error } = await supabase
    .from('offerwall_user_activity')
    .select('provider, offer_id, event, diamonds, title, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) {
    console.warn('[offerwall] activity read failed', error.message);
    return [];
  }
  return data || [];
}

async function earnedToday(supabase, userId) {
  const since = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
  const today = chicagoDate(new Date());
  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('diamonds, kind, status, created_at')
    .eq('user_id', userId)
    .eq('kind', 'credit')
    .eq('status', 'credited')
    .gte('created_at', since)
    .limit(500);
  if (error) {
    console.warn('[offerwall] daily earn read failed', error.message);
    return 0;
  }
  let total = 0;
  for (const row of data || []) {
    if (chicagoDate(new Date(row.created_at)) !== today) continue;
    total += Number(row.diamonds) || 0;
  }
  return Math.max(0, total);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwalls/feed'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ error: 'Account Id Cannot Be Used With Offerwalls' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const reader = userClient(token);
  const loaded = await loadProviderOffers({ req, userId: stableId, env: process.env });
  const events = await readActivity(reader, stableId);
  const earned = await earnedToday(reader, stableId);
  const sort = String(req.query.sort || 'rate');
  const category = String(req.query.category || '');
  const feed = presentFeed({
    offers: loaded.offers,
    providers: loaded.providers,
    events,
    earnedToday: earned,
    dailyCap: readDailyCap(process.env),
    sort,
    category,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ userId: stableId, ...feed });
}
