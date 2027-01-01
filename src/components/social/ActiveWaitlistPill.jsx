/**
 * ActiveWaitlistPill - Persistent Floating "My Active Waitlist" Bar.
 *
 * Mounted on /hub/social-media, /hub/social-pages/[pageId], and /hub/poker-near-me/lobby.
 * Renders ONLY when signed in AND the player has >= 1 active Commander or social waitlist
 * entry from /api/social/my-active-waitlist.
 *
 * Offers:
 *   - Live position + estimated wait time (ETA)
 *   - One-tap "I'm Here - Check In"
 *   - One-tap "Still On My Way (+15m)"
 *   - One-tap Leave Waitlist
 *   - Toggleable Cross-Club Member QR Passport (PlayerPassportCard)
 *   - Quick "Log To Bankroll" session sync (/api/bankroll/import-commander-session)
 */
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Clock,
  MapPin,
  Timer,
  Trash2,
  QrCode,
  Wallet,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken, useAuthUser } from '../../lib/authUtils';
import PlayerPassportCard from './PlayerPassportCard';

export default function ActiveWaitlistPill() {
  const { user } = useAuthUser();
  const [entries, setEntries] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [showPassport, setShowPassport] = useState(false);
  const [showBankroll, setShowBankroll] = useState(false);
  const [showChipPreorder, setShowChipPreorder] = useState(false);
  const [chipAmount, setChipAmount] = useState('500');
  const [shareCopied, setShareCopied] = useState(false);
  const [buyIn, setBuyIn] = useState('300');
  const [cashOut, setCashOut] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const resolveToken = async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback */
    }
    return getAccessToken();
  };

  const fetchActive = useCallback(async () => {
    if (!user?.id) {
      setEntries([]);
      return;
    }
    try {
      const token = await resolveToken();
      if (!token) return;
      const res = await fetch('/api/social/my-active-waitlist', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && Array.isArray(json.entries)) {
        setEntries(json.entries);
      }
    } catch {
      /* non-fatal */
    }
  }, [user?.id]);

  useEffect(() => {
    fetchActive();
    if (!user?.id) return undefined;
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) fetchActive();
    }, 30000);
    return () => clearInterval(interval);
  }, [user?.id, fetchActive]);

  if (!user?.id || entries.length === 0) return null;

  const primary = entries[0];
  const callInMinsLeft = (() => {
    if (!primary || primary.checked_in_at || !primary.created_at) return null;
    const createdMs = Date.parse(primary.created_at);
    if (!Number.isFinite(createdMs)) return null;
    const windowMs = (Number(primary.call_in_window_minutes) || 60) * 60 * 1000;
    const leftMin = Math.max(0, Math.ceil((createdMs + windowMs - nowMs) / 60000));
    return leftMin;
  })();

  const handleAction = async (entry, action) => {
    const token = await resolveToken();
    if (!token) return;
    setBusyId(`${action}:${entry.id}`);
    setNotice('');
    try {
      if (action === 'leave') {
        if (entry.source === 'commander') {
          const res = await fetch(`/api/commander/waitlist/${encodeURIComponent(entry.id)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            setEntries((prev) => prev.filter((e) => e.id !== entry.id));
            setNotice('Removed From Waitlist.');
          }
        } else {
          const res = await fetch('/api/social/pages/games', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ action: 'leave', game_id: entry.game_id, seat_id: entry.id }),
          });
          if (res.ok) {
            setEntries((prev) => prev.filter((e) => e.id !== entry.id));
            setNotice('Removed From Waitlist.');
          }
        }
      } else {
        const res = await fetch('/api/social/pages/games', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            action,
            entry_id: entry.id,
            source: entry.source,
            venue_id: entry.venue_id || undefined,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          setNotice(action === 'checkin' ? 'Checked In At The Floor!' : 'Hold Extended By +15 Minutes.');
          await fetchActive();
        } else {
          setNotice(json.error || 'Action Could Not Be Completed.');
        }
      }
    } catch {
      setNotice('Network Error Updating Waitlist.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLogBankroll = async (e) => {
    e.preventDefault();
    const token = await resolveToken();
    if (!token) return;
    setBusyId('bankroll');
    setNotice('');
    try {
      const res = await fetch('/api/bankroll/import-commander-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          session_id: `wl-${primary.id}`,
          venue_id: primary.venue_id || undefined,
          venue_name: primary.club_name,
          category: 'poker_cash',
          stakes: primary.stakes || '1/3',
          game_type: primary.game_type || 'NLH',
          buy_in: Number(buyIn) || 0,
          cash_out: Number(cashOut) || 0,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setNotice(json.already_imported ? 'Session Already Logged In Bankroll.' : 'Logged Session To Bankroll Tracker.');
        setShowBankroll(false);
      } else {
        setNotice(json.error || 'Could Not Log Session.');
      }
    } catch {
      setNotice('Network Error Logging To Bankroll.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <aside
      aria-label="My Active Waitlist"
      data-testid="active-waitlist-pill"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: 9500,
        width: expanded ? 'min(390px, calc(100vw - 32px))' : 'min(340px, calc(100vw - 32px))',
        background: 'linear-gradient(135deg, #0B1324 0%, #16233D 100%)',
        border: '1px solid #38BDF8',
        borderRadius: 14,
        boxShadow: '0 16px 40px rgba(2, 6, 23, 0.72)',
        color: '#F8FAFC',
        overflow: 'hidden',
      }}
    >
      {/* Collapsed Summary Row */}
      <div
        style={{
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            background: 'transparent',
            color: '#F8FAFC',
            padding: 0,
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: '#0369a1',
              boxShadow: '0 0 8px rgba(56, 189, 248, 0.85)',
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              #{primary.position} {primary.label} · {primary.club_name}
            </div>
            <div style={{ fontSize: 11, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={11} color="#22D3EE" />
              <span>
                {primary.estimated_wait_minutes > 0 ? `Est. ${primary.estimated_wait_minutes}m Wait` : 'Seat Ready Soon'}
                {callInMinsLeft !== null ? ` · Check-In ${callInMinsLeft}m Left` : ''}
                {entries.length > 1 ? ` · +${entries.length - 1} More` : ''}
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-label={expanded ? 'Collapse Active Waitlist' : 'Expand Active Waitlist'}
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            border: '1px solid #334155',
            background: '#1E293B',
            color: '#E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>

      {/* Expanded Drawer */}
      {expanded && (
        <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #334155', paddingTop: 10 }}>
          {notice && (
            <div style={{ fontSize: 11, fontWeight: 700, color: '#7dd3fc', padding: '6px 8px', borderRadius: 8, background: 'rgba(56, 189, 248, 0.14)' }}>
              {notice}
            </div>
          )}

          {entries.map((entry) => (
            <div
              key={`${entry.source}-${entry.id}`}
              style={{
                padding: 10,
                borderRadius: 10,
                background: '#0F172A',
                border: '1px solid #334155',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>
                    #{entry.position} {entry.label}
                  </div>
                  <Link
                    href={entry.club_href || '/hub/social-pages'}
                    style={{ fontSize: 11, color: '#38BDF8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    {entry.club_name}
                    <ExternalLink size={10} />
                  </Link>
                </div>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#22D3EE', whiteSpace: 'nowrap' }}>
                  {entry.estimated_wait_minutes > 0 ? `Est. ${entry.estimated_wait_minutes}m` : 'Now'}
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {!entry.checked_in_at && (
                  <button
                    type="button"
                    disabled={busyId === `checkin:${entry.id}`}
                    onClick={() => handleAction(entry, 'checkin')}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 7,
                      border: '1px solid #7dd3fc',
                      background: 'rgba(56, 189, 248, 0.16)',
                      color: '#7dd3fc',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <MapPin size={12} />
                    Check In
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === `extend_waitlist:${entry.id}`}
                  onClick={() => handleAction(entry, 'extend_waitlist')}
                  style={{
                    padding: '5px 9px',
                    borderRadius: 7,
                    border: '1px solid #38BDF8',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38BDF8',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Timer size={12} />
                  +15m Extend
                </button>
                <button
                  type="button"
                  disabled={busyId === `leave:${entry.id}`}
                  onClick={() => handleAction(entry, 'leave')}
                  style={{
                    padding: '5px 9px',
                    borderRadius: 7,
                    border: '1px solid rgba(239, 68, 68, 0.45)',
                    background: 'rgba(239, 68, 68, 0.14)',
                    color: '#F87171',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Trash2 size={12} />
                  Leave
                </button>
              </div>
            </div>
          ))}

          {/* Utility Row: QR Passport + Log To Bankroll */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowPassport((prev) => !prev)}
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#22D3EE',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <QrCode size={13} />
              Member QR Passport
            </button>
            <button
              type="button"
              onClick={() => setShowBankroll((prev) => !prev)}
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#7dd3fc',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Wallet size={13} />
              Log To Bankroll
            </button>
          </div>

          {/* Viral Share My Table + Chip Rack Pre-Order Row */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                const shareUrl = primary.club_href
                  ? `https://smarter.poker${primary.club_href}`
                  : 'https://smarter.poker/hub/social-pages';
                const text = `I Am Playing ${primary.label || 'Poker'} At ${primary.club_name || 'The Club'} - Join The Live List: ${shareUrl}`;
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(text).catch(() => {});
                }
                setShareCopied(true);
                setTimeout(() => setShareCopied(false), 2000);
              }}
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#38BDF8',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {shareCopied ? 'Invite Copied' : 'Share My Table'}
            </button>
            {primary.venue_id && (
              <button
                type="button"
                onClick={() => setShowChipPreorder((prev) => !prev)}
                style={{
                  flex: 1,
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid #334155',
                  background: '#1E293B',
                  color: '#7dd3fc',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Pre-Order Chips
              </button>
            )}
          </div>

          {showChipPreorder && primary.venue_id && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const token = (await getFreshAccessToken()) || getAccessToken();
                  if (!token) return;
                  const res = await fetch('/api/social/pages/games', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify({
                      action: 'preorder_chips',
                      venue_id: primary.venue_id,
                      amount: Number(chipAmount) || 500,
                      waitlist_id: primary.id,
                    }),
                  });
                  if (res.ok) {
                    setShowChipPreorder(false);
                  }
                } catch {
                  /* non-fatal */
                }
              }}
              style={{ display: 'flex', gap: 6, alignItems: 'center', padding: 8, borderRadius: 8, background: '#0F172A', border: '1px solid #334155' }}
            >
              <select
                aria-label="Chip Pre-Order Amount"
                value={chipAmount}
                onChange={(e) => setChipAmount(e.target.value)}
                style={{ flex: 1, padding: '5px 8px', borderRadius: 6, background: '#1E293B', border: '1px solid #334155', color: '#F8FAFC', fontSize: 12, fontWeight: 700 }}
              >
                <option value="200">$200 Rack</option>
                <option value="500">$500 Rack</option>
                <option value="1000">$1,000 Rack</option>
                <option value="2000">$2,000 Rack</option>
              </select>
              <button
                type="submit"
                style={{ padding: '5px 10px', borderRadius: 6, border: 'none', background: '#1877F2', color: '#FFFFFF', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
              >
                Send To Cage
              </button>
            </form>
          )}

          {showPassport && (
            <PlayerPassportCard user={user} clubName={primary.club_name} venueId={primary.venue_id || null} compact onClose={() => setShowPassport(false)} />
          )}

          {showBankroll && (
            <form onSubmit={handleLogBankroll} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: 8, borderRadius: 8, background: '#0F172A', border: '1px solid #334155' }}>
              <input
                type="number"
                min="0"
                value={buyIn}
                onChange={(e) => setBuyIn(e.target.value)}
                placeholder="Buy-In"
                aria-label="Buy-In Amount"
                style={{ width: 84, padding: '5px 7px', borderRadius: 6, border: '1px solid #475569', background: '#1E293B', color: '#F8FAFC', fontSize: 11 }}
              />
              <input
                type="number"
                min="0"
                value={cashOut}
                onChange={(e) => setCashOut(e.target.value)}
                placeholder="Cash-Out"
                aria-label="Cash-Out Amount"
                style={{ width: 84, padding: '5px 7px', borderRadius: 6, border: '1px solid #475569', background: '#1E293B', color: '#F8FAFC', fontSize: 11 }}
              />
              <button
                type="submit"
                disabled={busyId === 'bankroll'}
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#0369a1',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Save
              </button>
            </form>
          )}
        </div>
      )}
    </aside>
  );
}
