/**
 * Canonical Tournament Overview Hub (`P4-22`)
 * `/hub/commander/tournament-hub`
 *
 * Prevents 404s on `/hub/commander/tournament/<id>` and connects players to
 * Live Clock, My Tournament Status & Staking, Register / Check-In, Live Media &
 * Chip Counts, and Dinner Pre-Order in Cobalt / Satin `#SMARTERDESIGN`.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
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
  Star,
  Send,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import CommanderDiscoverySeoHead from '../../../src/components/commander/CommanderDiscoverySeoHead';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import TournamentLiveMediaCard from '../../../src/components/commander/player/TournamentLiveMediaCard';
import CalendarSubscribeButton from '../../../src/components/commander/CalendarSubscribeButton';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || (typeof getAccessToken === 'function' ? getAccessToken() : null)
    : typeof getAccessToken === 'function'
      ? getAccessToken()
      : null;

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

const PULSE_RATING_STEPS = [1, 2, 3, 4, 5];

export function TournamentSatisfactionPulseSection({ tournamentId }) {
  const { t } = usePlayerLocale();
  const tr = useCallback(
    (key, fallback) => {
      const val = typeof t === 'function' ? t(key) : '';
      return val && val !== key ? val : fallback;
    },
    [t]
  );

  const [rating, setRating] = useState(5);
  const [structureRating, setStructureRating] = useState(5);
  const [dealersRating, setDealersRating] = useState(5);
  const [roomRating, setRoomRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const submittingRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    setSubmittedOk(false);
    setErrorMessage('');
    return () => abortRef.current?.abort();
  }, [tournamentId]);

  if (!tournamentId) return null;

  const handleSelectOverallRating = (value) => {
    setRating(value);
    setStructureRating(value);
    setDealersRating(value);
    setRoomRating(value);
    setSubmittedOk(false);
    setErrorMessage('');
  };

  const handleSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    abortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = controller;

    setSubmitting(true);
    setSubmittedOk(false);
    setErrorMessage('');

    try {
      const token = await resolveToken();
      if (controller?.signal?.aborted) return;

      const cleanComment = sanitizeAscii(comment).slice(0, 300);
      const payload = {
        rating: Number(rating),
        structure_rating: Number(structureRating),
        dealers_rating: Number(dealersRating),
        room_rating: Number(roomRating),
        ...(cleanComment ? { comment: cleanComment } : {}),
      };

      const res = await fetch(
        `/api/commander/tournaments/${encodeURIComponent(String(tournamentId))}/satisfaction-pulse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {}),
        }
      );
      if (controller?.signal?.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Could Not Submit Tournament Rating (${res.status})`;
        setErrorMessage(sanitizeAscii(msg));
        return;
      }

      setSubmittedOk(true);
      setComment('');
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller?.signal?.aborted) {
        setErrorMessage('Could Not Submit Tournament Rating');
      }
    } finally {
      submittingRef.current = false;
      if (!controller?.signal?.aborted) setSubmitting(false);
    }
  };

  return (
    <section
      data-testid="tournament-satisfaction-pulse-card"
      aria-labelledby="tournament-satisfaction-pulse-heading"
      className="rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0">
          <Star className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id="tournament-satisfaction-pulse-heading" className="text-base font-extrabold text-[#F2F7FF]">
            {tr('pulse_card_title', 'Rate This Tournament')}
          </h2>
          <p className="text-xs text-[#BDD0E2] mt-0.5">
            {tr('pulse_card_subtitle', 'Share Feedback On Blind Structure, Dealers, And Floor Execution')}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} data-testid="tournament-pulse-form" className="space-y-4">
        <div
          role="radiogroup"
          aria-label={tr('pulse_card_title', 'Rate This Tournament')}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(min(100%, 48px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {PULSE_RATING_STEPS.map((score) => {
            const selected = rating === score;
            const filled = score <= rating;
            return (
              <button
                key={score}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Rate ${score} Out Of 5`}
                data-testid={`pulse-rating-btn-${score}`}
                onClick={() => handleSelectOverallRating(score)}
                className={`min-h-[44px] rounded-xl border text-sm font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                  filled
                    ? 'bg-[#1054AE] border-[#1054AE] text-[#F2F7FF]'
                    : 'bg-[#132240] border-[#445E77] text-[#9FB3C8] hover:border-[#1054AE]'
                }`}
              >
                <Star className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{score}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {[
            { id: 'structure', label: 'Blind Structure', value: structureRating, setter: setStructureRating },
            { id: 'dealers', label: 'Dealers', value: dealersRating, setter: setDealersRating },
            { id: 'room', label: 'Floor Execution', value: roomRating, setter: setRoomRating },
          ].map((cat) => (
            <label
              key={cat.id}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#F2F7FF]"
            >
              <span>{cat.label}</span>
              <select
                aria-label={`${cat.label} Rating`}
                data-testid={`pulse-subrating-${cat.id}`}
                value={cat.value}
                onChange={(e) => cat.setter(Number(e.target.value) || 5)}
                className="min-h-[44px] px-2.5 rounded-lg bg-[#0B1426] border border-[#445E77] text-xs font-extrabold text-[#F2F7FF]"
              >
                {PULSE_RATING_STEPS.map((n) => (
                  <option key={n} value={n}>
                    {`${n} / 5`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <textarea
          rows={2}
          maxLength={300}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Optional Notes For The Tournament Director"
          aria-label="Optional Notes For The Tournament Director"
          data-testid="pulse-comment-input"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#132240] border border-[#445E77] text-sm text-[#F2F7FF] placeholder-[#9FB3C8] resize-none"
        />

        {submittedOk && (
          <div
            role="status"
            data-testid="pulse-submitted-status"
            className="rounded-xl p-3 bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-xs font-bold text-[#38BDF8] flex items-center gap-2"
          >
            <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{tr('pulse_submitted_ok', 'Thank You For Rating This Tournament')}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="pulse-error-alert"
            className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          data-testid="pulse-submit-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#1054AE] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('pulse_submit_btn', 'Submit Tournament Rating')}</span>
        </button>
      </form>
    </section>
  );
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
                            <DollarSign className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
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
                    <TournamentSatisfactionPulseSection tournamentId={cleanId} />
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
