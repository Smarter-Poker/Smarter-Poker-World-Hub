/**
 * Per-partner credit latency against that partner's own baseline.
 *
 * Latency is minutes from a player's first start of a task to the matching
 * credit. A partner with too few credits has no baseline, so a slowdown is
 * not claimed. Silence and rate drop stay in postbackHealth.mjs.
 */

export const LATENCY_BASELINE_DAYS = 14;
export const LATENCY_LOOKBACK_MS = 24 * 3_600_000;
export const MIN_LATENCY_SAMPLES = 5;
export const LATENCY_SLOWDOWN_RATIO = 2;

const FIRST_PARTY = new Set(['smarter', 'smarterpoker']);

const stamp = (value) => {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : null;
};

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function offerKey(provider, offerId) {
  const p = String(provider || '').trim().toLowerCase();
  const raw = String(offerId || '').trim();
  const id = p && raw.toLowerCase().startsWith(`${p}:`) ? raw.slice(p.length + 1) : raw;
  return p && id ? `${p}|${id}` : '';
}

/** Minutes from first start to credit, one sample per player and offer. */
export function creditLatencySamples(activityRows = []) {
  const starts = new Map();
  const samples = [];
  const ordered = [...(Array.isArray(activityRows) ? activityRows : [])].sort(
    (a, b) => (stamp(a?.created_at) || 0) - (stamp(b?.created_at) || 0),
  );
  for (const row of ordered) {
    const provider = String(row?.provider || '').trim().toLowerCase();
    const player = String(row?.user_id || '').trim();
    const key = `${player}|${offerKey(provider, row?.offer_id)}`;
    const at = stamp(row?.created_at);
    if (!provider || !player || !key || at === null) continue;
    const event = String(row?.event || '').trim();
    if (event === 'start' || event === 'click') {
      if (!starts.has(key)) starts.set(key, at);
      continue;
    }
    if (event !== 'credit' && event !== 'completion' && event !== 'payout') continue;
    if (!(Number(row?.diamonds) > 0)) continue;
    const started = starts.get(key);
    const seconds = Number(row?.duration_seconds);
    let minutes = null;
    if (Number.isFinite(seconds) && seconds > 0) minutes = seconds / 60;
    else if (started) minutes = (at - started) / 60_000;
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 10080) continue;
    samples.push({ provider, at, minutes });
  }
  return samples;
}

export function buildPostbackLatency({
  activityRows = [],
  providers = [],
  now = Date.now(),
} = {}) {
  const nowMs = typeof now === 'number' ? now : Date.parse(now) || Date.now();
  const lookbackStart = nowMs - LATENCY_LOOKBACK_MS;
  const baselineStart = nowMs - LATENCY_BASELINE_DAYS * 24 * 3_600_000;
  const samples = creditLatencySamples(activityRows);
  const partnerIds = (Array.isArray(providers) ? providers : [])
    .map((item) => String(item?.id || item || '').trim().toLowerCase())
    .filter((id) => id && !FIRST_PARTY.has(id));

  const byProvider = partnerIds.map((provider) => {
    const mine = samples.filter((row) => row.provider === provider);
    const recent = mine.filter((row) => row.at >= lookbackStart && row.at <= nowMs).map((row) => row.minutes);
    const baseline = mine.filter((row) => row.at >= baselineStart && row.at < lookbackStart).map((row) => row.minutes);
    const recentMedian = median(recent);
    const baselineMedian = median(baseline);
    const hasBaseline = baseline.length >= MIN_LATENCY_SAMPLES && baselineMedian !== null;
    let status = 'ok';
    if (!hasBaseline) status = 'no_baseline';
    else if (recent.length >= MIN_LATENCY_SAMPLES && recentMedian > baselineMedian * LATENCY_SLOWDOWN_RATIO) {
      status = 'slow';
    } else if (recent.length === 0 && baseline.length >= MIN_LATENCY_SAMPLES) {
      const recentStarts = (Array.isArray(activityRows) ? activityRows : []).some((row) => (
        String(row?.provider || '').trim().toLowerCase() === provider
        && (row?.event === 'start' || row?.event === 'click')
        && (stamp(row?.created_at) || 0) >= lookbackStart
      ));
      if (recentStarts) status = 'credits_stopped';
    }
    return {
      provider,
      status,
      recentSamples: recent.length,
      baselineSamples: baseline.length,
      recentMedianMinutes: recentMedian === null ? null : Math.round(recentMedian * 10) / 10,
      baselineMedianMinutes: baselineMedian === null ? null : Math.round(baselineMedian * 10) / 10,
    };
  });

  return {
    readAt: new Date(nowMs).toISOString(),
    byProvider,
    slow: byProvider.filter((row) => row.status === 'slow').map((row) => row.provider),
    creditsStopped: byProvider.filter((row) => row.status === 'credits_stopped').map((row) => row.provider),
    problems: byProvider.filter((row) => row.status === 'slow' || row.status === 'credits_stopped'),
  };
}
