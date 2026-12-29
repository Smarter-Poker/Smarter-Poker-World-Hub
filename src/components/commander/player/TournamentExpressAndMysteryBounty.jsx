/**
 * Fast-Lane Mobile Tournament Pre-Registration (`Cage Express Pay QR`)
 * & Live Mystery-Bounty Envelope Reveal Feed (`P4-26`), plus Synchronous
 * Zero-Network Scannable SVG QR Matrix Renderer (`P4-26` & `P4-27`).
 *
 * Palette: Royal Cobalt (`#0C55C0` / `#1054AE`) + Satin Dark (`#040D18` / `#0A1829` / `#132A42`).
 * Zero emojis, zero em-dashes, strict `prefers-reduced-motion` support.
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Clock,
  Trophy,
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  Loader2,
  X,
  Sparkles,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { usePrefersReducedMotion } from '../../../hooks/usePrefersReducedMotion';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import {
  isMysteryBountyTournament,
  normalizeMysteryBountyReveals,
} from '../../../lib/commander/mysteryBountyClientHelpers';

export function buildQrSvgPathData(text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  try {
    const qrApi = QRCode?.create ? QRCode : QRCode?.default;
    if (!qrApi || typeof qrApi.create !== 'function') return null;
    const matrixObj = qrApi.create(clean, { errorCorrectionLevel: 'M' });
    const moduleCount = matrixObj?.modules?.size || 0;
    if (moduleCount <= 0) return null;

    const quietZone = 3;
    const totalSize = moduleCount + quietZone * 2;
    const segments = [];
    for (let r = 0; r < moduleCount; r += 1) {
      for (let c = 0; c < moduleCount; c += 1) {
        if (matrixObj.modules.get(r, c)) {
          segments.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
        }
      }
    }
    return {
      totalSize,
      pathD: segments.join(''),
    };
  } catch {
    return null;
  }
}

export function ScannableQrSvg({
  value,
  pixelSize = 200,
  maxContrast = false,
  ariaLabel = 'Scannable Commander QR Code',
}) {
  const qrData = useMemo(() => buildQrSvgPathData(value), [value]);
  if (!qrData) return null;
  const effectiveSize = maxContrast ? Math.round(pixelSize * 1.12) : pixelSize;

  return (
    <div
      data-testid="scannable-qr-container"
      data-max-contrast={maxContrast ? 'true' : 'false'}
      className={
        maxContrast
          ? 'inline-block rounded-2xl bg-[#FFFFFF] p-4 border-4 border-[#000000] shadow-2xl'
          : 'inline-block rounded-xl bg-[#FFFFFF] p-2.5 border border-[#CBD5E1]'
      }
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${qrData.totalSize} ${qrData.totalSize}`}
        width={effectiveSize}
        height={effectiveSize}
        role="img"
        aria-label={ariaLabel}
        shapeRendering="crispEdges"
      >
        <rect width={qrData.totalSize} height={qrData.totalSize} fill="#FFFFFF" />
        <path d={qrData.pathD} fill={maxContrast ? '#000000' : '#040D18'} />
      </svg>
    </div>
  );
}

function formatCountdownMmSs(expiresAtIso, nowMs) {
  if (!expiresAtIso) return '30:00';
  const expMs = Date.parse(String(expiresAtIso));
  if (!Number.isFinite(expMs)) return '30:00';
  const remainingSec = Math.max(0, Math.floor((expMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCentsUsd(cents) {
  const num = Number(cents);
  if (!Number.isFinite(num) || num <= 0) return '$0';
  const dollars = num / 100;
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString('en-US')}`
    : `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function ExpressPreRegisterModal({
  tournament,
  venueName = '',
  onClose,
}) {
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const val = typeof t === 'function' ? t(key) : '';
    return val && val !== key ? val : fallback;
  };
  const [entryType, setEntryType] = useState('initial');
  const [loadingHold, setLoadingHold] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reservation, setReservation] = useState(null);
  const [expressToken, setExpressToken] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to cached access token */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  const loadActiveHold = useCallback(async (isInitial = false) => {
    if (!tournament?.id) return;
    if (isInitial) {
      setLoadingHold(true);
      setErrorMsg('');
    }
    try {
      const token = await resolveBearer();
      if (!token) return;
      const res = await fetch(
        `/api/commander-express-register?tournament_id=${encodeURIComponent(String(tournament.id))}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.data?.reservation && json?.data?.express_qr_token) {
        setReservation(json.data.reservation);
        setExpressToken(json.data.express_qr_token);
        setNowMs(Date.now());
      }
    } catch {
      /* user can still submit manually */
    } finally {
      if (isInitial) setLoadingHold(false);
    }
  }, [tournament?.id, resolveBearer]);

  // Load existing active 30-minute reservation on modal open and resync on foreground return
  useEffect(() => {
    if (!tournament?.id) return undefined;
    void loadActiveHold(true);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        setNowMs(Date.now());
        void loadActiveHold(false);
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [tournament?.id, loadActiveHold]);

  // Local clock tick only while visible (never ticks when backgrounded)
  useEffect(() => {
    if (!reservation?.expires_at) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [reservation?.expires_at]);

  const handleReserve = async (e) => {
    e.preventDefault();
    if (submitting || !tournament?.id) return;
    setSubmitting(true);
    setErrorMsg('');

    try {
      const token = await resolveBearer();
      if (!token) {
        setErrorMsg('Sign In To Your Smarter.Poker Account To Reserve Your Cage Fast-Lane QR.');
        return;
      }

      const res = await fetch('/api/commander-express-register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tournament_id: tournament.id,
          entry_type: entryType,
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (res.status === 409 && json?.data?.reservation && json?.data?.express_qr_token) {
        setReservation(json.data.reservation);
        setExpressToken(json.data.express_qr_token);
        setNowMs(Date.now());
        return;
      }

      if (!res.ok || json?.success === false) {
        setErrorMsg(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Mint Cage Express Pay Reservation.'
        );
        return;
      }

      setReservation(json?.data?.reservation || null);
      setExpressToken(json?.data?.express_qr_token || '');
      setNowMs(Date.now());
    } catch {
      setErrorMsg('Network Error Minting Express Pre-Registration QR. Please Retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!tournament) return null;

  const isExpired = reservation?.expires_at
    ? Date.parse(String(reservation.expires_at)) <= nowMs
    : false;
  const countdownText = reservation?.expires_at
    ? formatCountdownMmSs(reservation.expires_at, nowMs)
    : '30:00';
  const buyinLabel = tournament.buyin_amount > 0
    ? `$${tournament.buyin_amount}${tournament.buyin_fee > 0 ? ` + $${tournament.buyin_fee}` : ''}`
    : 'Freeroll';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="express-preregister-modal-title"
      data-testid="express-preregister-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040D18]/85"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0A1829] border border-[#1E3A5F] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#132A42] border-b border-[#1E3A5F] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0C55C0] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="express-preregister-modal-title"
                className="text-sm font-extrabold text-[#F2F7FF] truncate"
              >
                {tr('express_prereg_title', 'Express Pre-Register (Cage Fast-Lane QR)')}
              </h3>
              <p className="text-xs text-[#BDD0E2] truncate">
                {venueName ? `${tournament.name} At ${venueName}` : tournament.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Express Pre-Register Modal"
            data-testid="close-express-preregister-btn"
            className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-lg bg-[#040D18] border border-[#1E3A5F] text-[#BDD0E2] hover:text-[#F2F7FF] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loadingHold ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-6 h-6 animate-spin text-[#1054AE]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#BDD0E2]">
                {tr('express_prereg_checking', 'Checking Active Cage Fast-Lane Hold...')}
              </span>
            </div>
          ) : reservation && expressToken && !isExpired ? (
            <div className="space-y-4 text-center" data-testid="express-qr-active-hold">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10B981]/15 border border-[#10B981]/50 text-[#10B981] text-xs font-extrabold">
                <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tr('express_prereg_hold_active', '30-Minute Cage Fast-Lane Seat Hold Active')}</span>
              </div>

              <div className="flex justify-center">
                <ScannableQrSvg
                  value={expressToken}
                  pixelSize={204}
                  ariaLabel={`Cage Express Pay QR For ${tournament.name}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-left">
                <div className="rounded-xl bg-[#040D18] border border-[#1E3A5F] p-3">
                  <span className="block text-[11px] font-bold text-[#9FB3C8]">
                    {tr('express_prereg_hold_expires', 'Hold Expires In')}
                  </span>
                  <span
                    data-testid="express-qr-countdown"
                    className="text-lg font-extrabold text-[#F2F7FF] tabular-nums flex items-center gap-1.5 mt-0.5"
                  >
                    <Clock className="w-4 h-4 text-[#1054AE]" aria-hidden="true" />
                    <span>{countdownText}</span>
                  </span>
                </div>

                <div className="rounded-xl bg-[#040D18] border border-[#1E3A5F] p-3">
                  <span className="block text-[11px] font-bold text-[#9FB3C8]">
                    {tr('express_prereg_amount_due', 'Cage Amount Due')}
                  </span>
                  <span className="text-lg font-extrabold text-[#10B981] tabular-nums block mt-0.5">
                    {formatCentsUsd(
                      (Number(reservation.buyin_cents) || 0) + (Number(reservation.fee_cents) || 0)
                    )}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[#BDD0E2] leading-relaxed">
                Present This Signed EXPR1 Pass At The Cashier Cage Express Window To Settle Buy-In And Receive Your Seat Receipt Immediately.
              </p>
            </div>
          ) : (
            <form onSubmit={handleReserve} className="space-y-4">
              <div className="rounded-xl bg-[#040D18] border border-[#1E3A5F] p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[11px] font-bold text-[#9FB3C8]">
                    {tr('express_prereg_buyin_label', 'Tournament Buy-In')}
                  </span>
                  <span className="text-base font-extrabold text-[#F2F7FF]">{buyinLabel}</span>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#132A42] border border-[#0C55C0] text-xs font-extrabold text-[#F2F7FF]">
                  30-Min Cage Hold
                </span>
              </div>

              <div>
                <span className="block text-xs font-bold text-[#BDD0E2] mb-1.5">Select Entry Type</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'initial', label: tr('express_prereg_entry_initial', 'Initial Entry') },
                    { key: 'reentry', label: tr('express_prereg_entry_reentry', 'Re-Entry') },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`express-entry-type-${opt.key}`}
                      onClick={() => setEntryType(opt.key)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                        entryType === opt.key
                          ? 'bg-[#0C55C0] border-[#1054AE] text-[#F2F7FF]'
                          : 'bg-[#040D18] border-[#1E3A5F] text-[#BDD0E2] hover:border-[#1054AE]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  data-testid="express-preregister-error"
                  className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                data-testid="mint-express-qr-submit-btn"
                className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#0C55C0] hover:bg-[#1054AE] text-[#F2F7FF] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{tr('express_prereg_generate_cta', 'Generate 30-Minute Cage Fast-Lane QR')}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function MysteryBountyRevealFeed({
  tournaments = [],
  snapshotReveals = [],
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const val = typeof t === 'function' ? t(key) : '';
    return val && val !== key ? val : fallback;
  };

  const mysteryTournaments = useMemo(
    () => (Array.isArray(tournaments) ? tournaments.filter(isMysteryBountyTournament) : []),
    [tournaments]
  );
  const reveals = useMemo(
    () => normalizeMysteryBountyReveals(tournaments, snapshotReveals),
    [tournaments, snapshotReveals]
  );

  if (mysteryTournaments.length === 0 && reveals.length === 0) {
    return null;
  }

  const topUnrevealed = mysteryTournaments.reduce((maxVal, t) => {
    const candidate = Number(t.mystery_bounty_top_prize ?? t.top_mystery_bounty ?? 0) || 0;
    return candidate > maxVal ? candidate : maxVal;
  }, 0);

  return (
    <section
      data-testid="live-mystery-bounty-reveal-feed"
      data-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
      aria-labelledby="mystery-bounty-feed-heading"
      className="rounded-2xl bg-[#0A1829] border border-[#1E3A5F] overflow-hidden"
    >
      <div className="p-4 sm:p-5 bg-[#132A42] border-b border-[#1E3A5F] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0C55C0] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="mystery-bounty-feed-heading" className="text-base font-extrabold text-[#F2F7FF]">
              {tr('mystery_bounty_feed_title', 'Live Mystery-Bounty Envelope Reveal Feed')}
            </h2>
            <p className="text-xs text-[#BDD0E2]">
              {tr('mystery_bounty_feed_sub', 'Verified Drum Pulls And Sealed Bounty Envelope Reveals In Real Time')}
            </p>
          </div>
        </div>

        {topUnrevealed > 0 && (
          <span
            data-testid="mystery-bounty-top-prize-pill"
            className="px-3 py-1 rounded-full bg-[#040D18] border border-[#10B981]/60 text-xs font-extrabold text-[#10B981]"
          >
            {`Top Bounty $${topUnrevealed.toLocaleString('en-US')}`}
          </span>
        )}
      </div>

      {reveals.length === 0 ? (
        <div className="p-5 text-center space-y-1">
          <p className="text-sm font-bold text-[#F2F7FF]">
            {tr('mystery_bounty_armed', 'Mystery-Bounty Drum Armed - Awaiting Next Envelope Pull')}
          </p>
          <p className="text-xs text-[#9FB3C8]">
            {`${mysteryTournaments[0]?.name || 'Mystery Bounty Event'} Envelope Draws Appear Here As Soon As The Bounty Phase Opens.`}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#1E3A5F]">
          {reveals.slice(0, 8).map((rev) => (
            <div
              key={rev.id}
              data-testid={`mystery-bounty-reveal-row-${rev.id}`}
              className={`p-4 flex items-center justify-between gap-3 flex-wrap ${
                prefersReducedMotion
                  ? 'motion-reduce:transition-none motion-reduce:animate-none'
                  : 'transition-colors duration-300'
              } ${rev.is_top_envelope ? 'bg-[#0C55C0]/20' : 'bg-[#0A1829]'}`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-[#F2F7FF]">
                    {rev.player_name}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                      rev.is_top_envelope
                        ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                        : 'bg-[#040D18] border-[#1E3A5F] text-[#BDD0E2]'
                    }`}
                  >
                    {rev.envelope_label}
                  </span>
                </div>
                <p className="text-xs text-[#9FB3C8] truncate">
                  {rev.tournament_name}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Trophy className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <span className="text-lg font-extrabold text-[#10B981] tabular-nums">
                  {`$${rev.amount_dollars.toLocaleString('en-US')}`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
