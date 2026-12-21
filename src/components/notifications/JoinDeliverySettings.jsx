import { useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';

const route = '/api/notifications/join-settings';
const button = 'rounded-lg border border-slate-500 px-3 py-2 text-sm text-slate-100 hover:bg-blue-950 disabled:opacity-50';
const select = 'block my-2 w-full rounded-lg border border-slate-500 bg-[#0B1120] p-2 text-sm text-white';
const panel = 'border-t border-slate-700 py-3';
const summary = 'cursor-pointer text-sm font-semibold text-slate-100';
const hint = 'mt-1 text-xs text-slate-300';
const events = [['inviter','My Invitations'], ['admin','Club Administration'], ['agent','Agent Joins'], ['super_agent','Super Agent Joins']];
const channels = [['feed','In-App'], ['push','Push'], ['sound','Sound'], ['email','Email']];
const pauses = [[15,'15 Minutes'], [60,'1 Hour'], [240,'4 Hours'], [1440,'1 Day'], [10080,'1 Week']];
const timestamp = value => value ? new Date(value).toLocaleString() : 'None Recorded';

function Choice({ label, checked, onChange, disabled }) {
    return <div className="flex items-center justify-between gap-3 py-2 text-sm">
        <span>{label}</span>
        <Switch label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </div>;
}

export default function JoinDeliverySettings({ authFetch, version, masters, onReset, onRemoved, timeZone }) {
    const [state, setState] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [club, setClub] = useState('');
    const [player, setPlayer] = useState('');
    const [event, setEvent] = useState('inviter');
    const [volume, setVolume] = useState(35);
    const [localId, setLocalId] = useState('');
    const [expired, setExpired] = useState(null);
    const [preview, setPreview] = useState(false);
    const [confirm, setConfirm] = useState(null);
    const lock = useRef(false);
    const audio = useRef(null);
    useEffect(() => {
        try { setLocalId(localStorage.getItem('smarter-poker-push-device-id') || ''); }
        catch { setLocalId(''); }
        return () => audio.current?.pause();
    }, []);
    useEffect(() => {
        let alive = true;
        setError('');
        setState(null);
        (async () => {
            try {
                const res = await authFetch(route);
                if (!res.ok) throw new Error('Load failed');
                const data = await res.json();
                if (!alive) return;
                setVolume(data.options.volume ?? 35);
                setState(data);
                setClub(data.clubs[0]?.id || '');
                setPlayer(data.players[0]?.id || '');
            } catch {
                if (alive) setError('Could Not Load Your Delivery Settings.');
            }
        })();
        return () => { alive = false; };
    }, [authFetch, retry, version]);

    const options = state?.options || {};
    const until = options.mutedUntil;
    useEffect(() => {
        if (!until || until <= Date.now()) return;
        const timer = window.setTimeout(() => setExpired(until), Math.min(until - Date.now(), 2147483647));
        return () => window.clearTimeout(timer);
    }, [until]);

    async function save(key, value, scope = 'global', id) {
        if (lock.current) return;
        lock.current = true;
        setSaving(true);
        setError('');
        setConfirm(null);
        try {
            const remove = key === 'remove';
            const res = await authFetch(route, { method: remove ? 'DELETE' : 'PATCH',
                body: JSON.stringify(remove ? { id } : { scope, key, value, id }) });
            if (!res.ok) throw new Error('Save failed');
            const data = await res.json();
            if (!data.ok) throw new Error('Save unconfirmed');
            if (remove) {
                const device = state.devices.find(row => row.id === id);
                if (localId && device.deviceId === localId) onRemoved();
                setRetry(n => n + 1);
            } else {
                setState(prev => prev && ({ ...prev, options: data.options }));
                setVolume(data.options.volume ?? 35);
                if (key === 'reset') onReset();
            }
        } catch {
            setError('Change Unconfirmed. Reload Your Settings To Check Before Trying Again.');
            setVolume(options.volume ?? 35);
        } finally {
            lock.current = false;
            setSaving(false);
        }
    }
    async function previewSound() {
        setPreview(true);
        audio.current?.pause();
        if (!volume) return;
        try {
            const sound = new Audio('/audio/club-join.wav');
            audio.current = sound;
            sound.volume = volume / 100;
            await sound.play();
        } catch { setError('Sound Playback Unavailable. Check Your Browser Settings.'); }
    }
    const status = error ? <div className={hint} role="alert">{error}{' '}
        <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Reload</button>
    </div> : <span role="status" className={hint}>{saving ? 'Saving...' : ''}</span>;
    if (!state) return error ? status : <p role="status" className={hint}>Loading Delivery Settings...</p>;
    const active = state.devices.filter(d => d.active && d.deviceId);
    const primary = active.find(d => d.deviceId === options.primaryDevice);
    const muted = until > Date.now() && until !== expired;
    const overrides = (scope, id) => channels.map(([key, label]) => (
        <Choice key={key} label={label + (masters[key] ? '' : ' (Off For All Joins)')}
            checked={masters[key] && options[scope]?.[id]?.[key] !== false}
            disabled={saving || !masters[key]} onChange={v => save(key, v, scope, id)} />
    ));
    const picker = (name, rows, selected, choose) => <label>{name}
        <select className={select} value={selected} onChange={e => choose(e.target.value)}>
            {rows.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
    </label>;
    return <section className="mt-2 min-w-0 text-sm" aria-label="Join Delivery Settings" aria-busy={saving}>
        {status}
        <details className={panel}>
            <summary className={summary}>Timing And Summaries</summary>
            <div className="mt-3">
                <label>Pause Push, Sound And Email
                    <select className={select} disabled={saving} value="" onChange={e => save('mutedUntil', Number(e.target.value))}>
                        <option value="" disabled>{muted ? 'Paused Until ' + timestamp(until) : 'Choose Duration'}</option>
                        {muted && <option value="0">Resume Now</option>}
                        {pauses.map(([v,text]) => <option key={v} value={v}>{text}</option>)}
                    </select>
                </label>
                <p className={hint}>In-App History Stays Available. Pause Times Use This Device’s Local Clock.</p>
                <Choice label="Daily Email Instead Of Individual Emails" checked={options.daily === true}
                    disabled={saving || (!masters.email && !options.daily)} onChange={v => save('daily', v)} />
                <p className={hint}>{masters.email ? 'One Summary Of Eligible Unread Joins At 9 AM (' + (timeZone || 'UTC') + '). Set Your Time Zone Below.' : 'Turn On Email Above To Receive Summaries.'}</p>
            </div>
        </details>
        <details className={panel}>
            <summary className={summary}>Clubs, Players And Events</summary>
            <p className={hint}>Only Channels Enabled Here And Above Can Send Alerts. Changes Apply To New Joins.</p>
            <Choice label="Only Alert Me For Favorite Clubs Or Players" checked={options.favoritesOnly === true}
                disabled={saving} onChange={v => save('favoritesOnly',v)} />
            <p className={hint}>This Filter Applies To Push, Sound And Email. Your In-App History Is Unchanged.</p>
            <div className="mt-3">
                {club ? <>
                    {picker('Club', state.clubs, club, setClub)}
                    <Choice label="Favorite Club" checked={options.clubs?.[club]?.favorite === true}
                        disabled={saving} onChange={v => save('favorite',v,'clubs',club)} />
                    {overrides('clubs',club)}
                </> : <p className={hint}>Your Active Clubs Will Appear Here.</p>}
            </div>
            <div className={panel}>
                {player ? <>
                    {picker('Recent Players', state.players, player, setPlayer)}
                    <Choice label="Favorite Player" checked={options.players?.[player] === true}
                        disabled={saving} onChange={v => save('favorite',v,'players',player)} />
                </> : <p className={hint}>Choose Favorite Players After Their First Confirmed Join.</p>}
            </div>
            <div className={panel}>
                {picker('Event', events.map(([id,name]) => ({ id,name })), event, setEvent)}
                {overrides('events',event)}
            </div>
        </details>
        <details className={panel}>
            <summary className={summary}>Sound And Preview</summary>
            <label className="mt-3 block">In-App Volume ({volume}%)
                <input type="range" min="0" max="100" step="5" className="my-3 block w-full" value={volume}
                    disabled={saving} onChange={e => setVolume(Number(e.target.value))} />
            </label>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={previewSound}>Preview Alert</button>
                <button type="button" className={button} disabled={saving || volume === (options.volume ?? 35)}
                    onClick={() => save('volume',volume)}>Save Volume</button>
            </div>
            <Choice label="Hide Club Activity On Lock Screens" checked={options.privatePreview === true}
                disabled={saving} onChange={v => save('privatePreview',v)} />
            <p className={hint}>Push Alerts Never Include Player Names, Club Names Or Referral Codes.</p>
            {preview && <div role="status" className="mt-3 rounded-lg bg-slate-800 p-3">
                <p className={hint}>Push Preview</p>
                <strong>{options.privatePreview ? 'Smarter Poker' : 'New Club Activity'}</strong>
                <p>{options.privatePreview ? 'New Notification' : 'Open Smarter Poker To View Club Joins'}</p>
            </div>}
            <p className={hint}>Preview Plays At The Selected Volume. Your Phone Controls System Alert Volume. Zero Silences Join Alerts.</p>
        </details>
        <details className={panel}>
            <summary className={summary}>Your Devices ({state.devices.length})</summary>
            <label className="mt-3 block">Play Join Sounds On
                <select className={select} value={primary?.id || (options.primaryDevice ? 'offline' : 'all')}
                    disabled={saving} onChange={e => save('primaryDevice',e.target.value)}>
                    <option value="all">All Enabled Devices</option>
                    {!primary && options.primaryDevice && <option value="offline" disabled>Removed Device (Silent)</option>}
                    {active.map(d => <option key={d.id} value={d.id}>{d.label} · {d.id.slice(-6)}{localId === d.deviceId ? ' (This Device)' : ''}</option>)}
                </select>
            </label>
            <Choice label="Send Banners Only To The Selected Device" checked={options.singleDevice === true}
                disabled={saving || (!primary && !options.singleDevice)} onChange={v => save('singleDevice',v)} />
            {!options.primaryDevice && <p className={hint}>Choose A Device Above To Limit Join Banners.</p>}
            {options.primaryDevice && !options.singleDevice && <p className={hint}>Other Devices Still Receive Silent Banners Where Supported.</p>}
            {options.singleDevice && <>
                <Choice label="Allow One Backup Device" checked={options.failover === true}
                    disabled={saving || (!primary && !options.failover)} onChange={v => save('failover',v)} />
                <p className={hint}>{options.failover
                    ? 'If The Device Is Removed Or Its Registration Expires, Use The Most Recently Confirmed Other Device. Never Retry An Unconfirmed Send.'
                    : 'A Removed Or Expired Device Pauses Banners Until You Choose Another.'}</p>
            </>}
            <p className={hint}>A Foreground Alert Takes Priority Over Push. Browser And Installed App Registrations May Look Alike. Remove Only Devices You Recognize.</p>
            {!state.devices.length && <p className={hint}>No Devices Enrolled.</p>}
            {state.devices.map(d => <div key={d.id} className="mt-2 break-words rounded-lg bg-slate-800 p-3">
                <strong>{d.label} · {d.id.slice(-6)}</strong>{d.deviceId && d.deviceId === localId && ' (This Device)'}
                <p className={hint}>{d.active ? 'Active' : 'Off'} · {d.platform || d.transport} · Added {timestamp(d.enrolled)}</p>
                {d.duplicate && <p className={hint}>Possible Duplicate Registration</p>}
                <p className={hint}>Last Display Confirmed · {timestamp(d.displayed)}</p>
                <p className={hint}>Last Receipt · {timestamp(d.received)}</p>
                <p className={hint}>Last Provider Acceptance · {timestamp(d.accepted)}</p>
                {d.active && <div className="mt-2 flex flex-wrap gap-2">
                    <button className={button} type="button" disabled={saving} onClick={() => confirm === d.id ?
                        save('remove',true,'device',d.id) : setConfirm(d.id)}>{confirm === d.id ? 'Confirm Removal' : 'Remove'}</button>
                    {confirm === d.id && <button className={button} type="button" onClick={() => setConfirm(null)}>Cancel</button>}
                </div>}
            </div>)}
        </details>
        <button type="button" className={button} disabled={saving}
            onClick={() => confirm === 'reset' ? save('reset', true) : setConfirm('reset')}>
            {confirm === 'reset' ? 'Confirm Reset Of All Join Settings' : 'Restore Join Defaults'}
        </button>
        {confirm === 'reset' && <button type="button" className={button} onClick={() => setConfirm(null)}>Cancel</button>}
    </section>;
}
