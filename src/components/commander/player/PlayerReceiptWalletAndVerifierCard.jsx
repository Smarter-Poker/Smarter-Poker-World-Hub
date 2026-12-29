/**
 * PlayerReceiptWalletAndVerifierCard (P11-15)
 *
 * Digital Signed Receipts Wallet & Inline Cryptographic Receipt Verifier.
 * - Loads signed cage, time-billing, and tournament receipts from
 *   GET /api/commander/player/my-receipts?venue_id=<positiveInt> with Bearer
 *   getFreshAccessToken().
 * - Verifies cryptographic receipt tokens via
 *   GET /api/commander/public/verify-receipt?t=<token>&code=<token>.
 * - #SMARTERDESIGN Cobalt (#1054AE / #0B1426 / #132240), 5-locale support,
 *   >=44px controls, minmax(min(100%, ...), 1fr) layout, AbortController
 *   cleanup, and synchronous submittingRef mutation/action latch.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { ShieldCheck, FileText, Search, CheckCircle, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { tPlayer } from '../../../lib/commander/playerLocaleCatalog';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

const RECEIPT_TYPE_LABELS = Object.freeze({
  buy_in: 'Cage Buy-In',
  add_on: 'Add-On',
  cash_out: 'Cage Cash-Out',
  membership: 'Club Membership',
  time_purchase: 'Card Time Purchase',
});

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

function parsePositiveVenueId(raw) {
  if (raw === null || raw === undefined) return '';
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) return '';
  const num = Number(trimmed);
  return Number.isSafeInteger(num) && num >= 1 ? String(num) : '';
}

function formatReceiptType(rawType) {
  const key = String(rawType || '').trim().toLowerCase();
  if (RECEIPT_TYPE_LABELS[key]) return RECEIPT_TYPE_LABELS[key];
  if (!key) return 'Signed Receipt';
  return sanitizeAscii(key.replace(/[_-]+/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatReceiptMoney(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '$0.00';
  return `$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function normalizeReceiptRows(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : (payload || {});
  const rawList = Array.isArray(root.receipts)
    ? root.receipts
    : Array.isArray(payload?.receipts)
      ? payload.receipts
      : [];
  return rawList
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const reference = sanitizeAscii(item.reference || item.code || item.id || `RCP-${idx + 1}`);
      return {
        id: sanitizeAscii(item.id || reference || `receipt-${idx + 1}`),
        reference,
        type: String(item.type || 'receipt').toLowerCase(),
        typeLabel: formatReceiptType(item.type),
        amount: Number.isFinite(Number(item.amount)) ? Number(item.amount) : 0,
        payment_method: item.payment_method
          ? sanitizeAscii(String(item.payment_method).replace(/[_-]+/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase())
          : null,
        issued_at: item.issued_at || item.created_at || null,
        voided: Boolean(item.voided || item.voided_at),
        verification_token: typeof item.verification_token === 'string' ? item.verification_token.trim() : '',
      };
    })
    .filter(Boolean);
}

export default function PlayerReceiptWalletAndVerifierCard({
  defaultVenueId = null,
  venues = [],
  className = '',
}) {
  const { locale, t } = usePlayerLocale();
  const tr = useCallback(
    (key) => {
      const viaHook = typeof t === 'function' ? t(key) : '';
      if (viaHook && viaHook !== key) return viaHook;
      return tPlayer(key, locale);
    },
    [locale, t]
  );

  const initialVenueOptions = Array.isArray(venues)
    ? venues
        .map((v) => {
          const vid = parsePositiveVenueId(v?.venue_id ?? v?.id);
          if (!vid) return null;
          return {
            id: vid,
            name: sanitizeAscii(v?.venue_name || v?.name || `Poker Room ${vid}`),
          };
        })
        .filter(Boolean)
    : [];

  const [venueOptions, setVenueOptions] = useState(initialVenueOptions);
  const [selectedVenueId, setSelectedVenueId] = useState(
    () => parsePositiveVenueId(defaultVenueId) || initialVenueOptions[0]?.id || ''
  );
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const submittingRef = useRef(false);
  const verifyAbortRef = useRef(null);

  const resolveBearerToken = useCallback(async () => {
    const fresh =
      typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
    return fresh || (typeof getAccessToken === 'function' ? getAccessToken() : null);
  }, []);

  useEffect(() => {
    const nextDefault = parsePositiveVenueId(defaultVenueId);
    if (nextDefault && !selectedVenueId) {
      setSelectedVenueId(nextDefault);
    }
  }, [defaultVenueId, selectedVenueId]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadVenuesIfNeeded = async () => {
      if (venueOptions.length > 0) return venueOptions;
      try {
        const token = await resolveBearerToken();
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch('/api/commander/venues?limit=40', {
          headers,
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res || !res.ok || controller.signal.aborted || !active) return [];
        const json = await res.json().catch(() => ({}));
        const rawVenues = json?.data?.venues || json?.venues || [];
        const parsed = Array.isArray(rawVenues)
          ? rawVenues
              .map((v) => {
                const vid = parsePositiveVenueId(v?.venue_id ?? v?.id);
                if (!vid) return null;
                return {
                  id: vid,
                  name: sanitizeAscii(v?.venue_name || v?.name || `Poker Room ${vid}`),
                };
              })
              .filter(Boolean)
          : [];
        if (active && parsed.length > 0) {
          setVenueOptions(parsed);
          setSelectedVenueId((prev) => prev || parsed[0].id);
        }
        return parsed;
      } catch {
        return [];
      }
    };

    void loadVenuesIfNeeded();
    return () => {
      active = false;
      controller.abort();
    };
  }, [resolveBearerToken, venueOptions.length]);

  const loadReceipts = useCallback(
    async (signal, explicitVenueId = selectedVenueId) => {
      setLoading(true);
      setLoadError('');
      try {
        const token = await resolveBearerToken();
        if (signal?.aborted) return;
        if (!token) {
          setReceipts([]);
          return;
        }
        const cleanVenue = parsePositiveVenueId(explicitVenueId);
        const url = cleanVenue
          ? `/api/commander/player/my-receipts?venue_id=${encodeURIComponent(cleanVenue)}`
          : '/api/commander/player/my-receipts';
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          ...(signal instanceof AbortSignal ? { signal } : {}),
        });
        if (signal?.aborted) return;
        const json = await res.json().catch(() => ({}));
        if (res.status === 404 || (res.status === 400 && !cleanVenue)) {
          setReceipts([]);
          return;
        }
        if (!res.ok || json?.success === false) {
          const msg =
            json?.error?.message
            || (typeof json?.error === 'string' ? json.error : '')
            || 'Could Not Load Signed Receipts';
          setLoadError(sanitizeAscii(msg));
          setReceipts([]);
          return;
        }
        setReceipts(normalizeReceiptRows(json));
      } catch (err) {
        if (err?.name !== 'AbortError' && !signal?.aborted) {
          setLoadError('Could Not Load Signed Receipts');
          setReceipts([]);
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [resolveBearerToken, selectedVenueId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadReceipts(controller.signal, selectedVenueId);
    return () => controller.abort();
  }, [loadReceipts, selectedVenueId]);

  useEffect(() => {
    return () => {
      verifyAbortRef.current?.abort();
    };
  }, []);

  const handleVerifyReceipt = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    const trimmed = verifyCode.trim();
    if (!trimmed) {
      setVerifyResult({
        authentic: false,
        headline: tr('receipt_verified_fail'),
        detail: 'Enter A Signed Receipt Code Or Token',
      });
      return;
    }

    submittingRef.current = true;
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;
    setVerifying(true);
    setVerifyResult(null);

    try {
      const qs = new URLSearchParams({ t: trimmed, code: trimmed }).toString();
      const res = await fetch(`/api/commander/public/verify-receipt?${qs}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => ({}));
      const data = json?.data && typeof json.data === 'object' ? json.data : json;
      const isAuthentic =
        res.ok
        && json?.success !== false
        && Boolean(data?.authentic === true || data?.verified === true);

      if (isAuthentic) {
        const parts = [
          data?.venue_name ? sanitizeAscii(data.venue_name) : '',
          data?.receipt_label ? sanitizeAscii(data.receipt_label) : '',
          data?.amount_unit === 'points' && Number.isFinite(Number(data?.points))
            ? `${Number(data.points).toLocaleString('en-US')} Pts`
            : Number.isFinite(Number(data?.amount))
              ? formatReceiptMoney(data.amount)
              : '',
          data?.recipient_masked ? sanitizeAscii(data.recipient_masked) : '',
          data?.audit_hash_prefix ? `Audit #${sanitizeAscii(data.audit_hash_prefix)}` : '',
        ].filter(Boolean);
        setVerifyResult({
          authentic: true,
          headline: tr('receipt_verified_ok'),
          detail: parts.join(' · '),
        });
      } else {
        const serverReason =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || (data?.voided ? 'Receipt Marked Voided' : '');
        setVerifyResult({
          authentic: false,
          headline: tr('receipt_verified_fail'),
          detail: serverReason ? sanitizeAscii(serverReason) : '',
        });
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setVerifyResult({
          authentic: false,
          headline: tr('receipt_verified_fail'),
          detail: 'Verification Service Temporarily Unreachable',
        });
      }
    } finally {
      submittingRef.current = false;
      if (!controller.signal.aborted) {
        setVerifying(false);
      }
    }
  };

  return (
    <section
      data-testid="player-receipt-wallet-card"
      aria-labelledby="player-receipt-wallet-heading"
      className={`rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4 ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0 print:hidden">
            <ShieldCheck className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="player-receipt-wallet-heading" className="text-base font-extrabold text-[#F2F7FF]">
              {tr('receipt_wallet_title')}
            </h2>
            <p className="text-xs text-[#BDD0E2] mt-0.5">
              {tr('receipt_wallet_subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap print:hidden">
          {venueOptions.length > 0 && (
            <select
              aria-label="Select Receipt Poker Room"
              data-testid="receipt-wallet-venue-select"
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(parsePositiveVenueId(e.target.value))}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#132240] border border-[#445E77] text-xs font-bold text-[#F2F7FF]"
            >
              {venueOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            aria-label="Refresh Signed Receipts"
            data-testid="receipt-wallet-refresh-btn"
            onClick={() => void loadReceipts(undefined, selectedVenueId)}
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-[#132240] hover:bg-[#1054AE]/40 border border-[#445E77] text-xs font-bold text-[#F2F7FF] inline-flex items-center justify-center transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Inline Cryptographic Receipt Code Verifier (Interactive - Hidden On Print) */}
      <form
        onSubmit={handleVerifyReceipt}
        data-testid="receipt-verifier-form"
        className="rounded-xl bg-[#132240] border border-[#445E77] p-3.5 space-y-3 print:hidden"
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '0.625rem',
          }}
        >
          <input
            type="text"
            value={verifyCode}
            onChange={(e) => setVerifyCode(e.target.value)}
            placeholder={tr('receipt_verify_placeholder')}
            aria-label={tr('receipt_verify_placeholder')}
            data-testid="receipt-verify-input"
            className="min-h-[44px] w-full px-3.5 py-2 rounded-xl bg-[#0B1426] border border-[#445E77] text-sm font-mono text-[#F2F7FF] placeholder-[#9FB3C8]"
          />
          <button
            type="submit"
            disabled={verifying}
            data-testid="receipt-verify-submit-btn"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#86DAFF]/50 text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
          >
            {verifying ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{tr('receipt_verify_btn')}</span>
          </button>
        </div>

        {verifyResult && (
          <div
            role={verifyResult.authentic ? 'status' : 'alert'}
            data-testid="receipt-verify-result"
            className={`rounded-xl p-3 border text-xs font-bold flex items-start gap-2 ${
              verifyResult.authentic
                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
            }`}
          >
            {verifyResult.authentic ? (
              <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-0.5 min-w-0">
              <p>{verifyResult.headline}</p>
              {verifyResult.detail && (
                <p className="text-[#F2F7FF] font-semibold break-words">{verifyResult.detail}</p>
              )}
            </div>
          </div>
        )}
      </form>

      {loadError && (
        <div
          role="alert"
          data-testid="receipt-wallet-error"
          className="rounded-xl p-3 bg-[#EF4444]/15 border border-[#EF4444]/50 text-xs font-bold text-[#EF4444] flex items-center gap-2 print:hidden"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs font-semibold text-[#BDD0E2] print:hidden">
          <Loader2 className="w-4 h-4 animate-spin text-[#86DAFF]" aria-hidden="true" />
          <span>Loading Signed Receipts...</span>
        </div>
      ) : receipts.length === 0 ? (
        <div
          role="status"
          data-testid="receipt-wallet-empty"
          className="rounded-xl bg-[#132240]/70 border border-[#445E77]/70 p-4 text-center text-xs font-semibold text-[#BDD0E2]"
        >
          {tr('receipt_wallet_empty')}
        </div>
      ) : (
        <div
          data-testid="receipt-wallet-list"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '0.75rem',
          }}
        >
          {receipts.map((rcp) => (
            <div
              key={rcp.id}
              data-testid={`signed-receipt-row-${rcp.reference}`}
              style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold text-[#F2F7FF]">
                  <FileText className="w-3.5 h-3.5 text-[#86DAFF] print:hidden" aria-hidden="true" />
                  <span>{rcp.reference}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                    rcp.voided
                      ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                      : 'bg-[#1054AE]/30 border-[#1054AE] text-[#F2F7FF]'
                  }`}
                >
                  {rcp.voided ? 'Voided' : rcp.typeLabel}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="text-base font-extrabold text-[#F2F7FF] tabular-nums">
                  {formatReceiptMoney(rcp.amount)}
                </span>
                {rcp.payment_method && (
                  <span className="text-[11px] font-semibold text-[#BDD0E2]">
                    {rcp.payment_method}
                  </span>
                )}
              </div>

              {rcp.issued_at && Number.isFinite(Date.parse(String(rcp.issued_at))) && (
                <p className="text-[11px] text-[#9FB3C8]">
                  {new Date(rcp.issued_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
