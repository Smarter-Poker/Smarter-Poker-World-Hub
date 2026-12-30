import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const { buildCharityEventJsonLd } = pokerLeadEngine;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/i;
const SYNTHETIC_PROBE_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

function isSyntheticProbeToken(val) {
  if (!val) return false;
  const s = String(val).trim();
  if (!s) return false;
  return SYNTHETIC_PROBE_RE.test(s) || /audit\.smarter\.poker/i.test(s);
}

function isSyntheticGrowthRow(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.isSyntheticProbe === true || row.is_synthetic_probe === true) return true;
  return [
    row.slug,
    row.table_code,
    row.organization_name,
    row.event_title,
    row.cobrand_vendor_name,
  ].some(isSyntheticProbeToken);
}

const CharityEventClient = dynamic(
  () => import('../../src/components/growth/clients/CharityEventClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '920px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '28px', fontWeight: 900, margin: 0 }}>
            Charity Poker Fundraiser Event &amp; Table Sponsorships
          </h1>
        </div>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, params, query }) {
  const rawSlug = String(params?.slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(rawSlug) || isSyntheticProbeToken(rawSlug)) {
    return { notFound: true };
  }

  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  const lang =
    typeof pokerLeadEngine.normalizeGrowthLang === 'function'
      ? pokerLeadEngine.normalizeGrowthLang(query?.lang)
      : 'en';
  const canonicalUrl = `https://smarter.poker/charity/${encodeURIComponent(rawSlug)}`;

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  let foundEvent = null;

  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const baseCols = 'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, prize_mode, sponsor_slots, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public';
      let { data: evRows, error: evErr } = await adm
        .from('growth_charity_events')
        .select(`${baseCols}, listing_origin, nonprofit_ein, claimed_at`)
        .eq('slug', rawSlug)
        .eq('is_public', true)
        .limit(1);
      if (evErr) {
        ({ data: evRows, error: evErr } = await adm
          .from('growth_charity_events')
          .select(baseCols)
          .eq('slug', rawSlug)
          .eq('is_public', true)
          .limit(1));
      }

      const ev = !evErr && Array.isArray(evRows) ? evRows[0] : null;
      if (!evErr && (!ev || isSyntheticGrowthRow(ev))) {
        return { notFound: true };
      }
      if (!evErr && ev) {
        let clockWarmupUrl = null;
        if (ev.table_code) {
          const { data: clockRows } = await adm
            .from('growth_live_clocks')
            .select('online_warmup_club_url')
            .eq('table_code', String(ev.table_code).trim().toUpperCase())
            .limit(1);
          clockWarmupUrl =
            Array.isArray(clockRows) && clockRows[0]?.online_warmup_club_url
              ? String(clockRows[0].online_warmup_club_url).trim()
              : null;
        }
        foundEvent = {
          ...ev,
          online_warmup_club_url: clockWarmupUrl,
        };
      }
    } catch {
      /* graceful fallback when server env is unavailable */
    }
  }

  if (wantsMd && res) {
    const evTitle = foundEvent?.event_title || 'Charity Poker Fundraiser';
    const orgName = foundEvent?.organization_name || 'Verified Nonprofit';
    const loc = [foundEvent?.city, foundEvent?.state].filter(Boolean).join(', ');
    let md =
      typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
        ? pokerLeadEngine.renderGrowthPageMarkdown({
            pageKey: 'charity_event',
            lang,
            slug: rawSlug,
            event: foundEvent,
          })
        : '';
    if (!md || !md.includes(`/charity/${rawSlug}`)) {
      md = [
        `# ${evTitle} | Smarter.Poker Charity Poker`,
        '',
        `Canonical URL: ${canonicalUrl}`,
        '',
        `- **Benefiting Organization**: ${orgName}`,
        ...(loc ? [`- **Location**: ${loc}`] : []),
        ...(foundEvent?.event_date ? [`- **Event Date**: ${foundEvent.event_date}`] : []),
        `- **Fundraising Goal**: $${Number(foundEvent?.target_raise_dollars || 5000).toLocaleString()}`,
        `- **Donor Seat Buy-In**: $${Number(foundEvent?.suggested_buyin_dollars || 100).toLocaleString()}`,
        `- **Official Table Sponsorship**: $${Number(foundEvent?.table_sponsor_dollars || 250).toLocaleString()}`,
        '',
      ].join('\n');
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
  }

  return {
    props: {
      initialEvent: foundEvent,
      initialSlug: rawSlug,
    },
  };
}

export default function PublicCharityEventPage(props) {
  const { initialEvent = null, initialSlug = '' } = props;
  const pageTitle = initialEvent?.event_title
    ? `${initialEvent.event_title} | Charity Poker On Smarter.Poker`
    : 'Charity Poker Fundraiser | Smarter.Poker';
  const ogTitleParam = initialEvent?.event_title || 'Charity Poker Fundraiser';
  const ogOrgParam = initialEvent?.organization_name || '501(c)(3) Nonprofit';
  const ogGoalParam = Number(initialEvent?.target_raise_dollars || 5000);
  const ogImageUrl = `https://smarter.poker/api/og/charity-event?slug=${encodeURIComponent(
    initialSlug
  )}&title=${encodeURIComponent(ogTitleParam)}&org=${encodeURIComponent(
    ogOrgParam
  )}&goal=${encodeURIComponent(String(ogGoalParam))}`;
  const metaDescription = initialEvent?.organization_name
    ? `Reserve Your Donor Player Seat Or Sponsor An Official Poker Table For ${
        initialEvent.event_title || 'This Charity Poker Night'
      } Benefiting ${initialEvent.organization_name} On Smarter.Poker.`
    : 'Reserve Your Donor Player Seat, Add Event Reminders To Your Calendar, Or Sponsor An Official Poker Table To Support This Charity Fundraiser On Smarter.Poker.';
  const eventJsonLd = buildCharityEventJsonLd(
    initialEvent || {
      slug: initialSlug || 'charity-poker-night',
      event_title: 'Charity Poker Fundraiser',
      organization_name: 'Verified Nonprofit',
    }
  );

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={`https://smarter.poker/charity/${encodeURIComponent(initialSlug)}`} />
        <link
          rel="alternate"
          type="text/markdown"
          href={`https://smarter.poker/charity/${encodeURIComponent(initialSlug)}?format=md`}
        />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:image" content={ogImageUrl} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={metaDescription} />
        <meta name="twitter:image" content={ogImageUrl} />
        {eventJsonLd && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
          />
        )}
      </Head>
      <CharityEventClient {...props} />
    </>
  );
}
