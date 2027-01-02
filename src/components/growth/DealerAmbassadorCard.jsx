/**
 * DealerAmbassadorCard
 * ============================================================================
 * Self-contained panel for signed-in poker dealers in Toke Tracker
 * (`pages/hub/toke-tracker/index.js`) that fetches or mints their personal
 * `DEALER-XXXXXX` Ambassador Card via `/api/growth/dealer-ambassador`, renders
 * an inline ISO/IEC 18004 QR SVG (`renderQrSvgString`), displays live referral
 * counters (`referred_hosts_count`, `referred_players_count`,
 * `referred_clubs_count`), and copies `/start/hub?dealer=DEALER-XXXXXX` in 1 tap.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { renderQrSvgString } from '../../lib/growth/qrSvg.mjs';
import GrowthConversionBridge from './GrowthConversionBridge';

const SAFE_DEALER_CODE_RE = /^DEALER-[A-Z0-9]{4,16}$/i;

function extractAmbassadorRecord(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const candidate =
    payload.ambassador ||
    payload.dealerAmbassador ||
    payload.card ||
    payload.data ||
    payload;
  if (!candidate || typeof candidate !== 'object') return null;
  const rawCode = String(candidate.dealer_code || candidate.dealerCode || '').trim().toUpperCase();
  if (!SAFE_DEALER_CODE_RE.test(rawCode)) return null;
  return {
    dealerCode: rawCode,
    referred_hosts_count: Number(candidate.referred_hosts_count ?? candidate.referredHostsCount ?? 0) || 0,
    referred_players_count: Number(candidate.referred_players_count ?? candidate.referredPlayersCount ?? 0) || 0,
    referred_clubs_count: Number(candidate.referred_clubs_count ?? candidate.referredClubsCount ?? 0) || 0,
  };
}

function copyToClipboardSafe(value) {
  const str = String(value || '');
  const fallback = () => {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let ok = false;
    try {
      ta.focus();
      ta.select();
      ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch {
      ok = false;
    } finally {
      ta.remove();
    }
    return ok;
  };

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(str).then(() => true).catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

export default function DealerAmbassadorCard() {
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [minting, setMinting] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const autoMintAttemptedRef = useRef(false);

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to sync token */
    }
    try {
      const syncTok = getAccessToken();
      if (syncTok) return syncTok;
    } catch {
      /* ignore */
    }
    return '';
  }, []);

  const mintAmbassadorCard = useCallback(async (existingToken) => {
    setMinting(true);
    setError('');
    try {
      const token = existingToken || (await resolveBearer());
      if (!token) {
        setError('Sign In Required To Mint Your Dealer Ambassador Card.');
        setMinting(false);
        return;
      }
      const res = await fetch('/api/growth/dealer-ambassador', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'mint_card' }),
      });
      const json = await res.json().catch(() => ({}));
      const parsed = extractAmbassadorRecord(json);
      if (res.ok && parsed) {
        setCard(parsed);
      } else {
        setError(json?.error || 'Could Not Mint Dealer Ambassador Card Right Now.');
      }
    } catch {
      setError('Network Error While Minting Dealer Ambassador Card.');
    } finally {
      setMinting(false);
      setLoading(false);
    }
  }, [resolveBearer]);

  const fetchAmbassadorCard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await resolveBearer();
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/growth/dealer-ambassador', {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const json = await res.json().catch(() => ({}));
      const parsed = extractAmbassadorRecord(json);
      if (res.ok && parsed) {
        setCard(parsed);
        setLoading(false);
        return;
      }
      if (!autoMintAttemptedRef.current) {
        autoMintAttemptedRef.current = true;
        await mintAmbassadorCard(token);
        return;
      }
      if (!res.ok) {
        setError(json?.error || 'Unable To Load Dealer Ambassador Card.');
      }
      setLoading(false);
    } catch {
      setError('Network Error Loading Dealer Ambassador Card.');
      setLoading(false);
    }
  }, [mintAmbassadorCard, resolveBearer]);

  useEffect(() => {
    fetchAmbassadorCard();
  }, [fetchAmbassadorCard]);

  const dealerCode = card?.dealerCode || '';
  const referralPath = dealerCode ? `/start/hub?dealer=${dealerCode}` : '/start/hub';
  const referralFullUrl = dealerCode ? `https://smarter.poker/start/hub?dealer=${dealerCode}` : 'https://smarter.poker/start/hub';

  const qrSvgMarkup = useMemo(() => {
    if (!dealerCode || !SAFE_DEALER_CODE_RE.test(dealerCode)) return '';
    try {
      return renderQrSvgString(`https://smarter.poker/start/hub?dealer=${dealerCode}`, {
        pixelSize: 156,
        darkColor: '#06101f',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [dealerCode]);

  const handleCopyLink = async () => {
    if (!dealerCode) return;
    const ok = await copyToClipboardSafe(referralFullUrl);
    if (ok) {
      setCopied(true);
    }
  };

  return (
    <section
      aria-label="Dealer Ambassador Card"
      data-testid="dealer-ambassador-card"
      style={{
        marginTop: 22,
        background: '#0a1829',
        border: '1px solid rgba(56, 189, 248, 0.36)',
        borderRadius: 0,
        padding: '20px 22px',
        color: '#f8fafc',
      }}
    >
      <GrowthConversionBridge />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 18,
        }}
      >
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#38bdf8',
              marginBottom: 6,
            }}
          >
            Dealer Ambassador Program
          </div>
          <h2
            style={{
              margin: '0 0 8px',
              fontSize: 20,
              fontWeight: 800,
              color: '#f8fafc',
            }}
          >
            Share Your Personal Dealer QR &amp; Track Table Referrals
          </h2>
          <p
            style={{
              margin: '0 0 14px',
              fontSize: 14,
              lineHeight: 1.55,
              color: '#cbd5e1',
            }}
          >
            Show Your Personal QR Code To Home Game Hosts, Charity Organizers, And Private Club Managers At Your Table To Connect Them With No-Cost Blind Clocks And Table Setup Kits.
          </p>

          {loading ? (
            <div role="status" style={{ fontSize: 13.5, color: '#94a3b8', padding: '8px 0' }}>
              Loading Your Dealer Ambassador Card...
            </div>
          ) : dealerCode ? (
            <>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  background: '#06101f',
                  border: '1px solid rgba(92, 200, 251, 0.45)',
                  borderRadius: 0,
                  marginBottom: 14,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                  Ambassador Code
                </span>
                <strong style={{ fontSize: 15, fontWeight: 900, color: '#5cc8fb', letterSpacing: '0.04em' }}>
                  {dealerCode}
                </strong>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    background: '#06101f',
                    border: '1px solid #1e3a5f',
                    borderRadius: 0,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Referred Hosts
                  </div>
                  <div
                    data-testid="dealer-referred-hosts-count"
                    style={{ fontSize: 22, fontWeight: 800, color: '#38bdf8', marginTop: 2 }}
                  >
                    {card.referred_hosts_count}
                  </div>
                </div>

                <div
                  style={{
                    background: '#06101f',
                    border: '1px solid #1e3a5f',
                    borderRadius: 0,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Referred Players
                  </div>
                  <div
                    data-testid="dealer-referred-players-count"
                    style={{ fontSize: 22, fontWeight: 800, color: '#5cc8fb', marginTop: 2 }}
                  >
                    {card.referred_players_count}
                  </div>
                </div>

                <div
                  style={{
                    background: '#06101f',
                    border: '1px solid #1e3a5f',
                    borderRadius: 0,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Referred Clubs
                  </div>
                  <div
                    data-testid="dealer-referred-clubs-count"
                    style={{ fontSize: 22, fontWeight: 800, color: '#f8fafc', marginTop: 2 }}
                  >
                    {card.referred_clubs_count}
                  </div>
                </div>
              </div>

              <div
                style={{
                  fontSize: 12.5,
                  color: '#94a3b8',
                  marginBottom: 12,
                  wordBreak: 'break-all',
                }}
              >
                <span>Referral Link: </span>
                <code style={{ color: '#7dd3fc' }}>{referralPath}</code>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  data-testid="dealer-copy-referral-btn"
                  style={{
                    minHeight: 44,
                    padding: '10px 18px',
                    background: copied ? 'rgba(244, 248, 255, 0.2)' : '#00d4ff',
                    color: copied ? '#5cc8fb' : '#06101f',
                    border: copied ? '1px solid #f4f8ff' : '1px solid #38bdf8',
                    borderRadius: 0,
                    fontSize: 14,
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? 'Copied Referral Link' : 'Copy Referral Link'}
                </button>

                <Link
                  href={referralPath}
                  prefetch={false}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    padding: '10px 16px',
                    background: '#06101f',
                    color: '#38bdf8',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    borderRadius: 0,
                    fontSize: 13.5,
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  Preview Organizer Hub
                </Link>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                disabled={minting}
                onClick={() => mintAmbassadorCard()}
                data-testid="dealer-mint-card-btn"
                style={{
                  minHeight: 44,
                  padding: '10px 18px',
                  background: '#00d4ff',
                  color: '#06101f',
                  border: '1px solid #38bdf8',
                  borderRadius: 0,
                  fontSize: 14,
                  fontWeight: 900,
                  cursor: minting ? 'wait' : 'pointer',
                }}
              >
                {minting ? 'Minting Ambassador Card...' : 'Activate Dealer Ambassador Card'}
              </button>
              {error ? (
                <span role="alert" style={{ fontSize: 13, color: '#fca5a5' }}>
                  {error}
                </span>
              ) : null}
            </div>
          )}
        </div>

        {qrSvgMarkup ? (
          <div
            data-testid="dealer-ambassador-qr"
            style={{
              background: '#ffffff',
              border: '2px solid #38bdf8',
              borderRadius: 0,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            <div dangerouslySetInnerHTML={{ __html: qrSvgMarkup }} />
            <div
              style={{
                marginTop: 6,
                fontSize: 11,
                fontWeight: 800,
                color: '#06101f',
                letterSpacing: '0.04em',
              }}
            >
              Scan For Poker Tools
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
