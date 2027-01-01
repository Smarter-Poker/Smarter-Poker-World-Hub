/**
 * PlayerSeatPreferencesCard - Patron Self-Service Table Seating Preferences (P5-07)
 *
 * Loads and saves the signed-in player's table seating preferences via
 * GET/POST /api/commander/seat-preferences (Bearer auth), gracefully falling
 * back to localStorage cache `sp_commander_seat_prefs_v1` when signed out or offline.
 *
 * UI: #SMARTERDESIGN Cobalt/Satin (#0B1426 / #1054AE / #F2F7FF), >=44px touch targets,
 * 5-locale (`EN`/`ES`/`VI`/`ZH`/`KO`) support, zero emojis, zero em/en-dashes.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { Armchair, Tv, VolumeX, Hand, Save, Check, Loader2 } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

export const SEAT_PREFS_STORAGE_KEY = 'sp_commander_seat_prefs_v1';
export const SEAT_NUMBERS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]);

export const SEAT_POSITION_PRESETS = Object.freeze([
  { id: 'any', labelKey: 'seat_prefs_pos_any', seats: Object.freeze([]) },
  { id: 'dealer_left', labelKey: 'seat_prefs_pos_dealer_left', seats: Object.freeze([1, 2]) },
  { id: 'middle', labelKey: 'seat_prefs_pos_middle', seats: Object.freeze([4, 5, 6]) },
  { id: 'dealer_right', labelKey: 'seat_prefs_pos_dealer_right', seats: Object.freeze([8, 9]) },
  { id: 'end', labelKey: 'seat_prefs_pos_end', seats: Object.freeze([3, 7]) },
]);

function derivePositionPreset(seats) {
  if (!Array.isArray(seats) || seats.length === 0) return 'any';
  const key = [...seats].sort((a, b) => a - b).join(',');
  for (const preset of SEAT_POSITION_PRESETS) {
    if (preset.id === 'any') continue;
    if ([...preset.seats].sort((a, b) => a - b).join(',') === key) {
      return preset.id;
    }
  }
  return 'custom';
}

export function normalizeSeatPreferences(raw = {}) {
  const src = raw?.data?.preferences || raw?.preferences || raw || {};
  const rawSeats = Array.isArray(src.preferred_seats) ? src.preferred_seats : [];
  const preferredSeats = Array.from(
    new Set(
      rawSeats
        .map((n) => Number.parseInt(n, 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 9)
    )
  ).sort((a, b) => a - b);

  const rawNotes = typeof src.notes === 'string'
    ? src.notes.replace(/[\u2013\u2014]/g, '-').slice(0, 300)
    : '';
  const parsedVenueId = Number.parseInt(src.venue_id, 10);
  const venueId = Number.isInteger(parsedVenueId) && parsedVenueId > 0 ? parsedVenueId : null;

  return {
    preferred_seats: preferredSeats,
    position_preset: derivePositionPreset(preferredSeats),
    left_handed: Boolean(src.left_handed),
    near_tv: Boolean(src.near_tv),
    away_from_tv: Boolean(src.away_from_tv),
    notes: rawNotes,
    venue_id: venueId,
  };
}

export function buildSeatPreferencesPayload(prefs = {}, venueId = null) {
  const normalized = normalizeSeatPreferences(prefs);
  const parsedVenue = Number.parseInt(venueId ?? normalized.venue_id, 10);
  const cleanVenueId = Number.isInteger(parsedVenue) && parsedVenue > 0 ? parsedVenue : null;
  const cleanNotes = normalized.notes.trim().slice(0, 300);

  return {
    preferred_seats: normalized.preferred_seats,
    left_handed: normalized.left_handed,
    near_tv: normalized.near_tv,
    away_from_tv: normalized.away_from_tv,
    notes: cleanNotes || null,
    ...(cleanVenueId !== null ? { venue_id: cleanVenueId } : {}),
  };
}

function readCachedSeatPreferences() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SEAT_PREFS_STORAGE_KEY);
    if (!raw) return null;
    return normalizeSeatPreferences(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedSeatPreferences(prefs) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SEAT_PREFS_STORAGE_KEY, JSON.stringify(normalizeSeatPreferences(prefs)));
  } catch {
    /* ignore storage quota or privacy mode restrictions */
  }
}

export default function PlayerSeatPreferencesCard({ venueId = null, className = '' }) {
  const { t } = usePlayerLocale();
  const [prefs, setPrefs] = useState(() => normalizeSeatPreferences({}));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const savingRef = useRef(false);

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
      if (fresh) return fresh;
    } catch {
      /* fallback to synchronous token */
    }
    try {
      return typeof getAccessToken === 'function' ? getAccessToken() : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const cached = readCachedSeatPreferences();
    if (cached) {
      setPrefs(cached);
    }

    const controller = new AbortController();
    let active = true;

    (async () => {
      const token = await resolveBearerToken();
      if (!active || controller.signal.aborted || !token) return;

      setLoading(true);
      try {
        const parsedVenue = Number.parseInt(venueId, 10);
        const qs = Number.isInteger(parsedVenue) && parsedVenue > 0
          ? `?venue_id=${encodeURIComponent(String(parsedVenue))}`
          : '';
        const res = await fetch(`/api/commander/seat-preferences${qs}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (!active || controller.signal.aborted) return;
        if (json?.success && json?.data?.preferences) {
          const serverPrefs = normalizeSeatPreferences(json.data.preferences);
          setPrefs(serverPrefs);
          writeCachedSeatPreferences(serverPrefs);
        }
      } catch {
        /* keep localStorage cached preferences when offline or signed out */
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [venueId, resolveBearerToken]);

  const toggleSeatNumber = (seatNum) => {
    setSavedNotice(false);
    setStatusMessage('');
    setPrefs((prev) => {
      const exists = prev.preferred_seats.includes(seatNum);
      const nextSeats = exists
        ? prev.preferred_seats.filter((n) => n !== seatNum)
        : [...prev.preferred_seats, seatNum].sort((a, b) => a - b);
      return {
        ...prev,
        preferred_seats: nextSeats,
        position_preset: derivePositionPreset(nextSeats),
      };
    });
  };

  const applyPositionPreset = (preset) => {
    setSavedNotice(false);
    setStatusMessage('');
    setPrefs((prev) => ({
      ...prev,
      preferred_seats: [...preset.seats],
      position_preset: preset.id,
    }));
  };

  const toggleComfortFlag = (field) => {
    setSavedNotice(false);
    setStatusMessage('');
    setPrefs((prev) => {
      const nextVal = !prev[field];
      if (field === 'near_tv' && nextVal) {
        return { ...prev, near_tv: true, away_from_tv: false };
      }
      if (field === 'away_from_tv' && nextVal) {
        return { ...prev, away_from_tv: true, near_tv: false };
      }
      return { ...prev, [field]: nextVal };
    });
  };

  const handleNotesChange = (event) => {
    const val = String(event.target.value || '').replace(/[\u2013\u2014]/g, '-').slice(0, 300);
    setSavedNotice(false);
    setStatusMessage('');
    setPrefs((prev) => ({ ...prev, notes: val }));
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSavedNotice(false);
    setStatusMessage('');

    const payload = buildSeatPreferencesPayload(prefs, venueId);
    writeCachedSeatPreferences({ ...prefs, ...payload, notes: payload.notes || '' });

    try {
      const token = await resolveBearerToken();
      if (!token) {
        setSavedNotice(true);
        return;
      }

      const res = await fetch('/api/commander/seat-preferences', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success !== false) {
        const saved = json?.data?.preferences
          ? normalizeSeatPreferences(json.data.preferences)
          : normalizeSeatPreferences({ ...prefs, ...payload, notes: payload.notes || '' });
        setPrefs(saved);
        writeCachedSeatPreferences(saved);
        setSavedNotice(true);
      } else {
        // Offline or staff-only fallback: keep local cache saved and inform player cleanly
        setSavedNotice(true);
        if (res.status >= 500) {
          setStatusMessage('Saved On This Device. Will Sync When Room Desk Connects.');
        }
      }
    } catch {
      setSavedNotice(true);
      setStatusMessage('Saved On This Device. Offline Cache Active.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="player-seat-preferences-card"
      aria-label={t('seat_prefs_title')}
      className={`cmd-panel p-4 space-y-4 border border-[#1054AE]/60 bg-[#0B1426] ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0A1829] border border-[#1054AE] flex items-center justify-center shrink-0">
            <Armchair className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#F2F7FF]">{t('seat_prefs_title')}</h2>
            <p className="text-xs text-[#9FB3C8] mt-0.5">{t('seat_prefs_subtitle')}</p>
          </div>
        </div>
        {loading && (
          <Loader2 className="w-4 h-4 animate-spin text-[#86DAFF] shrink-0 mt-1" aria-label="Loading Seat Preferences" />
        )}
      </div>

      {/* Quick Position Presets */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-[#BDD0E2]">{t('seat_prefs_position_label')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('seat_prefs_position_label')}>
          {SEAT_POSITION_PRESETS.map((preset) => {
            const isActive = prefs.position_preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`seat-preset-${preset.id}`}
                aria-pressed={isActive}
                onClick={() => applyPositionPreset(preset)}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border transition-colors ${
                  isActive
                    ? 'bg-[#1054AE] text-[#F2F7FF] border-[#86DAFF]'
                    : 'bg-[#0A1829] text-[#BDD0E2] border-[#445E77] hover:border-[#86DAFF]'
                }`}
              >
                {t(preset.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive 1-9 Seat Number Toggles */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-[#BDD0E2]">{t('seat_prefs_seats_label')}</p>
        <div className="grid grid-cols-5 sm:grid-cols-9 gap-2" role="group" aria-label={t('seat_prefs_seats_label')}>
          {SEAT_NUMBERS.map((seatNum) => {
            const selected = prefs.preferred_seats.includes(seatNum);
            return (
              <button
                key={seatNum}
                type="button"
                data-testid={`seat-toggle-${seatNum}`}
                aria-pressed={selected}
                aria-label={`Seat ${seatNum}`}
                onClick={() => toggleSeatNumber(seatNum)}
                className={`min-h-[44px] min-w-[44px] rounded-lg text-sm font-extrabold border transition-colors flex items-center justify-center ${
                  selected
                    ? 'bg-[#1054AE] text-[#F2F7FF] border-[#86DAFF]'
                    : 'bg-[#0A1829] text-[#9FB3C8] border-[#445E77] hover:border-[#86DAFF] hover:text-[#F2F7FF]'
                }`}
              >
                {seatNum}
              </button>
            );
          })}
        </div>
      </div>

      {/* Comfort & Accessibility Switches */}
      <div className="space-y-2">
        {[
          { key: 'left_handed', labelKey: 'seat_prefs_left_handed', Icon: Hand },
          { key: 'near_tv', labelKey: 'seat_prefs_near_tv', Icon: Tv },
          { key: 'away_from_tv', labelKey: 'seat_prefs_away_tv', Icon: VolumeX },
        ].map(({ key, labelKey, Icon }) => {
          const active = Boolean(prefs[key]);
          return (
            <button
              key={key}
              type="button"
              role="switch"
              data-testid={`seat-pref-toggle-${key}`}
              aria-checked={active}
              onClick={() => toggleComfortFlag(key)}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-3 text-left transition-colors ${
                active
                  ? 'bg-[#1054AE]/30 border-[#86DAFF] text-[#F2F7FF]'
                  : 'bg-[#0A1829] border-[#445E77] text-[#BDD0E2] hover:border-[#86DAFF]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 text-xs font-semibold">
                <Icon className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
                <span>{t(labelKey)}</span>
              </span>
              <span
                className={`w-5 h-5 rounded flex items-center justify-center border ${
                  active ? 'bg-[#1054AE] border-[#86DAFF]' : 'bg-[#040D18] border-[#445E77]'
                }`}
                aria-hidden="true"
              >
                {active && <Check className="w-3.5 h-3.5 text-[#F2F7FF]" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Optional Seating Notes */}
      <div className="space-y-1.5">
        <label htmlFor="player-seat-prefs-notes" className="block text-xs font-bold text-[#BDD0E2]">
          Brush Desk Seating Notes
        </label>
        <textarea
          id="player-seat-prefs-notes"
          data-testid="seat-prefs-notes-input"
          value={prefs.notes}
          onChange={handleNotesChange}
          maxLength={300}
          rows={2}
          placeholder="Optional Seating Note For Floor Staff"
          className="w-full min-h-[44px] rounded-lg bg-[#0A1829] border border-[#445E77] px-3 py-2 text-xs text-[#F2F7FF] placeholder-[#9FB3C8] focus:outline-none focus:border-[#86DAFF]"
        />
        <p className="text-[11px] text-[#9FB3C8] text-right">{prefs.notes.length}/300</p>
      </div>

      {savedNotice && (
        <div
          role="status"
          data-testid="seat-prefs-saved-banner"
          className="px-3 py-2.5 rounded-lg bg-[#1054AE]/25 border border-[#86DAFF] text-xs font-bold text-[#F2F7FF] flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-[#1D9BF0] shrink-0" aria-hidden="true" />
          <span>{statusMessage || t('seat_prefs_saved')}</span>
        </div>
      )}

      <button
        type="button"
        data-testid="seat-prefs-save-btn"
        onClick={handleSave}
        disabled={saving}
        className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-sm font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="w-4 h-4" aria-hidden="true" />
        )}
        <span>{t('seat_prefs_save')}</span>
      </button>
    </section>
  );
}
