/**
 * P5-22 — Multi-Day Series / Festival Hub
 * URL: /clubs/[slug]/series/[seriesId]
 *
 * SSR/CSR Festival Hub page with:
 *   - Full series schedule & multi-day flight details
 *   - Consolidated Series POY Leaderboard (strictly public display names)
 *   - 1-Click "Subscribe To Series Calendar (.ICS)"
 *   - Multi-Event Express Registration Cart queueing selected events into
 *     POST /api/commander-express-register
 */
import { useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Calendar,
  Trophy,
  MapPin,
  ShoppingCart,
  CheckCircle,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Clock,
  Sparkles,
  CheckSquare,
  Square,
} from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import { getAccessToken } from '../../../../src/lib/authUtils';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey';
import {
  consolidateSeriesPoyStandings,
  shapePublicSeriesEvent,
} from '../../../../src/lib/commander/seriesHubHelpers.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SLUG_RE = /^[a-zA-Z0-9_-]{1,120}$/;
const MAX_CART_EVENTS = 10;

function formatCurrency(val) {
  const n = Number(val) || 0;
  return `$${n.toLocaleString('en-US')}`;
}

function formatDateRange(start, end) {
  if (!start && !end) return 'Dates Announced Soon';
  const fmt = (raw) => {
    const ms = Date.parse(String(raw || ''));
    if (!Number.isFinite(ms)) return null;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  };
  const s = fmt(start);
  const e = fmt(end);
  if (s && e && s !== e) return `${s} - ${e}`;
  return s || e || 'Dates Announced Soon';
}

function formatEventTime(raw) {
  const ms = Date.parse(String(raw || ''));
  if (!Number.isFinite(ms)) return 'TBA';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export async function getServerSideProps({ params, res }) {
  const slug = String(params?.slug || '').trim();
  const seriesId = String(params?.seriesId || '').trim();
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');

  if (!seriesId || (!UUID_RE.test(seriesId) && !SAFE_SLUG_RE.test(seriesId))) {
    return { notFound: true };
  }

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serverKey = serviceRoleKeyOrNull('pages/clubs/[slug]/series/[seriesId]');

  if (!supabaseUrl || !serverKey) {
    return {
      props: {
        clubSlug: slug,
        seriesId,
        initialSeries: null,
        initialVenue: null,
        initialEvents: [],
        initialPoy: [],
      },
    };
  }

  try {
    const supabase = createClient(supabaseUrl, serverKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const seriesQuery = supabase
      .from('commander_tournament_series')
      .select(
        'id, venue_id, name, description, slug, start_date, end_date, total_guaranteed_dollars, tournament_ids, banner_url, is_published, metadata'
      );

    const { data: series } = UUID_RE.test(seriesId)
      ? await seriesQuery.eq('id', seriesId).maybeSingle()
      : await seriesQuery.eq('slug', seriesId).maybeSingle();

    const seriesMeta = series?.metadata && typeof series.metadata === 'object' ? series.metadata : {};
    const seriesStatus = String(seriesMeta.status || (series?.is_published ? 'published' : 'draft')).trim().toLowerCase();
    if (!series || series.is_published === false || seriesStatus === 'draft' || seriesStatus === 'cancelled') {
      return { notFound: true };
    }

    const [venueRes, eventsRes] = await Promise.all([
      series.venue_id
        ? supabase
            .from('poker_venues')
            .select('id, name, address, city, state, profile_photo_url')
            .eq('id', series.venue_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('commander_tournaments')
        .select(
          'id, venue_id, series_id, name, status, variant, tournament_type, buyin_amount, buyin_fee, guaranteed_pool, starting_chips, scheduled_start, late_reg_open, flight_label, is_multi_day, current_entries, max_entries, settings'
        )
        .eq('series_id', series.id)
        .order('scheduled_start', { ascending: true })
        .limit(100),
    ]);

    const events = (Array.isArray(eventsRes?.data) ? eventsRes.data : []).map((ev) =>
      shapePublicSeriesEvent(ev, series.id)
    );

    let entryRows = [];
    if (events.length > 0) {
      const eventIds = events.map((e) => e.id).filter(Boolean).slice(0, 50);
      if (eventIds.length > 0) {
        // in-list: bounded to 50 series events
        const { data: entries } = await supabase
          .from('commander_tournament_entries')
          .select('player_id, finish_position, payout_amount, metadata')
          .in('tournament_id', eventIds.slice(0, 50))
          .not('player_id', 'is', null)
          .limit(500);
        entryRows = (Array.isArray(entries) ? entries : []).map((row) => ({
          ...row,
          poy_points: row?.metadata?.poy_points ?? null,
        }));
      }
    }

    const playerIds = [
      ...new Set(
        entryRows
          .map((r) => r?.player_id)
          .filter((id) => typeof id === 'string' && UUID_RE.test(id))
      ),
    ].slice(0, 100);

    const profilesById = {};
    if (playerIds.length > 0) {
      // Strictly public columns only
      // in-list: bounded to 100 player IDs
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, display_name, username, avatar_url')
        .in('id', playerIds.slice(0, 100));
      for (const p of Array.isArray(profiles) ? profiles : []) {
        if (p?.id) profilesById[String(p.id)] = p;
      }
    }

    const poyStandings = consolidateSeriesPoyStandings({
      standingsRows: [],
      entryRows,
      profilesById,
      limit: 50,
    });

    return {
      props: {
        clubSlug: slug,
        seriesId: series.id,
        initialSeries: {
          ...series,
          total_guaranteed: Number(series.total_guaranteed_dollars) || 0,
        },
        initialVenue: venueRes?.data || null,
        initialEvents: events,
        initialPoy: poyStandings,
      },
    };
  } catch {
    return { notFound: true };
  }
}

export default function ClubSeriesFestivalHubPage({
  clubSlug,
  seriesId,
  initialSeries,
  initialVenue,
  initialEvents,
  initialPoy,
}) {
  const router = useRouter();
  const [series] = useState(initialSeries);
  const [venue] = useState(initialVenue);
  const [events] = useState(Array.isArray(initialEvents) ? initialEvents : []);
  const [poyStandings] = useState(Array.isArray(initialPoy) ? initialPoy : []);

  const [selectedEventIds, setSelectedEventIds] = useState([]);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartResults, setCartResults] = useState([]);
  const [cartError, setCartError] = useState(null);

  const calendarIcsUrl = `/api/public/commander-series/${encodeURIComponent(String(series?.id || seriesId))}/calendar.ics`;

  const selectedEvents = useMemo(
    () => events.filter((ev) => selectedEventIds.includes(ev.id)),
    [events, selectedEventIds]
  );

  const cartTotalCost = useMemo(
    () => selectedEvents.reduce((sum, ev) => sum + (Number(ev.buyin_amount) || 0) + (Number(ev.buyin_fee) || 0), 0),
    [selectedEvents]
  );

  const toggleCartEvent = useCallback((eventId) => {
    setCartError(null);
    setSelectedEventIds((prev) => {
      if (prev.includes(eventId)) return prev.filter((id) => id !== eventId);
      if (prev.length >= MAX_CART_EVENTS) {
        setCartError(`Select Up To ${MAX_CART_EVENTS} Events Per Express Cart Checkout`);
        return prev;
      }
      return [...prev, eventId];
    });
  }, []);

  const handleCheckoutCart = useCallback(async () => {
    if (cartBusy || selectedEvents.length === 0) return;
    setCartBusy(true);
    setCartError(null);
    setCartResults([]);

    try {
      const token = getAccessToken();
      if (!token) {
        router.push(`/auth/login?redirect=${encodeURIComponent(router.asPath || `/clubs/${clubSlug}/series/${seriesId}`)}`);
        return;
      }

      const outcomes = [];
      for (const ev of selectedEvents.slice(0, MAX_CART_EVENTS)) {
        const res = await fetch('/api/commander-express-register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            tournament_id: ev.id,
            entry_type: 'initial',
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.success) {
          outcomes.push({
            eventId: ev.id,
            eventName: ev.name,
            status: 'reserved',
            message: '30-Minute Cage Express Hold Confirmed',
            expressQrToken: json.data?.express_qr_token || null,
          });
        } else if (res.status === 409 && json?.code === 'ACTIVE_RESERVATION_EXISTS') {
          outcomes.push({
            eventId: ev.id,
            eventName: ev.name,
            status: 'existing',
            message: 'Active Express Reservation Already Held',
            expressQrToken: json.data?.express_qr_token || null,
          });
        } else {
          outcomes.push({
            eventId: ev.id,
            eventName: ev.name,
            status: 'failed',
            message: json?.error || 'Unable To Reserve Event',
            expressQrToken: null,
          });
        }
      }

      setCartResults(outcomes);
      const confirmedIds = new Set(
        outcomes.filter((o) => o.status === 'reserved' || o.status === 'existing').map((o) => o.eventId)
      );
      setSelectedEventIds((prev) => prev.filter((id) => !confirmedIds.has(id)));
    } catch (err) {
      setCartError(err?.message || 'Unable To Process Express Registration Cart');
    } finally {
      setCartBusy(false);
    }
  }, [cartBusy, selectedEvents, router, clubSlug, seriesId]);

  if (!series) {
    return (
      <div className="min-h-screen bg-[#060E1A] text-[#F2F7FF]">
        <UniversalHeader />
        <main className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
          <Trophy className="w-10 h-10 text-[#22D3EE] mx-auto" />
          <h1 className="text-2xl font-extrabold">Tournament Series Unavailable</h1>
          <Link href={`/clubs/${encodeURIComponent(clubSlug || '')}`} className="inline-flex items-center gap-2 text-sm text-[#86DAFF] underline">
            <ArrowLeft className="w-4 h-4" />
            <span>Back To Club Hub</span>
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060E1A] text-[#F2F7FF]" style={{ fontFamily: 'Inter, sans-serif' }}>
      <SEOHead
        title={`${series.name} - Festival Series Hub`}
        description={series.description || `${series.name} tournament schedule, POY leaderboard, and Express Registration.`}
      />
      <UniversalHeader />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        <div>
          <Link
            href={`/clubs/${encodeURIComponent(clubSlug || String(series.venue_id || ''))}`}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#86DAFF] hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back To {venue?.name || 'Club Microsite'}</span>
          </Link>
        </div>

        {/* Hero Banner */}
        <section
          data-testid="series-festival-hero"
          className="rounded-xl border border-[#22D3EE]/30 bg-gradient-to-br from-[#0B1C32] via-[#0A1628] to-[#07111F] p-6 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#22D3EE]/15 border border-[#22D3EE]/40 text-[#86DAFF] text-xs font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Multi-Day Festival Hub</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                {series.name}
              </h1>
              <div className="flex flex-wrap items-center gap-4 text-sm text-[#9FB3C8]">
                {venue?.name && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#22D3EE]" />
                    <span>{venue.name}{venue.city ? ` (${venue.city}${venue.state ? `, ${venue.state}` : ''})` : ''}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#22D3EE]" />
                  <span>{formatDateRange(series.start_date, series.end_date)}</span>
                </span>
              </div>
              {series.description && (
                <p className="text-sm text-[#BDD0E2] max-w-2xl">{series.description}</p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0">
              {Number(series.total_guaranteed) > 0 && (
                <div className="px-4 py-2.5 rounded-lg bg-[#10B981]/15 border border-[#10B981]/40 text-right">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#10B981]">Series Guaranteed</div>
                  <div className="text-xl font-extrabold text-white">{formatCurrency(series.total_guaranteed)}</div>
                </div>
              )}
              <a
                href={calendarIcsUrl}
                download
                data-testid="subscribe-series-ics-link"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0C55C0] hover:bg-[#1066DF] border border-[#86DAFF]/50 text-white text-xs font-extrabold uppercase tracking-wider transition-colors"
              >
                <Calendar className="w-4 h-4" />
                <span>Subscribe To Series Calendar (.ICS)</span>
              </a>
            </div>
          </div>
        </section>

        {/* Multi-Event Express Registration Cart */}
        {(selectedEvents.length > 0 || cartResults.length > 0 || cartError) && (
          <section
            data-testid="series-express-cart"
            className="rounded-xl border border-[#22D3EE]/50 bg-[#0B1C32] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-[#22D3EE]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
                  Multi-Event Express Registration Cart ({selectedEvents.length})
                </h2>
              </div>
              {selectedEvents.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-[#86DAFF]">
                    Total Buy-In: {formatCurrency(cartTotalCost)}
                  </span>
                  <button
                    type="button"
                    data-testid="series-cart-checkout-btn"
                    disabled={cartBusy}
                    onClick={handleCheckoutCart}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-[#04101D] text-xs font-extrabold uppercase tracking-wider"
                  >
                    {cartBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    <span>{cartBusy ? 'Queueing Reservations...' : 'Queue Express Registration'}</span>
                  </button>
                </div>
              )}
            </div>

            {cartError && (
              <div role="alert" className="p-3 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs text-[#FCA5A5] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{cartError}</span>
              </div>
            )}

            {cartResults.length > 0 && (
              <div className="space-y-2" data-testid="series-cart-results">
                {cartResults.map((item) => (
                  <div
                    key={item.eventId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#071426] border border-[#1E3A5F] text-xs"
                  >
                    <span className="font-bold text-white">{item.eventName}</span>
                    <span className={item.status === 'failed' ? 'text-[#FCA5A5] font-semibold' : 'text-[#10B981] font-semibold'}>
                      {item.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Full Series Schedule */}
          <section className="lg:col-span-2 space-y-3" data-testid="series-schedule-section">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">Series Schedule</h2>
              <span className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">
                {events.length} Event{events.length === 1 ? '' : 's'}
              </span>
            </div>

            {events.length === 0 ? (
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0B192C] p-8 text-center text-sm text-[#9FB3C8]">
                No Events Published For This Series Yet
              </div>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => {
                  const isSelected = selectedEventIds.includes(ev.id);
                  const totalBuyin = (Number(ev.buyin_amount) || 0) + (Number(ev.buyin_fee) || 0);
                  return (
                    <div
                      key={ev.id}
                      data-testid={`series-event-card-${ev.id}`}
                      className={`rounded-xl border p-4 transition-colors ${
                        isSelected
                          ? 'border-[#22D3EE] bg-[#0E2440]'
                          : 'border-[#1E3A5F] bg-[#0B192C]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {ev.event_number != null && (
                              <span className="text-[11px] font-extrabold uppercase px-2 py-0.5 rounded bg-[#0C55C0]/40 border border-[#86DAFF]/40 text-[#86DAFF]">
                                Event #{ev.event_number}
                              </span>
                            )}
                            <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#1E3A5F]/60 text-[#BDD0E2]">
                              {ev.game_type}
                            </span>
                            {ev.flight_label && (
                              <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#22D3EE]/15 text-[#22D3EE]">
                                {ev.flight_label}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-white">{ev.name}</h3>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-[#9FB3C8]">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
                              <span>{formatEventTime(ev.scheduled_start)}</span>
                            </span>
                            <span>Buy-In: {formatCurrency(totalBuyin)}</span>
                            {ev.guaranteed_pool > 0 && (
                              <span className="text-[#10B981] font-bold">
                                {formatCurrency(ev.guaranteed_pool)} GTD
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {ev.express_eligible ? (
                            <button
                              type="button"
                              data-testid={`series-event-select-${ev.id}`}
                              onClick={() => toggleCartEvent(ev.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-extrabold uppercase tracking-wider border transition-colors ${
                                isSelected
                                  ? 'bg-[#22D3EE] text-[#04101D] border-[#22D3EE]'
                                  : 'bg-[#071426] text-[#86DAFF] border-[#22D3EE]/50 hover:border-[#22D3EE]'
                              }`}
                            >
                              {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              <span>{isSelected ? 'In Express Cart' : 'Add To Cart'}</span>
                            </button>
                          ) : (
                            <span className="text-[11px] font-bold uppercase px-2.5 py-1 rounded bg-[#1E3A5F]/40 text-[#9FB3C8]">
                              {ev.status}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Consolidated Series POY Leaderboard */}
          <section className="space-y-3" data-testid="series-poy-leaderboard">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#86daff]" />
              <h2 className="text-lg font-extrabold text-white">Series POY Leaderboard</h2>
            </div>

            <div className="rounded-xl border border-[#1E3A5F] bg-[#0B192C] overflow-hidden">
              {poyStandings.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#9FB3C8]">
                  POY Standings Will Populate After Event #1 Completes
                </div>
              ) : (
                <ul className="divide-y divide-[#1E3A5F]">
                  {poyStandings.map((row) => (
                    <li
                      key={`${row.rank}-${row.player_id || row.display_name}`}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs font-extrabold text-[#86DAFF] text-center">
                          #{row.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {row.display_name}
                          </div>
                          <div className="text-[11px] text-[#9FB3C8]">
                            {row.cashes} Cash{row.cashes === 1 ? '' : 'es'} · {row.wins} Win{row.wins === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-[#22D3EE]">{row.points} Pts</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
