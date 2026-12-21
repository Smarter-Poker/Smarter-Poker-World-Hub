import { useCallback, useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';

const defaults = { focus:false, social:0, streams:0, reminders:0 };
const endpoint = '/api/notifications/attention';

export default function AttentionSettings({ authFetch }) {
    const [settings,setSettings] = useState(undefined);
    const [status,setStatus] = useState('');
    const [pending,setPending] = useState(false);
    const [checked,setChecked] = useState(false);
    const busy = useRef(false);
    const operation = useRef(null);
    const version = useRef(0);
    const request = useCallback(async (method,body) => {
        if (busy.current) return;
        const id = ++version.current;
        busy.current = true;
        setPending(true);
        setStatus('');
        setChecked(false);
        try {
            const res = await authFetch(endpoint,{ method,body:JSON.stringify(body),cache:'no-store' });
            const result = await res.json();
            if (id !== version.current) return;
            if (!res.ok) throw new Error();
            if (method === 'POST') {
                if (!result.id) throw new Error();
                const proof = await authFetch('/api/notifications/feed?ids=' + encodeURIComponent(result.id),{cache:'no-store'});
                if (!proof.ok || !(await proof.json()).notifications?.some(row => row.id === result.id)) throw new Error();
                if (id !== version.current) return;
                operation.current = null;
                setChecked(true);
                setStatus('Test Notification Confirmed In Your Inbox.');
            } else {
                if (!Object.hasOwn(result,'settings')) throw new Error();
                setSettings(result.settings);
                if (method === 'PATCH') setStatus('Preferences Saved.');
            }
        } catch {
            if (id !== version.current) return;
            if (method === 'POST') setStatus('Inbox Check Unconfirmed. Check Your Notification Preferences Or Retry.');
            else {
                setSettings(undefined);
                setStatus('Could Not Confirm Your Current Preferences. Reload To Check.');
            }
        } finally {
            if (id === version.current) {
                busy.current = false;
                setPending(false);
            }
        }
    },[authFetch]);
    useEffect(() => {
        request('GET');
        return () => { version.current++; busy.current=false; };
    },[request]);
    const current = settings ?? defaults;
    const save = change => request('PATCH',{settings:{...current,...change},previous:settings});
    function check() {
        operation.current ||= crypto.randomUUID();
        request('POST',{operation:operation.current});
    }
    return <section className="mt-6 border-t border-white/10 pt-5 text-sm" aria-busy={pending}>
        <h4 className="font-semibold">Optional Phone Alerts</h4>
        <p className="mb-3 text-xs text-gray-400">Choose How Often Each Category Can Interrupt You. Your Inbox Keeps Every Update.</p>
        {settings === undefined ? pending ? <p>Loading Preferences...</p> :
            <button type="button" className="min-h-11 text-blue-200" onClick={() => request('GET')}>Reload Preferences</button>
            : <>
            <div className="flex items-center justify-between gap-2">
                <span>Quiet These Alerts While Playing</span>
                <Switch label="Quiet these alerts while playing" checked={current.focus} disabled={pending} onChange={() => save({focus:!current.focus})} />
            </div>
            {Object.entries({social:'Social Activity',streams:'Streams And Videos',reminders:'Study And Game Invites'}).map(([key,label]) =>
                <label key={key} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {label}
                    <select className="min-h-11 rounded-lg border border-white/20 bg-slate-900 px-2 text-white" disabled={pending}
                        value={current[key]} onChange={e=>save({[key]:Number(e.target.value)})}>
                        <option value="0">No Extra Limit</option>
                        {[5,30,60].map(n=><option key={n} value={n}>Once Per {n} Min</option>)}
                    </select>
                </label>)}
            </>}
        <h4 className="mt-5 font-semibold">Check Inbox Delivery</h4>
        <p className="text-xs text-gray-400">Replaces Your Previous Check. Only You Can See It. No Push Or Email.</p>
        <button type="button" disabled={pending} onClick={check} className="mt-2 min-h-11 rounded-lg bg-blue-700 px-4 font-medium text-white disabled:opacity-50">Test Inbox</button>
        <p className="mt-2 text-xs text-blue-100" role="status">{status}</p>
        {checked && <a className="inline-block py-3 text-blue-200 underline" href="/hub/notifications">Open Notifications</a>}
    </section>;
}
