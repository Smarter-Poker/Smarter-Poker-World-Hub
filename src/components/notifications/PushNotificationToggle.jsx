/**
 * PushNotificationToggle -- the device enrollment card.
 *
 * Master switch for push on THIS device, plus the per-category toggles. Each
 * category toggle saves instantly (optimistic, with rollback on error) -- there
 * is deliberately no Save button, because a settings screen that silently
 * discards a toggle on navigation is worse than no settings screen.
 *
 * Props:
 *   title?         heading text
 *   description?   sub text
 *   showTypePrefs? render the per-category list (default true)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';
import {
    enablePush, disablePush, sendTestPush,
    isWebPushSupported, notificationPermission,
    hasLocalSubscription, isIos, isIosStandalonePwa,
    thisDeviceServerEnrolled, isOptedOut,
} from '../../lib/push-client';
import { getAccessToken } from '../../lib/authUtils';
import { groupedPushTypes } from '../../lib/push/push-prefs';
import { useToastStore } from '../../stores/toastStore';
import { supabase } from '../../lib/supabase';

// Belt-and-suspenders over the per-step timeouts inside push-client. If
// anything at all wedges, the spinner still resolves and the user gets a
// message instead of an eternal "Enabling...".
const STUCK_GUARD_MS = 120_000;

// The local switch this file used to draw lives in src/components/ui/Switch.jsx
// now. It was one of 120 hand-rolled toggles in World Hub, each its own size
// and colour; the call sites below are unchanged because the props match.

export default function PushNotificationToggle({
    title = 'Device Notifications',
    description = 'Get alerts on this device even when Smarter Poker is closed.',
    showTypePrefs = true,
}) {
    const addToast = useToastStore((s) => s.addToast);

    const [supported, setSupported] = useState(true);
    const [permission, setPermission] = useState('default');
    const [subscribed, setSubscribed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [testing, setTesting] = useState(false);
    const [prefs, setPrefs] = useState({});
    const [muteAll, setMuteAll] = useState(false);
    const [quietHours, setQuietHours] = useState({ start: null, end: null, tz: null });
    const [devices, setDevices] = useState(null); // null = not loaded yet
    const [dailyCap, setDailyCap] = useState(0);
    const [joinChannels, setJoinChannels] = useState(null);
    const [savingChannel, setSavingChannel] = useState('');
    const [channelError, setChannelError] = useState('');
    const channelBusy = useRef(false);
    const [loadingPrefs, setLoadingPrefs] = useState(true);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const toast = useCallback((type, message) => {
        try { addToast({ type, message }); } catch { /* toast host may be absent */ }
    }, [addToast]);

    // ---- initial state ----------------------------------------------------
    useEffect(() => {
        (async () => {
            const ok = isWebPushSupported();
            if (!mounted.current) return;
            setSupported(ok);
            setPermission(notificationPermission());
            if (ok) {
                // A local subscription is not an enrollment: Apple/FCM can
                // retire the endpoint server-side while the browser keeps the
                // object (Dan's iPhone, 2026-11-02). Show On only when the
                // server holds a live row for THIS device, and heal a retired
                // one silently first, since this account opted in here.
                const has = await hasLocalSubscription();
                let live = has ? await thisDeviceServerEnrolled(supabase) : false;
                if (has && live === false && notificationPermission() === 'granted' && !isOptedOut()) {
                    const healed = await enablePush({ repairOnly: true });
                    live = healed.ok ? true : await thisDeviceServerEnrolled(supabase);
                }
                if (mounted.current) setSubscribed(live === null ? has : live === true);
            }
        })();
    }, []);

    /**
     * Authenticated fetch helper.
     *
     * saveQuietHours and saveDailyCap called `authFetch(...)` which was never
     * defined or imported anywhere in this file. Both threw ReferenceError,
     * the surrounding try/catch swallowed it, and the UI rolled back with
     * "Could not save quiet hours" / "Could not save the daily limit" -- so two
     * fully-built server features (quiet_hours_*, daily_push_cap: columns,
     * validation and gate logic all present) were unreachable from the UI.
     * A build does not catch this because it is a runtime-only reference.
     */
    const authFetch = useCallback((url, options = {}) => {
        const token = getAccessToken();
        return fetch(url, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(options.headers || {}),
            },
        });
    }, []);

    // ---- per-type preferences ---------------------------------------------
    const loadPrefs = useCallback(async () => {
        try {
            const token = getAccessToken();
            const res = await fetch('/api/notifications/push-types', {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) return;
            const json = await res.json();
            if (!mounted.current) return;
            setJoinChannels(json.joinChannels || null);
            setPrefs(json.prefs || {});
            setMuteAll(json.muteAll === true);
            if (json.quietHours) setQuietHours(json.quietHours);
            if (typeof json.dailyCap === 'number') setDailyCap(json.dailyCap);
        } catch { /* non-fatal */ } finally {
            if (mounted.current) setLoadingPrefs(false);
        }
    }, []);

    useEffect(() => { loadPrefs(); }, [loadPrefs]);

    const saveJoinChannel = async (joinChannel, enabled) => {
        if (channelBusy.current) return;
        channelBusy.current = true;
        setSavingChannel(joinChannel);
        setChannelError('');
        try {
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH', body: JSON.stringify({ joinChannel, enabled }),
            });
            const json = await res.json();
            if (!res.ok || json.ok !== true || json.joinChannels?.[joinChannel] !== enabled) {
                throw new Error('Unconfirmed channel change');
            }
            if (mounted.current) setJoinChannels(json.joinChannels);
        } catch {
            if (mounted.current) setChannelError('Could Not Confirm This Change. Reload To Check Your Settings.');
        } finally {
            channelBusy.current = false;
            if (mounted.current) setSavingChannel('');
        }
    };

    // ---- master switch ----------------------------------------------------
    const handleMaster = async (next) => {
        if (busy) return;
        setBusy(true);
        const guard = setTimeout(() => {
            if (mounted.current) {
                setBusy(false);
                toast('error', 'That took too long. Check your connection and try again.');
            }
        }, STUCK_GUARD_MS);

        try {
            if (next) {
                const result = await enablePush();
                if (!mounted.current) return;
                if (result.ok) {
                    setSubscribed(true);
                    setPermission('granted');
                    toast('success', 'Notifications enabled on this device');
                    loadDevices();
                } else {
                    setPermission(notificationPermission());
                    toast('error', result.error || 'Could not enable notifications');
                }
            } else {
                await disablePush();
                if (!mounted.current) return;
                setSubscribed(false);
                toast('info', 'Notifications turned off on this device');
                loadDevices();
            }
        } finally {
            clearTimeout(guard);
            if (mounted.current) setBusy(false);
        }
    };

    // ---- test push ---------------------------------------------------------
    const handleTest = async () => {
        if (testing) return;
        setTesting(true);
        try {
            const result = await sendTestPush();
            if (!mounted.current) return;
            if (result.thisDeviceEnrolled === false || result.reason === 'no_subscription') {
                setSubscribed(false);
                toast('error', 'This device is not registered for notifications. Turn notifications on, then try again.');
            } else if (result.providerAccepted) {
                toast('info', result.thisDeviceProviderAcceptedRecently === true
                    ? 'Test sent. Check this device for the notification.'
                    : 'Test sent to your account. Delivery to this device remains unconfirmed.');
                if (result.thisDeviceEnrolled === true) {
                    setSubscribed(true);
                    setPermission(notificationPermission());
                }
            } else if (result.queued) {
                toast('info', 'Test saved for retry. Delivery has not been confirmed.');
            } else {
                toast('error', result.error || 'The test could not be sent. Try again.');
            }
            loadDevices();
        } finally {
            if (mounted.current) setTesting(false);
        }
    };

    // ---- category toggle (optimistic, instant save) ------------------------
    const handleType = async (key, enabled) => {
        const hadKey = Object.prototype.hasOwnProperty.call(prefs, key);
        const priorVal = prefs[key];
        setPrefs((prev) => {
            const next = { ...prev };
            if (enabled) delete next[key]; else next[key] = false;
            return next;
        }); // optimistic

        try {
            const token = getAccessToken();
            const res = await fetch('/api/notifications/push-types', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ key, enabled }),
            });
            if (!res.ok) throw new Error('save failed');
        } catch {
            if (mounted.current) {
                // Roll back only this key via functional updater so concurrent
                // toggles for other keys are preserved.
                setPrefs((prev) => {
                    const reverted = { ...prev };
                    if (hadKey) reverted[key] = priorVal;
                    else delete reverted[key];
                    return reverted;
                });
                toast('error', 'Could not save that setting');
            }
        }
    };

    const handleMuteAll = async (next) => {
        const previous = muteAll;
        setMuteAll(next);
        try {
            const token = getAccessToken();
            const res = await fetch('/api/notifications/push-types', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ mute_all: next }),
            });
            if (!res.ok) throw new Error('save failed');
        } catch {
            if (mounted.current) {
                setMuteAll(previous);
                toast('error', 'Could not save that setting');
            }
        }
    };

    // ---- render ------------------------------------------------------------
    // ---- enrolled devices --------------------------------------------------
    // Read directly through RLS ("user reads own push subs"). No API route is
    // needed and none should exist: the policy already scopes this to the
    // caller, so a server round trip would only re-implement the same check.
    const loadDevices = useCallback(async () => {
        try {
            const { data, error } = await supabase
                .from('push_subscriptions')
                .select('id, device_label, user_agent, is_active, last_used_at, last_receipt_at, created_at')
                .order('created_at', { ascending: false });
            if (error) throw error;
            if (mounted.current) setDevices(data || []);
        } catch {
            if (mounted.current) setDevices([]); // an empty list is honest; a spinner forever is not
        }
    }, []);

    useEffect(() => { if (showTypePrefs) loadDevices(); }, [showTypePrefs, loadDevices]);

    const revokeDevice = async (id) => {
        const previous = devices;
        setDevices((d) => (d || []).filter((x) => x.id !== id));
        try {
            // Allowed by the "user deletes own push subs" policy.
            const { error } = await supabase.from('push_subscriptions').delete().eq('id', id);
            if (error) throw error;
            toast('info', 'Device removed');
            // If they revoked the device they are sitting on, the local
            // PushSubscription is now orphaned -- drop it so the UI and the
            // browser agree instead of showing "On" for a device the server
            // has forgotten.
            const stillHere = await hasLocalSubscription();
            const revokedSelf = !(previous || []).some(
                (x) => x.id !== id && x.is_active
            );
            if (stillHere && revokedSelf) {
                await disablePush();
                if (mounted.current) setSubscribed(false);
            }
        } catch {
            if (mounted.current) { setDevices(previous); toast('error', 'Could not remove that device'); }
        }
    };

    const relativeTime = (iso) => {
        if (!iso) return 'never';
        const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
        if (!Number.isFinite(mins)) return 'never';
        if (mins < 1) return 'just now';
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.round(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        return `${Math.round(hrs / 24)}d ago`;
    };

    const saveQuietHours = async (next) => {
        const previous = quietHours;
        setQuietHours(next);
        try {
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH',
                body: JSON.stringify({
                    quiet_hours_start: next.start,
                    quiet_hours_end: next.end,
                    // Always send the zone alongside the window, otherwise a
                    // window saved on a phone in Chicago would be evaluated in
                    // UTC and fire at the wrong time.
                    quiet_hours_tz: next.tz
                        || Intl.DateTimeFormat().resolvedOptions().timeZone
                        || 'UTC',
                }),
            });
            if (!res.ok) throw new Error('save failed');
            // Deliberately does NOT re-read the response into state: a PATCH
            // that only changed the timezone would echo start/end as undefined
            // and silently switch quiet hours back off. Optimistic state plus
            // rollback-on-error is correct here.
        } catch {
            if (mounted.current) { setQuietHours(previous); toast('error', 'Could not save quiet hours'); }
        }
    };

    const saveDailyCap = async (value) => {
        const previous = dailyCap;
        setDailyCap(value);
        try {
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH',
                body: JSON.stringify({ daily_push_cap: value }),
            });
            if (!res.ok) throw new Error('save failed');
        } catch {
            if (mounted.current) { setDailyCap(previous); toast('error', 'Could not save the daily limit'); }
        }
    };

    const hourLabel = (h) => {
        if (h === null || typeof h === 'undefined') return 'Off';
        const am = h < 12;
        const twelve = h % 12 === 0 ? 12 : h % 12;
        return `${twelve}:00 ${am ? 'AM' : 'PM'}`;
    };
    const quietOn = quietHours.start !== null && quietHours.end !== null;

    const blocked = permission === 'denied';
    const needsIosInstall = !supported && isIos() && !isIosStandalonePwa();

    const dotClass = blocked ? 'bg-red-500' : subscribed ? 'bg-teal-400' : 'bg-gray-500';
    const statusText = blocked
        ? 'Blocked in browser settings'
        : subscribed ? 'On for this device' : 'Off';

    return (
        <div className="rounded-xl border border-white/10 bg-[#111827] p-5 text-white">
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <h3 className="text-base font-semibold">{title}</h3>
                    <p className="mt-1 text-sm text-gray-400">{description}</p>
                    <div className="mt-2 flex items-center gap-2 text-xs text-gray-400">
                        <span className={`inline-block h-2 w-2 rounded-full ${dotClass}`} />
                        <span>{busy ? 'Working...' : statusText}</span>
                    </div>
                </div>
                {supported && !blocked && (
                    <Switch
                        checked={subscribed}
                        disabled={busy}
                        onChange={handleMaster}
                        label="Enable push notifications on this device"
                    />
                )}
            </div>

            <section className="mt-5 border-t border-white/10 pt-4" aria-label="Confirmed Club Joins">
                <h4 className="text-sm font-semibold">Confirmed Club Joins</h4>
                <p className="mt-1 text-xs text-gray-400">
                    Choose How To Hear About New Members Across Your Account. Club Updates,
                    Global Settings And Device Permissions Still Apply.
                </p>
                {joinChannels ? [
                    ['feed', 'In-App Notifications'],
                    ['push', 'Push Notifications'],
                    ['sound', 'Notification Sound'],
                    ['email', 'Email To My Verified Address'],
                ].map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{label}</span>
                        <Switch label={'Club Joins, ' + label} checked={joinChannels[key] === true}
                            disabled={!!savingChannel} onChange={(enabled) => saveJoinChannel(key, enabled)} />
                    </div>
                )) : !loadingPrefs && (
                    <button type="button" className="mt-2 text-sm underline" onClick={loadPrefs}>
                        Could Not Load Club Alerts. Try Again
                    </button>
                )}
                <div role="status" className="text-xs text-gray-300">
                    {savingChannel ? 'Saving...' : channelError}
                </div>
            </section>

            {needsIosInstall && (
                <div className="mt-4 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-200">
                    On IPhone And IPad, Notifications Only Work Once Smarter Poker Is On Your
                    Home Screen. Tap Share, Then Add To Home Screen, Then Open It From There.
                </div>
            )}

            {!supported && !needsIosInstall && (
                <div className="mt-4 rounded-lg bg-white/5 p-3 text-sm text-gray-400">
                    This Browser Does Not Support Push Notifications.
                </div>
            )}

            {blocked && (
                <div className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-200">
                    Notifications Are Blocked For Smarter.Poker. Open Your Browser Site Settings,
                    Switch Notifications To Allow, Then Reload This Page.
                </div>
            )}

            {subscribed && (
                <button
                    type="button"
                    onClick={handleTest}
                    disabled={testing}
                    className="mt-4 rounded-lg border border-teal-500/40 bg-teal-500/10 px-4 py-2 text-sm font-medium text-teal-200 hover:bg-teal-500/20 disabled:opacity-50"
                >
                    {testing ? 'Sending...' : 'Send Test Notification'}
                </button>
            )}
            {subscribed && isIos() && (
                <p className="mt-2 text-xs text-gray-400">
                    If The Test Appears Only In Notification Center, Check Banners, Sounds, Silent Mode, And Focus In Your Phone Settings.
                </p>
            )}

            {showTypePrefs && (
                <div className="mt-6 border-t border-white/10 pt-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <h4 className="text-sm font-semibold">Mute Everything</h4>
                            <p className="text-xs text-gray-400">Stops Every Push Without Unsubscribing This Device.</p>
                        </div>
                        <Switch checked={muteAll} onChange={handleMuteAll} label="Mute all push notifications" />
                    </div>

                    {/* Your devices. Makes "one account per device" and dead
                        subscriptions legible to the person they affect, instead
                        of only to an admin on /admin/push-health. */}
                    <div className="mt-6 border-t border-white/10 pt-5">
                        <h4 className="text-sm font-semibold">Your Devices</h4>
                        <p className="mb-3 text-xs text-gray-400">
                            Every Phone Or Computer Signed In To This Account. An Acknowledgment
                            Means Its Notification Service Responded. It Does Not Confirm A Banner Or Sound.
                        </p>

                        {devices === null ? (
                            <p className="text-sm text-gray-500">Loading Devices...</p>
                        ) : devices.length === 0 ? (
                            <p className="text-sm text-gray-500">
                                No Devices Yet. Turn On The Switch Above To Add This One.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {devices.map((d) => {
                                    // No acknowledgment has been recorded. Its absence does not
                                    // prove that the notification failed to display.
                                    const zombie = d.is_active && d.last_used_at && !d.last_receipt_at;
                                    return (
                                        <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm">
                                                    {d.device_label || 'Unknown device'}
                                                    {!d.is_active && (
                                                        <span className="ml-2 text-xs text-gray-500">(Inactive)</span>
                                                    )}
                                                    {zombie && (
                                                        <span className="ml-2 text-xs text-gray-400">(No Acknowledgment Yet)</span>
                                                    )}
                                                </p>
                                                <p className="truncate text-xs text-gray-500">
                                                    Acknowledged {relativeTime(d.last_receipt_at)}
                                                    {d.last_used_at ? ` - last sent ${relativeTime(d.last_used_at)}` : ''}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => revokeDevice(d.id)}
                                                className="shrink-0 rounded-md border border-white/10 px-2 py-1 text-xs text-gray-300 hover:bg-white/10"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Quiet hours: a poker product pushes around the clock.
                        Without this, a seat alert at 4am is a reason to turn
                        notifications off entirely and never come back. */}
                    <div className="mt-6 border-t border-white/10 pt-5">
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className="text-sm font-semibold">Quiet Hours</h4>
                                <p className="text-xs text-gray-400">
                                    Hold Non-Urgent Alerts Overnight. Calls, Open Seats And Tournament
                                    Starts Still Come Through.
                                </p>
                            </div>
                            <Switch
                                checked={quietOn}
                                onChange={(next) => saveQuietHours(next
                                    ? { start: 22, end: 8, tz: quietHours.tz }
                                    : { start: null, end: null, tz: quietHours.tz })}
                                label="Enable quiet hours"
                            />
                        </div>

                        {quietOn && (
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                                <label className="text-xs text-gray-400">
                                    From
                                    <select
                                        value={quietHours.start ?? 22}
                                        onChange={(e) => saveQuietHours({ ...quietHours, start: Number(e.target.value) })}
                                        className="ml-2 rounded-md border border-white/10 bg-[#0B1120] px-2 py-1 text-sm text-white"
                                    >
                                        {Array.from({ length: 24 }, (_, h) => (
                                            <option key={h} value={h}>{hourLabel(h)}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="text-xs text-gray-400">
                                    Until
                                    <select
                                        value={quietHours.end ?? 8}
                                        onChange={(e) => saveQuietHours({ ...quietHours, end: Number(e.target.value) })}
                                        className="ml-2 rounded-md border border-white/10 bg-[#0B1120] px-2 py-1 text-sm text-white"
                                    >
                                        {Array.from({ length: 24 }, (_, h) => (
                                            <option key={h} value={h}>{hourLabel(h)}</option>
                                        ))}
                                    </select>
                                </label>
                                <span className="text-xs text-gray-500">
                                    {quietHours.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}
                                </span>
                            </div>
                        )}

                        <div className="mt-5 flex items-center justify-between gap-4">
                            <div>
                                <h4 className="text-sm font-semibold">Daily Limit</h4>
                                <p className="text-xs text-gray-400">
                                    Cap Non-Urgent Pushes Per Day. Urgent Alerts Are Never Capped.
                                </p>
                            </div>
                            <select
                                value={dailyCap}
                                onChange={(e) => saveDailyCap(Number(e.target.value))}
                                className="rounded-md border border-white/10 bg-[#0B1120] px-2 py-1 text-sm text-white"
                            >
                                <option value={0}>No Limit</option>
                                {[5, 10, 20, 50].map((n) => (
                                    <option key={n} value={n}>{n} Per Day</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <h4 className="mt-6 text-sm font-semibold">Alert Categories</h4>
                    <p className="mb-3 text-xs text-gray-400">
                        Everything Is On Unless You Switch It Off. Changes Save Instantly.
                    </p>

                    {loadingPrefs ? (
                        <p className="text-sm text-gray-500">Loading Categories...</p>
                    ) : (
                        groupedPushTypes().map(({ group, types }) => (
                            <div key={group} className="mb-5">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{group}</p>
                                <div className="space-y-2">
                                    {types.map((t) => {
                                        const on = prefs[t.key] !== false;
                                        return (
                                            <div key={t.key} className="flex items-center justify-between gap-4 rounded-lg bg-white/5 px-3 py-2">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm">{t.label}</p>
                                                    <p className="truncate text-xs text-gray-500">{t.desc}</p>
                                                </div>
                                                <Switch
                                                    checked={on}
                                                    disabled={muteAll}
                                                    onChange={(next) => handleType(t.key, next)}
                                                    label={t.label}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
