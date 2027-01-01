/**
 * VIP & Stream Feature-Table Player RSVP Portal (`P4-24`)
 * `/hub/commander/vip-rsvp`
 *
 * Allows invited VIP & live-stream feature-table players to inspect seat terms
 * (`title`, `venue_name`, `game_type`, `stakes`, `min_buyin_cents`,
 * `min_hours_commitment`, `scheduled_start`, `stream_delay_minutes`, `role`,
 * `rsvp_status`) and confirm or decline their seat (triggering automatic standby
 * alternate promotion on decline).
 */
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  Radio,
  MapPin,
  Clock,
  DollarSign,
  ShieldCheck,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
  Users,
} from 'lucide-react';
import SEOHead from '../../../src/components/seo/SEOHead';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';

function cleanAscii(value) {
  return String(value ?? '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export function normalizeVipFeatureInvitation(rawPayload, targetSeatEntryId = '') {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const root = rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload;
  const lineup = (root.lineup && typeof root.lineup === 'object')
    ? root.lineup
    : (Array.isArray(root.lineups) && root.lineups.length > 0 ? root.lineups[0] : root);

  if (!lineup || typeof lineup !== 'object') return null;

  const entries = Array.isArray(lineup.seat_entries)
    ? lineup.seat_entries
    : Array.isArray(lineup.entries)
      ? lineup.entries
      : Array.isArray(root.seat_entries)
        ? root.seat_entries
        : [];

  const directSeat = (root.seat_entry && typeof root.seat_entry === 'object')
    ? root.seat_entry
    : (root.invitation && typeof root.invitation === 'object' ? root.invitation : null);

  const matchedSeat = directSeat
    || (targetSeatEntryId
      ? entries.find((e) => String(e?.id || e?.seat_entry_id) === String(targetSeatEntryId))
      : entries[0])
    || null;

  const minBuyinCents = Number(
    lineup.min_buyin_cents
    ?? root.min_buyin_cents
    ?? (lineup.min_buyin != null ? Number(lineup.min_buyin) * 100 : 0)
  ) || 0;

  const minHours = Number(
    lineup.min_hours_commitment
    ?? lineup.min_hours
    ?? root.min_hours_commitment
    ?? 0
  ) || 0;

  const delayMinutes = Number(
    lineup.stream_delay_minutes
    ?? lineup.delay_minutes
    ?? root.stream_delay_minutes
    ?? 30
  ) || 0;

  const rawRole = cleanAscii(matchedSeat?.role || root.role || 'primary').toLowerCase();
  const rawStatus = cleanAscii(matchedSeat?.rsvp_status || root.rsvp_status || 'invited').toLowerCase();

  return {
    lineup_id: String(lineup.id || lineup.lineup_id || root.lineup_id || ''),
    seat_entry_id: String(matchedSeat?.id || matchedSeat?.seat_entry_id || targetSeatEntryId || ''),
    title: cleanAscii(lineup.title || lineup.name || root.title || 'VIP Stream Feature Table'),
    venue_name: cleanAscii(lineup.venue_name || lineup.poker_venues?.name || root.venue_name || 'Club Commander Live Room'),
    game_type: cleanAscii(lineup.game_type || root.game_type || 'NLH').toUpperCase(),
    stakes: cleanAscii(lineup.stakes || root.stakes || '$5/$10'),
    min_buyin_cents: minBuyinCents,
    min_buyin_usd: Math.round(minBuyinCents / 100),
    min_hours_commitment: minHours,
    scheduled_start: lineup.scheduled_start || lineup.starts_at || root.scheduled_start || null,
    stream_delay_minutes: delayMinutes,
    player_name: cleanAscii(matchedSeat?.player_name || matchedSeat?.display_name || root.player_name || ''),
    role: rawRole,
    rsvp_status: rawStatus,
  };
}

export function buildVipRsvpUpdatePayload({ lineupId, seatEntryId, rsvpStatus, rsvpToken }) {
  const cleanLineupId = cleanAscii(lineupId);
  const cleanSeatId = cleanAscii(seatEntryId);
  const cleanStatus = String(rsvpStatus || '').trim().toLowerCase();
  const cleanToken = cleanAscii(rsvpToken);

  if (!cleanLineupId || !cleanSeatId) {
    return { ok: false, error: 'Missing Feature-Table Lineup Or Seat Invitation Parameters' };
  }
  if (cleanStatus !== 'confirmed' && cleanStatus !== 'declined') {
    return { ok: false, error: 'Invalid RSVP Action Status' };
  }

  return {
    ok: true,
    payload: {
      action: 'rsvp_update',
      lineup_id: cleanLineupId,
      seat_entry_id: cleanSeatId,
      rsvp_status: cleanStatus,
      ...(cleanToken ? { rsvp_token: cleanToken } : {}),
    },
  };
}

export default function VipFeatureTableRsvpPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submittingStatus, setSubmittingStatus] = useState(null);
  const [banner, setBanner] = useState(null);

  const lineupId = router.isReady ? String(router.query?.lineup_id || '').trim() : '';
  const seatEntryId = router.isReady ? String(router.query?.seat_entry_id || '').trim() : '';
  const rsvpToken = router.isReady
    ? String(router.query?.rsvp_token || router.query?.token || '').trim()
    : '';

  const resolveOptionalBearer = useCallback(async () => {
    const cached = typeof getAccessToken === 'function' ? getAccessToken() : null;
    if (cached) return cached;
    if (typeof getFreshAccessToken === 'function') {
      return getFreshAccessToken().catch(() => null);
    }
    return null;
  }, []);

  const fetchInvitation = useCallback(async (signal) => {
    if (!lineupId) {
      setInvitation(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const bearer = await resolveOptionalBearer();
      const params = new URLSearchParams({ lineup_id: lineupId });
      if (seatEntryId) params.set('seat_entry_id', seatEntryId);
      if (rsvpToken) params.set('rsvp_token', rsvpToken);

      const headers = bearer ? { Authorization: `Bearer ${bearer}` } : {};
      const res = await fetch(`/api/commander/streaming/feature-lineups?${params.toString()}`, {
        headers,
        cache: 'no-store',
        ...(signal instanceof AbortSignal ? { signal } : {}),
      });
      if (signal?.aborted) return;
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json?.success === false) {
        setInvitation(null);
        setBanner({
          kind: 'error',
          text: cleanAscii(json?.error?.message || json?.error || 'Could Not Load Feature-Table Invitation'),
        });
        return;
      }
      setInvitation(normalizeVipFeatureInvitation(json, seatEntryId));
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setInvitation(null);
        setBanner({
          kind: 'error',
          text: 'Could Not Reach Feature-Table Reservation Service',
        });
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [lineupId, seatEntryId, rsvpToken, resolveOptionalBearer]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const controller = new AbortController();
    fetchInvitation(controller.signal);
    return () => controller.abort();
  }, [router.isReady, fetchInvitation]);

  const handleRsvpDecision = async (nextStatus) => {
    const built = buildVipRsvpUpdatePayload({
      lineupId: invitation?.lineup_id || lineupId,
      seatEntryId: invitation?.seat_entry_id || seatEntryId,
      rsvpStatus: nextStatus,
      rsvpToken,
    });
    if (!built.ok) {
      setBanner({ kind: 'error', text: built.error });
      return;
    }

    setSubmittingStatus(nextStatus);
    setBanner(null);
    try {
      const bearer = await resolveOptionalBearer();
      const headers = {
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      };
      const res = await fetch('/api/commander/streaming/feature-lineups', {
        method: 'POST',
        headers,
        body: JSON.stringify(built.payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        setBanner({
          kind: 'error',
          text: cleanAscii(json?.error?.message || json?.error || 'Could Not Update Seat Reservation'),
        });
        return;
      }

      const promoted = Boolean(json?.data?.promoted_standby || json?.promoted_standby);
      setInvitation((prev) => (prev ? { ...prev, rsvp_status: nextStatus } : prev));
      setBanner({
        kind: nextStatus === 'confirmed' ? 'success' : 'info',
        text:
          nextStatus === 'confirmed'
            ? 'Reserved Seat Confirmed - Your Seat Is Locked For Broadcast Lineup'
            : (promoted
                ? 'Invitation Declined - Next Standby Alternate Promoted Automatically'
                : 'Invitation Declined - Floor Producer Notified For Standby Promotion'),
      });
    } catch {
      setBanner({
        kind: 'error',
        text: 'Network Error Updating RSVP - Check Connection And Retry',
      });
    } finally {
      setSubmittingStatus(null);
    }
  };

  const formattedStart = invitation?.scheduled_start && Number.isFinite(Date.parse(invitation.scheduled_start))
    ? new Date(invitation.scheduled_start).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  const roleBadgeLabel = invitation?.role === 'standby' || invitation?.role === 'alternate'
    ? 'Standby Alternate'
    : 'Primary Reserved Seat';

  const statusLabel = invitation?.rsvp_status === 'confirmed'
    ? 'Confirmed'
    : invitation?.rsvp_status === 'declined'
      ? 'Declined'
      : 'Awaiting RSVP';

  return (
    <CommanderPageShell>
      <>
        <SEOHead
          title="VIP & Stream Feature-Table Invitation"
          description="Confirm Or Decline Your Reserved Club Commander Feature-Table Seat On Smarter.Poker."
          noindex={true}
        />

        <div className="cmd-page min-h-screen bg-[#040D18] text-[#F2F7FF]">
          <div className="cmd-back-row">
            <Link
              href="/hub/commander"
              className="cmd-back-link"
              aria-label="Back To Club Commander"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Back</span>
            </Link>
          </div>

          <header className="cmd-header-full text-white">
            <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-3.5">
              <div className="cmd-icon-box w-12 h-12 flex items-center justify-center shrink-0">
                <Radio className="w-6 h-6 text-[#86DAFF]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold truncate">{t('vip_rsvp_title')}</h1>
              </div>
            </div>
          </header>

          <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
            <div className="flex justify-end">
              <PlayerLocaleSwitcher />
            </div>

            {banner && (
              <div
                role={banner.kind === 'error' ? 'alert' : 'status'}
                data-testid="vip-rsvp-status-banner"
                className={`rounded-xl p-3.5 flex items-start gap-2.5 text-xs font-bold border ${
                  banner.kind === 'success'
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#38BDF8]'
                    : banner.kind === 'info'
                      ? 'bg-[#1054AE]/25 border-[#86DAFF]/50 text-[#D7E5F8]'
                      : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{banner.text}</span>
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl bg-[#0A192F] border border-[#445E77] p-8 flex items-center justify-center gap-2.5 text-sm text-[#D7E5F8]">
                <Loader2 className="w-5 h-5 animate-spin text-[#86DAFF]" aria-hidden="true" />
                <span>Loading Feature-Table Invitation...</span>
              </div>
            ) : !lineupId || !invitation ? (
              <section
                data-testid="vip-rsvp-missing-state"
                className="rounded-2xl bg-[#0A192F] border border-[#445E77] p-6 text-center space-y-3"
              >
                <Users className="w-10 h-10 text-[#86DAFF] mx-auto" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#F2F7FF]">
                  Feature-Table Invitation Link Required
                </h2>
                <p className="text-sm text-[#D7E5F8]/85">
                  Open The Direct RSVP Link Sent By The Poker Room Stream Producer To Confirm Or Release Your Seat.
                </p>
                <Link
                  href="/hub/commander"
                  className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-sm font-bold text-[#F2F7FF] transition-colors"
                >
                  Return To Club Commander
                </Link>
              </section>
            ) : (
              <section
                data-testid="vip-rsvp-invitation-card"
                className="rounded-2xl bg-[#0A192F] border border-[#445E77] overflow-hidden"
              >
                <div className="p-5 border-b border-[#445E77] space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/50 text-xs font-bold text-[#D7E5F8]">
                      {roleBadgeLabel}
                    </span>
                    <span
                      data-testid="vip-rsvp-current-status"
                      className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                        invitation.rsvp_status === 'confirmed'
                          ? 'bg-[#38BDF8]/20 border-[#38BDF8]/60 text-[#38BDF8]'
                          : invitation.rsvp_status === 'declined'
                            ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                            : 'bg-[#040D18] border-[#86DAFF]/50 text-[#86DAFF]'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <h2 className="text-xl font-extrabold text-[#F2F7FF]">{invitation.title}</h2>
                  <p className="text-sm text-[#D7E5F8] flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                    <span>{invitation.venue_name}</span>
                  </p>
                </div>

                <div className="p-5 grid grid-cols-2 gap-3.5 bg-[#040D18]/60">
                  <div className="rounded-xl bg-[#0A192F] border border-[#2A4560] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#9FB3C8]">Game &amp; Stakes</p>
                    <p className="text-base font-extrabold text-[#F2F7FF] mt-0.5">
                      {`${invitation.stakes} ${invitation.game_type}`}
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#0A192F] border border-[#2A4560] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#9FB3C8]">Minimum Buy-In</p>
                    <p className="text-base font-extrabold text-[#38BDF8] mt-0.5 flex items-center gap-1">
                      <DollarSign className="w-4 h-4" aria-hidden="true" />
                      <span>{invitation.min_buyin_usd > 0 ? invitation.min_buyin_usd.toLocaleString('en-US') : 'Room Standard'}</span>
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#0A192F] border border-[#2A4560] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#9FB3C8]">Commitment &amp; Start</p>
                    <p className="text-sm font-bold text-[#F2F7FF] mt-0.5 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
                      <span>
                        {invitation.min_hours_commitment > 0 ? `${invitation.min_hours_commitment}h Min` : 'Flexible Session'}
                        {formattedStart ? ` · ${formattedStart}` : ''}
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#0A192F] border border-[#2A4560] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#9FB3C8]">RFID Stream Security</p>
                    <p className="text-sm font-bold text-[#D7E5F8] mt-0.5 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                      <span>{`${invitation.stream_delay_minutes} Min Hole-Card Delay`}</span>
                    </p>
                  </div>
                </div>

                <div className="p-5 border-t border-[#445E77] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-testid="vip-rsvp-accept-btn"
                      disabled={submittingStatus !== null || invitation.rsvp_status === 'confirmed'}
                      onClick={() => handleRsvpDecision('confirmed')}
                      className="min-h-[48px] px-4 py-3 rounded-xl bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
                    >
                      {submittingStatus === 'confirmed' ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle className="w-4 h-4 text-[#D7E5F8]" aria-hidden="true" />
                      )}
                      <span>{t('vip_rsvp_accept')}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="vip-rsvp-decline-btn"
                      disabled={submittingStatus !== null || invitation.rsvp_status === 'declined'}
                      onClick={() => handleRsvpDecision('declined')}
                      className="min-h-[48px] px-4 py-3 rounded-xl bg-[#040D18] hover:bg-[#132A42] border border-[#445E77] hover:border-[#EF4444] text-[#D7E5F8] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
                    >
                      {submittingStatus === 'declined' ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                      )}
                      <span>{t('vip_rsvp_decline')}</span>
                    </button>
                  </div>

                  <p className="text-xs text-[#9FB3C8] text-center">
                    Declining Automatically Releases Your Seat And Promotes The Next Standby Alternate Player.
                  </p>
                </div>
              </section>
            )}
          </main>
        </div>
      </>
    </CommanderPageShell>
  );
}

VipFeatureTableRsvpPage.getLayout = commanderPageLayout;
