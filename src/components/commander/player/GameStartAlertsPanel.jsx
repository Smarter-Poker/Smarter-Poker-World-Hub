/**
 * P5-25 — Opt-In "Game-Start & Friend Alerts" Management Panel
 *
 * Wired into pages/hub/commander/notifications/index.js.
 * Calls GET/POST/DELETE /api/commander-game-alerts and surfaces
 * Responsible Gaming / Self-Exclusion suppression (`RG_SUPPRESSED`).
 */
import { useState, useEffect, useCallback } from 'react';
import { Bell, Users, ShieldAlert, Plus, Trash2, Loader2 } from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

const GAME_TYPES = ['NLH', 'PLO', 'PLO5', 'MIX', 'LHE'];
const MANUAL_VENUE_SENTINEL = '__manual__';

const resolveAlertToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

export default function GameStartAlertsPanel() {
  const { t } = usePlayerLocale();
  const tr = (key, fallback, vars = null) => {
    const val = typeof t === 'function' ? t(key, vars) : '';
    return val && val !== key ? val : fallback;
  };
  const [alerts, setAlerts] = useState([]);
  const [partnerVenues, setPartnerVenues] = useState([]);
  const [manualVenueMode, setManualVenueMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rgSuppressed, setRgSuppressed] = useState(false);
  const [globalRgSuppressed, setGlobalRgSuppressed] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [alertType, setAlertType] = useState('game_start');
  const [venueId, setVenueId] = useState('');
  const [gameType, setGameType] = useState('NLH');
  const [stakes, setStakes] = useState('1/3');
  const [minPlayers, setMinPlayers] = useState('4');
  const [friendUserId, setFriendUserId] = useState('');

  const loadAlerts = useCallback(async () => {
    const token = await resolveAlertToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/commander-game-alerts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        setAlerts(Array.isArray(json.data?.alerts) ? json.data.alerts : []);
        setRgSuppressed(Boolean(json.data?.rg_suppressed));
        setGlobalRgSuppressed(Boolean(json.data?.global_rg_suppressed));
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/commander/venues?commander_enabled=true&limit=100');
        if (!res.ok || !active) return;
        const json = await res.json().catch(() => ({}));
        const rawVenues = Array.isArray(json?.data?.venues)
          ? json.data.venues
          : Array.isArray(json?.venues)
            ? json.venues
            : [];
        const normalized = rawVenues
          .filter((v) => v && v.id != null)
          .map((v) => ({
            id: String(v.id),
            name: String(v.name || `Venue #${v.id}`).trim(),
            location: [v.city, v.state].filter(Boolean).join(', '),
          }));
        if (active) setPartnerVenues(normalized);
      } catch {
        if (active) setPartnerVenues([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  async function handleCreateAlert(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const token = await resolveAlertToken();
      if (!token) throw new Error('Sign In Required');

      const payload = alertType === 'game_start'
        ? {
            alert_type: 'game_start',
            venue_id: venueId.trim(),
            game_type: gameType,
            stakes: stakes.trim(),
            min_players: Number(minPlayers) || 4,
          }
        : {
            alert_type: 'mutual_friend_seated',
            friend_user_id: friendUserId.trim(),
            venue_id: venueId.trim() || undefined,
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
        throw new Error(json?.error?.message || json?.error || 'Could Not Create Game Alert');
      }

      setSuccess(tr('alerts_created_msg', 'Game Alert Created'));
      setFriendUserId('');
      await loadAlerts();
    } catch (err) {
      setError(err?.message || 'Could Not Create Game Alert');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteAlert(alertId) {
    const token = await resolveAlertToken();
    if (!token || !alertId) return;
    setError(null);
    try {
      const res = await fetch(`/api/commander-game-alerts?id=${encodeURIComponent(alertId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      } else {
        const json = await res.json().catch(() => ({}));
        setError(json?.error?.message || json?.error || 'Could Not Remove Game Alert');
      }
    } catch {
      setError('Could Not Remove Game Alert');
    }
  }

  const hasPartnerVenueOptions = partnerVenues.length > 0 && !manualVenueMode;

  return (
    <section
      data-testid="game-start-friend-alerts-panel"
      className="cmd-panel p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
            {tr('alerts_panel_title', 'Game-Start & Friend Alerts')}
          </h2>
        </div>
        <span className="text-xs font-bold text-[#9FB3C8]">
          {tr('alerts_active_count', `${alerts.length} Active`, { count: alerts.length })}
        </span>
      </div>

      {rgSuppressed && (
        <div
          role="status"
          data-testid="rg-suppression-banner"
          className="p-3 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs text-[#FCA5A5] flex items-start gap-2"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {globalRgSuppressed
              ? 'Responsible Gaming Self-Exclusion Is Active. All Game-Start And Friend Push Alerts Are Suppressed.'
              : 'Responsible Gaming Self-Exclusion Is Active At One Or More Venues. Alerts For Excluded Venues Are Suppressed.'}
          </span>
        </div>
      )}

      {!globalRgSuppressed && (
        <form onSubmit={handleCreateAlert} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAlertType('game_start')}
              className={`min-h-[44px] py-2 px-3 rounded-lg text-xs font-bold border ${
                alertType === 'game_start'
                  ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#86DAFF]'
                  : 'border-[#2A4560] bg-[#071426] text-[#9FB3C8]'
              }`}
            >
              {tr('alerts_type_game_start', 'Game Start Alert')}
            </button>
            <button
              type="button"
              onClick={() => setAlertType('mutual_friend_seated')}
              className={`min-h-[44px] py-2 px-3 rounded-lg text-xs font-bold border ${
                alertType === 'mutual_friend_seated'
                  ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#86DAFF]'
                  : 'border-[#2A4560] bg-[#071426] text-[#9FB3C8]'
              }`}
            >
              {tr('alerts_type_friend_seated', 'Mutual Friend Seated')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {hasPartnerVenueOptions ? (
              <select
                aria-label="Poker Venue"
                data-testid="game-alert-venue-select"
                value={venueId}
                required={alertType === 'game_start'}
                onChange={(e) => {
                  if (e.target.value === MANUAL_VENUE_SENTINEL) {
                    setManualVenueMode(true);
                    setVenueId('');
                  } else {
                    setVenueId(e.target.value);
                  }
                }}
                className="min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white"
              >
                <option value="">
                  {alertType === 'game_start'
                    ? tr('alerts_select_venue', 'Select Partnered Poker Room')
                    : `${tr('alerts_select_venue', 'Select Partnered Poker Room')} (Optional)`}
                </option>
                {partnerVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.location ? `${v.name} (${v.location})` : v.name}
                  </option>
                ))}
                <option value={MANUAL_VENUE_SENTINEL}>
                  {tr('alerts_manual_venue_option', 'Enter Venue ID Manually')}
                </option>
              </select>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  aria-label="Venue ID"
                  data-testid="game-alert-venue-input"
                  value={venueId}
                  onChange={(e) => setVenueId(e.target.value)}
                  placeholder={alertType === 'game_start' ? 'Venue ID (Required)' : 'Venue ID (Optional)'}
                  required={alertType === 'game_start'}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white placeholder-[#5A7590]"
                />
                {partnerVenues.length > 0 && manualVenueMode && (
                  <button
                    type="button"
                    onClick={() => setManualVenueMode(false)}
                    className="min-h-[44px] text-[11px] font-bold text-[#86DAFF] underline"
                  >
                    {tr('alerts_select_venue', 'Select Partnered Poker Room')}
                  </button>
                )}
              </div>
            )}

            {alertType === 'game_start' ? (
              <select
                value={gameType}
                onChange={(e) => setGameType(e.target.value)}
                aria-label="Game Type"
                className="min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white"
              >
                {GAME_TYPES.map((gt) => (
                  <option key={gt} value={gt}>{gt}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                aria-label="Mutual Friend User ID"
                value={friendUserId}
                onChange={(e) => setFriendUserId(e.target.value)}
                placeholder="Mutual Friend User ID"
                required
                className="min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white placeholder-[#5A7590]"
              />
            )}
          </div>

          {alertType === 'game_start' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="Stakes"
                value={stakes}
                onChange={(e) => setStakes(e.target.value)}
                placeholder="Stakes (e.g. 1/3)"
                required
                className="min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white placeholder-[#5A7590]"
              />
              <input
                type="number"
                aria-label="Minimum Players"
                min="2"
                max="10"
                value={minPlayers}
                onChange={(e) => setMinPlayers(e.target.value)}
                placeholder="Min Players"
                className="min-h-[44px] px-3 py-2 rounded-lg bg-[#071426] border border-[#2A4560] text-xs text-white placeholder-[#5A7590]"
              />
            </div>
          )}

          {error && (
            <p role="alert" data-testid="game-alert-error" className="text-xs text-[#FCA5A5] font-medium">{error}</p>
          )}
          {success && (
            <p role="status" className="text-xs text-[#10B981] font-medium">{success}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-testid="create-game-alert-btn"
            className="cmd-btn cmd-btn-primary w-full min-h-[44px] py-2 text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{submitting ? tr('alerts_saving_btn', 'Saving Alert...') : tr('alerts_add_push_btn', 'Add Push Alert')}</span>
          </button>
        </form>
      )}

      {loading ? (
        <div className="text-xs text-[#9FB3C8] py-2">{tr('alerts_loading', 'Loading Saved Alerts...')}</div>
      ) : alerts.length > 0 ? (
        <ul className="divide-y divide-[#2A4560]/60">
          {alerts.map((a) => (
            <li key={a.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-3.5 h-3.5 text-[#86DAFF] shrink-0" aria-hidden="true" />
                <span className="text-white font-semibold truncate">
                  {a.alert_type === 'mutual_friend_seated'
                    ? `Friend Seated: ${a.friend_display_name || a.friend_user_id}`
                    : `${a.game_type} ${a.stakes} (Min ${a.min_players || 4} Players · Venue #${a.venue_id})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteAlert(a.id)}
                aria-label="Delete Alert"
                data-testid={`delete-game-alert-${a.id}`}
                className="min-h-[44px] min-w-[44px] p-2 inline-flex items-center justify-center text-[#9FB3C8] hover:text-[#EF4444]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
