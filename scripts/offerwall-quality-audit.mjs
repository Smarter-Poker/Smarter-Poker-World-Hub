#!/usr/bin/env node
/**
 * Pull current offerwall inventory and write a before/after quality report.
 * Never prints secret values. Reads process.env only.
 *
 * Usage:
 *   node scripts/offerwall-quality-audit.mjs [--out path]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeOgadsOffers, ogadsCategory, ogadsEndpoint } from '../src/lib/offerwall/ogads.mjs';
import { normalizeAdmantumOffers } from '../src/lib/offerwall/admantumOffers.mjs';
import { OFFERWALL_PROVIDERS, visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import {
  evaluateOfferQuality,
  filterOffersByQuality,
  iframeWallMayBeShown,
} from '../src/lib/offerwall/qualityGate.mjs';

const SECRET_ENV = /(_KEY|_SECRET|_TOKEN|_HASH|PASSWORD|PRIVATE)/i;

function envPresent(env, name) {
  return typeof env[name] === 'string' && env[name].trim() !== '';
}

function redact(value) {
  const text = String(value || '');
  if (!text) return '';
  if (text.length <= 8) return '[set]';
  return '[set]';
}

function envReport(env) {
  const names = [
    'OGADS_API_KEY', 'OGADS_AFFILIATE_ID', 'OGADS_API_ENDPOINT',
    'REWARDTYM_PARTNER_ID', 'REWARDTYM_WEBHOOK_SECRET',
    'ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY',
    'OFFERWALLGG_PUBLIC_KEY', 'OFFERWALLGG_SECRET_KEY', 'OFFERWALLGG_PLACEMENT_ID',
    'RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET', 'RAPIDOREACH_ENABLED',
    'OFFERWALL_USER_SHARE', 'OFFERWALL_DAILY_DIAMOND_CAP',
  ];
  const report = {};
  for (const name of names) {
    report[name] = envPresent(env, name) ? (SECRET_ENV.test(name) ? redact(env[name]) : 'set') : 'unset';
  }
  return report;
}

async function fetchOgadsOffers(env, fetchImpl = fetch) {
  const endpoint = ogadsEndpoint(env);
  if (!endpoint || !envPresent(env, 'OGADS_API_KEY')) {
    return { ok: false, error: 'ogads_env_missing', offers: [] };
  }
  const url = new URL(endpoint);
  url.searchParams.set('ip', '8.8.8.8');
  url.searchParams.set('user_agent', 'SmarterPokerQualityAudit/1.0');
  url.searchParams.set('site', 'smarter.poker');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.OGADS_API_KEY}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, error: `ogads_http_${response.status}`, offers: [] };
    const payload = await response.json();
    const rows = Array.isArray(payload?.offers) ? payload.offers : [];
    return { ok: true, error: null, offers: rows, normalized: normalizeOgadsOffers(payload, 1) };
  } catch (error) {
    return { ok: false, error: error?.name === 'AbortError' ? 'ogads_timeout' : 'ogads_fetch_failed', offers: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAdmantumOffers(env, fetchImpl = fetch) {
  if (!envPresent(env, 'ADMANTUM_APP_ID')) {
    return { ok: false, error: 'admantum_env_missing', offers: [], normalized: [] };
  }
  const url = new URL('https://admantum.com/api/v3/offers/');
  url.searchParams.set('appid', env.ADMANTUM_APP_ID);
  url.searchParams.set('uid', 'quality-audit');
  url.searchParams.set('country', 'US');
  url.searchParams.set('device', 'desktop');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, error: `admantum_http_${response.status}`, offers: [], normalized: [] };
    const payload = await response.json();
    const rows = Array.isArray(payload?.offers) ? payload.offers : [];
    return { ok: true, error: null, offers: rows, normalized: normalizeAdmantumOffers(payload, 1) };
  } catch (error) {
    return { ok: false, error: error?.name === 'AbortError' ? 'admantum_timeout' : 'admantum_fetch_failed', offers: [], normalized: [] };
  } finally {
    clearTimeout(timer);
  }
}

function attachOgadsQuality(raw, normalized) {
  const byId = new Map(normalized.map((row) => [String(row.id), row]));
  return raw.map((row) => {
    const id = String(row.offerid || row.offer_id || row.id || '');
    const base = byId.get(id) || {};
    return {
      ...base,
      id: id || base.id,
      name: base.name || row.name_short || row.name,
      rating: row.rating ?? row.stars ?? row.star_rating ?? null,
      conversion: row.conversion ?? row.conversion_rate ?? row.cvr ?? row.cr,
      epc: row.epc,
      payoutUsd: base.payoutUsd,
      category: ogadsCategory(row),
      provider: 'ogads',
      loi: row.loi,
      steps: row.steps,
      reversalRate: row.reversal_rate,
    };
  }).filter((row) => row.id);
}

function summarizeOffers(rows) {
  const before = rows.length;
  const evaluated = rows.map((row) => ({
    id: row.id,
    name: row.name,
    ...evaluateOfferQuality(row),
  }));
  const after = filterOffersByQuality(rows);
  const reasons = {};
  for (const row of evaluated) {
    for (const reason of row.reasons) {
      reasons[reason] = (reasons[reason] || 0) + 1;
    }
  }
  return {
    before,
    after: after.length,
    excluded: before - after.length,
    reasons,
    keptIds: after.map((row) => row.id),
  };
}

export async function runOfferwallQualityAudit({ env = process.env, fetchImpl = fetch } = {}) {
  const visible = visibleOfferwallProviders(env);
  const providers = [];

  for (const provider of OFFERWALL_PROVIDERS) {
    const configured = provider.requiredEnv.every((name) => envPresent(env, name));
    const shownToday = visible.some((item) => item.id === provider.id);
    const native = provider.kind === 'native' || provider.id === 'admantum' || provider.id === 'offerwallgg';
    const iframeAllowed = iframeWallMayBeShown(provider);
    const entry = {
      id: provider.id,
      name: provider.name,
      kind: native ? 'native' : 'iframe',
      configured,
      shownBeforeGate: shownToday,
      shownAfterGate: native ? shownToday : (shownToday && iframeAllowed),
      dashboardNotes: [],
    };

    if (provider.id === 'rapidoreach') {
      entry.shownAfterGate = false;
      entry.dashboardNotes.push('RapidoReach stays off unless RAPIDOREACH_ENABLED is on. Leave the flag off.');
    }

    if (provider.id === 'offerwallgg') {
      entry.shownAfterGate = shownToday;
      entry.dashboardNotes.push(
        'Offerwall.GG uses GET /api/v1/offers as a native curated list. The iframe stays off by default. Suggested dashboard minimum earnings for placement 10149: $1.00 (100 Diamonds). Do not change the dashboard from this script.',
      );
    } else if (provider.id === 'rewardtym') {
      entry.shownAfterGate = false;
      entry.dashboardNotes.push(
        'RewardTym live count is unknown because a datacenter IP is blocked. The hosted wall stays hidden because RewardTym cannot filter categories server-side. Apply the curated rules if a native list becomes available.',
      );
    } else if (!native && provider.id !== 'rapidoreach') {
      entry.dashboardNotes.push(
        `${provider.name} is an iframe wall that cannot be filtered offer-by-offer. It stays hidden until a native filtered feed exists.`,
      );
    }

    if (provider.id === 'ogads') {
      entry.dashboardNotes.push(
        'OGAds exposes cvr and not a star rating. Every live cvr is under 80% if read as percent. Do not drop the whole provider for that reading. Rank surviving low-risk paid rows by payout x cvr into the curated Top list. Record the conflict until the owner confirms the 80% reading.',
      );
      if (configured) {
        const fetched = await fetchOgadsOffers(env, fetchImpl);
        entry.fetchOk = fetched.ok;
        entry.fetchError = fetched.error;
        if (fetched.ok) {
          const qualityRows = attachOgadsQuality(fetched.offers, fetched.normalized || []);
          entry.offers = summarizeOffers(qualityRows);
        }
      }
    }

    if (provider.id === 'admantum' && configured) {
      entry.dashboardNotes.push(
        'AdMantum offers API v3 returns category, payout, and EPC. Rating is not documented. A zero EPC is treated as missing conversion, not 0%. Native list replaces the iframe when the API answers.',
      );
      const fetched = await fetchAdmantumOffers(env, fetchImpl);
      entry.fetchOk = fetched.ok;
      entry.fetchError = fetched.error;
      if (fetched.ok) entry.offers = summarizeOffers(fetched.normalized);
    }

    providers.push(entry);
  }

  return {
    generatedAt: new Date().toISOString(),
    rules: {
      minRating: 4,
      minConversion: 0.8,
      provisionalWhenRatingAndConversionMissing: true,
      minActivityStarts: 10,
    },
    env: envReport(env),
    providers,
  };
}

function parseOutPath(argv) {
  const index = argv.indexOf('--out');
  if (index >= 0 && argv[index + 1]) return argv[index + 1];
  return '';
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const report = await runOfferwallQualityAudit();
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const out = parseOutPath(process.argv);
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, json);
  }
  process.stdout.write(json);
}
