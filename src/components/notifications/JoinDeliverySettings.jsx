import { useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';
import { joinAudio, joinTones, readJoinTone, saveJoinTone } from '../../lib/notifications/joinSound.mjs';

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

const results = {
    displayed: 'Display Confirmed', accepted: 'Provider Accepted, Display Unknown',
    suppressed: 'Banner Suppressed', expired: 'Enrollment Expired',
    rejected: 'Provider Declined', unknown: 'Delivery Unconfirmed',
};
const settingLabels = {
    primaryDevice: 'Device Selection', singleDevice: 'Single Device', failover: 'Backup Device',
    privatePreview: 'Lock Screen Privacy', favoritesOnly: 'Favorites Only', daily: 'Daily Summary',
    mutedUntil: 'Pause', favorite: 'Favorite', name: 'Device Name', volume: 'Volume',
    feed: 'In-App', sound: 'Sound', push: 'Push', email: 'Email', reset: 'Defaults',
};
const scopeLabels = { global: 'All Joins', clubs: 'Club', players: 'Player', events: 'Event', device: 'Device' };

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
    const [editing, setEditing] = useState(null);
    const [tone, setTone] = useState('classic');
    const generation = useRef(0);
    const lock = useRef(false);
    const audio = useRef(null);
    useEffect(() => {
        try { setLocalId(localStorage.getItem('smarter-poker-push-device-id') || ''); }
        catch { setLocalId(''); }
        return () => audio.current?.pause();
    }, []);
    useEffect(() => {
        let alive = true;
        setConfirm(null);
        setEditing(null);
        setPreview(false);
        setSaving(false);
        lock.current = false;
        setError('');
        setState(null);
        (async () => {
            try {
                const res = await authFetch(route);
                if (!res.ok) throw new Error('Load failed');
                const data = await res.json();
                if (!alive) return;
                setVolume(data.options.volume ?? 35);
                setTone(readJoinTone(data.userId).id);
                setState(data);
                setClub(data.clubs[0]?.id || '');
                setPlayer(data.players[0]?.id || '');
            } catch {
                if (alive) setError('Could Not Load Your Delivery Settings.');
            }
        })();
        return () => { alive = false; generation.current++; };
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
        const request = generation.current;
        lock.current = true;
        setSaving(true);
        setError('');
        setConfirm(null);
        try {
            const remove = key === 'remove';
            const res = await authFetch(route, { method: remove ? 'DELETE' : 'PATCH',
                body: JSON.stringify({ accountId: state.userId, ...(remove ? { id } : { scope, key, value, id }) }) });
            if (!res.ok) throw new Error('Save failed');
            const data = await res.json();
            if (request !== generation.current) return;
            if (!data.ok || (data.userId && data.userId !== state.userId)) throw new Error('Save unconfirmed');
            if (remove) {
                const device = state.devices.find(row => row.id === id);
                if (localId && device.deviceId === localId) onRemoved();
                setRetry(n => n + 1);
            } else {
                setEditing(null);
                setState(prev => prev && ({ ...prev, options: data.options, historyChanged: true }));
                setVolume(data.options.volume ?? 35);
                if (key === 'reset') {
                    if (tone !== 'classic') changeTone('classic');
                    onReset();
                }
            }
        } catch {
            if (request !== generation.current) return;
            setError('Change Unconfirmed. Reload Your Settings To Check Before Trying Again.');
            setVolume(options.volume ?? 35);
        } finally {
            if (request === generation.current) {
                lock.current = false;
                setSaving(false);
            }
        }
    }
    async function refreshDetails() {
        if (lock.current) return;
        const request = generation.current;
        lock.current = true;
        setSaving(true);
        setError('');
        setConfirm(null);
        try {
            const res = await authFetch(route);
            if (!res.ok) throw new Error('Refresh failed');
            const data = await res.json();
            if (request !== generation.current) return;
            if (!data.userId || data.userId !== state.userId) {
                setState(null);
                throw new Error('Account changed');
            }
            setEditing(null);
            setVolume(data.options.volume ?? 35);
            setState(data);
        } catch {
            if (request === generation.current) setError('Could Not Refresh Your Settings.');
        } finally {
            if (request === generation.current) {
                lock.current = false;
                setSaving(false);
            }
        }
    }
    function changeTone(id) {
        if (!saveJoinTone(state.userId, id)) {
            setError('Could Not Save This Sound On Your Device.');
            return;
        }
        setTone(id);
        setError('');
    }
    async function previewSound() {
        setPreview(true);
        audio.current?.pause();
        if (!volume) return;
        try {
            const sound = joinAudio(state.userId, volume);
            audio.current = sound;
            await sound.play();
        } catch { setError('Sound Playback Unavailable. Check Your Browser Settings.'); }
    }
    const status = error ? <div className={hint} role="alert">{error}{' '}
        <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Reload</button>
    </div> : <span role="status" className={hint}>{saving ? 'Saving...' : ''}</span>;
    if (!state) return error ? status : <p role="status" className={hint}>Loading Delivery Settings...</p>;
    const devices = state.devices.map(d => {
        const name = options.deviceNames?.[d.id];
        return { ...d, label: typeof name === 'string' && name.trim() ? name : d.label };
    });
    const active = devices.filter(d => d.active && /^[a-zA-Z0-9-]{8,64}$/.test(d.deviceId || ''));
    const automatic = !Object.hasOwn(options, 'primaryDevice') && options.singleDevice !== false;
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
            <label className="mt-3 block">In-App Sound On This Device
                <select className={select} value={tone} disabled={saving} onChange={e => changeTone(e.target.value)}>
                    {joinTones.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
            </label>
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
            <label className="mt-3 block">Join Alert Device
                <select className={select} value={primary?.id || (options.primaryDevice ? 'offline' : automatic ? 'auto' : 'all')}
                    disabled={saving} onChange={e => save('primaryDevice',e.target.value)}>
                    <option value="auto">Automatic · One Device</option>
                    <option value="all">All Enabled Devices</option>
                    {!primary && options.primaryDevice && <option value="offline" disabled>Removed Device</option>}
                    {active.map(d => <option key={d.id} value={d.id}>{d.label} · {d.id.slice(-6)}{localId === d.deviceId ? ' (This Device)' : ''}</option>)}
                </select>
            </label>
            {options.primaryDevice && <Choice label="Send Banners Only To The Selected Device" checked={options.singleDevice === true}
                disabled={saving || (!primary && !options.singleDevice)} onChange={v => save('singleDevice',v)} />}
            {automatic && <p className={hint}>One Device Receives The Banner. Devices That Recently Confirmed A Fast Display Take Priority.</p>}
            {!automatic && !options.primaryDevice && <p className={hint}>Each Enabled Device Can Show A Banner And Play A Sound.</p>}
            {options.primaryDevice && !options.singleDevice && <p className={hint}>Other Devices Still Receive Silent Banners Where Supported.</p>}
            {options.singleDevice && <>
                <Choice label="Allow One Backup Device" checked={options.failover === true}
                    disabled={saving || (!primary && !options.failover)} onChange={v => save('failover',v)} />
                <p className={hint}>{options.failover
                    ? 'If The Device Is Removed Or Its Registration Expires, Try One Other Device. Unconfirmed Sends Are Never Retried.'
                    : 'A Removed Or Expired Device Pauses Banners Until You Choose Another.'}</p>
            </>}
            <p className={hint}>A Foreground Alert Takes Priority Over Push. Browser And Installed App Registrations May Look Alike. Remove Only Devices You Recognize.</p>
            <p className={hint}>Join Banners Expire One Minute After The Alert Was Created.</p>
            <button className={button + ' mt-2'} type="button" disabled={saving}
                onClick={refreshDetails}>Refresh Device Details</button>
            {!state.devices.length && <p className={hint}>No Devices Enrolled.</p>}
            {devices.map(d => <div key={d.id} className="mt-2 break-words rounded-lg bg-slate-800 p-3">
                <strong>{d.label} · {d.id.slice(-6)}</strong>{d.deviceId && d.deviceId === localId && ' (This Device)'}
                <p className={hint}>{d.active ? 'Active' : 'Off'} · {d.platform || d.transport} · Added {timestamp(d.enrolled)}</p>
                {d.duplicate && <p className={hint}>Possible Duplicate Registration</p>}
                {d.outcome && <p className={hint}>Last Join Alert · {results[d.outcome] || 'Unconfirmed'}
                    {Number.isFinite(d.elapsed) && ' · ' + (d.elapsed / 1000).toFixed(1) + 's'} · {timestamp(d.attempted)}</p>}
                {d.active && d.elapsed >= 60000 && <p className={hint}>Delayed Display. Check Battery Saver, Focus And Your Network.</p>}
                {d.active && !d.received && d.transport === 'webpush' && <p className={hint}>No Receipt Yet. Use Send Test Notification On This Device.</p>}
                <p className={hint}>Last Display Confirmed · {timestamp(d.displayed)}</p>
                <p className={hint}>Last Receipt · {timestamp(d.received)}</p>
                <p className={hint}>Last Provider Acceptance · {timestamp(d.accepted)}</p>
                {d.active && editing?.id === d.id && <div className="mt-2">
                    <label>Device Name
                        <input className={select} maxLength={40} disabled={saving} value={editing.name}
                            onChange={e => setEditing({ id: d.id, name: e.target.value })} />
                    </label>
                    <p className={hint}>Leave Blank To Restore The Original Name.</p>
                    <button className={button} type="button" disabled={saving}
                        onClick={() => save('name', editing.name.trim(), 'device', d.id)}>Save Name</button>
                    <button className={button} type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
                </div>}
                {d.active && editing?.id !== d.id && <div className="mt-2 flex flex-wrap gap-2">
                    <button className={button} type="button" disabled={saving}
                        onClick={() => { setConfirm(null); setEditing({ id: d.id, name: d.label }); }}>Rename</button>
                    <button className={button} type="button" disabled={saving} onClick={() => confirm === d.id ?
                        save('remove',true,'device',d.id) : setConfirm(d.id)}>{confirm === d.id ? 'Confirm Removal' : 'Remove'}</button>
                    {confirm === d.id && <button className={button} type="button" onClick={() => setConfirm(null)}>Cancel</button>}
                </div>}
            </div>)}
        </details>
        <details className={panel}>
            <summary className={summary}>Recent Delivery Settings Changes</summary>
            {state.historyChanged ? <p className={hint}>Saved. Refresh To See Your Latest Changes.</p> :
                state.changes?.length ? <ul>{state.changes.map((entry,i) => (
                    <li key={i} className={hint}>{scopeLabels[entry.scope]} · {settingLabels[entry.setting]} · {timestamp(entry.changed_at)}</li>
                ))}</ul> : <p className={hint}>No Recent Changes Recorded.</p>}
            <button type="button" className={button + ' mt-2'} disabled={saving}
                onClick={refreshDetails}>Refresh History</button>
        </details>
        <button type="button" className={button} disabled={saving}
            onClick={() => confirm === 'reset' ? save('reset', true) : setConfirm('reset')}>
            {confirm === 'reset' ? 'Confirm Reset Of All Join Settings' : 'Restore Join Defaults'}
        </button>
        {confirm === 'reset' && <button type="button" className={button} onClick={() => setConfirm(null)}>Cancel</button>}
    </section>;
}
