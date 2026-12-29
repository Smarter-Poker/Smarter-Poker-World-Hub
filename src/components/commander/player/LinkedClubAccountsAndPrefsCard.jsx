/**
 * LinkedClubAccountsAndPrefsCard (P11-15)
 *
 * Linked Multi-Venue Club Memberships & Promotional Alert Channel Preferences.
 * - Loads linked club/staff/home-game memberships from
 *   GET /api/commander/my-commander-accounts.
 * - Loads & persists promotional notification preferences via
 *   GET & PUT /api/commander/player/my-preferences across the 6 canonical
 *   ALLOWED_PREFERENCE_KEYS: promotions, big_wins, high_hands, sms, email, push.
 * - #SMARTERDESIGN Cobalt (#1054AE / #0B1426 / #132240), 5-locale support,
 *   >=44px touch targets, minmax(min(100%, ...), 1fr) layout, AbortController
 *   cleanup, and synchronous submittingRef double-tap latch.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { Building2, Bell, Save, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';
import { tPlayer } from '../../../lib/commander/playerLocaleCatalog';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

const PREFERENCE_TOGGLES = Object.freeze([
  { key: 'promotions', label: 'Promotional Offers & Splash Pots' },
  { key: 'high_hands', label: 'High Hand Jackpot Alerts' },
  { key: 'big_wins', label: 'Big Wins & Tournament Milestones' },
  { key: 'push', label: 'Web Push Alerts' },
  { key: 'sms', label: 'SMS Text Alerts' },
  { key: 'email', label: 'Email Digests' },
]);

const DEFAULT_PREFS = Object.freeze({
  promotions: true,
  big_wins: true,
  high_hands: true,
  sms: true,
  email: true,
  push: true,
});

function sanitizeAscii(value) {
  return String(value ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export function normalizeLinkedCommanderAccounts(raw) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});
  const entries = [];
  const seen = new Set();

  const pushEntry = (id, name, location, badge) => {
    const key = `${badge}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({
      key,
      id: String(id),
      name: sanitizeAscii(name || 'Club Commander Room'),
      location: sanitizeAscii(location || ''),
      badge: sanitizeAscii(badge || 'Member'),
    });
  };

  for (const club of Array.isArray(root.clubs) ? root.clubs : []) {
    const venue = club?.venue || {};
    const id = club?.venue_id ?? venue?.id ?? club?.id;
    if (id == null) continue;
    const loc = [venue.city || club.city, venue.state || club.state].filter(Boolean).join(', ');
    pushEntry(id, venue.name || club.name || `Venue ${id}`, loc, club.tier ? `Owner · ${String(club.tier).toUpperCase()}` : 'Club Owner');
  }

  for (const staff of Array.isArray(root.staff_venues) ? root.staff_venues : []) {
    const venue = staff?.venue || {};
    const id = staff?.venue_id ?? venue?.id;
    if (id == null) continue;
    const loc = [venue.city, venue.state].filter(Boolean).join(', ');
    const roleLabel = staff?.role
      ? String(staff.role).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Staff';
    pushEntry(id, venue.name || `Venue ${id}`, loc, roleLabel);
  }

  for (const group of Array.isArray(root.home_groups) ? root.home_groups : []) {
    if (!group?.id) continue;
    const loc = [group.city, group.state].filter(Boolean).join(', ');
    pushEntry(group.id, group.name || 'Home Game Club', loc, 'Home Game');
  }

  for (const mem of Array.isArray(root.memberships || root.accounts) ? (root.memberships || root.accounts) : []) {
    const id = mem?.venue_id ?? mem?.id;
    if (id == null) continue;
    const loc = [mem?.city, mem?.state].filter(Boolean).join(', ');
    pushEntry(id, mem?.venue_name || mem?.name || `Venue ${id}`, loc, mem?.tier || 'Linked Card');
  }

  return entries;
}

export function normalizePromoPreferences(raw) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});
  const src =
    root.notification_preferences && typeof root.notification_preferences === 'object'
      ? root.notification_preferences
      : root;
  const out = {};
  for (const { key } of PREFERENCE_TOGGLES) {
    if (typeof src[key] === 'boolean') {
      out[key] = src[key];
    } else if (typeof src[`${key}_enabled`] === 'boolean') {
      out[key] = src[`${key}_enabled`];
    } else {
      out[key] = DEFAULT_PREFS[key];
    }
  }
  return out;
}

export default function LinkedClubAccountsAndPrefsCard({ className = '' }) {
  const { locale, t } = usePlayerLocale();
  const tr = useCallback(
    (key) => {
      const viaHook = typeof t === 'function' ? t(key) : '';
      if (viaHook && viaHook !== key) return viaHook;
      return tPlayer(key, locale);
    },
    [locale, t]
  );

  const [linkedAccounts, setLinkedAccounts] = useState([]);
  const [prefs, setPrefs] = useState(() => ({ ...DEFAULT_PREFS }));
  const [activePushCount, setActivePushCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  const submittingRef = useRef(false);
  const saveAbortRef = useRef(null);

  const resolveBearerToken = useCallback(async () => {
    const fresh =
      typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
    return fresh || (typeof getAccessToken === 'function' ? getAccessToken() : null);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadAll = async () => {
      setLoading(true);
      try {
        const token = await resolveBearerToken();
        if (!token || controller.signal.aborted || !active) {
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };
        const [accountsRes, prefsRes] = await Promise.all([
          fetch('/api/commander/my-commander-accounts', {
            headers,
            cache: 'no-store',
            signal: controller.signal,
          }).catch(() => null),
          fetch('/api/commander/player/my-preferences', {
            headers,
            cache: 'no-store',
            signal: controller.signal,
          }).catch(() => null),
        ]);
        if (controller.signal.aborted || !active) return;

        if (accountsRes && accountsRes.ok) {
          const accJson = await accountsRes.json().catch(() => ({}));
          if (active) {
            setLinkedAccounts(normalizeLinkedCommanderAccounts(accJson));
          }
        }

        if (prefsRes && prefsRes.ok) {
          const prefJson = await prefsRes.json().catch(() => ({}));
          if (active) {
            setPrefs(normalizePromoPreferences(prefJson));
            setActivePushCount(Number(prefJson?.data?.active_push_subscriptions || 0) || 0);
          }
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && active) {
          setStatusBanner({ kind: 'error', text: 'Could Not Load Linked Club Preferences' });
        }
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadAll();
    return () => {
      active = false;
      controller.abort();
      saveAbortRef.current?.abort();
    };
  }, [resolveBearerToken]);

  const handleToggle = (key) => {
    if (submittingRef.current) return;
    setStatusBanner(null);
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSavePreferences = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    saveAbortRef.current?.abort();
    const controller = new AbortController();
    saveAbortRef.current = controller;

    setSaving(true);
    setStatusBanner(null);

    try {
      const token = await resolveBearerToken();
      if (controller.signal.aborted) return;
      if (!token) {
        setStatusBanner({ kind: 'error', text: 'Sign In Required To Save Preferences' });
        return;
      }

      const notificationPreferences = {
        promotions: Boolean(prefs.promotions),
        big_wins: Boolean(prefs.big_wins),
        high_hands: Boolean(prefs.high_hands),
        sms: Boolean(prefs.sms),
        email: Boolean(prefs.email),
        push: Boolean(prefs.push),
      };

      const res = await fetch('/api/commander/player/my-preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          notification_preferences: notificationPreferences,
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => ({}));

      if (!res.ok || json?.success === false) {
        const msg =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || `Failed To Save Alert Preferences (${res.status})`;
        setStatusBanner({ kind: 'error', text: sanitizeAscii(msg) });
        return;
      }

      setPrefs(normalizePromoPreferences(json));
      setStatusBanner({
        kind: 'success',
        text: sanitizeAscii(json?.message || 'Alert Preferences Saved'),
      });
    } catch (err) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        setStatusBanner({ kind: 'error', text: 'Failed To Save Alert Preferences' });
      }
    } finally {
      submittingRef.current = false;
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  };

  return (
    <section
      data-testid="linked-club-accounts-prefs-card"
      aria-labelledby="linked-clubs-card-heading"
      className={`rounded-2xl bg-[#0B1426] border border-[#1054AE]/60 p-4 sm:p-5 space-y-4 ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#132240] border border-[#1054AE] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-[#F2F7FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="linked-clubs-card-heading" className="text-base font-extrabold text-[#F2F7FF]">
              {tr('linked_clubs_title')}
            </h2>
            <p className="text-xs text-[#BDD0E2] mt-0.5">
              {tr('linked_clubs_subtitle')}
            </p>
          </div>
        </div>

        {activePushCount > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/50 text-[11px] font-bold text-[#F2F7FF]">
            {`${activePushCount} Active Push ${activePushCount === 1 ? 'Device' : 'Devices'}`}
          </span>
        )}
      </div>

      {/* Linked Memberships Grid */}
      {loading ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#BDD0E2]">
          <Loader2 className="w-4 h-4 animate-spin text-[#86DAFF]" aria-hidden="true" />
          <span>Loading Linked Club Memberships...</span>
        </div>
      ) : linkedAccounts.length === 0 ? (
        <div
          role="status"
          data-testid="linked-clubs-empty"
          className="rounded-xl bg-[#132240]/70 border border-[#445E77]/70 p-3.5 text-center text-xs font-semibold text-[#BDD0E2]"
        >
          {tr('linked_clubs_empty')}
        </div>
      ) : (
        <div
          data-testid="linked-clubs-list"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '0.625rem',
          }}
        >
          {linkedAccounts.map((acc) => (
            <div
              key={acc.key}
              data-testid={`linked-club-row-${acc.id}`}
              className="rounded-xl bg-[#132240] border border-[#445E77] p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#F2F7FF] truncate">{acc.name}</p>
                {acc.location && (
                  <p className="text-[11px] text-[#9FB3C8] truncate">{acc.location}</p>
                )}
              </div>
              <span className="px-2 py-0.5 rounded bg-[#1054AE]/35 border border-[#1054AE] text-[10px] font-extrabold text-[#F2F7FF] shrink-0">
                {acc.badge}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Promotional Notification Preferences */}
      <form onSubmit={handleSavePreferences} data-testid="promo-preferences-form" className="space-y-3 pt-1">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#F2F7FF]">
          <Bell className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
          <span>Promotional &amp; Jackpot Alert Channels</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
            gap: '0.5rem',
          }}
        >
          {PREFERENCE_TOGGLES.map((item) => {
            const enabled = Boolean(prefs[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={item.label}
                data-testid={`promo-pref-toggle-${item.key}`}
                onClick={() => handleToggle(item.key)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                  enabled
                    ? 'bg-[#132240] border-[#1054AE] text-[#F2F7FF]'
                    : 'bg-[#0B1426] border-[#445E77] text-[#9FB3C8]'
                }`}
              >
                <span className="text-xs font-bold">{item.label}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                    enabled
                      ? 'bg-[#1054AE] text-[#F2F7FF]'
                      : 'bg-[#132240] text-[#9FB3C8]'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>

        {statusBanner && (
          <div
            role={statusBanner.kind === 'success' ? 'status' : 'alert'}
            data-testid="promo-prefs-status"
            className={`rounded-xl p-3 border text-xs font-bold flex items-center gap-2 ${
              statusBanner.kind === 'success'
                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
            }`}
          >
            {statusBanner.kind === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="promo-prefs-save-btn"
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#1054AE] hover:bg-[#0C55C0] border border-[#86DAFF]/50 text-xs font-extrabold text-[#F2F7FF] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{tr('promo_prefs_save_btn')}</span>
        </button>
      </form>
    </section>
  );
}
