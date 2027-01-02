/**
 * One dated tournament: what it is, whether it can still be entered, who of your
 * friends is going, and everything a player does next. This is the page a share
 * opens. Dated pages expire, so they are not for search engines.
 */
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../../../src/components/ui/HamburgerMenu';
import PokerNearMeFamilyNav from '../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import { PokerNearMePanelShell } from '../../../../src/components/poker-near-me/PokerNearMeConsole';
import PokerIdentityMark from '../../../../src/components/poker-near-me/PokerIdentityMark';
import { TournamentReminderButton } from '../../../../src/components/poker-near-me/TournamentValueBadges';
import { AskAFriend, GoingButton, ShareTournamentButton } from '../../../../src/components/poker-near-me/TournamentTogether';
import { buildVenueNavigationLinks, describeLateRegWindow } from '../../../../src/lib/poker-near-me/tournamentValue.mjs';
import { buildBankrollSessionHandoffUrl } from '../../../../src/lib/poker-near-me/tournamentIntelligence.mjs';
import { calendarLinkForMatch } from '../../../../src/lib/poker-near-me/alertWindow.mjs';
import { isOldListing, lastCheckedCopy } from '../../../../src/lib/poker-near-me/venueLastChecked.mjs';
import { tournamentDay, tournamentPagePath, tournamentShareImage, tournamentShareText, tournamentTime, tournamentTitle } from '../../../../src/lib/poker-near-me/tournamentPage.mjs';
import { fetchPublicTournament, requestOrigin } from '../../../../src/lib/poker-near-me/intentPagesServer.mjs';

const VenueReportProblem = dynamic(() => import('../../../../src/components/poker-near-me/VenueReportProblem'), { ssr: false });

export async function getServerSideProps({ params, req, res }) {
  const path = tournamentPagePath(params?.id);
  if (!path) return { notFound: true };
  const id = String(params.id).toLowerCase();
  const { lookupTournament } = await import('../../../../src/lib/poker-near-me/tournamentLookup.server.mjs');
  const { ok, row } = await fetchPublicTournament({ origin: requestOrigin(req), id, lookup: lookupTournament });
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  if (!ok) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { tournament: null, unavailable: true } };
  }
  if (!row) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    return { props: { tournament: null, unavailable: false } };
  }
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  const keep = ['venue_slug', 'venue_name', 'tournament_name', 'start_time', 'buy_in', 'guaranteed', 'starting_stack', 'level_duration_minutes',
    'late_registration', 'late_reg_minutes', 'late_reg_levels', 'game_type', 'format', 'rebuy_addon', 'bounty_amount', 'structure_sheet_url',
    'city', 'state', 'latitude', 'longitude', 'logo_url', 'venue_address', 'last_scraped', 'updated_at'];
  return {
    props: {
      unavailable: false,
      tournament: {
        ...Object.fromEntries(keep.map((key) => [key, row[key] ?? null])),
        id, venue_id: Number(row.venue_id), event_date: String(row.event_date).slice(0, 10),
        venue_timezone: row.venue_timezone || row.timezone || null,
      },
    },
  };
}

export default function TournamentPage({ tournament: t, unavailable }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(null);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const title = t ? tournamentTitle(t) : unavailable ? 'The Schedule Is Not Answering' : 'This Tournament Is Not Listed Any More';
  const when = now && t ? describeLateRegWindow(t, t.venue_timezone, now) : null;
  const status = !when ? '' : when.label || (['upcoming', 'scheduled'].includes(when.status) && Date.parse(`${t.event_date}T23:59:59Z`) >= now.getTime() ? 'Not Started Yet' : 'Registration Is Closed Or Not Published');
  const room = t ? `/hub/venues/${encodeURIComponent(t.venue_slug || t.venue_id)}` : '/hub/daily-tournaments';
  const go = t ? buildVenueNavigationLinks({ name: t.venue_name, address: t.venue_address, city: t.city, state: t.state, latitude: t.latitude, longitude: t.longitude }) : null;
  const calendar = t ? calendarLinkForMatch(t) : null;
  const checked = t ? lastCheckedCopy(t.last_scraped || t.updated_at, { timeZone: t.venue_timezone || undefined }) : null;
  const facts = t ? [
    ['Starts', [tournamentDay(t.event_date), tournamentTime(t.start_time) || 'Time Not Posted'].filter(Boolean).join(', ')],
    ['Buy-In', t.buy_in > 0 ? `$${Number(t.buy_in).toLocaleString('en-US')}` : t.buy_in === 0 ? 'Free' : 'Not Posted'],
    ['Late Registration', t.late_registration],
    ['Guarantee', t.guaranteed > 0 ? `$${Number(t.guaranteed).toLocaleString('en-US')}` : null],
    ['Game', [t.game_type, t.format].filter(Boolean).join(', ')],
    ['Bounty', t.bounty_amount > 0 ? `$${Number(t.bounty_amount).toLocaleString('en-US')}` : null],
    ['Starting Stack', t.starting_stack > 0 ? `${Number(t.starting_stack).toLocaleString('en-US')} Chips` : null],
    ['Levels', t.level_duration_minutes > 0 ? `${t.level_duration_minutes} Minutes` : null],
    ['Rebuy Or Add-On', t.rebuy_addon],
  ].filter(([, value]) => value) : [];

  return (
    <div className="pnm-location-listing pnm-tournament-page">
      <SEOHead title={t ? tournamentShareText(t) : title} noindex
        description={t ? `${title} At ${t.venue_name}${t.city ? ` In ${t.city}, ${t.state}` : ''}. Start Time, Buy-In And Late Registration.` : title}
        canonical={t ? `https://smarter.poker${tournamentPagePath(t.id)}` : 'https://smarter.poker/hub/daily-tournaments'}
        ogImage={t ? tournamentShareImage(t) : undefined} />
      <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <main className="pnm-location-listing__main">
        <PokerNearMePanelShell as="section" aria-labelledby="tournament-title">
          {t && <Link href={room} className="pnm-tournament-page__room">
            <PokerIdentityMark src={t.logo_url} name={t.venue_name} size={56} />
            <span><strong>{t.venue_name}</strong>{[t.city, t.state].filter(Boolean).join(', ')}</span>
          </Link>}
          <h1 id="tournament-title">{title}</h1>
          {status && <p role="status" className="pnm-tournament-page__status">{status}</p>}
          {t ? <>
            <dl className="pnm-tournament-page__facts">
              {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="pnm-tournament-page__actions">
              <GoingButton tournament={t} timeZone={t.venue_timezone} />
              <TournamentReminderButton tournament={t} timeZone={t.venue_timezone} />
              <AskAFriend tournament={t} />
              <ShareTournamentButton tournament={t} />
              {go && <a href={go.appleMaps} target="_blank" rel="noopener noreferrer">Directions</a>}
              {calendar && <a href={calendar}>Add To Calendar</a>}
              <Link href={buildBankrollSessionHandoffUrl(t)}>Log In Bankroll</Link>
              {/^https?:\/\//i.test(t.structure_sheet_url || '') && <a href={t.structure_sheet_url} target="_blank" rel="noopener noreferrer">Structure Sheet</a>}
              <Link href={room}>See The Room</Link>
            </div>
            <p className="pnm-tournament-page__checked">
              {checked && <span>{checked}</span>}
              {now && isOldListing(t.last_scraped || t.updated_at, now.getTime()) && <strong data-testid="old-listing">Not Rechecked In Over Three Weeks. Call The Room Before You Go.</strong>}
              <button type="button" onClick={() => setReporting(true)}>Is This Right?</button>
            </p>
          </> : <div className="pnm-tournament-page__actions">
            <Link href="/hub/daily-tournaments?tonight=1">See What You Can Still Enter</Link>
            <Link href="/hub/poker-near-me/lobby">Poker Near Me</Link>
          </div>}
        </PokerNearMePanelShell>
      </main>
      {reporting && <VenueReportProblem venueId={t.venue_id} venueName={t.venue_name} initialField="other"
        tournament={tournamentShareText(t)} onClose={() => setReporting(false)} />}
    </div>
  );
}
