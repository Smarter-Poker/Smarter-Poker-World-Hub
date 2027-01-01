/**
 * First-Visit Express Door Pre-Check & QR Pass Modal (`P6-18`)
 *
 * Allows a signed-in Smarter.Poker player visiting a Club Commander venue page
 * to pre-register their club profile (`commander_members`) before walking in
 * and immediately flash a Cage / Front-Desk / Kiosk-scannable QR pass
 * (`CMD-<venueId>-<hex>` + `member_number`) with zero manual desk re-keying.
 *
 * Cobalt/Satin `#SMARTERDESIGN`, `>= 44px` touch targets, House Title Case,
 * zero prohibited hues, and zero en/em-dashes.
 */
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/router';
import {
  QrCode,
  ShieldCheck,
  X,
  Loader2,
  CheckCircle,
  AlertCircle,
  Copy,
  LogIn,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { usePlayerLocale } from '../../lib/commander/usePlayerLocale';

function sanitizeAscii(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  return String(val).replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim() || fallback;
}

export default function ExpressDoorPassModal({ venueId, venueName = 'Poker Room' }) {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState('');
  const [houseRules, setHouseRules] = useState('');
  const [memberPass, setMemberPass] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [acceptedRules, setAcceptedRules] = useState(false);

  const cleanVenueId = venueId !== null && venueId !== undefined ? String(venueId).trim() : '';
  const cleanVenueName = sanitizeAscii(venueName, 'Poker Room');

  // Reset venue-scoped state whenever cleanVenueId changes so stale passes/rules never leak across rooms
  useEffect(() => {
    setMemberPass(null);
    setHouseRules('');
    setAcceptedRules(false);
    setError('');
    setQrDataUrl('');
    setNeedsSignIn(false);
    setCopiedCode(false);
  }, [cleanVenueId]);

  // Dismiss modal on Escape key press
  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleKeyDown = (e) => {
      if (e?.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [open]);

  const resolveToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  // Render QR image whenever memberPass.qr_code becomes available
  useEffect(() => {
    let cancelled = false;
    const code = memberPass?.qr_code;
    if (!code) {
      setQrDataUrl('');
      return undefined;
    }
    (async () => {
      try {
        const QRCode = await import('qrcode');
        const url = await (QRCode.default || QRCode).toDataURL(String(code), {
          width: 300,
          margin: 3,
        });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        if (!cancelled) setQrDataUrl('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberPass?.qr_code]);

  const loadExpressStatus = useCallback(async () => {
    if (!cleanVenueId) return;
    setLoading(true);
    setError('');
    setNeedsSignIn(false);

    try {
      const token = await resolveToken();
      if (!token) {
        setNeedsSignIn(true);
        return;
      }

      const res = await fetch(
        `/api/commander/public/express-preregister?venue_id=${encodeURIComponent(cleanVenueId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );

      if (res.status === 401) {
        setNeedsSignIn(true);
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Load Express Door Pre-Check'
        );
      }

      const data = json?.data || {};
      if (typeof data.house_rules === 'string') {
        setHouseRules(sanitizeAscii(data.house_rules));
      }

      if (data.already_registered && data.member) {
        setMemberPass(data.member);
      } else {
        setMemberPass(null);
        const pre = data.prefill || {};
        setFirstName((prev) => prev || sanitizeAscii(pre.first_name));
        setLastName((prev) => prev || sanitizeAscii(pre.last_name));
        setEmail((prev) => prev || sanitizeAscii(pre.email));
        setPhone((prev) => prev || sanitizeAscii(pre.phone));
      }
    } catch (err) {
      setError(sanitizeAscii(err?.message, 'Express Door Pre-Check Temporarily Unavailable'));
    } finally {
      setLoading(false);
    }
  }, [cleanVenueId, resolveToken]);

  const handleOpen = () => {
    setOpen(true);
    void loadExpressStatus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !cleanVenueId) return;
    setError('');

    if (!firstName.trim() || !lastName.trim()) {
      setError('Enter Your Legal First And Last Name Matching Your Photo ID');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setError('Enter A Valid 10-Digit Mobile Phone Number');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Enter A Valid Email Address');
      return;
    }
    if (!acceptedRules) {
      setError('Accept Venue House Rules To Mint Your Express Door QR Pass');
      return;
    }

    setSubmitting(true);
    try {
      const token = await resolveToken();
      if (!token) {
        setNeedsSignIn(true);
        return;
      }

      const res = await fetch('/api/commander/public/express-preregister', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          venue_id: Number(cleanVenueId),
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          house_rules_accepted: true,
        }),
      });

      if (res.status === 401) {
        setNeedsSignIn(true);
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Mint Express Door QR Pass'
        );
      }

      if (json?.data?.member) {
        setMemberPass(json.data.member);
      }
    } catch (err) {
      setError(sanitizeAscii(err?.message, 'Could Not Complete Express Pre-Registration'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async () => {
    const code = memberPass?.qr_code || memberPass?.member_number;
    if (!code) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(code));
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2500);
      }
    } catch {
      setCopiedCode(false);
    }
  };

  if (!cleanVenueId) return null;

  return (
    <>
      <section
        aria-label="Express Door Pre-Check & QR Pass"
        data-testid="express-door-pass-card"
        className="cmd-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#1054AE]/30 border border-[#1054AE] flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#F2F7FF]">
              {tr('express_door_title', 'Express Door Pre-Check & QR Pass')}
            </h3>
            <p className="text-xs text-[#9FB3C8] mt-0.5">
              {tr(
                'express_door_subtitle',
                'First Visit? Pre-Fill Your Club Card Now And Flash Your QR Pass At The Front Desk Or Cage.'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="express-door-pass-open-btn"
          onClick={handleOpen}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#2563EB] border border-[#F2F7FF]/30 text-xs font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
        >
          <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tr('express_door_title', 'Express Door Pre-Check & QR Pass')}</span>
        </button>
      </section>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="express-door-modal-title"
          data-testid="express-door-pass-modal"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-[#040D18]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            data-testid="express-door-pass-dialog-panel"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0A192F] border border-[#445E77] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#445E77] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#5B9DFF] shrink-0" aria-hidden="true" />
                <h2 id="express-door-modal-title" className="text-base font-bold text-[#F2F7FF] truncate">
                  {tr('express_door_title', 'Express Door Pre-Check & QR Pass')}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close Express Door Modal"
                data-testid="express-door-pass-close-btn"
                onClick={() => setOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#040D18] border border-[#445E77] flex items-center justify-center text-[#BDD0E2] hover:text-[#F2F7FF]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {error && !loading && (
                <div
                  role="alert"
                  data-testid="express-door-error-alert"
                  className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 p-3 flex items-center gap-2 text-xs font-semibold text-[#EF4444]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {loading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-sm text-[#BDD0E2]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#F2F7FF]" aria-hidden="true" />
                  <span>Checking Your {cleanVenueName} Door Pass...</span>
                </div>
              ) : needsSignIn ? (
                <div className="space-y-4 text-center py-4">
                  <p className="text-sm font-semibold text-[#F2F7FF]">
                    Sign In To Smarter.Poker To Mint Your {cleanVenueName} Door Pass
                  </p>
                  <p className="text-xs text-[#9FB3C8]">
                    Your Express QR Pass Links Directly To Your Verified Player Account So The Front Desk Never Has To Re-Key Your Profile.
                  </p>
                  <button
                    type="button"
                    data-testid="express-door-signin-btn"
                    onClick={() =>
                      router.push(
                        `/auth/login?redirect=${encodeURIComponent(router.asPath || `/hub/commander/venues/${cleanVenueId}`)}`
                      )
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#1054AE] hover:bg-[#2563EB] text-sm font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    <span>{tr('express_door_signin_cta', 'Sign In To Pre-Register')}</span>
                  </button>
                </div>
              ) : memberPass ? (
                <div data-testid="express-door-qr-ready" className="space-y-4 text-center">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#5B9DFF]/15 border border-[#5B9DFF]/40 text-xs font-bold text-[#5B9DFF]">
                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {memberPass.membership_payment_required
                        ? 'Express Pre-Check Ready - Complete ID & Dues At Front Desk'
                        : tr('express_door_pass_ready', 'Active Club Door QR Pass Ready For Scanner')}
                    </span>
                  </div>

                  <div>
                    <p className="text-base font-extrabold text-[#F2F7FF]">
                      {[memberPass.first_name, memberPass.last_name].filter(Boolean).join(' ')}
                    </p>
                    <p className="text-xs text-[#9FB3C8] mt-0.5">{cleanVenueName}</p>
                  </div>

                  <div className="mx-auto w-60 h-60 rounded-2xl bg-[#FFFFFF] p-3 flex items-center justify-center border-2 border-[#1054AE]">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`Express Check-In QR Pass For ${cleanVenueName}`}
                        width={216}
                        height={216}
                        className="w-[216px] h-[216px] object-contain"
                      />
                    ) : (
                      <div className="text-xs font-mono font-bold text-[#040D18] break-all px-2">
                        {memberPass.qr_code}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#040D18] border border-[#445E77] p-3 flex items-center justify-between gap-2 text-left">
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#9FB3C8]">Member Number &amp; Scanner Code</p>
                      <p
                        data-testid="express-door-member-number"
                        className="text-sm font-mono font-extrabold text-[#F2F7FF] truncate"
                      >
                        {`${memberPass.member_number} · ${memberPass.qr_code}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="min-h-[44px] px-3 rounded-lg bg-[#0A192F] border border-[#445E77] text-xs font-bold text-[#BDD0E2] inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copiedCode ? (
                        <>
                          <CheckCircle className="w-3.5 h-3.5 text-[#5B9DFF]" aria-hidden="true" />
                          <span className="text-[#5B9DFF]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-xs text-[#9FB3C8]">
                    Present This QR Pass Plus Government Photo ID At The Front Desk, Kiosk, Or Cage Scanner.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <p className="text-xs text-[#BDD0E2]">
                    Pre-Populate Your {cleanVenueName} Membership Profile Before Arriving So Staff Can Scan Your QR Pass And Verify Your Photo ID In Seconds.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="express-first-name" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                        Legal First Name
                      </label>
                      <input
                        id="express-first-name"
                        type="text"
                        required
                        maxLength={80}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="First Name"
                        className="w-full min-h-[44px] rounded-xl bg-[#040D18] border border-[#445E77] px-3 text-sm text-[#F2F7FF] focus:outline-none focus:border-[#1054AE]"
                      />
                    </div>
                    <div>
                      <label htmlFor="express-last-name" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                        Legal Last Name
                      </label>
                      <input
                        id="express-last-name"
                        type="text"
                        required
                        maxLength={80}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Last Name"
                        className="w-full min-h-[44px] rounded-xl bg-[#040D18] border border-[#445E77] px-3 text-sm text-[#F2F7FF] focus:outline-none focus:border-[#1054AE]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="express-phone" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                      Mobile Phone (10 Digits)
                    </label>
                    <input
                      id="express-phone"
                      type="tel"
                      required
                      maxLength={24}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(512) 555-0199"
                      className="w-full min-h-[44px] rounded-xl bg-[#040D18] border border-[#445E77] px-3 text-sm text-[#F2F7FF] focus:outline-none focus:border-[#1054AE]"
                    />
                  </div>

                  <div>
                    <label htmlFor="express-email" className="block text-xs font-semibold text-[#BDD0E2] mb-1">
                      Email Address
                    </label>
                    <input
                      id="express-email"
                      type="email"
                      required
                      maxLength={200}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="player@smarter.poker"
                      className="w-full min-h-[44px] rounded-xl bg-[#040D18] border border-[#445E77] px-3 text-sm text-[#F2F7FF] focus:outline-none focus:border-[#1054AE]"
                    />
                  </div>

                  {houseRules && (
                    <div className="rounded-xl bg-[#040D18] border border-[#445E77] p-3 max-h-28 overflow-y-auto text-xs text-[#9FB3C8] whitespace-pre-line">
                      {houseRules}
                    </div>
                  )}

                  <label className="min-h-[44px] rounded-xl bg-[#040D18] border border-[#445E77] px-3 py-2.5 flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="express-door-rules-checkbox"
                      checked={acceptedRules}
                      onChange={(e) => setAcceptedRules(e.target.checked)}
                      className="w-5 h-5 accent-[#1054AE] shrink-0"
                    />
                    <span className="text-xs font-semibold text-[#F2F7FF]">
                      {tr(
                        'express_door_accept_rules',
                        'I Acknowledge Venue House Rules & Agree To Present Valid Photo ID At The Door'
                      )}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="express-door-submit-btn"
                    className="w-full min-h-[44px] rounded-xl bg-[#1054AE] hover:bg-[#2563EB] disabled:opacity-60 text-sm font-bold text-[#F2F7FF] inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Minting Express Door QR Pass...</span>
                      </>
                    ) : (
                      <>
                        <QrCode className="w-4 h-4" aria-hidden="true" />
                        <span>{tr('express_door_submit_cta', 'Complete Pre-Check & Mint QR Pass')}</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
