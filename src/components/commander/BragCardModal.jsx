/**
 * Cryptographically Verified Social "Brag Card" Modal (P2-32)
 * Dark industrial #SMARTERDESIGN card with "Verified By Club Commander"
 * HMAC-SHA256 seal, venue & stat summary, QR referral code (`qrcode`),
 * "Copy Verified Link", and native Web Share (`navigator.share`).
 */
import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  X,
  Copy,
  Share2,
  CheckCircle,
  AlertCircle,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { usePlayerLocale } from '../../lib/commander/usePlayerLocale';

export default function BragCardModal({
  isOpen = true,
  kind = 'verified_session',
  referenceId,
  onClose,
}) {
  const { t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const val = typeof t === 'function' ? t(key) : '';
    return val && val !== key ? val : fallback;
  };
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [bragData, setBragData] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to cached token */
    }
    return getAccessToken();
  }, []);

  const mintBragCard = useCallback(async () => {
    if (!referenceId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await resolveBearer();
      if (!token) {
        throw new Error('Sign In Required To Generate Verified Brag Card');
      }

      const res = await fetch('/api/commander-brag-card', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          kind,
          referenceId: String(referenceId),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.data?.payload) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Generate Verified Brag Card'
        );
      }

      const result = json.data;
      setBragData(result);

      const qrTarget = result.referralUrl || result.verifyUrl;
      if (qrTarget) {
        const renderedQr = await QRCode.toDataURL(qrTarget, {
          width: 176,
          margin: 1,
          color: {
            dark: '#040D18',
            light: '#F2F7FF',
          },
        });
        setQrDataUrl(renderedQr);
      } else {
        setQrDataUrl(null);
      }
    } catch (err) {
      setError(err?.message || 'Could Not Generate Verified Brag Card');
      setBragData(null);
      setQrDataUrl(null);
    } finally {
      setLoading(false);
    }
  }, [kind, referenceId, resolveBearer]);

  useEffect(() => {
    if (!isOpen || !referenceId) return;
    mintBragCard();
  }, [isOpen, referenceId, mintBragCard]);

  if (!isOpen) return null;

  const payload = bragData?.payload || null;
  const shareUrl = bragData?.verifyUrl || bragData?.referralUrl || '';
  const signatureTail = bragData?.token ? String(bragData.token).split('.').at(-1)?.slice(0, 12) : null;

  const handleCopyLink = async () => {
    if (!shareUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Could Not Copy Link Automatically');
    }
  };

  const handleNativeShare = async () => {
    if (!payload || !shareUrl || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return;
    }
    try {
      await navigator.share({
        title: `${payload.headline} - Verified By Club Commander`,
        text: `${payload.playerAlias} At ${payload.venueName}: ${payload.statPrimary}`,
        url: shareUrl,
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        await handleCopyLink();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="brag-card-modal-title"
      data-testid="brag-card-modal"
    >
      <div className="w-full max-w-md cmd-panel overflow-hidden border-2 border-[#22D3EE]/50 shadow-[0_0_36px_rgba(34,211,238,0.2)]">
        {/* Top Bar */}
        <div className="px-5 py-3.5 bg-[#071422] border-b border-[#2A4560] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#10B981]" aria-hidden="true" />
            <span
              id="brag-card-modal-title"
              className="text-xs font-extrabold tracking-wider uppercase text-[#86DAFF]"
            >
              {tr('brag_verified_seal', 'Verified By Club Commander')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Verified Brag Card"
            className="min-h-[44px] min-w-[44px] p-2 rounded-lg text-[#9FB3C8] hover:text-white hover:bg-[#132240] flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#22D3EE]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#BDD0E2]">
                {tr('brag_signing_record', 'Signing Cryptographic Floor Record...')}
              </p>
            </div>
          ) : error ? (
            <div className="py-6 space-y-4 text-center">
              <div className="mx-auto w-11 h-11 rounded-full bg-[#EF4444]/15 border border-[#EF4444]/40 flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-[#EF4444]" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#EF4444]">{error}</p>
              <button
                type="button"
                onClick={mintBragCard}
                className="cmd-btn cmd-btn-secondary min-h-[44px] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tr('brag_try_again', 'Try Again')}</span>
              </button>
            </div>
          ) : payload ? (
            <>
              {/* Industrial Card Interior */}
              <div
                className="rounded-xl p-4 bg-gradient-to-b from-[#0C1D33] to-[#06111F] border border-[#22D3EE]/40 space-y-4"
                data-testid="verified-brag-card-surface"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#86DAFF]">
                      {payload.playerAlias}
                    </p>
                    <p className="text-sm text-[#BDD0E2] flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" aria-hidden="true" />
                      <span>{payload.venueName}</span>
                    </p>
                  </div>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981]">
                    {payload.eventDate}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[#F2F7FF]">
                    {payload.headline}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <div className="cmd-inset rounded-lg p-3">
                      <span className="text-[11px] text-[#9FB3C8] block">
                        {tr('brag_verified_highlight', 'Verified Highlight')}
                      </span>
                      <span className="text-base font-extrabold text-[#86DAFF]">
                        {payload.statPrimary}
                      </span>
                    </div>
                    {payload.statSecondary && (
                      <div className="cmd-inset rounded-lg p-3">
                        <span className="text-[11px] text-[#9FB3C8] block">
                          {tr('brag_session_detail', 'Session Detail')}
                        </span>
                        <span className="text-sm font-bold text-[#F2F7FF]">
                          {payload.statSecondary}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* QR + Cryptographic Seal Row */}
                <div className="pt-3 border-t border-[#2A4560] flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#10B981]">
                      <CheckCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{tr('brag_hmac_proof', 'HMAC-SHA256 Signed Proof')}</span>
                    </div>
                    <p className="text-[11px] text-[#9FB3C8]">
                      {tr('brag_scan_qr_verify', 'Scan QR To View Live Room & Verify Official Record')}
                    </p>
                    {signatureTail && (
                      <p className="text-[10px] font-mono text-[#86DAFF]">
                        Seal: {signatureTail}
                      </p>
                    )}
                  </div>

                  {qrDataUrl && (
                    <div className="p-1.5 rounded-lg bg-[#F2F7FF] border border-[#86DAFF] shrink-0">
                      <img
                        src={qrDataUrl}
                        alt="Verified Brag Card QR Code"
                        width={88}
                        height={88}
                        className="w-[88px] h-[88px] block"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Share Actions */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="copy-brag-card-link-btn"
                  onClick={handleCopyLink}
                  className="cmd-btn cmd-btn-primary flex-1 h-11 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <>
                      <CheckCircle className="w-4 h-4" aria-hidden="true" />
                      <span>{tr('brag_verified_link_copied', 'Verified Link Copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>{tr('brag_copy_verified_link', 'Copy Verified Link')}</span>
                    </>
                  )}
                </button>

                {canNativeShare && (
                  <button
                    type="button"
                    data-testid="share-brag-card-native-btn"
                    onClick={handleNativeShare}
                    className="cmd-btn cmd-btn-secondary h-11 px-4 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Share2 className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                    <span>{tr('brag_share_btn', 'Share')}</span>
                  </button>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
