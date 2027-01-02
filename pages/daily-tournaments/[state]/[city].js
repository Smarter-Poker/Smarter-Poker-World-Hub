/**
 * /daily-tournaments/[state]/[city]
 * Dedicated SSR U.S. City Daily & Nightly Poker Tournaments Hub
 * with interactive Day-of-Week, Buy-In Tier & Game-Type filters,
 * rich ItemList + FAQPage + BreadcrumbList schema, .ics calendar feed,
 * and AI/Markdown discovery links.
 */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../../src/components/seo/SmarterScheduleEmbedBox';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
  dailyTournamentsStatePath,
} from '../../../src/lib/seo/usDailyTournamentStates.mjs';

const DAYS_FILTER = ['All', 'Daily', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const BUYIN_FILTER = [
  { id: 'all', label: 'All Buy-Ins' },
  { id: 'under100', label: 'Under $100' },
  { id: '100to300', label: '$100 To $300' },
  { id: 'over300', label: '$300+' },
];
const GAME_FILTER = ['All', 'NLH', 'PLO', 'Mixed'];

function slugifyCity(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function getServerSideProps({ params, res }) {
  const stateMeta = findUsStateByParam(params?.state);
  if (!stateMeta) return { notFound: true };

  const requestedCitySlug = slugifyCity(params?.city);
  if (!requestedCitySlug) return { notFound: true };

  if (String(params?.state || '').toLowerCase() !== stateMeta.slug) {
    return {
      redirect: {
        destination: `/daily-tournaments/${stateMeta.slug}/${requestedCitySlug}`,
        permanent: true,
      },
    };
  }

  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');

  const venuesById = new Map();
  const siblingCitiesMap = new Map();
  const tournaments = [];
  let cityDisplayName = '';

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/daily-tournaments/[state]/[city]');
    const supabase = createClient(url, key);

    const { data: venueRows } = await supabase
      .from('poker_venues')
      .select('id, name, city, state, venue_type')
      .eq('is_active', true)
      .ilike('state', stateMeta.code)
      .limit(1000);

    const cityVenueIds = [];
    for (const v of venueRows || []) {
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      const cSlug = slugifyCity(v.city);
      if (cSlug) {
        if (!siblingCitiesMap.has(cSlug)) {
          siblingCitiesMap.set(cSlug, { slug: cSlug, name: v.city, venueCount: 0 });
        }
        siblingCitiesMap.get(cSlug).venueCount += 1;
      }
      if (cSlug !== requestedCitySlug) continue;
      if (!cityDisplayName && v.city) cityDisplayName = v.city;
      cityVenueIds.push(id);
      venuesById.set(id, {
        id,
        name: v.name || 'Poker Room',
        city: v.city || '',
        state: stateMeta.code,
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    if (cityVenueIds.length === 0) {
      return { notFound: true };
    }

    const seenSlots = new Set();
    for (let i = 0; i < cityVenueIds.length; i += 200) {
      const { data: tRows } = await supabase
        .from('venue_daily_tournaments')
        .select('id, venue_id, tournament_name, day_of_week, start_time, buy_in, guaranteed, game_type, source_url')
        .in('venue_id', cityVenueIds.slice(i, i + 200))
        .eq('is_active', true)
        .limit(1000);
      for (const t of tRows || []) {
        const v = venuesById.get(Number(t.venue_id));
        if (!v) continue;
        const slotKey = `${t.venue_id}|${(t.day_of_week || '').toLowerCase()}|${(t.start_time || '').toLowerCase()}|${t.buy_in || 0}|${(t.tournament_name || '').toLowerCase()}`;
        if (seenSlots.has(slotKey)) continue;
        seenSlots.add(slotKey);
        tournaments.push({
          id: t.id,
          venueId: v.id,
          venueName: v.name,
          venueType: v.venueType,
          name: t.tournament_name || `${t.game_type || 'NLH'} Daily Tournament`,
          day: t.day_of_week || 'Daily',
          time: t.start_time || 'TBD',
          buyIn: Number(t.buy_in) || 0,
          buyInStated: t.buy_in != null,
          guaranteed: Number(t.guaranteed) || 0,
          gameType: t.game_type || 'NLH',
          sourceUrl: t.source_url || null,
        });
      }
    }
  } catch {
    return { notFound: true };
  }

  tournaments.sort((a, b) => (b.guaranteed - a.guaranteed) || (a.buyIn - b.buyIn));

  const siblingCities = [...siblingCitiesMap.values()]
    .filter((c) => c.slug !== requestedCitySlug)
    .sort((a, b) => b.venueCount - a.venueCount)
    .slice(0, 12);

  return {
    props: {
      stateMeta,
      cityName: cityDisplayName || requestedCitySlug,
      citySlug: requestedCitySlug,
      venueCount: venuesById.size,
      tournaments,
      siblingCities,
    },
  };
}

export default function CityDailyTournamentsPage({
  stateMeta,
  cityName,
  citySlug,
  venueCount,
  tournaments,
  siblingCities,
}) {
  const [dayFilter, setDayFilter] = useState('All');
  const [buyInFilter, setBuyInFilter] = useState('all');
  const [gameFilter, setGameFilter] = useState('All');

  const filtered = useMemo(() => {
    return tournaments.filter((t) => {
      if (dayFilter !== 'All') {
        const d = String(t.day || '').toLowerCase();
        if (dayFilter === 'Daily') {
          if (!d.includes('daily') && !d.includes('every')) return false;
        } else if (!d.includes(dayFilter.toLowerCase()) && !d.includes('daily')) {
          return false;
        }
      }
      if (buyInFilter === 'under100' && (t.buyIn <= 0 || t.buyIn >= 100)) return false;
      if (buyInFilter === '100to300' && (t.buyIn < 100 || t.buyIn > 300)) return false;
      if (buyInFilter === 'over300' && t.buyIn <= 300) return false;
      if (gameFilter !== 'All') {
        const g = String(t.gameType || '').toUpperCase();
        if (gameFilter === 'NLH' && !g.includes('NLH') && !g.includes('HOLD')) return false;
        if (gameFilter === 'PLO' && !g.includes('PLO') && !g.includes('OMAHA')) return false;
        if (gameFilter === 'Mixed' && (g.includes('NLH') || g.includes('PLO'))) return false;
      }
      return true;
    });
  }, [tournaments, dayFilter, buyInFilter, gameFilter]);

  const canonicalPath = `/daily-tournaments/${stateMeta.slug}/${citySlug}`;
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const icsUrl = `/api/calendar/daily-tournaments.ics?state=${stateMeta.code}&city=${encodeURIComponent(citySlug)}`;
  const mdUrl = `${canonicalPath}.md`;
  const chatGptPromptUrl = `https://chatgpt.com/?q=${encodeURIComponent(`Summarize tonight's best daily poker tournaments in ${cityName}, ${stateMeta.name} from ${canonicalUrl}`)}`;

  const numericBuyIns = tournaments.map((t) => Number(t.buyIn || 0)).filter((b) => Number.isFinite(b) && b > 0);
  const lowestBuyIn = numericBuyIns.length > 0 ? Math.min(...numericBuyIns) : 0;
  const topVenueNames = [...new Set(tournaments.map((t) => t.venueName).filter(Boolean))].slice(0, 4);

  const pageTitle =
    tournaments.length > 0 && lowestBuyIn > 0
      ? `${cityName}, ${stateMeta.code} Poker Tournaments (${tournaments.length} From $${lowestBuyIn.toLocaleString('en-US')})`
      : `${cityName}, ${stateMeta.code} Daily Poker Tournaments`;
  const pageDescription =
    tournaments.length > 0 && lowestBuyIn > 0
      ? `${tournaments.length} live ${cityName}, ${stateMeta.name} daily and nightly poker tournaments starting from $${lowestBuyIn.toLocaleString('en-US')} across ${venueCount} active venues with guarantees, start times, and calendar feeds.`
      : `Live ${cityName}, ${stateMeta.name} daily and nightly poker tournament schedules across ${venueCount} active venues with buy-ins, guarantees, start times, and calendar feeds.`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'U.S. Daily Tournaments', item: 'https://smarter.poker/daily-tournaments' },
        { '@type': 'ListItem', position: 3, name: stateMeta.name, item: `https://smarter.poker${dailyTournamentsStatePath(stateMeta)}` },
        { '@type': 'ListItem', position: 4, name: cityName, item: canonicalUrl },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${cityName}, ${stateMeta.name} Daily Poker Tournaments`,
      url: canonicalUrl,
      numberOfItems: tournaments.length,
      itemListElement: tournaments.slice(0, 25).map((t, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Event',
          name: `${t.name} at ${t.venueName}`,
          location: {
            '@type': 'Place',
            name: t.venueName,
            address: {
              '@type': 'PostalAddress',
              addressLocality: cityName,
              addressRegion: stateMeta.code,
              addressCountry: 'US',
            },
          },
          // A freeroll's 0 is a stated price. No buy-in on file is not a free tournament.
          ...(t.buyInStated
            ? { offers: { '@type': 'Offer', price: t.buyIn, priceCurrency: 'USD', url: canonicalUrl } }
            : {}),
        },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: `Where Can I Play Daily Poker Tournaments In ${cityName}, ${stateMeta.name}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Smarter.Poker tracks ${tournaments.length} active daily and nightly poker tournament slots across ${venueCount} listed poker rooms in ${cityName}, ${stateMeta.name}, including buy-ins, guarantees, start times, and venue types.`,
          },
        },
        {
          '@type': 'Question',
          name: `Can I Subscribe To The ${cityName} Daily Poker Tournament Schedule?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Yes. Use the free iCalendar (.ics) feed on this page to add ${cityName}, ${stateMeta.name} nightly poker tournaments directly to Apple Calendar or Google Calendar.`,
          },
        },
        ...(lowestBuyIn > 0
          ? [
              {
                '@type': 'Question',
                name: `What Is The Lowest Buy-In Daily Poker Tournament In ${cityName}, ${stateMeta.name}?`,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: `Verified daily poker tournaments in ${cityName}, ${stateMeta.name} start from $${lowestBuyIn.toLocaleString('en-US')}${topVenueNames.length > 0 ? ` across active rooms including ${topVenueNames.join(', ')}` : ''}.`,
                },
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#070b14', color: '#f1f5f9' }}>
      <SEOHead
        title={pageTitle}
        description={pageDescription}
        canonical={canonicalUrl}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Home</Link>
          {' / '}
          <Link href="/daily-tournaments" style={{ color: '#38bdf8' }}>U.S. Daily Tournaments</Link>
          {' / '}
          <Link href={dailyTournamentsStatePath(stateMeta)} style={{ color: '#38bdf8' }}>{stateMeta.name}</Link>
          {' / '}
          <span style={{ color: '#e2e8f0' }}>{cityName}</span>
        </nav>

        <h1 style={{ fontSize: 'clamp(26px, 4vw, 38px)', fontWeight: 900, margin: '0 0 10px', color: '#ffffff' }}>
          {`${cityName}, ${stateMeta.name} Daily & Nightly Poker Tournaments`}
        </h1>
        <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820, margin: '0 0 18px' }}>
          {`Live schedule of ${tournaments.length} recurring daily poker tournaments across ${venueCount} active venues in ${cityName}, ${stateMeta.code}. Filter by day, buy-in tier, or game format below.`}
        </p>

        {/* Action & AI Discovery Bar */}
        <SmarterScheduleAlertBar
          variant="daily"
          label={`${cityName}, ${stateMeta.code}`}
          redirectPath={canonicalPath}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 22 }}>
          <a
            href={icsUrl}
            style={{ background: '#0ea5e9', color: '#082f49', fontWeight: 800, fontSize: 13, padding: '9px 14px', textDecoration: 'none' }}
          >
            Add To Calendar (.Ics)
          </a>
          <a
            href={mdUrl}
            style={{ background: '#111c33', color: '#38bdf8', border: '1px solid #1e3a5f', fontWeight: 700, fontSize: 13, padding: '9px 14px', textDecoration: 'none' }}
          >
            Markdown Mirror (.Md)
          </a>
          <a
            href={`/api/ai/daily-tournaments?state=${stateMeta.code}&query=${encodeURIComponent(cityName)}`}
            style={{ background: '#111c33', color: '#38bdf8', border: '1px solid #1e3a5f', fontWeight: 700, fontSize: 13, padding: '9px 14px', textDecoration: 'none' }}
          >
            Live JSON API
          </a>
          <a
            href={chatGptPromptUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ background: '#111c33', color: '#e2e8f0', border: '1px solid #334155', fontWeight: 700, fontSize: 13, padding: '9px 14px', textDecoration: 'none' }}
          >
            Summarize In ChatGPT
          </a>
          <Link
            href={`/embed/daily-tournaments?state=${stateMeta.code}&city=${encodeURIComponent(citySlug)}`}
            style={{ background: '#111c33', color: '#5cc8fb', border: '1px solid #1e3a5f', fontWeight: 700, fontSize: 13, padding: '9px 14px', textDecoration: 'none' }}
          >
            Embed Live Widget
          </Link>
        </div>

        {/* Interactive Filter Bar */}
        <section
          aria-label="Filter Daily Tournaments"
          style={{ background: '#0f172a', border: '1px solid #1e293b', padding: 16, marginBottom: 22 }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {DAYS_FILTER.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDayFilter(d)}
                  style={{
                    padding: '6px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: dayFilter === d ? '#38bdf8' : '#1e293b',
                    color: dayFilter === d ? '#082f49' : '#e2e8f0',
                    border: '1px solid #334155',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {BUYIN_FILTER.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBuyInFilter(b.id)}
                  style={{
                    padding: '6px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: buyInFilter === b.id ? '#5cc8fb' : '#1e293b',
                    color: buyInFilter === b.id ? '#082f49' : '#e2e8f0',
                    border: '1px solid #334155',
                  }}
                >
                  {b.label}
                </button>
              ))}
              {GAME_FILTER.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGameFilter(g)}
                  style={{
                    padding: '6px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: gameFilter === g ? '#86daff' : '#1e293b',
                    color: gameFilter === g ? '#071321' : '#e2e8f0',
                    border: '1px solid #334155',
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Tournament Table */}
        <section style={{ overflowX: 'auto', border: '1px solid #1e293b', background: '#0b1220' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: '#111c33', color: '#94a3b8', textAlign: 'left', borderBottom: '1px solid #1e293b' }}>
                <th style={{ padding: '12px 14px' }}>Day</th>
                <th style={{ padding: '12px 14px' }}>Start Time</th>
                <th style={{ padding: '12px 14px' }}>Venue & Type</th>
                <th style={{ padding: '12px 14px' }}>Tournament</th>
                <th style={{ padding: '12px 14px' }}>Buy-In</th>
                <th style={{ padding: '12px 14px' }}>Guarantee</th>
                <th style={{ padding: '12px 14px' }}>Game</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} style={{ borderBottom: '1px solid #172033' }}>
                  <td style={{ padding: '11px 14px', color: '#cbd5e1' }}>{t.day}</td>
                  <td style={{ padding: '11px 14px', fontWeight: 700, color: '#ffffff' }}>{t.time}</td>
                  <td style={{ padding: '11px 14px' }}>
                    <div style={{ fontWeight: 700, color: '#ffffff' }}>{t.venueName}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>{t.venueType}</div>
                  </td>
                  <td style={{ padding: '11px 14px', color: '#e2e8f0' }}>
                    {t.sourceUrl ? (
                      <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#38bdf8', textDecoration: 'underline' }}>
                        {t.name}
                      </a>
                    ) : (
                      t.name
                    )}
                  </td>
                  <td style={{ padding: '11px 14px', fontWeight: 800, color: '#38bdf8' }}>
                    {t.buyIn > 0 ? `$${t.buyIn.toLocaleString('en-US')}` : 'See Room'}
                  </td>
                  <td style={{ padding: '11px 14px', fontWeight: 800, color: '#5cc8fb' }}>
                    {t.guaranteed > 0 ? `$${t.guaranteed.toLocaleString('en-US')}` : '-'}
                  </td>
                  <td style={{ padding: '11px 14px', color: '#cbd5e1' }}>{t.gameType}</td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>
                    No Daily Tournaments Match The Selected Filters. Try Selecting All Buy-Ins Or All Days.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>

        {siblingCities.length > 0 ? (
          <section style={{ marginTop: 32 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#ffffff', marginBottom: 12 }}>
              {`More Daily Poker Tournament Cities In ${stateMeta.name}`}
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {siblingCities.map((c) => (
                <Link
                  key={c.slug}
                  href={`/daily-tournaments/${stateMeta.slug}/${c.slug}`}
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    color: '#38bdf8',
                    padding: '8px 14px',
                    fontSize: 13,
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  {`${c.name} Poker Tournaments`}
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: '#ffffff', marginBottom: 12 }}>
            National Daily Tournament Filters
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/daily-tournaments/tonight" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#38bdf8', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Poker Tournaments Tonight</Link>
            <Link href="/daily-tournaments/under-100" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#38bdf8', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Under $100 Tournaments</Link>
            <Link href="/daily-tournaments/plo" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#38bdf8', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Daily PLO Tournaments</Link>
            <Link href="/daily-tournaments/guaranteed" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#38bdf8', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Guaranteed Tournaments</Link>
            <Link href="/daily-tournaments/seniors" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#38bdf8', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Senior Tournaments (50+)</Link>
            <Link href="/club-commander" style={{ background: '#0f172a', border: '1px solid #1e293b', color: '#5cc8fb', padding: '8px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Club Commander Room Software</Link>
          </div>
        </section>

        <SmarterScheduleEmbedBox
          embedUrl={`https://smarter.poker/embed/daily-tournaments?state=${stateMeta.code}&city=${encodeURIComponent(citySlug)}`}
          label={`Embed Live ${cityName}, ${stateMeta.code} Daily Poker Tournaments On Your Site`}
        />

        <div style={{ marginTop: 32 }}>
          <SmarterAccountUnlockGate
            headline={`Track ${cityName} Tournament Results & Bankroll For Free`}
            subcopy="Save favorite nightly schedules, log sessions, and drill ICM final-table spots in the free Smarter.Poker Felt Lab."
          />
        </div>
      </main>
    </div>
  );
}
