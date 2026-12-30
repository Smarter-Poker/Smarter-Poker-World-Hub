/**
 * Dynamic OpenGraph Charity Poker Tournament Poster Card (1200x630)
 * GET /api/og/charity-event?slug=vfw-austin-1234
 * GET /api/og/charity-event?title=Annual+Rotary+Poker+Night&org=Austin+Rotary&buyin=100&goal=8500&city=Austin,+TX
 *
 * House style: #SMARTERDESIGN (0px corners, navy/cyan/emerald palette, zero
 * banned gold hexes, zero em/en dashes). Every JSX <div> MUST have display:'flex'
 * for Satori compatibility.
 */
import { ImageResponse } from '@vercel/og';
import { isSyntheticGrowthRecord } from '../../../src/lib/growth/pokerLeadEngine.mjs';

export const config = { runtime: 'edge' };

const SLUG_RE = /^[a-z0-9-]{3,80}$/;

function cleanCardText(raw, fallback = '', maxLen = 90) {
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

function cleanDollars(raw, fallback, max = 5000000) {
  const stripped = String(raw ?? '').replace(/[$,\s]/g, '').trim();
  if (!stripped || !/^\d+(?:\.\d+)?$/.test(stripped)) return fallback;
  const n = Math.round(Number(stripped));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(max, n);
}

async function fetchPublicCharityBySlug(slug) {
  if (!SLUG_RE.test(slug)) return null;
  const baseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!baseUrl || !serviceKey) return null;
  try {
    const endpoint = `${baseUrl}/rest/v1/growth_charity_events?slug=eq.${encodeURIComponent(slug)}&is_public=eq.true&select=slug,table_code,organization_name,event_title,city,state,event_date,target_raise_dollars,suggested_buyin_dollars,table_sponsor_dollars,cobrand_vendor_name,prize_mode&limit=1`;
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        ...(serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceKey}` } : {}),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2000),
    });
    if (!resp.ok) return null;
    const rows = await resp.json();
    const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
    if (!row || isSyntheticGrowthRecord(row)) return null;
    return row;
  } catch {
    return null;
  }
}

export function buildCharityOgModel(searchParams, dbRow = null) {
  const get = (k) => {
    if (!searchParams) return null;
    if (typeof searchParams.get === 'function') return searchParams.get(k);
    const v = searchParams[k];
    return Array.isArray(v) ? v[0] : (v ?? null);
  };

  const slug = cleanCardText(dbRow?.slug || get('slug'), '', 80).toLowerCase();
  const org = cleanCardText(
    dbRow?.organization_name || get('org'),
    '501(c)(3) Nonprofit Fundraiser',
    68
  );
  const title = cleanCardText(
    dbRow?.event_title || get('title'),
    `${org} Charity Poker Night`,
    88
  );
  const cityRaw = dbRow
    ? [dbRow.city, dbRow.state].filter(Boolean).join(', ')
    : get('city');
  const city = cleanCardText(cityRaw, 'Live Community Fundraiser', 56);
  const dateLabel = cleanCardText(dbRow?.event_date || get('date'), '', 24);
  const buyin = cleanDollars(dbRow?.suggested_buyin_dollars ?? get('buyin'), 100, 25000);
  const goal = cleanDollars(dbRow?.target_raise_dollars ?? get('goal'), 5000, 5000000);
  const sponsor = cleanDollars(dbRow?.table_sponsor_dollars ?? get('sponsor'), 250, 100000);
  const prizeMode = (dbRow?.prize_mode || get('prizeMode')) === 'prize_in_kind' ? 'prize_in_kind' : 'cash_split';

  const subtitleParts = [`Benefiting ${org}`, city];
  if (dateLabel) subtitleParts.push(dateLabel);
  if (prizeMode === 'prize_in_kind') subtitleParts.push('100% Donated Prizes');

  return {
    slug,
    org,
    title,
    subtitle: subtitleParts.join(' | '),
    buyinFormatted: `$${buyin.toLocaleString('en-US')}`,
    goalFormatted: `$${goal.toLocaleString('en-US')}`,
    sponsorFormatted: `$${sponsor.toLocaleString('en-US')}`,
    prizeLabel: prizeMode === 'prize_in_kind' ? 'NON-CASH PRIZES' : 'PLAYER & SPONSOR RSVP',
    domain: slug ? `Smarter.Poker/Charity/${slug}` : 'Smarter.Poker/Start/Charity-Poker',
  };
}

export default async function handler(req) {
  try {
    const { searchParams } = new URL(req.url);
    const rawSlug = String(searchParams.get('slug') || '').trim().toLowerCase();
    const dbRow = rawSlug ? await fetchPublicCharityBySlug(rawSlug) : null;
    const model = buildCharityOgModel(searchParams, dbRow);

    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #060d1a 0%, #0b1629 54%, #040914 100%)',
            fontFamily: 'sans-serif',
            padding: '50px 60px',
            position: 'relative',
            border: '2px solid #2b4663',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: 6,
              background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 52%, #10b981 100%)',
              display: 'flex',
            }}
          />

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  fontSize: 26,
                  fontWeight: 900,
                  color: '#F2F7FF',
                  letterSpacing: 2,
                }}
              >
                SMARTER.POKER
              </div>
              <div
                style={{
                  display: 'flex',
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#86DAFF',
                  marginLeft: 16,
                  padding: '6px 12px',
                  borderRadius: 0,
                  background: 'rgba(56,189,248,0.12)',
                  border: '1px solid rgba(56,189,248,0.45)',
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                }}
              >
                CHARITY POKER FUNDRAISER
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 16px',
                borderRadius: 0,
                background: 'rgba(16,185,129,0.14)',
                border: '1px solid #10b981',
                color: '#10b981',
                fontSize: 14,
                fontWeight: 800,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {model.prizeLabel}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              marginTop: 12,
              marginBottom: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: 16,
                fontWeight: 800,
                color: '#38BDF8',
                letterSpacing: 1.4,
                textTransform: 'uppercase',
                marginBottom: 10,
              }}
            >
              {model.org}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: model.title.length > 52 ? 44 : 52,
                fontWeight: 900,
                color: '#F2F7FF',
                lineHeight: 1.12,
                letterSpacing: -0.8,
                maxWidth: 1040,
              }}
            >
              {model.title}
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 22,
                fontWeight: 600,
                color: '#cbd5e1',
                lineHeight: 1.4,
                marginTop: 16,
                maxWidth: 1040,
              }}
            >
              {model.subtitle}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              width: '100%',
              paddingTop: 22,
              borderTop: '1px solid #2b4663',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'stretch' }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  marginRight: 14,
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #355270',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#86DAFF',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  SUGGESTED DONATION
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 24,
                    fontWeight: 900,
                    color: '#38BDF8',
                    marginTop: 5,
                  }}
                >
                  {model.buyinFormatted}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  marginRight: 14,
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #355270',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#86DAFF',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  FUNDRAISING GOAL
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 24,
                    fontWeight: 900,
                    color: '#10b981',
                    marginTop: 5,
                  }}
                >
                  {model.goalFormatted}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '12px 20px',
                  borderRadius: 0,
                  background: '#0d192b',
                  border: '1px solid #355270',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#86DAFF',
                    letterSpacing: 1.1,
                    textTransform: 'uppercase',
                  }}
                >
                  TABLE SPONSORSHIP
                </div>
                <div
                  style={{
                    display: 'flex',
                    fontSize: 24,
                    fontWeight: 900,
                    color: '#F2F7FF',
                    marginTop: 5,
                  }}
                >
                  {model.sponsorFormatted}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                fontSize: 17,
                fontWeight: 800,
                color: '#E6EDF3',
                letterSpacing: 0.5,
                paddingBottom: 6,
              }}
            >
              {model.domain}
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          'Cache-Control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch {
    return new Response('Failed to generate charity event social card', { status: 500 });
  }
}
