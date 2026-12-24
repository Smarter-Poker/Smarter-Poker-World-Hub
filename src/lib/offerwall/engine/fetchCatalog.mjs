/**
 * Catalog fetch for the daily Micro Task sync.
 * Prefer the partner adapter when its file exists. Otherwise call the
 * documented offer API with the catalog sync identity. Secrets stay in env.
 */

import { createHash } from 'node:crypto';
import { diamondsFromUsd, diamondsFromProviderCurrency, readShare } from '../money.mjs';
import { ogadsOfferRequestUrl, ogadsPayoutUsd } from '../ogads.mjs';
import { mapOfferCategory, normalizeDevices, normalizeOffer } from '../adapters/contract.mjs';
import {
  CATALOG_SYNC_IP,
  CATALOG_SYNC_USER_AGENT,
  CATALOG_SYNC_USER_ID,
} from './registry.mjs';

const REQUEST_MS = 8000;
export const OFFER_LIMIT = 2500;

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

async function fetchJson(url, { headers = {}, fetchImpl = fetch, method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(url, {
      method,
      headers: { Accept: 'application/json', ...headers },
      body,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`http_${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function catalogCtx(env, extra = {}) {
  return {
    env,
    userId: CATALOG_SYNC_USER_ID,
    ip: envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP,
    userAgent: CATALOG_SYNC_USER_AGENT,
    lang: 'en',
    city: 'Chicago',
    ...extra,
  };
}

function rowOffer({ provider, id, title, description, image, category, payoutUsd, payoutDiamonds, estimatedMinutes, devices, repeatable, clickUrl, rating, conversion, requirements, geo }) {
  if (!id || !title || !clickUrl) return null;
  const diamonds = Number(payoutDiamonds);
  if (!Number.isFinite(diamonds) || diamonds <= 0) return null;
  return {
    id: String(id),
    provider,
    title: String(title).trim(),
    description: String(description || '').trim(),
    image: /^https:\/\//i.test(String(image || '')) ? String(image) : '',
    category: mapOfferCategory(category || `${title} ${description || ''}`),
    payoutUsd: Number(payoutUsd) > 0 ? Number(payoutUsd) : diamonds / 100,
    payoutDiamonds: Math.floor(diamonds),
    estimatedMinutes: estimatedMinutes ?? null,
    devices: normalizeDevices(devices),
    geo: Array.isArray(geo) ? geo : [],
    repeatable: Boolean(repeatable),
    clickUrl: String(clickUrl),
    trackingUrl: String(clickUrl),
    rating: rating ?? null,
    conversion: conversion ?? null,
    requirements: String(requirements || '').trim(),
    kind: 'offer',
  };
}

async function fetchOgads(env, fetchImpl) {
  const requestUrl = ogadsOfferRequestUrl({
    env,
    userId: CATALOG_SYNC_USER_ID,
    ip: envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP,
    userAgent: CATALOG_SYNC_USER_AGENT,
    lang: 'en',
  });
  if (!requestUrl) return [];
  const payload = await fetchJson(requestUrl, {
    fetchImpl,
    headers: { Authorization: `Bearer ${envValue(env, 'OGADS_API_KEY')}` },
  });
  const rows = Array.isArray(payload?.offers) ? payload.offers : Array.isArray(payload) ? payload : [];
  const share = readShare(env, 'ogads');
  const offers = [];
  for (const row of rows) {
    const payoutUsd = ogadsPayoutUsd(row);
    const clickUrl = String(row?.link || row?.url || '').trim();
    const mapped = rowOffer({
      provider: 'ogads',
      id: row?.offerid || row?.offer_id || row?.id,
      title: row?.name_short || row?.name || row?.title,
      description: row?.adcopy || row?.description,
      image: row?.picture || row?.icon,
      category: row?.category,
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : 0,
      devices: row?.device || row?.devices,
      clickUrl,
      conversion: row?.cvr || row?.conversion,
    });
    if (mapped) offers.push(mapped);
    if (offers.length >= OFFER_LIMIT) break;
  }
  return offers;
}

async function fetchOfferwallGg(env, fetchImpl) {
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const secret = envValue(env, 'OFFERWALLGG_SECRET_KEY');
  if (!publicKey || !secret) return [];
  const explicitIp = envValue(env, 'MICRO_TASK_SYNC_IP');
  const share = readShare(env, 'offerwallgg');
  const rows = [];
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages && page <= 10) {
    const url = new URL('https://offerwall.gg/api/v1/offers');
    url.searchParams.set('appId', publicKey);
    url.searchParams.set('userId', CATALOG_SYNC_USER_ID);
    url.searchParams.set('limit', '200');
    if (page > 1) url.searchParams.set('page', String(page));
    if (explicitIp) url.searchParams.set('ip', explicitIp);
    const payload = await fetchJson(url.toString(), {
      fetchImpl,
      headers: { 'X-Api-Key': secret },
    });
    const pageRows = Array.isArray(payload?.data?.offers) ? payload.data.offers : [];
    rows.push(...pageRows);
    totalPages = Math.max(1, Math.min(10, Number(payload?.data?.pagination?.pages ?? payload?.pagination?.pages ?? 1) || 1));
    page += 1;
  }
  return rows.slice(0, OFFER_LIMIT).map((row) => {
    const payoutUsd = Number(row?.payoutUsd);
    const diamonds = payoutUsd > 0
      ? diamondsFromUsd(payoutUsd, share)
      : diamondsFromProviderCurrency(row?.reward, share);
    return rowOffer({
      provider: 'offerwallgg',
      id: row?.id || row?.offerId,
      title: row?.name || row?.title,
      description: row?.description,
      image: row?.image,
      category: row?.categories || row?.category,
      payoutUsd: payoutUsd > 0 ? payoutUsd : diamonds / 100,
      payoutDiamonds: diamonds,
      estimatedMinutes: row?.lengthMinutes || row?.estimatedMinutes,
      devices: row?.devices,
      repeatable: row?.multipleConversions,
      clickUrl: row?.clickUrl || `https://offerwall.gg/wall/${encodeURIComponent(publicKey)}/click/${encodeURIComponent(row?.id || '')}?userId=${CATALOG_SYNC_USER_ID}`,
      requirements: row?.requirements,
    });
  }).filter(Boolean);
}

async function fetchAdmantum(env, fetchImpl) {
  const appid = envValue(env, 'ADMANTUM_APP_ID');
  if (!appid) return [];
  const url = new URL('https://admantum.com/api/v3/offers/');
  url.searchParams.set('appid', appid);
  url.searchParams.set('uid', CATALOG_SYNC_USER_ID);
  url.searchParams.set('ip', envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP);
  const payload = await fetchJson(url.toString(), { fetchImpl });
  const rows = Array.isArray(payload?.offers) ? payload.offers : [];
  const share = readShare(env, 'admantum');
  return rows.slice(0, OFFER_LIMIT).map((row) => {
    const payoutUsd = Number(String(row?.offer_payout ?? row?.payout ?? '').replace(/[$,\s]/g, ''));
    return rowOffer({
      provider: 'admantum',
      id: row?.offer_id || row?.id,
      title: row?.offer_title || row?.title,
      description: row?.offer_description || row?.offer_requirements,
      image: row?.offer_image,
      category: Array.isArray(row?.offer_categories) ? row.offer_categories.join(' ') : row?.offer_type,
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : 0,
      devices: row?.offer_devices,
      clickUrl: row?.offer_link,
      requirements: row?.offer_requirements,
    });
  }).filter(Boolean);
}

async function fetchOffery(env, fetchImpl) {
  const apiKey = envValue(env, 'OFFERY_API_KEY');
  if (!apiKey) return [];
  const url = new URL('https://offery.io/api/');
  url.searchParams.set('apiKey', apiKey);
  const payload = await fetchJson(url.toString(), { fetchImpl });
  const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.offers) ? payload.offers : [];
  const share = readShare(env, 'offery');
  const compact = CATALOG_SYNC_USER_ID.replace(/-/g, '');
  return rows.map((row) => {
    const body = row?.offer && typeof row.offer === 'object' ? { ...row, ...row.offer } : row;
    const payoutUsd = Number(body?.payout?.usd ?? body?.payout ?? body?.payoutUsd);
    const click = String(row?.url || body?.url || '').replace(/\[USER_ID\]/gi, compact)
      || `https://offery.io/click/${encodeURIComponent(apiKey)}/${encodeURIComponent(body?.id || '')}/${compact}`;
    return rowOffer({
      provider: 'offery',
      id: body?.id || body?.offer_id,
      title: body?.name || body?.title,
      description: body?.description,
      image: body?.image || body?.icon,
      category: body?.offer_type || body?.type,
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : 0,
      devices: body?.devices,
      clickUrl: click,
      rating: body?.rating,
      conversion: body?.conversion,
      requirements: body?.requirements,
    });
  }).filter(Boolean);
}

async function fetchBitlabs(env, fetchImpl) {
  const token = envValue(env, 'BITLABS_API_TOKEN');
  if (!token) return [];
  const payload = await fetchJson('https://api.bitlabs.ai/v2/client/surveys', {
    fetchImpl,
    headers: {
      'X-Api-Token': token,
      'X-User-Id': CATALOG_SYNC_USER_ID,
    },
  });
  const rows = Array.isArray(payload?.data?.surveys) ? payload.data.surveys : Array.isArray(payload?.surveys) ? payload.surveys : [];
  const share = readShare(env, 'bitlabs');
  return rows.map((row) => {
    const payoutUsd = Number(row?.cpi ?? row?.payout ?? row?.value);
    return rowOffer({
      provider: 'bitlabs',
      id: row?.id || row?.survey_id,
      title: row?.name || row?.title || `Survey ${row?.id || ''}`,
      description: row?.description || 'BitLabs survey',
      category: 'surveys',
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : diamondsFromProviderCurrency(row?.value, share),
      estimatedMinutes: row?.loi || row?.estimatedMinutes,
      clickUrl: row?.click_url || row?.url || `https://web.bitlabs.ai/?uid=${CATALOG_SYNC_USER_ID}&token=${encodeURIComponent(token)}`,
      rating: row?.rating,
    });
  }).filter(Boolean);
}

async function fetchCpx(env, fetchImpl) {
  const appId = envValue(env, 'CPX_APP_ID');
  const secret = envValue(env, 'CPX_SECURE_HASH');
  if (!appId || !secret) return [];
  const hash = createHash('md5').update(`${CATALOG_SYNC_USER_ID}-${secret}`).digest('hex');
  const url = new URL('https://live-api.cpx-research.com/api/get-surveys.php');
  url.searchParams.set('app_id', appId);
  url.searchParams.set('ext_user_id', CATALOG_SYNC_USER_ID);
  url.searchParams.set('output_method', 'api');
  url.searchParams.set('ip_user', envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP);
  url.searchParams.set('user_agent', CATALOG_SYNC_USER_AGENT);
  url.searchParams.set('limit', String(OFFER_LIMIT));
  url.searchParams.set('secure_hash', hash);
  const payload = await fetchJson(url.toString(), { fetchImpl });
  const rows = Array.isArray(payload?.surveys) ? payload.surveys : [];
  const share = readShare(env, 'cpx');
  return rows.map((row) => {
    const payoutUsd = Number(row?.payout_usd ?? row?.payout);
    return rowOffer({
      provider: 'cpx',
      id: row?.id,
      title: row?.title || `Survey ${row?.id || ''}`,
      description: row?.description || 'CPX survey',
      category: 'surveys',
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : diamondsFromProviderCurrency(row?.payout, share),
      estimatedMinutes: row?.loi,
      clickUrl: row?.href || row?.url,
      rating: row?.statistics_rating_avg || row?.rating,
      conversion: row?.conversion_rate,
    });
  }).filter(Boolean);
}

async function fetchMylead(env, fetchImpl) {
  const token = envValue(env, 'MYLEAD_API_TOKEN');
  if (!token) return [];
  const payload = await fetchJson('https://api.mylead.eu/api/external/v1/campaigns', {
    fetchImpl,
    headers: { Authorization: `Bearer ${token}` },
  });
  const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
  const share = readShare(env, 'mylead');
  return rows.map((row) => {
    const payoutUsd = Number(row?.payout_usd ?? row?.payout ?? row?.earn);
    return rowOffer({
      provider: 'mylead',
      id: row?.id,
      title: row?.name || row?.title,
      description: row?.description,
      image: row?.image || row?.logo,
      category: row?.category,
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : 0,
      clickUrl: row?.tracking_url || row?.url,
      geo: row?.countries,
    });
  }).filter(Boolean);
}

async function fetchRapidoreach(env, fetchImpl) {
  const appId = envValue(env, 'RAPIDOREACH_APP_ID');
  const appKey = envValue(env, 'RAPIDOREACH_APP_KEY');
  if (!appId || !appKey) return [];
  const payload = await fetchJson('https://www.rapidoreach.com/getallsurveys-api', {
    fetchImpl,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RapidoReach-Api-Key': appKey,
    },
    body: JSON.stringify({
      UserId: CATALOG_SYNC_USER_ID.replace(/-/g, ''),
      AppId: appId,
      IpAddress: envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP,
      City: 'Chicago',
      CountryLanguageCode: 'ENG-US',
    }),
  });
  const rows = Array.isArray(payload?.Data) ? payload.Data : [];
  const share = readShare(env, 'rapidoreach');
  return rows.map((row) => {
    const payoutUsd = Number(row?.CPI);
    return rowOffer({
      provider: 'rapidoreach',
      id: row?.SurveyNumber,
      title: row?.Survey?.SurveyName || row?.SurveyName || `Survey ${row?.SurveyNumber || ''}`,
      description: row?.ProvidedBy || 'RapidoReach',
      category: 'surveys',
      payoutUsd,
      payoutDiamonds: payoutUsd > 0 ? diamondsFromUsd(payoutUsd, share) : diamondsFromProviderCurrency(row?.Reward, share),
      estimatedMinutes: row?.LOI,
      clickUrl: row?.SurveyUrl,
    });
  }).filter(Boolean);
}

const FALLBACK_FETCHERS = {
  ogads: fetchOgads,
  offerwallgg: fetchOfferwallGg,
  admantum: fetchAdmantum,
  offery: fetchOffery,
  bitlabs: fetchBitlabs,
  cpx: fetchCpx,
  mylead: fetchMylead,
  rapidoreach: fetchRapidoreach,
};

export async function fetchProviderCatalog({ provider, adapter, env = process.env, fetchImpl = fetch }) {
  if (adapter && typeof adapter.fetchOffers === 'function') {
    const extra = provider?.id === 'offerwallgg'
      ? { fetchImpl, ip: envValue(env, 'MICRO_TASK_SYNC_IP'), userAgent: '' }
      : { fetchImpl };
    const rows = await adapter.fetchOffers(catalogCtx(env, extra));
    const offers = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const normalized = normalizeOffer({ ...row, provider: row?.provider || provider.id }, env) || row;
      if (!normalized || normalized.kind === 'wall') continue;
      offers.push({
        ...normalized,
        payoutUsd: row.payoutUsd || (normalized.payoutDiamonds / 100),
        trackingUrl: normalized.clickUrl,
        rating: row.rating ?? null,
        conversion: row.conversion ?? null,
        requirements: row.requirements || '',
        geo: row.geo || [],
      });
    }
    return offers;
  }
  const fetcher = FALLBACK_FETCHERS[provider.id];
  if (!fetcher) return [];
  return fetcher(env, fetchImpl);
}
