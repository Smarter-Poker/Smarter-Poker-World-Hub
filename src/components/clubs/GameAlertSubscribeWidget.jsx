/**
 * P7-19: Player-Facing "Alert Me When This Game Runs" Microsite Widget
 *
 * Mounted on `pages/clubs/[slug].js`.
 * Uses `/api/commander-game-alerts` (GET, POST, DELETE) with Bearer JWT auth,
 * strict user scoping, and Responsible Gaming suppression (`RG_SUPPRESSED`).
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Bell,
  BellOff,
  Users,
  ShieldAlert,
  Plus,
  Trash2,
  Loader2,
  CheckCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';

const GAME_TYPES = ['NLH', 'PLO', 'PLO5', 'PLO8', 'MIX', 'LHE', 'STUD', 'O8', 'BIGO'];
const DEFAULT_STAKES_CHIPS = ['1/3', '2/5', '5/10'];

export default function GameAlertSubscribeWidget({
  venueId,
  venueName = 'This Room',
  cashTables = [],
  regularStakes = [],
}) {
  const [expanded, setExpanded] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [rgSuppressed, setRgSuppressed] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [alertType, setAlertType] = useState('game_start');
  const [gameType, setGameType] = useState('NLH');
  const [stakes, setStakes] = useState('1/3');
  const [minPlayers, setMinPlayers] = useState('4');
  const [friendUserId, setFriendUserId] = useState('');

  const venueKey = venueId != null ? String(venueId).trim() : '';

  const suggestedStakes = useMemo(() => {
    const out = [];
    const seen = new Set();
    const pushStake = (raw) => {
      const cleaned = String(raw ?? '').replace(/\$/g, '').trim();
      if (!cleaned || seen.has(cleaned)) return;
      seen.add(cleaned);
      out.push(cleaned);
    };
    for (const table of Array.isArray(cashTables) ? cashTables : []) {
      if (table?.stakes) pushStake(table.stakes);
    }
    for (const item of Array.isArray(regularStakes) ? regularStakes : []) {
      const firstToken = String(item ?? '').split(/\s+/)[0];
      if (firstToken && firstToken.includes('/')) pushStake(firstToken);
    }
    if (out.length === 0) {
      DEFAULT_STAKES_CHIPS.forEach(pushStake);
    }
    return out.slice(0, 6);
  }, [cashTables, regularStakes]);

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to cached access token */
    }
    return typeof getAccessToken === 'function' ? getAccessToken() : null;
  }, []);

  const loadVenueAlerts = useCallback(async () => {
    if (!venueKey) return;
    const token = await resolveBearer();
    if (!token) {
      setHasSession(false);
      setAlerts([]);
      return;
    }
    setHasSession(true);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/commander-game-alerts?venue_id=${encodeURIComponent(venueKey)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        setAlerts(Array.isArray(json.data?.alerts) ? json.data.alerts : []);
        setRgSuppressed(Boolean(json.data?.rg_suppressed));
      }
    } catch {
      /* non-fatal */
    } finally {
      setLoading(false);
    }
  }, [resolveBearer, venueKey]);

  useEffect(() => {
    void loadVenueAlerts();
  }, [loadVenueAlerts]);

  async function handleSubscribe(e) {
    e.preventDefault();
    if (submitting || !venueKey) return;
    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = await resolveBearer();
      if (!token) {
        setHasSession(false);
        throw new Error('Sign In Required To Save Game Alerts');
      }
      setHasSession(true);

      const payload = alertType === 'game_start'
        ? {
            venue_id: venueKey,
            alert_type: 'game_start',
            game_type: gameType,
            stakes: stakes.trim(),
            min_players: Number(minPlayers) || 4,
          }
        : {
            venue_id: venueKey,
            alert_type: 'mutual_friend_seated',
            friend_user_id: friendUserId.trim(),
          };

      const res = await fetch('/api/commander-game-alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        if (json?.code === 'RG_SUPPRESSED') {
          setRgSuppressed(true);
        }
        throw new Error(json?.error || 'Unable To Save Game Alert');
      }

      setSuccess('Alert Saved. We Will Notify You When This Game Runs.');
      setFriendUserId('');
      await loadVenueAlerts();
    } catch (err) {
      setError(err?.message || 'Unable To Save Game Alert');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(alertId) {
    if (!alertId || deletingId) return;
    setDeletingId(alertId);
    setError('');
    setSuccess('');
    try {
      const token = await resolveBearer();
      if (!token) return;
      const res = await fetch(
        `/api/commander-game-alerts?id=${encodeURIComponent(alertId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        setAlerts((prev) => prev.filter((item) => item.id !== alertId));
      } else {
        setError('Unable To Remove Game Alert');
      }
    } catch {
      setError('Unable To Remove Game Alert');
    } finally {
      setDeletingId(null);
    }
  }

  if (!venueKey) return null;

  return (
    <section
      data-testid="microsite-game-alert-widget"
      className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden"
    >
      <div className="p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0B1120] border border-[#1E293B] flex items-center justify-center shrink-0">
            {rgSuppressed ? (
              <BellOff className="w-5 h-5 text-[#EF4444]" aria-hidden="true" />
            ) : (
              <Bell className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold text-[#F8FAFC]">
                Alert Me When This Game Runs
              </h2>
              {alerts.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8] tabular-nums">
                  {`${alerts.length} Active`}
                </span>
              )}
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {`Get Notified When Your Preferred Stakes Or A Mutual Friend Seats At ${venueName}.`}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Toggle Game Alert Subscription Panel"
          aria-expanded={expanded}
          data-testid="toggle-game-alert-widget-btn"
          onClick={() => setExpanded((prev) => !prev)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1877F2] text-xs font-extrabold text-[#F8FAFC] inline-flex items-center gap-2 transition-colors shrink-0"
        >
          <Bell className="w-4 h-4" aria-hidden="true" />
          <span>{expanded ? 'Hide Alert Settings' : 'Set Game Alert'}</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="p-5 pt-0 space-y-4 border-t border-[#1E293B]">
          {rgSuppressed ? (
            <div
              role="status"
              data-testid="microsite-game-alert-rg-notice"
              className="mt-4 p-3.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs text-[#FCA5A5] flex items-start gap-2.5"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" aria-hidden="true" />
              <span>
                Responsible Gaming Self-Exclusion Or Venue Restriction Is Active. Game Alerts Are Suppressed For This Room.
              </span>
            </div>
          ) : !hasSession ? (
            <div className="mt-4 p-4 rounded-xl bg-[#0B1120] border border-[#1E293B] flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs font-semibold text-[#CBD5E1]">
                Sign In To Your Smarter.Poker Account To Save Live Game-Start Alerts For This Room.
              </p>
              <Link
                href="/auth/login"
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1877F2] text-xs font-extrabold text-[#F8FAFC] inline-flex items-center transition-colors"
              >
                Sign In To Subscribe
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-label="Select Game Start Alert Mode"
                  onClick={() => setAlertType('game_start')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                    alertType === 'game_start'
                      ? 'bg-[#2563EB] border-[#3B82F6] text-[#F8FAFC]'
                      : 'bg-[#0B1120] border-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  Game Start Alert
                </button>
                <button
                  type="button"
                  aria-label="Select Mutual Friend Seated Alert Mode"
                  onClick={() => setAlertType('mutual_friend_seated')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                    alertType === 'mutual_friend_seated'
                      ? 'bg-[#2563EB] border-[#3B82F6] text-[#F8FAFC]'
                      : 'bg-[#0B1120] border-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  Mutual Friend Seated
                </button>
              </div>

              {alertType === 'game_start' ? (
                <div className="space-y-3">
                  {suggestedStakes.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-[#94A3B8]">Quick Stakes:</span>
                      {suggestedStakes.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          aria-label={`Select Stakes ${chip}`}
                          onClick={() => setStakes(chip)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                            stakes === chip
                              ? 'bg-[#2563EB]/20 border-[#2563EB] text-[#F8FAFC]'
                              : 'bg-[#0B1120] border-[#1E293B] text-[#94A3B8] hover:border-[#334155]'
                          }`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-[#94A3B8]">Game Type</span>
                      <select
                        value={gameType}
                        onChange={(e) => setGameType(e.target.value)}
                        aria-label="Select Poker Game Type"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#F8FAFC]"
                      >
                        {GAME_TYPES.map((gt) => (
                          <option key={gt} value={gt}>{gt}</option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-[#94A3B8]">Stakes</span>
                      <input
                        type="text"
                        value={stakes}
                        onChange={(e) => setStakes(e.target.value)}
                        aria-label="Enter Cash Game Stakes"
                        placeholder="e.g. 1/3 Or 2/5"
                        required
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#F8FAFC] placeholder-[#64748B]"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-[#94A3B8]">Minimum Players</span>
                      <input
                        type="number"
                        min="2"
                        max="10"
                        value={minPlayers}
                        onChange={(e) => setMinPlayers(e.target.value)}
                        aria-label="Minimum Seated Players"
                        required
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#F8FAFC]"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-[#94A3B8]">Mutual Friend User ID</span>
                  <input
                    type="text"
                    value={friendUserId}
                    onChange={(e) => setFriendUserId(e.target.value)}
                    aria-label="Enter Mutual Friend User ID"
                    placeholder="Verified Mutual Friend UUID"
                    required
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B] text-xs font-bold text-[#F8FAFC] placeholder-[#64748B]"
                  />
                </label>
              )}

              {error && (
                <p role="alert" className="text-xs font-bold text-[#EF4444]">
                  {error}
                </p>
              )}
              {success && (
                <p role="status" className="text-xs font-bold text-[#38BDF8] inline-flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{success}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                aria-label="Save Game Alert Subscription"
                data-testid="microsite-save-game-alert-btn"
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1877F2] text-xs font-extrabold text-[#F8FAFC] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{submitting ? 'Saving Alert...' : 'Alert Me When This Game Runs'}</span>
              </button>
            </form>
          )}

          {hasSession && (
            <div className="pt-3 border-t border-[#1E293B]">
              <p className="text-xs font-extrabold text-[#94A3B8] mb-2">
                Your Saved Alerts For This Room
              </p>
              {loading ? (
                <p className="text-xs text-[#94A3B8]">Loading Saved Alerts...</p>
              ) : alerts.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No Active Game Alerts Saved For This Room Yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#1E293B]">
                  {alerts.map((item) => (
                    <li
                      key={item.id}
                      data-testid={`microsite-saved-alert-${item.id}`}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Users className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
                        <span className="font-bold text-[#F8FAFC] truncate">
                          {item.alert_type === 'mutual_friend_seated' || item.alert_kind === 'mutual_friend_seated'
                            ? `Friend Seated: ${item.friend_display_name || item.friend_user_id}`
                            : `${item.stakes} ${item.game_type} (Min ${item.min_players || 4} Players)`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id)}
                        aria-label="Remove Game Alert"
                        className="p-2 rounded-lg bg-[#0B1120] border border-[#1E293B] text-[#94A3B8] hover:text-[#EF4444] hover:border-[#EF4444]/50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
