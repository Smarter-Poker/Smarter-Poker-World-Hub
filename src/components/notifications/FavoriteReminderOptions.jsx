/**
 * The two options under "Favorite Tournament Reminders" (2026-12-31): how long
 * before a starred tournament the reminder arrives, and whether its satellites
 * are included.
 *
 * Drawn only once the server has answered with the player's real options. When
 * the options are not available (the database functions are not installed yet,
 * or the read failed) nothing is drawn: a control showing a made-up default
 * would be a setting the player believes they hold and does not.
 *
 * A save is confirmed by the server's answer. A refused save rolls back and
 * says so; it is never shown as saved (CLAUDE.md 10.87).
 */
import { useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';
import { FAVORITE_REMINDER_LEADS, FAVORITE_REMINDER_LEAD_LABELS } from '../../lib/notifications/favoriteReminderOptions.mjs';

const ENDPOINT = '/api/notifications/favorite-reminder-options';

export default function FavoriteReminderOptions({ authFetch, disabled = false, onError }) {
    const [options, setOptions] = useState(null);
    const [saving, setSaving] = useState(false);
    const busy = useRef(false);
    const live = useRef(true);

    useEffect(() => {
        live.current = true;
        (async () => {
            try {
                const res = await authFetch(ENDPOINT, { cache: 'no-store' });
                const json = await res.json();
                if (!live.current || !res.ok || json.available !== true || !json.options) return;
                setOptions(json.options);
            } catch { /* not available: the controls stay hidden */ }
        })();
        return () => { live.current = false; };
    }, [authFetch]);

    if (!options) return null;

    const save = async (change) => {
        if (busy.current) return;
        busy.current = true;
        const previous = options;
        const next = { ...options, ...change };
        setOptions(next); // optimistic
        setSaving(true);
        try {
            const res = await authFetch(ENDPOINT, {
                method: 'PATCH',
                body: JSON.stringify({ leadMinutes: next.leadMinutes, satellites: next.satellites }),
            });
            const json = await res.json();
            if (!res.ok || json.ok !== true || json.options?.leadMinutes !== next.leadMinutes
                || json.options?.satellites !== next.satellites) {
                throw new Error('save failed');
            }
            if (live.current) setOptions(json.options);
        } catch {
            if (live.current) {
                setOptions(previous);
                onError?.('Could Not Save That Setting');
            }
        } finally {
            busy.current = false;
            if (live.current) setSaving(false);
        }
    };

    const off = disabled || saving;
    return (
        <div className="space-y-2 border-l-2 border-[#1877F2]/50 pl-2" data-testid="favorite-reminder-options">
            <div className="flex items-center justify-between gap-4 rounded-lg bg-white/5 px-3 py-2">
                <p className="shrink-0 text-sm">Remind Me</p>
                <select
                    aria-label="Remind me before a favorite tournament starts"
                    value={options.leadMinutes}
                    disabled={off}
                    onChange={(e) => save({ leadMinutes: Number(e.target.value) })}
                    className="rounded-md border border-white/10 bg-[#0B1120] px-2 py-1 text-sm text-white disabled:opacity-50"
                >
                    {FAVORITE_REMINDER_LEADS.map((minutes) => (
                        <option key={minutes} value={minutes}>{FAVORITE_REMINDER_LEAD_LABELS[minutes]}</option>
                    ))}
                </select>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg bg-white/5 px-3 py-2">
                <div className="min-w-0">
                    <p className="text-sm">Also Remind Me Of Its Satellites</p>
                    <p className="text-xs text-gray-500">Satellites That Feed A Tournament You Starred</p>
                </div>
                <Switch
                    checked={options.satellites}
                    disabled={off}
                    onChange={(satellites) => save({ satellites })}
                    label="Also Remind Me Of Its Satellites"
                />
            </div>
        </div>
    );
}
