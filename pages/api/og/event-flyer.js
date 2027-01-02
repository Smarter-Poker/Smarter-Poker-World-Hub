/**
 * Dynamic OpenGraph 9:16 Story & Printable Event Promo QR Poster (1080x1920)
 * GET /api/og/event-flyer?code=CH-88K9P2&format=story|flyer
 *
 * Hydrates public event metadata from `growth_charity_events` / `growth_live_clocks`
 * (redacting all private organizer/payout columns and rejecting synthetic records)
 * and renders a smartphone-scannable ISO/IEC 18004 QR matrix encoding
 * `https://smarter.poker/table-scan/HG-LIVE01?src=qr_flyer`.
 *
 * House style: #SMARTERDESIGN (0px corners, cobalt/navy/cyan/emerald hardware,
 * zero banned gold/purple hexes, zero em/en dashes). Every JSX <div> carries
 * display:'flex' for Satori compatibility.
 */
import React from 'react';
import { ImageResponse } from '@vercel/og';
import { buildQrMatrix } from '../../../src/lib/growth/qrSvg.mjs';
import { isSyntheticGrowthRecord } from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { isHeadlineListing } from '../../../src/lib/growth/publicCharityListings.mjs';

export const config = { runtime: 'edge' };

export const OG_EVENT_FLYER_CACHE_CONTROL = 'public, max-age=120, s-maxage=120';
const CODE_LOOKUP_RE = /^[A-Z0-9-]{4,24}$/;

function box(style, ...children) {
  return React.createElement(
    'div',
    { style: { display: 'flex', borderRadius: 0, ...style } },
    ...children
  );
}

function cleanFlyerText(raw, fallback = '', maxLen = 72) {
  const cleaned = String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u0000-\u001F\u007F\u2013\u2014]/g, '-')
    .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function cleanBoundedDollars(raw, fallback = 0) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(0, Math.min(50000000, Math.round(n)));
}

export async function fetchPublicFlyerDataByCode(rawCode, fetchImpl = globalThis.fetch) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!CODE_LOOKUP_RE.test(code) || typeof fetchImpl !== 'function') return null;

  const baseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  ).trim();
  if (!baseUrl || !serviceKey) return null;

  const headers = {
    apikey: serviceKey,
    ...(serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceKey}` } : {}),
    Accept: 'application/json',
  };

  try {
    const signal = AbortSignal.timeout(2500);
    // Privacy law: strictly public columns only — NEVER select claimed_user_id, organizer_lead_id, or payout_structure.
    const charityUrl = `${baseUrl}/rest/v1/growth_charity_events?table_code=eq.${encodeURIComponent(
      code
    )}&select=table_code,slug,organization_name,event_title,city,state,event_date,target_raise_dollars,suggested_buyin_dollars,table_sponsor_dollars,cobrand_vendor_name,nonprofit_ein,is_public,listing_origin&limit=1`;
    const clockUrl = `${baseUrl}/rest/v1/growth_live_clocks?table_code=eq.${encodeURIComponent(
      code
    )}&select=table_code,vertical,event_title,league_city,league_state,cobrand_vendor_name,blind_structure,listing_origin&limit=1`;

    const [charResp, clockResp] = await Promise.all([
      fetchImpl(charityUrl, { method: 'GET', headers, signal }).catch(() => null),
      fetchImpl(clockUrl, { method: 'GET', headers, signal }).catch(() => null),
    ]);

    const charRows = charResp && charResp.ok ? await charResp.json().catch(() => []) : [];
    const clockRows = clockResp && clockResp.ok ? await clockResp.json().catch(() => []) : [];

    const rawCharity = Array.isArray(charRows) && charRows[0] ? charRows[0] : null;
    const rawClock = Array.isArray(clockRows) && clockRows[0] ? clockRows[0] : null;

    if (
      isHeadlineListing(rawCharity) ||
      (rawCharity && isSyntheticGrowthRecord(rawCharity)) ||
      (rawClock && isSyntheticGrowthRecord(rawClock))
    ) {
      return { rejectedSynthetic: true };
    }

    const charity = rawCharity && rawCharity.is_public !== false ? rawCharity : null;
    const clock = rawClock || null;
    if (!charity && !clock) return null;
    // The clock keeps its levels as a list; there is no blind column to ask for.
    const firstLevel = (Array.isArray(clock?.blind_structure) ? clock.blind_structure : [])
      .find((level) => Number(level?.smallBlind) > 0 && Number(level?.bigBlind) > 0);

    return {
      rejectedSynthetic: false,
      code,
      vertical: charity ? 'charities' : clock?.vertical || 'home_games',
      eventTitle: charity?.event_title || clock?.event_title || null,
      organizationName: charity?.organization_name || null,
      city: charity?.city || clock?.league_city || null,
      state: charity?.state || clock?.league_state || null,
      eventDate: charity?.event_date || null,
      targetRaiseDollars: cleanBoundedDollars(charity?.target_raise_dollars, 0),
      suggestedBuyinDollars: cleanBoundedDollars(charity?.suggested_buyin_dollars, 0),
      tableSponsorDollars: cleanBoundedDollars(charity?.table_sponsor_dollars, 0),
      smallBlind: Number(firstLevel?.smallBlind) > 0 ? Number(firstLevel.smallBlind) : null,
      bigBlind: Number(firstLevel?.bigBlind) > 0 ? Number(firstLevel.bigBlind) : null,
      cobrandVendorName: charity?.cobrand_vendor_name || clock?.cobrand_vendor_name || null,
      nonprofitEin: charity?.nonprofit_ein || null,
      charitySlug: charity?.slug || null,
    };
  } catch {
    return null;
  }
}

export function buildEventFlyerModel(searchParams, dbHydration = null) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };

  const rawFormat = cleanFlyerText(get('format'), 'story', 16).toLowerCase();
  const format = rawFormat === 'flyer' ? 'flyer' : 'story';
  const rawCode = cleanFlyerText(get('code') || dbHydration?.code, 'HG-LIVE01', 24)
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const code = CODE_LOOKUP_RE.test(rawCode) ? rawCode : 'HG-LIVE01';

  const vertical = cleanFlyerText(
    get('vertical') || dbHydration?.vertical,
    code.startsWith('CH-') ? 'charities' : code.startsWith('BL-') ? 'bar_leagues' : 'home_games',
    24
  ).toLowerCase();

  const isCharity = vertical === 'charities' || Boolean(dbHydration?.targetRaiseDollars);
  const eventTitle = cleanFlyerText(
    get('title') || dbHydration?.eventTitle,
    isCharity ? 'Annual Charity Poker Fundraiser' : 'Official Live Poker Tournament',
    76
  );
  const organizationName = cleanFlyerText(
    get('org') || dbHydration?.organizationName,
    isCharity ? 'Verified 501(c)(3) Fundraiser' : 'Smarter.Poker Live Host Suite',
    64
  );
  const city = cleanFlyerText(get('city') || dbHydration?.city, '', 42);
  const state = cleanFlyerText(get('state') || dbHydration?.state, '', 12).toUpperCase();
  const locationLine =
    city && state
      ? `${city}, ${state}`
      : city || state || 'Live Seat Check-In & Pocket Blind Clock';

  const rawDate = cleanFlyerText(get('date') || dbHydration?.eventDate, '', 24);
  const dateLine = rawDate || 'Scan QR For Live Schedule & Seat Check-In';

  const goalDollars = cleanBoundedDollars(
    get('goal') ?? dbHydration?.targetRaiseDollars,
    0
  );
  const buyinDollars = cleanBoundedDollars(
    get('buyin') ?? dbHydration?.suggestedBuyinDollars,
    0
  );
  const sb = Number(dbHydration?.smallBlind || 0);
  const bb = Number(dbHydration?.bigBlind || 0);

  let stakesOrGoalHeadline = 'FREE MOBILE SEAT CHECK-IN & POCKET CLOCK';
  if (goalDollars > 0) {
    stakesOrGoalHeadline = `$${goalDollars.toLocaleString('en-US')} FUNDRAISING GOAL${
      buyinDollars > 0 ? ` | $${buyinDollars} SUGGESTED BUY-IN` : ''
    }`;
  } else if (buyinDollars > 0) {
    stakesOrGoalHeadline = `$${buyinDollars} TOURNAMENT ENTRY | LIVE SEAT DRAW`;
  } else if (sb > 0 && bb > 0) {
    stakesOrGoalHeadline = `STARTING BLINDS ${sb}/${bb} | LIVE 4K CLOCK SYNC`;
  }

  const cobrandVendorName = cleanFlyerText(
    get('partner') || dbHydration?.cobrandVendorName,
    '',
    56
  );
  const nonprofitEin = cleanFlyerText(dbHydration?.nonprofitEin, '', 16);
  const scanTargetUrl = `https://smarter.poker/table-scan/${encodeURIComponent(code)}?src=qr_flyer`;
  const scanDisplayUrl = `smarter.poker/table-scan/${code}`;

  return {
    format,
    width: 1080,
    height: 1920,
    code,
    vertical,
    isCharity,
    eventTitle,
    organizationName,
    locationLine,
    dateLine,
    stakesOrGoalHeadline,
    cobrandVendorName,
    nonprofitEin,
    scanTargetUrl,
    scanDisplayUrl,
  };
}

function buildQrSvgElement(targetUrl, pixelSize = 520) {
  const { size: modCount, modules } = buildQrMatrix(targetUrl);
  const quiet = 3;
  const viewSize = modCount + quiet * 2;
  const pathSegments = [];
  for (let r = 0; r < modCount; r += 1) {
    for (let c = 0; c < modCount; c += 1) {
      if (modules[r][c]) {
        pathSegments.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return React.createElement(
    'svg',
    {
      width: pixelSize,
      height: pixelSize,
      viewBox: `0 0 ${viewSize} ${viewSize}`,
    },
    React.createElement('rect', {
      x: 0,
      y: 0,
      width: viewSize,
      height: viewSize,
      fill: '#f8fafc',
    }),
    React.createElement('path', {
      d: pathSegments.join(''),
      fill: '#060d1a',
    })
  );
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const rawCode = String(searchParams.get('code') || '').trim().toUpperCase();

    if (
      isSyntheticGrowthRecord({
        table_code: rawCode,
        event_title: searchParams.get('title'),
        organization_name: searchParams.get('org'),
      })
    ) {
      return new Response('Event Flyer Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const dbHydration = rawCode ? await fetchPublicFlyerDataByCode(rawCode) : null;
    if (dbHydration?.rejectedSynthetic) {
      return new Response('Event Flyer Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const model = buildEventFlyerModel(searchParams, dbHydration);
    const qrPixelSize = model.format === 'flyer' ? 500 : 540;
    const qrSvgEl = buildQrSvgElement(model.scanTargetUrl, qrPixelSize);

    const imgResp = new ImageResponse(
      box(
        {
          width: '100%',
          height: '100%',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(165deg, #060d1a 0%, #0b1629 52%, #060d1a 100%)',
          fontFamily: 'sans-serif',
          padding: '72px 68px',
          position: 'relative',
          border: '4px solid #1d4ed8',
        },
        box({
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: 14,
          background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 50%, #0284c7 100%)',
        }),
        // Header block
        box(
          {
            flexDirection: 'column',
            width: '100%',
          },
          box(
            {
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              {
                fontSize: 28,
                fontWeight: 900,
                color: '#38bdf8',
                letterSpacing: 3,
              },
              'SMARTER.POKER'
            ),
            box(
              {
                padding: '12px 22px',
                background: '#0f172a',
                border: '2px solid #38bdf8',
                color: '#38bdf8',
                fontSize: 22,
                fontWeight: 900,
                letterSpacing: 1.8,
              },
              `TABLE CODE: ${model.code}`
            )
          ),
          box(
            {
              marginTop: 36,
              fontSize: 24,
              fontWeight: 800,
              color: '#94a3b8',
              letterSpacing: 2,
              textTransform: 'uppercase',
            },
            `${model.organizationName}${model.nonprofitEin ? ` | EIN ${model.nonprofitEin}` : ''}`
          ),
          box(
            {
              marginTop: 14,
              fontSize: model.eventTitle.length > 44 ? 54 : 64,
              fontWeight: 900,
              color: '#f8fafc',
              lineHeight: 1.12,
            },
            model.eventTitle
          ),
          box(
            {
              marginTop: 26,
              padding: '18px 24px',
              background: '#0f172a',
              border: '2px solid #1e3a5f',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              {
                fontSize: 26,
                fontWeight: 800,
                color: '#e2e8f0',
              },
              model.locationLine
            ),
            box(
              {
                fontSize: 24,
                fontWeight: 800,
                color: '#38bdf8',
              },
              model.dateLine
            )
          ),
          box(
            {
              marginTop: 18,
              padding: '16px 24px',
              background: '#081121',
              border: '2px solid #38bdf8',
              color: '#38bdf8',
              fontSize: 25,
              fontWeight: 900,
              letterSpacing: 1.2,
              justifyContent: 'center',
              width: '100%',
            },
            model.stakesOrGoalHeadline
          )
        ),
        // Center QR Poster Block
        box(
          {
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            padding: '44px 36px',
            background: '#0f172a',
            border: '3px solid #38bdf8',
          },
          box(
            {
              fontSize: 26,
              fontWeight: 900,
              color: '#f8fafc',
              letterSpacing: 2.2,
              marginBottom: 24,
            },
            'SCAN TO RSVP, CLAIM YOUR SEAT & FOLLOW LIVE BLINDS'
          ),
          box(
            {
              padding: '18px',
              background: '#f8fafc',
              border: '4px solid #1d4ed8',
            },
            qrSvgEl
          ),
          box(
            {
              marginTop: 24,
              fontSize: 28,
              fontWeight: 900,
              color: '#38bdf8',
              letterSpacing: 1,
            },
            model.scanDisplayUrl
          )
        ),
        // Footer / Co-brand Partner Block
        box(
          {
            flexDirection: 'column',
            width: '100%',
            paddingTop: 22,
            borderTop: '2px solid #1e293b',
          },
          model.cobrandVendorName
            ? box(
                {
                  fontSize: 22,
                  fontWeight: 800,
                  color: '#38bdf8',
                  marginBottom: 10,
                  justifyContent: 'center',
                  width: '100%',
                },
                `PRODUCED IN PARTNERSHIP WITH ${model.cobrandVendorName.toUpperCase()}`
              )
            : null,
          box(
            {
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            },
            box(
              {
                fontSize: 20,
                fontWeight: 800,
                color: '#cbd5e1',
              },
              'Zero App Download Required - Instant Camera QR Check-In'
            ),
            box(
              {
                fontSize: 20,
                fontWeight: 900,
                color: '#38bdf8',
              },
              model.format === 'flyer' ? 'PRINTABLE TABLE FLYER' : 'OFFICIAL STORY POSTER'
            )
          )
        )
      ),
      {
        width: model.width,
        height: model.height,
        headers: {
          'Cache-Control': OG_EVENT_FLYER_CACHE_CONTROL,
        },
      }
    );
    imgResp.headers.set('Cache-Control', OG_EVENT_FLYER_CACHE_CONTROL);
    return imgResp;
  } catch {
    return new Response('Event Flyer Unavailable', {
      status: 500,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
