import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { buildCharityEventJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,78}[a-z0-9]$/i;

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

export async function getServerSideProps({ params }) {
  const rawSlug = String(params?.slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(rawSlug)) {
    return { notFound: true };
  }

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const { data: ev, error: evErr } = await adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, prize_mode, sponsor_slots, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public'
        )
        .eq('slug', rawSlug)
        .eq('is_public', true)
        .maybeSingle();

      if (!evErr && !ev) {
        return { notFound: true };
      }
      if (!evErr && ev) {
        return {
          props: {
            initialEvent: ev,
            initialSlug: rawSlug,
          },
        };
      }
    } catch {
      /* graceful fallback when server env is unavailable */
    }
  }

  return {
    props: {
      initialEvent: null,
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
  const eventJsonLd = initialEvent ? buildCharityEventJsonLd(initialEvent) : null;

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={`https://smarter.poker/charity/${encodeURIComponent(initialSlug)}`} />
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
