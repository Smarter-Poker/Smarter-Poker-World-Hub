import React from 'react';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import SmarterScheduleAlertBar from './SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from './SmarterScheduleEmbedBox';
import SmarterAccountUnlockGate from './SmarterAccountUnlockGate';
import AiQuickAnswerBox from './AiQuickAnswerBox';
import NextStepSessionChain from './NextStepSessionChain';
import SmarterExitIntentOffer from './SmarterExitIntentOffer';
import { createClient } from '../../lib/supabaseServerClient';
import { requireServiceRoleKey } from '../../lib/server/serviceRoleKey';
import { applyListedRoomFilter, isListedRoom } from '../../lib/poker-near-me/listedRooms.mjs';
import { isServableDailyTournamentRow } from '../../lib/poker-near-me/dailyTournamentData.mjs';
import { setPublicSeoHtmlCache } from '../../lib/seo/edgeCacheHeaders.mjs';

const SITE = 'https://smarter.poker';

export const TOURNAMENT_FILTER_CONFIGS = {
  tonight: {
    slug: 'tonight',
    path: '/daily-tournaments/tonight',
    title: 'Poker Tournaments Tonight Across The U.S.',
    heading: 'Live U.S. Poker Tournaments Running Tonight',
    eyebrow: 'Live Tonight Schedule',
    description:
      'Find Verified Casino Poker Tournaments Running Tonight Across The United States With Buy-Ins, Start Times, Guarantees, And Live Venue Schedules.',
    lead:
      'Browse Verified Casino And Cardroom Poker Tournaments Scheduled For Today And Tonight Nationwide, Ranked By Guaranteed Prize Pool And Start Time.',
    metricLabel: 'Active Events Tonight',
    embedUrl: 'https://smarter.poker/embed/daily-tournaments?state=NV',
    embedLabel: 'Embed Tonight Poker Tournament Schedules On Your Site',
    embedDescription:
      'Paste One Zero-Cookie Iframe To Display Always-Updated Casino Poker Tournament Schedules Automatically.',
    faqs: [
      {
        q: 'How Are Tonight Poker Tournament Schedules Verified?',
        a: 'Smarter.Poker Cross-Checks Active Casino And Cardroom Daily Schedules Against Listed Venues And Removes Expired Or Suppressed Events Automatically.',
      },
      {
        q: 'What Time Do Most Nightly Casino Poker Tournaments Start?',
        a: 'Most U.S. Nightly Poker Tournaments Begin Between 6:00 PM And 7:30 PM Local Time, With Late Registration Typically Open Through Levels 4 To 6.',
      },
    ],
  },
  plo: {
    slug: 'plo',
    path: '/daily-tournaments/plo',
    title: 'Daily PLO & Omaha Poker Tournaments (U.S.)',
    heading: 'Live U.S. Daily Pot-Limit Omaha (PLO) Tournaments',
    eyebrow: 'PLO & Omaha Live Schedule',
    description:
      'Discover Verified Daily And Weekly Pot-Limit Omaha (PLO) And Omaha Hi-Lo Casino Poker Tournaments Across The United States With Buy-Ins And Guarantees.',
    lead:
      'Compare Verified Live Pot-Limit Omaha (PLO), PLO8, And Big O Casino Tournaments Running Weekly Across U.S. Poker Rooms.',
    metricLabel: 'Active PLO Events',
    embedUrl: 'https://smarter.poker/embed/daily-tournaments?state=NV',
    embedLabel: 'Embed Live PLO Poker Tournament Schedules On Your Site',
    embedDescription:
      'Share Always-Updated Live Omaha And Daily Casino Tournament Schedules With Your Community Using One Free Iframe.',
    faqs: [
      {
        q: 'Where Can I Find Live Pot-Limit Omaha Tournaments?',
        a: 'Major Markets Including Las Vegas, Texas, Florida, California, And The Midwest Run Weekly PLO And Omaha Hi-Lo Tournaments Listed With Verified Start Times.',
      },
      {
        q: 'Are PLO Daily Tournaments Free To Browse On Smarter.Poker?',
        a: 'Yes. Every Daily Poker Tournament Schedule, Venue Detail Page, And PLO Calculator On Smarter.Poker Is 100% Free With Zero Paywalls.',
      },
    ],
  },
  guaranteed: {
    slug: 'guaranteed',
    path: '/daily-tournaments/guaranteed',
    title: 'Guaranteed Daily Poker Tournaments (GTD)',
    heading: 'Top U.S. Guaranteed Daily Poker Tournaments',
    eyebrow: 'Verified GTD Prize Pools',
    description:
      'Compare The Largest Guaranteed Prize Pool (GTD) Daily And Weekly Casino Poker Tournaments Across The United States Ranked By Guaranteed Payout.',
    lead:
      'Track Verified Nightly And Weekly Casino Poker Tournaments Featuring Guaranteed Prize Pools Nationwide, Ranked From Highest Guarantee Down.',
    metricLabel: 'Active GTD Events',
    embedUrl: 'https://smarter.poker/embed/daily-tournaments?state=NV',
    embedLabel: 'Embed Guaranteed Poker Tournament Schedules On Your Site',
    embedDescription:
      'Add Live Guaranteed Casino Tournament Schedules To Any Poker Blog Or Club Page With Zero Cookies.',
    faqs: [
      {
        q: 'What Does GTD Mean In A Daily Poker Tournament?',
        a: 'GTD Means The Poker Room Guarantees A Minimum Total Prize Pool Regardless Of Player Turnout, Creating Potential Overlay Value When Entries Fall Short.',
      },
      {
        q: 'How Are Guaranteed Tournaments Ranked On This Page?',
        a: 'Active Verified Events Are Ranked By Total Guaranteed Prize Pool From Highest To Lowest, With Buy-In And Starting Venue Details Shown Upfront.',
      },
    ],
  },
  seniors: {
    slug: 'seniors',
    path: '/daily-tournaments/seniors',
    title: 'Senior Poker Tournaments (50+ Live U.S.)',
    heading: 'Live U.S. Senior Poker Tournaments (50+ / 55+)',
    eyebrow: 'Verified Senior Events',
    description:
      'Browse Verified Weekly Senior Poker Tournaments (50+, 55+, And 60+) At U.S. Casinos And Cardrooms With Buy-Ins, Start Times, And Guarantees.',
    lead:
      'Find Active Weekly Senior Poker Tournaments Across U.S. Casinos Featuring Accessible Buy-Ins, Daytime Start Times, And Verified Venue Schedules.',
    metricLabel: 'Active Senior Events',
    embedUrl: 'https://smarter.poker/embed/daily-tournaments?state=NV',
    embedLabel: 'Embed Live Senior Poker Tournament Schedules On Your Site',
    embedDescription:
      'Share Verified Weekly Senior Casino Poker Schedules With Your Club Or Website Using One Free Iframe.',
    faqs: [
      {
        q: 'What Is The Minimum Age For Casino Senior Poker Tournaments?',
        a: 'Most U.S. Casino Senior Poker Tournaments Require Players To Be At Least 50 Years Old, While Select Rooms Run 55+ Or 60+ Events.',
      },
      {
        q: 'When Do Most Senior Poker Tournaments Run?',
        a: 'Senior Events Typically Run On Weekday Mornings Or Early Afternoons (10:00 AM To 1:00 PM) With Deep Starting Stacks And Comfortable Blind Levels.',
      },
    ],
  },
};

export async function buildDailyTournamentFilterProps(filterKey, { req, res, query } = {}) {
  const cfg = TOURNAMENT_FILTER_CONFIGS[filterKey] || TOURNAMENT_FILTER_CONFIGS.tonight;
  const now = new Date();
  const updatedDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
  const todayWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
  })
    .format(now)
    .toLowerCase();

  let events = [];
  let totalMatched = 0;
  let totalVenues = 0;
  let stateBreakdown = [];

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey(`pages/daily-tournaments/${cfg.slug}`);
    const supabase = createClient(url, key);

    let q = supabase
      .from('venue_daily_tournaments')
      .select(
        'id, venue_id, tournament_name, day_of_week, start_time, buy_in, guaranteed, game_type, is_active, is_suppressed, data_quality, event_date, source_url, scrape_source, human_verified',
      )
      .eq('is_active', true);

    if (filterKey === 'guaranteed') {
      q = q.gt('guaranteed', 0).order('guaranteed', { ascending: false }).limit(500);
    } else {
      q = q.order('guaranteed', { ascending: false, nullsFirst: false }).limit(600);
    }

    const { data: rows } = await q;

    const filteredRows = (rows || []).filter((r) => {
      if (!isServableDailyTournamentRow(r)) return false;
      if (r.event_date && String(r.event_date).slice(0, 10) < updatedDate) return false;
      const name = String(r.tournament_name || '');
      const game = String(r.game_type || '');
      const dow = String(r.day_of_week || '').toLowerCase();
      if (filterKey === 'tonight') {
        return dow.includes('daily') || dow.includes(todayWeekday) || dow.includes(todayWeekday.slice(0, 3));
      }
      if (filterKey === 'plo') {
        return /\b(plo|plo8|omaha|big\s*o)\b/i.test(`${name} ${game}`);
      }
      if (filterKey === 'guaranteed') {
        return Number(r.guaranteed || 0) > 0;
      }
      if (filterKey === 'seniors') {
        return /\b(senior|seniors|50\+|55\+|60\+)\b/i.test(name);
      }
      return true;
    });

    const venueIds = [...new Set(filteredRows.map((r) => Number(r.venue_id)).filter((id) => Number.isInteger(id) && id > 0))];
    const venueMap = new Map();
    for (let i = 0; i < venueIds.length; i += 200) {
      const { data: venues } = await applyListedRoomFilter(
        supabase
          .from('poker_venues')
          .select('id, name, city, state, venue_type, is_active, is_suppressed, canonical_venue_id, source, data_quality')
          .in('id', venueIds.slice(i, i + 200)),
      );
      for (const v of venues || []) {
        if (!isListedRoom(v)) continue;
        venueMap.set(Number(v.id), {
          name: v.name || 'Poker Room',
          city: v.city || '',
          state: String(v.state || '').toUpperCase(),
        });
      }
    }

    const stateCounts = new Map();
    const venueSeen = new Set();
    const joined = [];
    for (const r of filteredRows) {
      const v = venueMap.get(Number(r.venue_id));
      if (!v) continue;
      venueSeen.add(Number(r.venue_id));
      if (v.state) stateCounts.set(v.state, (stateCounts.get(v.state) || 0) + 1);
      joined.push({
        id: r.id,
        venueId: Number(r.venue_id),
        venueName: v.name,
        city: v.city,
        state: v.state,
        tournamentName: r.tournament_name || 'Daily Poker Tournament',
        dayOfWeek: r.day_of_week || 'Daily',
        startTime: r.start_time || '',
        buyIn: Number(r.buy_in || 0),
        guaranteed: Number(r.guaranteed || 0),
        gameType: r.game_type || 'NLH',
      });
    }

    joined.sort((a, b) => b.guaranteed - a.guaranteed || a.buyIn - b.buyIn);
    totalMatched = joined.length;
    totalVenues = venueSeen.size;
    events = joined.slice(0, 60);
    stateBreakdown = [...stateCounts.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  } catch {
    events = [];
  }

  const pageUrl = `${SITE}${cfg.path}`;
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  if (wantsMd && res) {
    const mdLines = [
      `# ${cfg.heading} | Smarter.Poker`,
      '',
      `URL: ${pageUrl}`,
      `Last Verified: ${updatedDate}`,
      `${cfg.metricLabel}: ${totalMatched}`,
      `Active U.S. Venues: ${totalVenues}`,
      '',
      `## Featured ${cfg.heading}`,
      ...events.slice(0, 25).map(
        (e) =>
          `- $${e.buyIn} ${e.tournamentName} at ${e.venueName} (${e.city ? `${e.city}, ${e.state}` : e.state}) - ${e.dayOfWeek}${e.startTime ? ` ${e.startTime}` : ''}${e.guaranteed > 0 ? ` | $${e.guaranteed.toLocaleString()} GTD` : ''} (https://smarter.poker/hub/venues/${e.venueId})`,
      ),
      '',
      '## Frequently Asked Questions',
      ...cfg.faqs.flatMap((f) => [`### ${f.q}`, f.a, '']),
      '## Related Links',
      '- [All U.S. Daily Poker Tournaments](https://smarter.poker/daily-tournaments)',
      '- [Daily Poker Tournaments Under $100](https://smarter.poker/daily-tournaments/under-100)',
      '- [Club Commander Poker Room Software](https://smarter.poker/club-commander)',
    ];
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(mdLines.join('\n'));
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    setPublicSeoHtmlCache(res, { sMaxAge: 900, staleWhileRevalidate: 86400, req });
  }

  return {
    props: {
      filterKey: cfg.slug,
      events,
      totalMatched,
      totalVenues,
      stateBreakdown,
      updatedDate,
    },
  };
}

export default function DailyTournamentFilterHubPage({
  filterKey = 'tonight',
  events = [],
  totalMatched = 0,
  totalVenues = 0,
  stateBreakdown = [],
  updatedDate = '',
}) {
  const cfg = TOURNAMENT_FILTER_CONFIGS[filterKey] || TOURNAMENT_FILTER_CONFIGS.tonight;
  const pageUrl = `${SITE}${cfg.path}`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: cfg.heading,
      description: cfg.description,
      url: pageUrl,
      datePublished: '2026-01-01',
      dateModified: updatedDate || new Date().toISOString().slice(0, 10),
      inLanguage: 'en-US',
      isAccessibleForFree: true,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: cfg.heading,
      url: pageUrl,
      numberOfItems: totalMatched,
      itemListElement: events.slice(0, 20).map((e, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${e.buyIn > 0 ? `$${e.buyIn} ` : ''}${e.tournamentName} At ${e.venueName}`,
        url: `${SITE}/hub/venues/${e.venueId}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: cfg.faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Daily Tournaments', item: `${SITE}/daily-tournaments` },
        { '@type': 'ListItem', position: 3, name: cfg.title, item: pageUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100dvh', background: '#06101f', color: '#e2e8f0' }}>
      <SEOHead
        title={cfg.title}
        description={cfg.description}
        canonical={cfg.path}
        markdownUrl={`${pageUrl}.md`}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/daily-tournaments" style={{ color: '#38bdf8' }}>Daily Tournaments</Link>
          {' / '}
          <span>{cfg.title}</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.3)', padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
            {cfg.eyebrow} · Verified {updatedDate}
          </div>
          <h1 style={{ fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 900, margin: '0 0 10px', color: '#f8fafc' }}>
            {cfg.heading}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
            {cfg.lead}
          </p>
          {events[0] && (
            <div style={{ background: '#06101f', border: '1px solid rgba(92, 200, 251, 0.4)', padding: '10px 14px', marginBottom: 16, fontSize: 13.5, color: '#e2e8f0' }}>
              <strong style={{ color: '#5cc8fb' }}>Updated Today ({updatedDate}):</strong>{' '}
              Top Featured Event:{' '}
              <Link href={`/hub/venues/${events[0].venueId}`} style={{ color: '#00d4ff', fontWeight: 800, textDecoration: 'none' }}>
                {events[0].buyIn > 0 ? `$${events[0].buyIn} ` : ''}{events[0].tournamentName} At {events[0].venueName}
              </Link>
              {events[0].guaranteed > 0 ? ` ($${events[0].guaranteed.toLocaleString()} GTD)` : ''}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: '10px 14px' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#00d4ff' }}>{totalMatched.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>{cfg.metricLabel}</div>
            </div>
            <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: '10px 14px' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#5cc8fb' }}>{totalVenues.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Participating U.S. Venues</div>
            </div>
          </div>
        </header>

        <nav aria-label="Tournament Filter Hubs" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
          {[
            { href: '/daily-tournaments', label: 'All Daily' },
            { href: '/daily-tournaments/tonight', label: 'Tonight' },
            { href: '/daily-tournaments/under-100', label: 'Under $100' },
            { href: '/daily-tournaments/guaranteed', label: 'Guaranteed (GTD)' },
            { href: '/daily-tournaments/plo', label: 'PLO / Omaha' },
            { href: '/daily-tournaments/seniors', label: 'Seniors (50+)' },
          ].map((tab) => {
            const active = tab.href === cfg.path;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  fontSize: 13,
                  fontWeight: 800,
                  textDecoration: 'none',
                  background: active ? '#00d4ff' : '#0a1a2b',
                  color: active ? '#06101f' : '#e2e8f0',
                  border: active ? '1px solid #00d4ff' : '1px solid rgba(148,184,224,0.28)',
                }}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <SmarterScheduleAlertBar
          variant="daily"
          label={cfg.title}
          redirectPath={cfg.path}
        />

        {stateBreakdown.length > 0 ? (
          <section aria-label="Top States" style={{ marginBottom: 22, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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

        <section aria-labelledby="filtered-tournaments-list" data-testid={`daily-tournaments-${cfg.slug}-list`} style={{ marginBottom: 28 }}>
          <h2 id="filtered-tournaments-list" style={{ fontSize: 21, color: '#f8fafc', marginBottom: 14 }}>
            {cfg.heading}
          </h2>
          {events.length === 0 ? (
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 24 }}>
              <p style={{ margin: '0 0 12px', fontSize: 15, color: '#cbd5e1' }}>
                No Active Events Matched This Filter Right Now. Browse All Verified U.S. Daily Poker Tournaments By State.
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
                    <span style={{ fontSize: 16, fontWeight: 900, color: '#00d4ff' }}>
                      {e.buyIn > 0 ? `$${e.buyIn.toLocaleString()} Buy-In` : 'See Venue'}
                    </span>
                    {e.guaranteed > 0 ? (
                      <span style={{ fontSize: 13, fontWeight: 800, color: '#5cc8fb' }}>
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

        <section aria-labelledby="filtered-tournaments-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="filtered-tournaments-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {cfg.faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <SmarterScheduleEmbedBox
          label={cfg.embedLabel}
          description={cfg.embedDescription}
          embedUrl={cfg.embedUrl}
          iframeTitle={`${cfg.title} | Smarter.Poker`}
        />

        <AiQuickAnswerBox
          label={`Quick Answer: ${cfg.title} (2027)`}
          summary={cfg.description}
          links={[
            { href: '/daily-tournaments', label: 'All US Daily Tournaments' },
            { href: '/poker-rooms', label: 'Live US Poker Rooms' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
          ]}
        />

        <NextStepSessionChain
          heading="Explore More Live Poker Schedules & Tools"
          steps={[
            { href: '/daily-tournaments', label: 'All U.S. Daily Tournaments' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/freerolls', label: '5 Free Daily Poker Freerolls' },
            { href: `/auth/signup?redirect=/daily-tournaments/${cfg.slug}&src=session-chain`, label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterAccountUnlockGate
          variant="video-drill"
          context={`daily-tournaments-${cfg.slug}`}
          redirectPath={`/daily-tournaments/${cfg.slug}`}
        />

        <SmarterExitIntentOffer
          context={`daily-tournaments-${cfg.slug}`}
          redirectPath={`/daily-tournaments/${cfg.slug}`}
          headline="Before You Go: Get Tonight's Poker Tournament Alerts Free"
          subline="Create Your Free Smarter.Poker Account To Save Favorite Rooms, Track Buy-Ins, And Join KINGS CLUB."
        />
      </main>
    </div>
  );
}
