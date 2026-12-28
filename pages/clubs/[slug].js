/**
 * SEO-Indexed Public Live Club Microsite (`pages/clubs/[slug].js`, P3-23).
 *
 * Server-rendered `#SMARTERDESIGN` public microsite for Club Commander poker rooms:
 * - Edge-cached (`Cache-Control: public, s-maxage=30, stale-while-revalidate=60`)
 * - Resolves numeric `venue_id` (`/clubs/1828`), leading-ID slugs (`/clubs/1828-lodge-card-club`),
 *   or slugified `poker_venues` records, with 4-second `AbortController` live room telemetry
 *   from `${COMMANDER_ORIGIN}/api/commander/public/venue-live-snapshot?venue_id=${venueId}`
 * - Emits XSS-hardened Schema.org `EntertainmentBusiness` / `LocalBusiness` + `Event` JSON-LD
 *   with every `<` escaped as `\u003c`
 * - Renders live cash tables, calibrated P50-P80 wait-time bands, live tournament clocks,
 *   venue location/hours metadata, and a 1-tap `"Join Live Waitlist"` CTA.
 */
import Head from 'next/head';
import Link from 'next/link';
import {
  MapPin,
  Clock,
  Users,
  Phone,
  Globe,
  Trophy,
  ChevronRight,
  Activity,
  ShieldCheck,
} from 'lucide-react';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { createClient } from '../../src/lib/supabaseServerClient.js';
import { serviceRoleKeyOrNull } from '../../src/lib/server/serviceRoleKey.js';
import { safeExternalHttpUrl } from '../../src/lib/commander/safeExternalHttpUrl.mjs';
import {
  parseClubSlugIdentifier,
  resolveClubVenueFromDb,
  shapePublicClubVenue,
  normalizeLiveSnapshotPayload,
  buildClubMicrositeJsonLd,
} from '../../src/lib/commander/publicClubMicrositeHelpers.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const SNAPSHOT_TIMEOUT_MS = 4000;

async function fetchWithTimeout(url, timeoutMs = SNAPSHOT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getServerSideProps({ params, res }) {
  const rawSlug = String(params?.slug || '').trim();
  const parsed = parseClubSlugIdentifier(rawSlug);
  if (!parsed.valid) {
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    return { notFound: true };
  }

  // Legacy single-segment online Club Arena UUID / named club links forward cleanly to Club Arena SPA.
  if (parsed.isOnlineArenaSlug) {
    return {
      redirect: {
        destination: `/hub/club-arena/clubs/${encodeURIComponent(rawSlug)}`,
        permanent: false,
      },
    };
  }

  const commanderOrigin = String(
    process.env.COMMANDER_ORIGIN || 'https://commander.smarter.poker'
  ).replace(/\/+$/, '');

  let venue = null;
  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serverKey = serviceRoleKeyOrNull('pages/clubs/[slug]');

  if (supabaseUrl && serverKey) {
    try {
      const db = createClient(supabaseUrl, serverKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      venue = await resolveClubVenueFromDb(db, rawSlug);
    } catch {
      venue = null;
    }
  }

  // Safe upstream fallback when numeric ID is present and DB lookup was unavailable
  if (!venue && parsed.numericId) {
    const fallbackVenuePayload = await fetchWithTimeout(
      `${commanderOrigin}/api/venues/${encodeURIComponent(String(parsed.numericId))}`,
      SNAPSHOT_TIMEOUT_MS
    );
    const candidate = fallbackVenuePayload?.data?.venue || fallbackVenuePayload?.venue || null;
    venue = shapePublicClubVenue(candidate);
  }

  if (!venue) {
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    return { notFound: true };
  }

  if (
    venue.canonical_venue_id != null
    && Number(venue.canonical_venue_id) > 0
    && Number(venue.canonical_venue_id) !== Number(venue.id)
  ) {
    return {
      redirect: {
        destination: `/clubs/${encodeURIComponent(String(venue.canonical_venue_id))}`,
        permanent: true,
      },
    };
  }

  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');

  const rawSnapshot = await fetchWithTimeout(
    `${commanderOrigin}/api/commander/public/venue-live-snapshot?venue_id=${encodeURIComponent(String(venue.id))}`,
    SNAPSHOT_TIMEOUT_MS
  );
  const snapshot = normalizeLiveSnapshotPayload(rawSnapshot);

  return {
    props: {
      venue,
      snapshot,
    },
  };
}

function formatTournamentTime(isoString, timeZone = 'America/Chicago') {
  if (!isoString) return 'Scheduled Today';
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return 'Scheduled Today';
    return dt.toLocaleTimeString('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Scheduled Today';
  }
}

export default function PublicLiveClubMicrositePage({ venue, snapshot }) {
  const locationLabel = [venue.city, venue.state].filter(Boolean).join(', ');
  const pageTitle = locationLabel
    ? `${venue.name} Live Poker Games, Waitlist & Tournaments In ${locationLabel} | Smarter.Poker`
    : `${venue.name} Live Poker Games, Waitlist & Tournaments | Smarter.Poker`;
  const metaDescription = locationLabel
    ? `Live Cash Tables, Calibrated Wait-Time Bands, And Real-Time Tournament Clocks At ${venue.name} In ${locationLabel}. Join The Live Club Commander Waitlist Online.`
    : `Live Cash Tables, Calibrated Wait-Time Bands, And Real-Time Tournament Clocks At ${venue.name}. Join The Live Club Commander Waitlist Online.`;

  const canonicalUrl = `${SITE_ORIGIN}/clubs/${encodeURIComponent(venue.slug || String(venue.id))}`;
  const waitlistHref = `/hub/commander/venues/${encodeURIComponent(String(venue.id))}`;
  const safeWebsite = safeExternalHttpUrl(venue.website);

  const ld = buildClubMicrositeJsonLd(venue, snapshot, SITE_ORIGIN);
  const serializedJsonLd = JSON.stringify(ld)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const cashTables = Array.isArray(snapshot?.cash_tables) ? snapshot.cash_tables : [];
  const waitBands = Array.isArray(snapshot?.wait_bands) ? snapshot.wait_bands : [];
  const tournaments = Array.isArray(snapshot?.tournaments) ? snapshot.tournaments : [];

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC]">
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta name="robots" content="index, follow, max-image-preview:large" />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:url" content={canonicalUrl} />
        <script
          id="club-live-microsite-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializedJsonLd }}
        />
      </Head>

      <UniversalHeader />

      {/* Hero Banner */}
      <header className="border-b border-[#1E293B] bg-[#111827]">
        <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#10B981]">
                <Activity className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                <span>Club Commander Live Room Feed</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-extrabold text-[#F8FAFC] tracking-tight">
                {venue.name}
              </h1>

              <div className="flex items-center gap-3 flex-wrap text-sm text-[#94A3B8]">
                {locationLabel && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>{locationLabel}</span>
                  </span>
                )}
                {venue.poker_tables && (
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>{`${venue.poker_tables} Poker Tables`}</span>
                  </span>
                )}
                {venue.hours && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>{venue.hours}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Link
                href={waitlistHref}
                data-testid="microsite-join-live-waitlist-cta"
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1877F2] text-[#F8FAFC] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-colors"
              >
                <span>Join Live Waitlist</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Live Room Telemetry Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5">
              <p className="text-xs font-semibold text-[#94A3B8]">Active Cash Tables</p>
              <p className="text-2xl font-extrabold text-[#F8FAFC] tabular-nums mt-1">
                {snapshot?.total_active_tables ?? cashTables.length}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5">
              <p className="text-xs font-semibold text-[#94A3B8]">Players On Waitlist</p>
              <p className="text-2xl font-extrabold text-[#F8FAFC] tabular-nums mt-1">
                {snapshot?.total_waiting ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5">
              <p className="text-xs font-semibold text-[#94A3B8]">Scheduled Events</p>
              <p className="text-2xl font-extrabold text-[#F8FAFC] tabular-nums mt-1">
                {tournaments.length}
              </p>
            </div>
            <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5">
              <p className="text-xs font-semibold text-[#94A3B8]">Telemetry Status</p>
              <p className="text-sm font-extrabold text-[#10B981] mt-2 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{snapshot?.reachable ? 'Live Sync Active' : 'Directory Verified'}</span>
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        {/* Live Active Cash Tables & Calibrated P50-P80 Wait-Time Bands */}
        <section
          data-testid="microsite-live-cash-tables"
          className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden"
        >
          <div className="p-5 border-b border-[#1E293B] flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-extrabold text-[#F8FAFC]">
                Live Active Cash Tables &amp; Wait-Time Bands
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Calibrated P50-P80 Seating Estimates Updated Every 30 Seconds
              </p>
            </div>
            <Link
              href={waitlistHref}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1877F2] text-xs font-extrabold text-[#F8FAFC] inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Join Live Waitlist</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {cashTables.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#F8FAFC]">
                No Live Cash Tables Broadcasting At This Moment
              </p>
              <p className="text-xs text-[#94A3B8]">
                {venue.stakes_cash?.length > 0
                  ? `Regular Spreads Include ${venue.stakes_cash.join(', ')}`
                  : 'Tap Join Live Waitlist To Check Upcoming Game Interest Pools And Room Check-In.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {cashTables.map((table) => (
                <div
                  key={table.id}
                  data-testid={`microsite-cash-table-${table.id}`}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 flex-wrap"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-extrabold text-[#F8FAFC]">
                        {`${table.stakes} ${table.game_type}`}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#10B981]/15 border border-[#10B981]/50 text-[#10B981]">
                        {table.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-[#94A3B8]">
                      {table.table_number && <span>{`Table ${table.table_number}`}</span>}
                      <span>{`${table.player_count}/${table.max_players} Seated`}</span>
                      {table.open_seats > 0 && (
                        <span className="text-[#10B981] font-bold">{`${table.open_seats} Open`}</span>
                      )}
                      {table.waitlist_count > 0 && (
                        <span className="text-[#F8FAFC] font-semibold">{`${table.waitlist_count} Waiting`}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {table.wait_band_label && (
                      <div
                        data-testid={`microsite-wait-band-${table.id}`}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-right"
                      >
                        <span className="block text-[10px] font-bold text-[#94A3B8]">
                          P50-P80 Est. Wait
                        </span>
                        <span className="text-xs font-extrabold text-[#F8FAFC] tabular-nums">
                          {table.wait_band_label}
                        </span>
                      </div>
                    )}
                    <Link
                      href={waitlistHref}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1E293B] hover:bg-[#2563EB] border border-[#334155] text-xs font-bold text-[#F8FAFC] inline-flex items-center transition-colors"
                    >
                      Join Live Waitlist
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Standalone Calibrated P50-P80 Wait-Time Band Summary */}
          {waitBands.length > 0 && (
            <div
              data-testid="microsite-calibrated-wait-bands"
              className="p-4 bg-[#0B1120] border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              {waitBands.map((band) => (
                <div
                  key={band.id}
                  className="rounded-xl bg-[#111827] border border-[#1E293B] p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-extrabold text-[#F8FAFC]">
                      {`${band.stakes} ${band.game_type}`}
                    </p>
                    <p className="text-[11px] text-[#94A3B8]">
                      {`${band.waiting_count} Waiting`}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-[#0B1120] border border-[#2563EB]/50 text-xs font-extrabold text-[#F8FAFC] tabular-nums">
                    {band.band_label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Tournament Clocks & Daily Schedule */}
        <section
          data-testid="microsite-live-tournaments"
          className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden"
        >
          <div className="p-5 border-b border-[#1E293B] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-extrabold text-[#F8FAFC]">
                  Live Tournament Clocks &amp; Schedule
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Real-Time Blind Levels, Clock Countdown, And Player Counts
                </p>
              </div>
            </div>
          </div>

          {tournaments.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-[#F8FAFC]">
                No Active Or Upcoming Tournaments Posted Right Now
              </p>
              <p className="text-xs text-[#94A3B8] mt-1">
                Check The Club Commander Venue Page For Weekly Recurring Series And Freerolls.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {tournaments.map((tourn) => (
                <div
                  key={tourn.id}
                  data-testid={`microsite-tournament-${tourn.id}`}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 flex-wrap"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold text-[#F8FAFC]">
                        {tourn.name}
                      </span>
                      {tourn.is_live ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#10B981]/20 border border-[#10B981] text-[#10B981]">
                          LIVE CLOCK
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0B1120] border border-[#1E293B] text-[#94A3B8]">
                          {formatTournamentTime(tourn.scheduled_start, venue.timezone)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-[#94A3B8]">
                      <span>{tourn.game_type}</span>
                      <span>
                        {tourn.buyin_amount > 0
                          ? `$${tourn.buyin_amount}${tourn.buyin_fee > 0 ? ` + $${tourn.buyin_fee}` : ''} Buy-In`
                          : 'Freeroll'}
                      </span>
                      {tourn.guaranteed_prize > 0 && (
                        <span className="text-[#10B981] font-bold">
                          {`$${tourn.guaranteed_prize.toLocaleString('en-US')} GTD`}
                        </span>
                      )}
                      {tourn.current_entries != null && (
                        <span>
                          {tourn.players_remaining != null
                            ? `${tourn.players_remaining}/${tourn.current_entries} Remaining`
                            : `${tourn.current_entries} Entries`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {(tourn.current_level || tourn.clock_display) && (
                      <div className="px-3 py-1.5 rounded-lg bg-[#0B1120] border border-[#1E293B] text-right">
                        <span className="block text-[10px] font-bold text-[#94A3B8]">
                          {tourn.current_level ? `Level ${tourn.current_level}` : 'Tournament Clock'}
                          {tourn.blinds_label ? ` : ${tourn.blinds_label}` : ''}
                        </span>
                        {tourn.clock_display && (
                          <span className="text-sm font-extrabold text-[#F8FAFC] tabular-nums">
                            {tourn.clock_display}
                          </span>
                        )}
                      </div>
                    )}
                    <Link
                      href={`/hub/commander/tournament/${encodeURIComponent(tourn.id)}/clock`}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1E293B] hover:bg-[#2563EB] border border-[#334155] text-xs font-bold text-[#F8FAFC] inline-flex items-center transition-colors"
                    >
                      Open Clock
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Venue Location, Hours & Room Details */}
        <section
          data-testid="microsite-venue-metadata"
          className="rounded-2xl bg-[#111827] border border-[#1E293B] p-5 space-y-4"
        >
          <h2 className="text-lg font-extrabold text-[#F8FAFC]">
            Club Location, Hours &amp; Room Information
          </h2>

          {venue.description && (
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              {venue.description}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {(venue.address || locationLabel) && (
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5 flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold text-[#94A3B8]">Address</p>
                  <p className="text-sm font-semibold text-[#F8FAFC]">
                    {[venue.address, venue.city, venue.state, venue.zip].filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
            )}

            {venue.hours && (
              <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] p-3.5 flex items-start gap-3">
                <Clock className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold text-[#94A3B8]">Operating Hours</p>
                  <p className="text-sm font-semibold text-[#F8FAFC]">{venue.hours}</p>
                </div>
              </div>
            )}

            {venue.phone && (
              <a
                href={`tel:${venue.phone}`}
                className="rounded-xl bg-[#0B1120] border border-[#1E293B] hover:border-[#2563EB] p-3.5 flex items-start gap-3 transition-colors"
              >
                <Phone className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold text-[#94A3B8]">Poker Desk Phone</p>
                  <p className="text-sm font-semibold text-[#F8FAFC]">{venue.phone}</p>
                </div>
              </a>
            )}

            {safeWebsite && (
              <a
                href={safeWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-[#0B1120] border border-[#1E293B] hover:border-[#2563EB] p-3.5 flex items-start gap-3 transition-colors"
              >
                <Globe className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold text-[#94A3B8]">Official Club Website</p>
                  <p className="text-sm font-semibold text-[#F8FAFC]">Visit Official Website</p>
                </div>
              </a>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
