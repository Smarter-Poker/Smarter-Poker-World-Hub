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
import { rememberLockTest, checkLockTest } from '../../lib/push/lockTestResult.mjs';
import AttentionSettings from './AttentionSettings';
import JoinDeliverySettings from './JoinDeliverySettings';
import FavoriteReminderOptions from './FavoriteReminderOptions';
import Switch from '../ui/Switch';
import {
    enablePush, disablePush, sendTestPush, requestLockScreenTest,
    isWebPushSupported, notificationPermission,
    hasLocalSubscription, isIos, isIosStandalonePwa,
    thisDeviceServerEnrolled, isOptedOut,
} from '../../lib/push-client';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import { groupedPushTypes, OPT_IN_PUSH_TYPES } from '../../lib/push/push-prefs';
import { useToastStore } from '../../stores/toastStore';
import { supabase } from '../../lib/supabase';

// Belt-and-suspenders over the per-step timeouts inside push-client. If
// anything at all wedges, the spinner still resolves and the user gets a
// message instead of an eternal "Enabling...".
const STUCK_GUARD_MS = 120_000;

// The local switch this file used to draw lives in src/components/ui/Switch.jsx
// now. It was one of 120 hand-rolled toggles in World Hub, each its own size
// and colour; the call sites below are unchanged because the props match.

export default function PushNotificationToggle(props) {
    const [account,setAccount] = useState(null);
    useEffect(() => {
        const refresh = () => setAccount(getAuthUserId());
        refresh();
        window.addEventListener('storage',refresh);
        const listener = supabase.auth.onAuthStateChange((_event,session) => setAccount(session?.user?.id || null));
        return () => {
            window.removeEventListener('storage',refresh);
            listener.data.subscription.unsubscribe();
        };
    },[]);
    return account ? <DevicePreferences {...props} key={account} account={account} /> : null;
}

function DevicePreferences({
    account,
    title = 'Device Notifications',
    description = 'Get alerts on this device even when Smarter Poker is closed.',
    showTypePrefs = true,
}) {
    const addToast = useToastStore((s) => s.addToast);

    const [supported, setSupported] = useState(true);
    const [permission, setPermission] = useState('default');
    const [subscribed, setSubscribed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [lockTest, setLockTest] = useState(null);
    const lockRequest = useRef(false);
    const checkVersion = useRef(0);
    const refreshLockTest = useCallback(async () => {
        const version = ++checkVersion.current;
        const result = await checkLockTest(account);
        if (version === checkVersion.current && result) setLockTest(result);
    }, [account]);

    useEffect(() => {
        const refresh = () => { if (!document.hidden) refreshLockTest(); };
        refresh();
        document.addEventListener('visibilitychange', refresh);
        return () => {
            checkVersion.current++;
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [refreshLockTest]);
    const [testing, setTesting] = useState(false);
    const [prefs, setPrefs] = useState({});
    const [muteAll, setMuteAll] = useState(false);
    const [quietHours, setQuietHours] = useState({ start: null, end: null, tz: null, isDefault: true });
    const [deviceVersion, setDeviceVersion] = useState(0);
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
        if (getAuthUserId() !== account) return Promise.reject(new Error('Account changed'));
        return fetch(url, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(options.headers || {}),
            },
        });
    }, [account]);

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

    const handleLockTest = async () => {
        if (testing || lockRequest.current || muteAll || getAuthUserId() !== account) return;
        lockRequest.current = true;
        setTesting(true);
        try {
            const result = await requestLockScreenTest();
            if (getAuthUserId() !== account) return;
            const pending = rememberLockTest(account, result);
            if (!mounted.current) return;
            checkVersion.current++;
            if (pending) setLockTest(pending);
            else toast('error', 'Check notification permissions and device enrollment.');
        } catch {
            if (mounted.current) toast('info', 'Request unconfirmed. Check this phone before trying again.');
        } finally {
            lockRequest.current = false;
            if (mounted.current) setTesting(false);
        }
    };

    // ---- category toggle (optimistic, instant save) ------------------------
    const handleType = async (key, enabled) => {
        const hadKey = Object.prototype.hasOwnProperty.call(prefs, key);
        const priorVal = prefs[key];
        setPrefs((prev) => {
            const next = { ...prev };
            if (enabled && !OPT_IN_PUSH_TYPES.has(key)) delete next[key]; else next[key] = enabled;
            return next;
        }); // optimistic

        try {
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH',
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
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH',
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
    const loadDevices = useCallback(() => setDeviceVersion(v => v + 1), []);

    const saveQuietHours = async (next) => {
        const previous = quietHours;
        next = { ...next, tz: next.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
        setQuietHours(next);
        try {
            const res = await authFetch('/api/notifications/push-types', {
                method: 'PATCH',
                body: JSON.stringify({
                    // null keeps the default; saving 22 to 8 would turn it
                    // into the player's own, stricter window.
                    quiet_hours_start: next.isDefault ? null : next.start,
                    quiet_hours_end: next.isDefault ? null : next.end,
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
    const quietOn = quietHours.start !== null && quietHours.end !== null && quietHours.start !== quietHours.end;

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
                <div className="mt-4 rounded-lg bg-blue-500/10 p-3 text-sm text-blue-100">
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
            {subscribed && !muteAll && (
                <div className="mt-3 rounded-xl border border-sky-300/30 bg-gradient-to-b from-slate-800 to-slate-950 p-3 shadow-lg">
                    {lockTest && (
                        <div className="mb-3 text-sm text-white">
                            <p role="status">
                                Lock Screen Test {lockTest.testId}.{' '}
                                {lockTest.stage === 'accepted'
                                    ? 'This Device Received The Test And Accepted The Notification. Only You Can Confirm Where It Appeared.'
                                    : lockTest.stage === 'received'
                                        ? 'This Device Received The Test But Could Not Show The Notification.'
                                        : lockTest.stage === 'pending'
                                            ? 'Close The App And Lock This Phone Now. Reopen Settings After 40 Seconds To Check Delivery.'
                                            : 'No Matching Device Receipt Yet. Check Notification Center.'}
                            </p>
                            {!lockTest.saved && <p>Device Storage Unavailable. Check The Lock Screen Directly.</p>}
                            {lockTest.saved && ['pending', 'unknown'].includes(lockTest.stage) && (
                                <button type="button" onClick={refreshLockTest}
                                    className="mt-2 min-h-11 w-full rounded-lg border border-sky-200/40 bg-slate-900 px-3 text-sm font-semibold text-white">
                                    Check This Test
                                </button>
                            )}
                        </div>
                    )}
                    {(!lockTest || !lockTest.saved || lockTest.stage !== 'pending') && (
                        <button type="button" disabled={testing || busy || loadingPrefs} onClick={handleLockTest}
                            className="min-h-11 w-full rounded-lg border border-sky-200/40 bg-gradient-to-b from-blue-600 to-blue-950 px-3 py-2 text-sm font-semibold text-white shadow-inner disabled:opacity-50">
                            Test Lock Screen In 40 Seconds
                        </button>
                    )}
                </div>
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

                    {joinChannels && <JoinDeliverySettings authFetch={authFetch} version={deviceVersion}
                        masters={joinChannels} timeZone={quietHours.tz} onReset={loadPrefs}
                        onRemoved={() => setSubscribed(false)} />}

                    <AttentionSettings authFetch={authFetch} />

                    {/* Quiet hours: a poker product pushes around the clock.
                        Without this, a seat alert at 4am is a reason to turn
                        notifications off entirely and never come back. */}
                    <div className="mt-6 border-t border-white/10 pt-5">
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className="text-sm font-semibold">Quiet Hours</h4>
                                <p className="text-xs text-gray-400">
                                    {quietHours.isDefault
                                        ? 'On For Everyone Overnight. Bonuses, Likes And Other Non-Urgent Alerts Wait In Your Bell. Messages, Calls, Seats, Tournaments And Cashier Still Come Through. Pick Your Own Hours To Hold More.'
                                        : 'Hold Non-Urgent Alerts Overnight. Calls, Open Seats And Tournament Starts Still Come Through.'}
                                </p>
                            </div>
                            <Switch
                                checked={quietOn}
                                onChange={(next) => saveQuietHours(next
                                    ? { start: 22, end: 8, tz: quietHours.tz, isDefault: true }
                                    : { start: 0, end: 0, tz: quietHours.tz, isDefault: false })}
                                label="Enable quiet hours"
                            />
                        </div>

                        <label className="mt-3 block text-xs text-slate-300">
                            Time Zone For Quiet Hours And Summaries
                            <select className="mt-1 block w-full rounded-md border border-white/10 bg-[#0B1120] p-2 text-sm text-white"
                                value={quietHours.tz || ''}
                                onChange={e => saveQuietHours({ ...quietHours, tz: e.target.value })}>
                                <option value="" disabled>Choose Time Zone (Summaries Default To UTC)</option>
                                {[...new Set(['UTC', quietHours.tz, Intl.DateTimeFormat().resolvedOptions().timeZone,
                                    ...(Intl.supportedValuesOf?.('timeZone') || [])].filter(Boolean))].map(zone =>
                                    <option key={zone} value={zone}>{zone}</option>)}
                            </select>
                        </label>
                        {quietOn && (
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                                <label className="text-xs text-gray-400">
                                    From
                                    <select
                                        value={quietHours.start ?? 22}
                                        onChange={(e) => saveQuietHours({ ...quietHours, start: Number(e.target.value), isDefault: false })}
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
                                        onChange={(e) => saveQuietHours({ ...quietHours, end: Number(e.target.value), isDefault: false })}
                                        className="ml-2 rounded-md border border-white/10 bg-[#0B1120] px-2 py-1 text-sm text-white"
                                    >
                                        {Array.from({ length: 24 }, (_, h) => (
                                            <option key={h} value={h}>{hourLabel(h)}</option>
                                        ))}
                                    </select>
                                </label>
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
                        Everything Is On Unless You Switch It Off, Except Where It Says Otherwise. Changes Save Instantly.
                    </p>

                    {loadingPrefs ? (
                        <p className="text-sm text-gray-500">Loading Categories...</p>
                    ) : (
                        groupedPushTypes().map(({ group, types }) => (
                            <div key={group} className="mb-5">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{group}</p>
                                <div className="space-y-2">
                                    {types.map((t) => {
                                        const on = OPT_IN_PUSH_TYPES.has(t.key) ? prefs[t.key] === true : prefs[t.key] !== false;
                                        const row = (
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
                                        if (t.key !== 'tournament_favorite') return row;
                                        // When and what: drawn only when the server has the options.
                                        return (
                                            <div key={t.key} className="space-y-2">
                                                {row}
                                                <FavoriteReminderOptions authFetch={authFetch} disabled={muteAll || !on}
                                                    onError={(message) => toast('error', message)} />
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
