/**
 * U.S. DAILY POKER TOURNAMENTS UNDER $100 (/daily-tournaments/under-100)
 * ============================================================================
 * High-intent national filter hub surfacing active live casino & cardroom
 * nightly poker tournaments with buy-ins <= $100 across the United States.
 * Supports ?format=md / Accept: text/markdown, CollectionPage + ItemList +
 * FAQPage + BreadcrumbList JSON-LD, SmarterScheduleAlertBar, and EmbedBox.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import { requireServiceRoleKey } from '../../src/lib/server/serviceRoleKey';
import { createClient } from '../../src/lib/supabaseServerClient';

const PAGE_PATH = '/daily-tournaments/under-100';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;

const FAQS = [
  {
    q: 'Where Can I Find Live Poker Tournaments Under $100 Near Me?',
    a: 'Smarter.Poker tracks active live casino and cardroom daily poker tournaments with buy-ins of $100 or less across Nevada, California, Texas, Florida, Washington, Arizona, Oregon, Michigan, and dozens of additional U.S. states.',
  },
  {
    q: 'What Is The Lowest Buy-In For Live Casino Poker Tournaments?',
    a: 'Most U.S. poker rooms run daily low-stakes tournaments starting between $20 and $65, with many offering guaranteed prize pools from $1,000 up to $10,000+ for under $100.',
  },
  {
    q: 'Is Smarter.Poker Free To Browse Under-$100 Poker Schedules?',
    a: 'Yes. Browsing every daily poker tournament schedule, venue page, and 2027 tournament series hub on Smarter.Poker is 100% free with zero paywalls.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  let events = [];
  let totalUnder100 = 0;
  let totalVenues = 0;
  let stateBreakdown = [];
  const updatedDate = new Date().toISOString().slice(0, 10);

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/daily-tournaments/under-100');
    const supabase = createClient(url, key);

    const { data: activeVenues } = await supabase
      .from('poker_venues')
      .select('id, name, city, state')
      .eq('is_active', true)
      .not('state', 'is', null)
      .limit(2000);

    const venueMap = new Map();
    for (const v of activeVenues || []) {
      const st = String(v.state || '').trim().toUpperCase();
      if (st.length === 2) {
        venueMap.set(Number(v.id), {
          name: String(v.name || '').trim(),
          city: String(v.city || '').trim(),
          state: st,
        });
      }
    }

    const { data: rows } = await supabase
      .from('venue_daily_tournaments')
      .select('id, venue_id, tournament_name, buy_in, guaranteed, start_time, day_of_week, game_type')
      .eq('is_active', true)
      .or('is_suppressed.is.null,is_suppressed.eq.false')
      .gt('buy_in', 0)
      .lte('buy_in', 100)
      .order('guaranteed', { ascending: false, nullsFirst: false })
      .limit(400);

    const venueSet = new Set();
    const stateCounts = new Map();
    const mapped = [];

    for (const r of rows || []) {
      const vid = Number(r.venue_id);
      const vm = venueMap.get(vid);
      if (!vm || !vm.name) continue;
      venueSet.add(vid);
      stateCounts.set(vm.state, (stateCounts.get(vm.state) || 0) + 1);
      mapped.push({
        id: r.id,
        venueId: vid,
        venueName: vm.name,
        city: vm.city,
        state: vm.state,
        tournamentName: String(r.tournament_name || 'Daily Poker Tournament').trim().slice(0, 80),
        buyIn: Number(r.buy_in || 0),
        guaranteed: Number(r.guaranteed || 0),
        dayOfWeek: String(r.day_of_week || 'Daily').trim(),
        startTime: String(r.start_time || '').trim(),
        gameType: String(r.game_type || 'NLH').trim(),
      });
    }

    totalUnder100 = mapped.length;
    totalVenues = venueSet.size;
    events = mapped.slice(0, 60);
    stateBreakdown = Array.from(stateCounts.entries())
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  } catch {
    events = [];
  }

  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  if (wantsMd && res) {
    const mdLines = [
      '# Live U.S. Daily Poker Tournaments Under $100 | Smarter.Poker',
      '',
      `URL: ${PAGE_URL}`,
      `Last Verified: ${updatedDate}`,
      `Active Under-$100 Tournaments Listed: ${totalUnder100}`,
      `Active U.S. Venues: ${totalVenues}`,
      '',
      '## Featured Under-$100 Daily Poker Tournaments',
      ...events.slice(0, 25).map(
        (e) =>
          `- $${e.buyIn} ${e.tournamentName} at ${e.venueName} (${e.city ? `${e.city}, ${e.state}` : e.state}) - ${e.dayOfWeek}${e.startTime ? ` ${e.startTime}` : ''}${e.guaranteed > 0 ? ` | $${e.guaranteed.toLocaleString()} GTD` : ''} (https://smarter.poker/hub/venues/${e.venueId})`,
      ),
      '',
      '## Frequently Asked Questions',
      ...FAQS.flatMap((f) => [`### ${f.q}`, f.a, '']),
      '## Related Links',
      '- [All U.S. Daily Poker Tournaments By State](https://smarter.poker/daily-tournaments)',
      '- [2027 Major Poker Series Schedules](https://smarter.poker/poker-series/2027)',
      '- [Free Poker Academy](https://smarter.poker/hub/poker-academy)',
    ];
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(mdLines.join('\n'));
    return { props: {} };
  }

  res.setHeader('Vary', 'Accept');
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
  return {
    props: {
      events,
      totalUnder100,
      totalVenues,
      stateBreakdown,
      updatedDate,
    },
  };
}

export default function DailyTournamentsUnder100Page({
  events = [],
  totalUnder100 = 0,
  totalVenues = 0,
  stateBreakdown = [],
  updatedDate = '',
}) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${PAGE_URL}#page`,
        url: PAGE_URL,
        name: 'Daily Poker Tournaments Under $100 Near Me (U.S. Live Schedules)',
        description:
          'Browse active U.S. live casino and cardroom daily poker tournaments with buy-ins of $100 or less, start times, guarantees, and venue links.',
      },
      {
        '@type': 'ItemList',
        name: 'U.S. Daily Poker Tournaments Under $100',
        numberOfItems: events.length,
        itemListElement: events.slice(0, 20).map((e, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `$${e.buyIn} ${e.tournamentName} at ${e.venueName}`,
          url: `https://smarter.poker/hub/venues/${e.venueId}`,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Daily Tournaments', item: 'https://smarter.poker/daily-tournaments' },
          { '@type': 'ListItem', position: 3, name: 'Under $100', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#f1f5f9', fontFamily: 'var(--font-inter), system-ui, sans-serif' }}>
      <SEOHead
        title="Daily Poker Tournaments Under $100"
        description="Find live U.S. casino and cardroom daily poker tournaments under $100 with buy-ins, start times, guarantees, and verified venue links."
        canonical={PAGE_PATH}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/daily-tournaments" style={{ color: '#38bdf8' }}>Daily Tournaments</Link>
          {' / '}
          <span>Under $100</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.3)', padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
            Low-Stakes Live Schedule · Verified {updatedDate}
          </div>
          <h1 style={{ fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 900, margin: '0 0 10px', color: '#f8fafc' }}>
            Live U.S. Daily Poker Tournaments Under $100
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
            Browse Verified Nightly And Weekly Casino Poker Tournaments With Buy-Ins Of $100 Or Less Across The United States, Ranked By Guaranteed Prize Pool.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: '10px 14px' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#00d4ff' }}>{totalUnder100.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Active Under-$100 Events</div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: '10px 14px' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#34d399' }}>{totalVenues.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Participating U.S. Venues</div>
            </div>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="daily"
          label="Under-$100 Daily Poker Tournaments"
          redirectPath={PAGE_PATH}
        />

        {stateBreakdown.length > 0 ? (
          <section aria-label="Top States For Under-$100 Tournaments" style={{ marginBottom: 22, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stateBreakdown.map((s) => (
              <span
                key={s.code}
                style={{
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.24)',
                  padding: '6px 12px',
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#cbd5e1',
                }}
              >
                {s.code}: {s.count} Events
              </span>
            ))}
          </section>
        ) : null}

        <section aria-labelledby="under100-list" data-testid="under-100-tournaments-list" style={{ marginBottom: 28 }}>
          <h2 id="under100-list" style={{ fontSize: 21, color: '#f8fafc', marginBottom: 14 }}>
            Top Active Under-$100 Nightly Poker Tournaments
          </h2>
          {events.length === 0 ? (
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 24 }}>
              <p style={{ margin: '0 0 12px', fontSize: 15, color: '#cbd5e1' }}>
                No Active Under-$100 Daily Tournaments Matched Right Now. Browse All Verified U.S. Casino Tournament Schedules By State.
              </p>
              <Link
                href="/daily-tournaments"
                style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 16px', background: '#00d4ff', color: '#06101f', fontWeight: 800, textDecoration: 'none' }}
              >
                Browse All U.S. Daily Tournaments
              </Link>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 12 }}>
              {events.map((e) => (
                <Link
                  key={String(e.id)}
                  href={`/hub/venues/${e.venueId}`}
                  style={{
                    display: 'block',
                    background: '#0a1a2b',
                    border: '1px solid rgba(148,184,224,0.22)',
                    padding: 16,
                    textDecoration: 'none',
                    color: '#f8fafc',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 16, fontWeight: 900, color: '#00d4ff' }}>${e.buyIn} Buy-In</span>
                    {e.guaranteed > 0 ? (
                      <span style={{ fontSize: 13, fontWeight: 800, color: '#34d399' }}>
                        ${e.guaranteed.toLocaleString()} GTD
                      </span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>
                    {e.venueName}
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 6 }}>
                    {e.city ? `${e.city}, ${e.state}` : e.state} · {e.gameType}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#cbd5e1' }}>
                    {e.dayOfWeek}{e.startTime ? ` · ${e.startTime}` : ''}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="under100-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="under100-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Under-$100 Poker Tournaments FAQ
          </h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <SmarterScheduleEmbedBox
          label="Embed Live Under-$100 Daily Poker Tournaments On Your Site"
          description="Share always-updated low-stakes casino tournament schedules with your community using one free iframe."
          embedUrl="https://smarter.poker/embed/daily-tournaments?maxBuyIn=100"
          iframeTitle="Daily Poker Tournaments Under $100 | Smarter.Poker"
        />

        <SmarterAccountUnlockGate variant="video-drill" context="daily-tournaments-under-100" redirectPath="/daily-tournaments/under-100" />
      </main>
    </div>
  );
}
