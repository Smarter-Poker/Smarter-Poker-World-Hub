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
import { normalizeOgadsOffers, ogadsEndpoint } from '../src/lib/offerwall/ogads.mjs';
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

function attachOgadsQuality(raw, normalized) {
  const byId = new Map(normalized.map((row) => [String(row.id), row]));
  return raw.map((row) => {
    const id = String(row.offerid || row.offer_id || row.id || '');
    const base = byId.get(id) || {};
    return {
      ...base,
      id: id || base.id,
      name: base.name || row.name_short || row.name,
      rating: row.rating ?? row.stars ?? row.score,
      conversion: row.conversion ?? row.conversion_rate ?? row.cr,
      epc: row.epc,
      payoutUsd: base.payoutUsd,
      category: row.category || row.ctype,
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
    const native = provider.kind === 'native';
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

    if (!native) {
      entry.dashboardNotes.push(
        `${provider.name} is an iframe wall. The server cannot drop individual offers, and this provider is not marked as enforcing min rating 4.0 and min conversion 80%. Hide the wall until a native filtered list exists or the dashboard can enforce those floors.`,
      );
    }

    if (provider.id === 'ogads') {
      entry.dashboardNotes.push(
        'OGAds Offer API returns payout and EPC. It does not document a star rating. Unrated rows are excluded. Conversion may be taken from EPC / payout when both are present. No dashboard change is applied from this script.',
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

    providers.push(entry);
  }

  return {
    generatedAt: new Date().toISOString(),
    rules: { minRating: 4, minConversion: 0.8, excludeOnMissingData: true },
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
