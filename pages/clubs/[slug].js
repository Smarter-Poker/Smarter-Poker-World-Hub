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
import { useState, useEffect, useCallback, useMemo } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import QRCode from 'qrcode';
import {
  MapPin,
  Clock,
  Calendar,
  Users,
  Phone,
  Globe,
  Trophy,
  ChevronRight,
  Activity,
  ShieldCheck,
  QrCode,
  Sparkles,
  CheckCircle,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
const GameAlertSubscribeWidget = dynamic(
  () => import('../../src/components/clubs/GameAlertSubscribeWidget'),
  { ssr: false }
);
import { getAccessToken, getFreshAccessToken } from '../../src/lib/authUtils';
import { usePrefersReducedMotion } from '../../src/hooks/usePrefersReducedMotion';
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
  let db = null;
  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serverKey = serviceRoleKeyOrNull('pages/clubs/[slug]');

  if (supabaseUrl && serverKey) {
    try {
      db = createClient(supabaseUrl, serverKey, {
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

  const todayIsoDate = new Date().toISOString().slice(0, 10);
  const [rawSnapshot, featuredSeries] = await Promise.all([
    fetchWithTimeout(
      `${commanderOrigin}/api/commander/public/venue-live-snapshot?venue_id=${encodeURIComponent(String(venue.id))}`,
      SNAPSHOT_TIMEOUT_MS
    ),
    (async () => {
      if (!db || venue.id == null) return [];
      try {
        const { data: seriesRows, error: seriesErr } = await db
          .from('commander_tournament_series')
          .select(
            'id, venue_id, name, description, slug, start_date, end_date, total_guaranteed_dollars, banner_url, is_published, metadata'
          )
          .eq('venue_id', venue.id)
          .eq('is_published', true)
          .gte('end_date', todayIsoDate)
          .order('start_date', { ascending: true })
          .limit(6);

        if (seriesErr || !Array.isArray(seriesRows)) return [];
        return seriesRows
          .filter((row) => {
            if (!row || !row.id || row.is_published === false) return false;
            const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
            const st = String(meta.status || 'published').trim().toLowerCase();
            return st !== 'draft' && st !== 'cancelled';
          })
          .map((row) => ({
            id: String(row.id),
            name: String(row.name || 'Tournament Series').trim(),
            description: typeof row.description === 'string' && row.description.trim()
              ? row.description.trim().slice(0, 180)
              : null,
            start_date: row.start_date || null,
            end_date: row.end_date || null,
            total_guaranteed_dollars: Number(row.total_guaranteed_dollars) || 0,
            banner_url: safeExternalHttpUrl(row.banner_url),
          }));
      } catch {
        return [];
      }
    })(),
  ]);
  const snapshot = normalizeLiveSnapshotPayload(rawSnapshot);

  return {
    props: {
      venue,
      snapshot,
      featuredSeries,
    },
  };
}

function formatSeriesDateRange(start, end) {
  if (!start && !end) return 'Dates Announced Soon';
  const fmt = (raw) => {
    const ms = Date.parse(String(raw || ''));
    if (!Number.isFinite(ms)) return null;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(ms));
  };
  const s = fmt(start);
  const e = fmt(end);
  if (s && e && s !== e) return `${s} - ${e}`;
  return s || e || 'Dates Announced Soon';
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

function buildMicrositeQrPath(value) {
  const clean = String(value || '').trim();
  if (!clean) return null;
  try {
    const api = QRCode?.create ? QRCode : QRCode?.default;
    if (!api || typeof api.create !== 'function') return null;
    const qr = api.create(clean, { errorCorrectionLevel: 'M' });
    const count = qr?.modules?.size || 0;
    if (count <= 0) return null;
    const pad = 3;
    const parts = [];
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (qr.modules.get(r, c)) {
          parts.push(`M${c + pad},${r + pad}h1v1h-1z`);
        }
      }
    }
    return { size: count + pad * 2, pathD: parts.join('') };
  } catch {
    return null;
  }
}

function isClubMysteryBountyEvent(tourn) {
  if (!tourn || typeof tourn !== 'object') return false;
  if (tourn.is_mystery_bounty === true || tourn.has_mystery_bounty === true) return true;
  const typeText = String(tourn.tournament_type || tourn.bounty_type || '').toLowerCase();
  if (typeText.includes('mystery')) return true;
  const nameText = String(tourn.name || '').toLowerCase();
  if (nameText.includes('mystery bounty') || nameText.includes('mystery-bounty')) return true;
  if (Number(tourn.mystery_bounty_top_prize ?? 0) > 0) return true;
  if (Array.isArray(tourn.mystery_bounty_reveals) && tourn.mystery_bounty_reveals.length > 0) return true;
  return false;
}

function collectMicrositeMysteryReveals(tournaments = [], rootReveals = []) {
  const items = [];
  const seen = new Set();
  const add = (raw, tourn = null, idx = 0) => {
    if (!raw || typeof raw !== 'object') return;
    const id = String(raw.id || raw.envelope_id || `${tourn?.id || 'mb'}-${idx}`);
    if (seen.has(id)) return;
    seen.add(id);
    const amountDollars = raw.amount_cents != null && Number.isFinite(Number(raw.amount_cents))
      ? Number(raw.amount_cents) / 100
      : (Number(raw.prize_amount ?? raw.bounty_amount ?? raw.amount ?? 0) || 0);
    const tier = String(raw.tier || raw.envelope_tier || '').toLowerCase();
    const isTop = Boolean(raw.is_top_prize || raw.is_grand_bounty || tier === 'top' || tier === 'grand');
    items.push({
      id,
      tournament_name: String(raw.tournament_name || tourn?.name || 'Mystery Bounty Event'),
      player_name: String(raw.player_name || raw.winner_name || 'Verified Finalist'),
      envelope_label: String(
        raw.envelope_label
        || (raw.envelope_number != null ? `Envelope #${raw.envelope_number}` : '')
        || (isTop ? 'Top Mystery Envelope' : 'Mystery Envelope')
      ),
      amount_dollars: Math.max(0, amountDollars),
      is_top: isTop,
    });
  };
  if (Array.isArray(rootReveals)) {
    rootReveals.forEach((r, idx) => add(r, null, idx));
  }
  for (const t of Array.isArray(tournaments) ? tournaments : []) {
    if (Array.isArray(t?.mystery_bounty_reveals)) {
      t.mystery_bounty_reveals.forEach((r, idx) => add(r, t, idx));
    }
  }
  return items;
}

export default function PublicLiveClubMicrositePage({ venue, snapshot, featuredSeries = [] }) {
  const [expressModalTournament, setExpressModalTournament] = useState(null);
  const [expressEntryType, setExpressEntryType] = useState('initial');
  const [expressLoading, setExpressLoading] = useState(false);
  const [expressSubmitting, setExpressSubmitting] = useState(false);
  const [expressReservation, setExpressReservation] = useState(null);
  const [expressToken, setExpressToken] = useState('');
  const [expressError, setExpressError] = useState('');
  const [expressClockMs, setExpressClockMs] = useState(() => Date.now());
  const reducedMotion = usePrefersReducedMotion();

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  useEffect(() => {
    if (!expressModalTournament?.id) return undefined;
    let active = true;
    setExpressReservation(null);
    setExpressToken('');
    setExpressError('');
    setExpressLoading(true);
    (async () => {
      try {
        const token = await resolveBearer();
        if (!token) return;
        const res = await fetch(
          `/api/commander-express-register?tournament_id=${encodeURIComponent(String(expressModalTournament.id))}`,
          { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
        );
        const json = await res.json().catch(() => ({}));
        if (active && res.ok && json?.data?.reservation && json?.data?.express_qr_token) {
          setExpressReservation(json.data.reservation);
          setExpressToken(json.data.express_qr_token);
          setExpressClockMs(Date.now());
        }
      } catch {
        /* manual submit remains available */
      } finally {
        if (active) setExpressLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [expressModalTournament?.id, resolveBearer]);

  useEffect(() => {
    if (!expressReservation?.expires_at) return undefined;
    const id = setInterval(() => {
      setExpressClockMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [expressReservation?.expires_at]);

  const handleMintExpressQr = async (e) => {
    e.preventDefault();
    if (!expressModalTournament?.id || expressSubmitting) return;
    setExpressSubmitting(true);
    setExpressError('');
    try {
      const token = await resolveBearer();
      if (!token) {
        setExpressError('Sign In To Smarter.Poker To Generate Your 30-Minute Cage Fast-Lane QR.');
        return;
      }
      const res = await fetch('/api/commander-express-register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tournament_id: expressModalTournament.id,
          entry_type: expressEntryType,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409 && json?.data?.reservation && json?.data?.express_qr_token) {
        setExpressReservation(json.data.reservation);
        setExpressToken(json.data.express_qr_token);
        setExpressClockMs(Date.now());
        return;
      }
      if (!res.ok || json?.success === false) {
        setExpressError(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Reserve Cage Fast-Lane QR.'
        );
        return;
      }
      setExpressReservation(json?.data?.reservation || null);
      setExpressToken(json?.data?.express_qr_token || '');
      setExpressClockMs(Date.now());
    } catch {
      setExpressError('Network Error Creating Express Reservation. Please Try Again.');
    } finally {
      setExpressSubmitting(false);
    }
  };

  const locationLabel = [venue.city, venue.state].filter(Boolean).join(', ');
  const pageTitle = locationLabel
    ? `${venue.name} Live Poker Games, Waitlist & Tournaments In ${locationLabel} | Smarter.Poker`
    : `${venue.name} Live Poker Games, Waitlist & Tournaments | Smarter.Poker`;
  const metaDescription = locationLabel
    ? `Live Cash Tables, Calibrated Wait-Time Bands, And Real-Time Tournament Clocks At ${venue.name} In ${locationLabel}. Join The Live Club Commander Waitlist Online.`
    : `Live Cash Tables, Calibrated Wait-Time Bands, And Real-Time Tournament Clocks At ${venue.name}. Join The Live Club Commander Waitlist Online.`;

  const canonicalSlug = venue.slug || String(venue.id);
  const canonicalUrl = `${SITE_ORIGIN}/clubs/${encodeURIComponent(canonicalSlug)}`;
  const ogImageUrl = `${SITE_ORIGIN}/api/og/club/${encodeURIComponent(canonicalSlug)}`;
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
  const activeSeries = Array.isArray(featuredSeries) ? featuredSeries : [];
  const mysteryTournaments = useMemo(
    () => tournaments.filter(isClubMysteryBountyEvent),
    [tournaments]
  );
  const mysteryReveals = useMemo(
    () => collectMicrositeMysteryReveals(tournaments, snapshot?.mystery_bounty_reveals),
    [tournaments, snapshot?.mystery_bounty_reveals]
  );
  const expressQrSvg = useMemo(() => buildMicrositeQrPath(expressToken), [expressToken]);

  return (
    <div className="min-h-screen bg-[#040D18] text-[#F2F7FF]">
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta name="robots" content="index, follow, max-image-preview:large" />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:image" content={ogImageUrl} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={metaDescription} />
        <meta name="twitter:image" content={ogImageUrl} />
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
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#9EE3FF]">
                <Activity className="w-3.5 h-3.5 text-[#9EE3FF]" aria-hidden="true" />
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
              <p className="text-sm font-extrabold text-[#9EE3FF] mt-2 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{snapshot?.reachable ? 'Live Sync Active' : 'Directory Verified'}</span>
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        {/* Featured Tournament Series Card Strip (P6-25) */}
        {activeSeries.length > 0 && (
          <section
            data-testid="microsite-featured-series"
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden"
          >
            <div className="p-5 border-b border-[#1E293B] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#F8FAFC]">
                    Featured Tournament Series
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    Multi-Day Festivals, Guaranteed Prize Pools, And Series Standings
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeSeries.map((series) => (
                <Link
                  key={series.id}
                  href={`/clubs/${encodeURIComponent(canonicalSlug)}/series/${encodeURIComponent(String(series.id))}`}
                  data-testid={`microsite-series-card-${series.id}`}
                  className={`group rounded-xl bg-[#0B1120] border border-[#1E293B] hover:border-[#2563EB] p-4 flex flex-col justify-between gap-3 ${
                    reducedMotion
                      ? 'motion-reduce:transition-none'
                      : 'transition-colors duration-200'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#94A3B8]">
                        <Calendar className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>{formatSeriesDateRange(series.start_date, series.end_date)}</span>
                      </span>
                      {series.total_guaranteed_dollars > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#9EE3FF]/15 border border-[#9EE3FF]/40 text-[#9EE3FF] tabular-nums">
                          {`$${series.total_guaranteed_dollars.toLocaleString('en-US')} GTD`}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-extrabold text-[#F8FAFC] group-hover:text-[#60A5FA]">
                      {series.name}
                    </h3>
                    {series.description && (
                      <p className="text-xs text-[#94A3B8] line-clamp-2">
                        {series.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs font-extrabold text-[#60A5FA]">
                    <span>View Series Hub</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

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
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#9EE3FF]/15 border border-[#9EE3FF]/50 text-[#9EE3FF]">
                        {table.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-[#94A3B8]">
                      {table.table_number && <span>{`Table ${table.table_number}`}</span>}
                      <span>{`${table.player_count}/${table.max_players} Seated`}</span>
                      {table.open_seats > 0 && (
                        <span className="text-[#9EE3FF] font-bold">{`${table.open_seats} Open`}</span>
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

        {/* Player-Facing "Alert Me When This Game Runs" Widget (P7-19) */}
        <GameAlertSubscribeWidget
          venueId={venue.id}
          venueName={venue.name}
          cashTables={cashTables}
          regularStakes={venue.stakes_cash}
        />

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
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#9EE3FF]/20 border border-[#9EE3FF] text-[#9EE3FF]">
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
                        <span className="text-[#9EE3FF] font-bold">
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

                  <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                    {(tourn.current_level || tourn.clock_display) && (
                      <div className="px-3 py-1.5 rounded-lg bg-[#040D18] border border-[#1E3A5F] text-right">
                        <span className="block text-[10px] font-bold text-[#9FB3C8]">
                          {tourn.current_level ? `Level ${tourn.current_level}` : 'Tournament Clock'}
                          {tourn.blinds_label ? ` : ${tourn.blinds_label}` : ''}
                        </span>
                        {tourn.clock_display && (
                          <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                            {tourn.clock_display}
                          </span>
                        )}
                      </div>
                    )}
                    {(() => {
                      const tournStatus = String(tourn.status || '').trim().toLowerCase();
                      const canExpress =
                        ['registration', 'scheduled', 'registering'].includes(tournStatus)
                        || (['running', 'paused'].includes(tournStatus) && tourn.late_reg_open !== false);
                      if (!canExpress) return null;
                      return (
                        <button
                          type="button"
                          aria-label="Express Cage Pre-Register"
                          data-testid={`microsite-express-preregister-btn-${tourn.id}`}
                          onClick={() => {
                            setExpressEntryType('initial');
                            setExpressModalTournament(tourn);
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0C55C0] hover:bg-[#1054AE] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Express Pre-Register (Cage Fast-Lane QR)</span>
                        </button>
                      );
                    })()}
                    <Link
                      href={`/hub/commander/tournament/${encodeURIComponent(tourn.id)}/clock`}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#132A42] hover:bg-[#0C55C0] border border-[#1E3A5F] text-xs font-bold text-[#F2F7FF] inline-flex items-center transition-colors"
                    >
                      Open Clock
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Mystery-Bounty Envelope Reveal Feed (P4-26) */}
        {(mysteryTournaments.length > 0 || mysteryReveals.length > 0) && (
          <section
            data-testid="live-mystery-bounty-reveal-feed"
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            className="rounded-2xl bg-[#0A1829] border border-[#1E3A5F] overflow-hidden"
          >
            <div className="p-5 bg-[#132A42] border-b border-[#1E3A5F] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#F2F7FF]">
                    Live Mystery-Bounty Envelope Reveal Feed
                  </h2>
                  <p className="text-xs text-[#BDD0E2]">
                    Verified Drum Draws And Revealed Mystery Bounty Prizes
                  </p>
                </div>
              </div>
            </div>
            {mysteryReveals.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm font-bold text-[#F2F7FF]">
                  Mystery-Bounty Drum Armed - Awaiting Next Envelope Pull
                </p>
                <p className="text-xs text-[#9FB3C8] mt-1">
                  {`${mysteryTournaments[0]?.name || 'Mystery Bounty Event'} Envelope Reveals Stream Live Once Bounty Play Begins.`}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#1E3A5F]">
                {mysteryReveals.slice(0, 8).map((rev) => (
                  <div
                    key={rev.id}
                    data-testid={`mystery-bounty-reveal-row-${rev.id}`}
                    className={`p-4 flex items-center justify-between gap-3 flex-wrap ${
                      reducedMotion
                        ? 'motion-reduce:transition-none motion-reduce:animate-none'
                        : 'transition-colors duration-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[#F2F7FF]">
                          {rev.player_name}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#040D18] border border-[#1E3A5F] text-[#BDD0E2]">
                          {rev.envelope_label}
                        </span>
                      </div>
                      <p className="text-xs text-[#9FB3C8] mt-0.5">{rev.tournament_name}</p>
                    </div>
                    <span className="text-lg font-extrabold text-[#9EE3FF] tabular-nums">
                      {`$${rev.amount_dollars.toLocaleString('en-US')}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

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

      {/* Express Pre-Register (Cage Fast-Lane QR) Modal */}
      {expressModalTournament && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="express-preregister-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040D18]/85"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0A1829] border border-[#1E3A5F] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#132A42] border-b border-[#1E3A5F] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[#F2F7FF] truncate">
                  Express Pre-Register (Cage Fast-Lane QR)
                </h3>
                <p className="text-xs text-[#BDD0E2] truncate">{expressModalTournament.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setExpressModalTournament(null)}
                aria-label="Close Express Pre-Register Modal"
                className="w-8 h-8 rounded-lg bg-[#040D18] border border-[#1E3A5F] text-[#BDD0E2] flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {expressLoading ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#3B82F6]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[#BDD0E2]">
                    Checking Active Cage Fast-Lane Hold...
                  </span>
                </div>
              ) : expressReservation && expressQrSvg && Date.parse(String(expressReservation.expires_at)) > expressClockMs ? (
                <div className="space-y-4 text-center" data-testid="express-qr-active-hold">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#9EE3FF]/15 border border-[#9EE3FF]/50 text-[#9EE3FF] text-xs font-extrabold">
                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>30-Minute Cage Fast-Lane Hold Active</span>
                  </div>
                  <div className="flex justify-center">
                    <div className="inline-block rounded-xl bg-[#FFFFFF] p-3 border border-[#CBD5E1]">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox={`0 0 ${expressQrSvg.size} ${expressQrSvg.size}`}
                        width={196}
                        height={196}
                        role="img"
                        aria-label="Cage Express Pay QR Code"
                        shapeRendering="crispEdges"
                      >
                        <rect width={expressQrSvg.size} height={expressQrSvg.size} fill="#FFFFFF" />
                        <path d={expressQrSvg.pathD} fill="#040D18" />
                      </svg>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#040D18] border border-[#1E3A5F] p-3 text-center">
                    <span className="block text-[11px] font-bold text-[#9FB3C8]">Hold Countdown</span>
                    <span data-testid="express-qr-countdown" className="text-lg font-extrabold text-[#F2F7FF] tabular-nums">
                      {(() => {
                        const sec = Math.max(
                          0,
                          Math.floor((Date.parse(String(expressReservation.expires_at)) - expressClockMs) / 1000)
                        );
                        return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
                      })()}
                    </span>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleMintExpressQr} className="space-y-4">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'initial', label: 'Initial Entry' },
                      { key: 'reentry', label: 'Re-Entry' },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setExpressEntryType(opt.key)}
                        className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold border ${
                          expressEntryType === opt.key
                            ? 'bg-[#0C55C0] border-[#3B82F6] text-[#F2F7FF]'
                            : 'bg-[#040D18] border-[#1E3A5F] text-[#BDD0E2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {expressError && (
                    <div
                      role="alert"
                      className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{expressError}</span>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={expressSubmitting}
                    data-testid="mint-express-qr-submit-btn"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0C55C0] hover:bg-[#1054AE] text-[#F2F7FF] text-xs font-extrabold flex items-center justify-center gap-2"
                  >
                    {expressSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <QrCode className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Generate 30-Minute Cage Fast-Lane QR</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
