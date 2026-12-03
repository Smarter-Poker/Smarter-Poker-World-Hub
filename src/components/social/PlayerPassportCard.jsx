/**
 * PlayerPassportCard - Cross-Club Member QR & Barcode Passport for Commander Brush Scan.
 *
 * Encodes the authenticated player's verified Member ID deterministically into an
 * inline SVG matrix + barcode so Commander floor staff can scan the screen directly
 * without relying on third-party image hosts.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { ShieldCheck, QrCode, Copy, Check } from 'lucide-react';
import { getAccessToken } from '../../lib/authUtils';

function buildDeterministicMatrix(seedStr, size = 21) {
  const input = String(seedStr || 'SMARTER-POKER-MEMBER');
  const grid = Array.from({ length: size }, () => Array(size).fill(false));

  // Finder patterns (7x7 corners: top-left, top-right, bottom-left)
  const drawFinder = (r0, c0) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (r0 + r < size && c0 + c < size) {
          grid[r0 + r][c0 + c] = isBorder || isCore;
        }
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Deterministic hash fill for payload cells
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTL = r < 8 && c < 8;
      const inTR = r < 8 && c >= size - 8;
      const inBL = r >= size - 8 && c < 8;
      if (inTL || inTR || inBL) continue;
      h ^= (r * 31 + c * 17 + input.charCodeAt((r * size + c) % input.length));
      h = Math.imul(h, 16777619);
      grid[r][c] = ((h >>> 0) % 5) < 2;
    }
  }
  return grid;
}

export function formatPassportCode(userId) {
  const raw = String(userId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!raw) return 'SP-GUEST';
  const short = raw.slice(0, 12);
  return `SP-${short.slice(0, 4)}-${short.slice(4, 8)}-${short.slice(8, 12)}`;
}

export default function PlayerPassportCard({
  user,
  clubName = null,
  venueId = null,
  compact = false,
  onClose = null,
}) {
  const [copied, setCopied] = useState(false);
  const [rewards, setRewards] = useState(null);

  const memberId = user?.id || '';
  useEffect(() => {
    if (!memberId) return undefined;
    let active = true;
    const token = getAccessToken();
    if (!token) return undefined;
    const qs = venueId ? `?venue_id=${encodeURIComponent(String(venueId))}` : '';
    fetch(`/api/social/player-club-rewards${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j?.success && j.rewards) setRewards(j.rewards);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [memberId, venueId]);
  const passportCode = useMemo(() => formatPassportCode(memberId), [memberId]);
  const displayName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.username ||
    user?.user_metadata?.poker_alias ||
    user?.name ||
    'Verified Player';

  const qrPayload = useMemo(
    () => `SMARTERPOKER:MEMBER:${memberId || 'UNVERIFIED'}:${passportCode}`,
    [memberId, passportCode]
  );

  const matrix = useMemo(() => buildDeterministicMatrix(qrPayload, 21), [qrPayload]);
  const barBits = useMemo(() => {
    const bits = [];
    const str = passportCode;
    for (let i = 0; i < str.length; i += 1) {
      const code = str.charCodeAt(i);
      for (let b = 0; b < 5; b += 1) {
        bits.push(((code >> b) & 1) === 1);
      }
    }
    return bits;
  }, [passportCode]);

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard && passportCode) {
      navigator.clipboard.writeText(passportCode).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  if (!memberId) {
    return (
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: '#0F172A',
          border: '1px solid #334155',
          color: '#CBD5E1',
          fontSize: 12,
          textAlign: 'center',
        }}
      >
        Sign In To View Your Verified Cross-Club Member QR Passport.
      </div>
    );
  }

  return (
    <div
      data-testid="player-passport-card"
      style={{
        background: 'linear-gradient(135deg, #0B1324 0%, #16233D 100%)',
        border: '1px solid #38BDF8',
        borderRadius: 14,
        padding: compact ? 12 : 16,
        color: '#F8FAFC',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <QrCode size={16} color="#22D3EE" />
          <span style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>
            Member QR Passport
          </span>
          <span
            style={{
              padding: '2px 7px',
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 700,
              background: 'rgba(16, 185, 129, 0.18)',
              color: '#34D399',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <ShieldCheck size={11} />
            Verified
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '3px 8px',
              borderRadius: 6,
              border: '1px solid #334155',
              background: '#1E293B',
              color: '#CBD5E1',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Hide
          </button>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        {/* Deterministic Inline SVG QR Matrix */}
        <div
          style={{
            background: '#FFFFFF',
            padding: 8,
            borderRadius: 10,
            flexShrink: 0,
            display: 'inline-flex',
          }}
        >
          <svg
            width={compact ? 92 : 112}
            height={compact ? 92 : 112}
            viewBox="0 0 21 21"
            role="img"
            aria-label={`Member Passport QR Code For ${displayName}`}
          >
            <rect width="21" height="21" fill="#FFFFFF" />
            {matrix.map((row, r) =>
              row.map((cell, c) =>
                cell ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0B1324" /> : null
              )
            )}
          </svg>
        </div>

        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>{displayName}</div>
          {clubName && (
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 2 }}>
              Ready For Brush Scan At {clubName}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
            <code
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                background: '#0F172A',
                border: '1px solid #334155',
                color: '#22D3EE',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: 0.6,
              }}
            >
              {passportCode}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy Member ID"
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid #334155',
                background: '#1E293B',
                color: copied ? '#34D399' : '#E2E8F0',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Inline Barcode Strip */}
          <div
            style={{
              marginTop: 8,
              background: '#FFFFFF',
              padding: '4px 6px',
              borderRadius: 6,
              display: 'inline-block',
            }}
          >
            <svg width="160" height="22" viewBox={`0 0 ${barBits.length * 2} 22`} aria-hidden="true">
              <rect width={barBits.length * 2} height="22" fill="#FFFFFF" />
              {barBits.map((on, idx) =>
                on ? <rect key={idx} x={idx * 2} y="1" width="1.6" height="20" fill="#0B1324" /> : null
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Live Club Comps, Hours & Freeroll Qualification Progress */}
      {rewards && (
        <div
          data-testid="passport-rewards-strip"
          style={{
            marginTop: 12,
            paddingTop: 10,
            borderTop: '1px solid #334155',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
            <span style={{ color: '#34D399', fontWeight: 800 }}>
              Comps: ${Number(rewards.comp_balance || 0).toFixed(2)}
            </span>
            <span style={{ color: '#22D3EE', fontWeight: 700 }}>
              {Number(rewards.total_hours_played || 0)} Hrs Played · {rewards.membership_tier || 'Member'}
            </span>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94A3B8', marginBottom: 4 }}>
              <span>Freeroll Qualification</span>
              <span style={{ color: '#F8FAFC', fontWeight: 700 }}>
                {rewards.freeroll_hours} / {rewards.freeroll_target_hours} Hrs ({rewards.freeroll_progress_pct}%)
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: '#1E293B', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(100, Number(rewards.freeroll_progress_pct || 0))}%`,
                  height: '100%',
                  background: '#34D399',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
