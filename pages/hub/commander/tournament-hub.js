/**
 * Canonical Tournament Overview Hub (`P4-22`)
 * `/hub/commander/tournament-hub`
 *
 * Prevents 404s on `/hub/commander/tournament/<id>` and connects players to
 * Live Clock, My Tournament Status & Staking, Register / Check-In, Live Media &
 * Chip Counts, and Dinner Pre-Order in Cobalt / Satin `#SMARTERDESIGN`.
 */
import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  Trophy,
  Clock,
  ShieldCheck,
  QrCode,
  Newspaper,
  Utensils,
  Loader2,
  MapPin,
  Users,
  DollarSign,
} from 'lucide-react';
import CommanderDiscoverySeoHead from '../../../src/components/commander/CommanderDiscoverySeoHead';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import TournamentLiveMediaCard from '../../../src/components/commander/player/TournamentLiveMediaCard';
import CalendarSubscribeButton from '../../../src/components/commander/CalendarSubscribeButton';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';

const TournamentSatisfactionPulseCard = dynamic(
  () => import('../../../src/components/commander/player/TournamentSatisfactionPulseCard'),
  { ssr: false }
);

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || (typeof getAccessToken === 'function' ? getAccessToken() : null)
    : typeof getAccessToken === 'function'
      ? getAccessToken()
      : null;

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export default function TournamentOverviewPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = usePlayerLocale();

  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadTournament = useCallback(async (signal) => {
    if (!id) return;
    try {
      const token = await resolveToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`/api/commander/tournaments/${encodeURIComponent(String(id))}`, {
        headers,
        cache: 'no-store',
        ...(signal instanceof AbortSignal ? { signal } : {}),
      });
      if (signal?.aborted) return;
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const raw = json?.data?.tournament || json?.tournament || json?.data || null;
        setTournament(raw && typeof raw === 'object' ? raw : null);
      } else {
        setTournament(null);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setTournament(null);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    if (!id) {
      setTournament(null);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const controller = new AbortController();
    loadTournament(controller.signal);
    return () => controller.abort();
  }, [router.isReady, id, loadTournament]);

  const cleanId = id ? String(id) : '';
  const eventTitle = sanitizeAscii(tournament?.name || t('kiosk_tournaments') || 'Tournament Overview');
  const venueName = sanitizeAscii(tournament?.venue_name || tournament?.poker_venues?.name || '');
  const buyinAmount = Number(tournament?.buyin_amount ?? tournament?.buy_in ?? 0) || 0;
  const playersRemaining = tournament?.players_remaining ?? tournament?.entries_count ?? null;

  const dinnerQuery = new URLSearchParams();
  if (cleanId) dinnerQuery.set('tournament_id', cleanId);
  if (tournament?.venue_id) dinnerQuery.set('venue_id', String(tournament.venue_id));

  const overviewLinks = cleanId
    ? [
        {
          href: `/hub/commander/tournament/${encodeURIComponent(cleanId)}/clock`,
          label: 'Live Clock',
          sub: 'Blinds, Level Timer & Structure',
          icon: Clock,
          testId: 'tournament-overview-link-clock',
        },
        {
          href: `/hub/commander/tournament/${encodeURIComponent(cleanId)}/my-status`,
          label: 'My Tournament Status & Staking',
          sub: 'Seat, Chip Stack & Escrow Splits',
          icon: ShieldCheck,
          testId: 'tournament-overview-link-my-status',
        },
        {
          href: `/hub/commander/tournament/${encodeURIComponent(cleanId)}/register`,
          label: 'Register / Check-In',
          sub: 'Mobile Entry & Signed Check-In QR',
          icon: QrCode,
          testId: 'tournament-overview-link-register',
        },
        {
          href: '#tournament-live-media-section',
          label: 'Live Media & Chip Counts',
          sub: 'Floor Blog, RFID Hands & Trophy Card',
          icon: Newspaper,
          testId: 'tournament-overview-link-media',
        },
        {
          href: `/hub/commander/services?${dinnerQuery.toString()}`,
          label: 'Dinner Pre-Order',
          sub: 'Wave 1-3 Break Pickup & Comps',
          icon: Utensils,
          testId: 'tournament-overview-link-dinner',
        },
      ]
    : [];

  return (
    <CommanderPageShell>
      <>
        <CommanderDiscoverySeoHead
          schemaType={cleanId ? 'tournament' : 'collection'}
          entity={tournament}
          title={`${eventTitle} - Club Commander`}
          description="Live Tournament Clock, Registration, Staking Splits, Dinner Pre-Order, And Media Feed On Smarter.Poker."
          canonical={
            cleanId
              ? `/hub/commander/tournament-hub?id=${encodeURIComponent(cleanId)}`
              : '/hub/commander/tournament-hub'
          }
          fallbackPath="/hub/commander/tournament-hub"
        />

        <div className="cmd-page min-h-screen bg-[#040D18] text-[#F2F7FF]">
          <div className="cmd-back-row">
            <Link
              href="/hub/commander/tournaments"
              className="cmd-back-link"
              aria-label="Back To Tournaments"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Back</span>
            </Link>
          </div>

          <header className="cmd-header-full text-white">
            <div className="max-w-3xl mx-auto px-4 py-5 flex items-center gap-3.5">
              <div className="cmd-icon-box w-12 h-12 flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6 text-[#86DAFF]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold truncate">{eventTitle}</h1>
              </div>
            </div>
          </header>

          <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/50 text-xs font-bold text-[#D7E5F8]">
                {t('hub_tournaments')}
              </span>
              <PlayerLocaleSwitcher />
            </div>

            {loading ? (
              <div className="rounded-2xl bg-[#0A192F] border border-[#445E77] p-8 flex items-center justify-center gap-2.5 text-sm text-[#D7E5F8]">
                <Loader2 className="w-5 h-5 animate-spin text-[#86DAFF]" aria-hidden="true" />
                <span>Loading Tournament Overview...</span>
              </div>
            ) : !cleanId ? (
              <section
                data-testid="tournament-hub-missing-id"
                className="rounded-2xl bg-[#0A192F] border border-[#445E77] p-8 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-xl bg-[#1054AE]/30 border border-[#86DAFF]/50 flex items-center justify-center mx-auto">
                  <Trophy className="w-6 h-6 text-[#86DAFF]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[#F2F7FF]">Select A Live Or Upcoming Tournament</h2>
                  <p className="text-sm text-[#9FB3C8]">
                    Open The Tournament Directory To View Live Clocks, Check-In Passes, And Media Feeds.
                  </p>
                </div>
                <div>
                  <Link
                    href="/hub/commander/tournaments"
                    data-testid="tournament-hub-browse-tournaments-link"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#2563EB] border border-[#86DAFF]/60 text-sm font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trophy className="w-4 h-4" aria-hidden="true" />
                    <span>Browse Live Tournaments</span>
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {tournament && (
                  <section
                    data-testid="tournament-overview-summary"
                    className="rounded-2xl bg-[#0A192F] border border-[#445E77] p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      {venueName && (
                        <p className="text-sm font-semibold text-[#D7E5F8] flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                          <span>{venueName}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#9FB3C8]">
                        {buyinAmount > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#F2F7FF]">
                            <DollarSign className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                            <span>{`$${buyinAmount.toLocaleString('en-US')} Buy-In`}</span>
                          </span>
                        )}
                        {playersRemaining != null && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
                            <span>{`${playersRemaining} Players`}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {tournament.status && (
                      <span className="px-3 py-1 rounded-full bg-[#1054AE] border border-[#86DAFF] text-xs font-extrabold text-[#F2F7FF] capitalize">
                        {sanitizeAscii(String(tournament.status).replace(/_/g, ' '))}
                      </span>
                    )}
                  </section>
                )}

                <section aria-label="Tournament Hub Actions" className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {overviewLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.testId}
                        href={item.href}
                        data-testid={item.testId}
                        className="min-h-[64px] rounded-2xl bg-[#0A192F] hover:bg-[#1054AE]/25 border border-[#445E77] hover:border-[#86DAFF] p-4 flex items-center gap-3.5 transition-colors"
                      >
                        <div className="w-11 h-11 rounded-xl bg-[#1054AE]/30 border border-[#86DAFF]/50 flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#F2F7FF]">{item.label}</p>
                          <p className="text-xs text-[#D7E5F8]/80 mt-0.5">{item.sub}</p>
                        </div>
                      </Link>
                    );
                  })}
                </section>

                {cleanId && (
                  <CalendarSubscribeButton
                    tournamentId={cleanId}
                    venueId={tournament?.venue_id || null}
                    label="Add Tournament To Calendar (.ICS)"
                  />
                )}

                {cleanId && (
                  <div id="tournament-live-media-section" className="space-y-4">
                    <TournamentLiveMediaCard
                      tournamentId={cleanId}
                      tournamentName={eventTitle}
                      t={t}
                    />
                    <TournamentSatisfactionPulseCard tournamentId={cleanId} />
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </>
    </CommanderPageShell>
  );
}

TournamentOverviewPage.getLayout = commanderPageLayout;
