import { useEffect, useRef, useState } from 'react';
import Switch from '../ui/Switch';

const route = '/api/notifications/join-settings';
const button = 'rounded-lg border border-slate-500 px-3 py-2 text-sm text-slate-100 hover:bg-blue-950 disabled:opacity-50';
const select = 'block my-2 w-full rounded-lg border border-slate-500 bg-[#0B1120] p-2 text-sm text-white';
const panel = 'border-t border-slate-700 py-3';
const summary = 'cursor-pointer text-sm font-semibold text-slate-100';
const hint = 'mt-1 text-xs text-slate-300';
const events = [['inviter','My invitations'], ['admin','Club administration'], ['agent','Agent joins'], ['super_agent','Super agent joins']];
const channels = [['feed','In-app'], ['push','Push'], ['sound','Sound'], ['email','Email']];
const pauses = [[15,'15 minutes'], [60,'1 hour'], [240,'4 hours'], [1440,'1 day'], [10080,'1 week']];
const timestamp = value => value ? new Date(value).toLocaleString() : 'None recorded';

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
                if (alive) setError('Could not load your delivery settings.');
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
            setError('Change unconfirmed. Reload your settings to check before trying again.');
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
        } catch { setError('Sound playback unavailable. Check your browser settings.'); }
    }
    const status = error ? <div className={hint} role="alert">{error}{' '}
        <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Reload</button>
    </div> : <span role="status" className={hint}>{saving ? 'Saving...' : ''}</span>;
    if (!state) return error ? status : <p role="status" className={hint}>Loading delivery settings...</p>;
    const active = state.devices.filter(d => d.active && d.deviceId);
    const primary = active.find(d => d.deviceId === options.primaryDevice);
    const muted = until > Date.now() && until !== expired;
    const overrides = (scope, id) => channels.map(([key, label]) => (
        <Choice key={key} label={label + (masters[key] ? '' : ' (off for all joins)')}
            checked={masters[key] && options[scope]?.[id]?.[key] !== false}
            disabled={saving || !masters[key]} onChange={v => save(key, v, scope, id)} />
    ));
    const picker = (name, rows, selected, choose) => <label>{name}
        <select className={select} value={selected} onChange={e => choose(e.target.value)}>
            {rows.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
    </label>;
    return <section className="mt-2 min-w-0 text-sm" aria-label="Join delivery settings" aria-busy={saving}>
        {status}
        <details className={panel}>
            <summary className={summary}>Timing and summaries</summary>
            <div className="mt-3">
                <label>Pause push, sound and email
                    <select className={select} disabled={saving} value="" onChange={e => save('mutedUntil', Number(e.target.value))}>
                        <option value="" disabled>{muted ? 'Paused until ' + timestamp(until) : 'Choose duration'}</option>
                        {muted && <option value="0">Resume now</option>}
                        {pauses.map(([v,text]) => <option key={v} value={v}>{text}</option>)}
                    </select>
                </label>
                <p className={hint}>In-app history stays available. Pause times use this device’s local clock.</p>
                <Choice label="Daily email instead of individual emails" checked={options.daily === true}
                    disabled={saving || (!masters.email && !options.daily)} onChange={v => save('daily', v)} />
                <p className={hint}>{masters.email ? 'One summary of eligible unread joins at 9 AM (' + (timeZone || 'UTC') + '). Set your time zone below.' : 'Turn on email above to receive summaries.'}</p>
            </div>
        </details>
        <details className={panel}>
            <summary className={summary}>Clubs, players and events</summary>
            <p className={hint}>Only channels enabled here and above can send alerts. Changes apply to new joins.</p>
            <Choice label="Only alert me for favorite clubs or players" checked={options.favoritesOnly === true}
                disabled={saving} onChange={v => save('favoritesOnly',v)} />
            <p className={hint}>This filter applies to push, sound and email. Your in-app history is unchanged.</p>
            <div className="mt-3">
                {club ? <>
                    {picker('Club', state.clubs, club, setClub)}
                    <Choice label="Favorite club" checked={options.clubs?.[club]?.favorite === true}
                        disabled={saving} onChange={v => save('favorite',v,'clubs',club)} />
                    {overrides('clubs',club)}
                </> : <p className={hint}>Your active clubs will appear here.</p>}
            </div>
            <div className={panel}>
                {player ? <>
                    {picker('Recent players', state.players, player, setPlayer)}
                    <Choice label="Favorite player" checked={options.players?.[player] === true}
                        disabled={saving} onChange={v => save('favorite',v,'players',player)} />
                </> : <p className={hint}>Choose favorite players after their first confirmed join.</p>}
            </div>
            <div className={panel}>
                {picker('Event', events.map(([id,name]) => ({ id,name })), event, setEvent)}
                {overrides('events',event)}
            </div>
        </details>
        <details className={panel}>
            <summary className={summary}>Sound and preview</summary>
            <label className="mt-3 block">In-app volume ({volume}%)
                <input type="range" min="0" max="100" step="5" className="my-3 block w-full" value={volume}
                    disabled={saving} onChange={e => setVolume(Number(e.target.value))} />
            </label>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={previewSound}>Preview alert</button>
                <button type="button" className={button} disabled={saving || volume === (options.volume ?? 35)}
                    onClick={() => save('volume',volume)}>Save volume</button>
            </div>
            {preview && <div role="status" className="mt-3 rounded-lg bg-slate-800 p-3">
                <p className={hint}>Push preview</p>
                <strong>New Club Activity</strong><p>Open Smarter Poker To View Club Joins</p>
            </div>}
            <p className={hint}>Preview plays at the selected volume. Your phone controls system alert volume. Zero silences join alerts.</p>
        </details>
        <details className={panel}>
            <summary className={summary}>Your Devices ({state.devices.length})</summary>
            <label className="mt-3 block">Play join sounds on
                <select className={select} value={primary?.id || (options.primaryDevice ? 'offline' : 'all')}
                    disabled={saving} onChange={e => save('primaryDevice',e.target.value)}>
                    <option value="all">All enabled devices</option>
                    {!primary && options.primaryDevice && <option value="offline" disabled>Removed device (silent)</option>}
                    {active.map(d => <option key={d.id} value={d.id}>{d.label} · {d.id.slice(-6)}{localId === d.deviceId ? ' (this device)' : ''}</option>)}
                </select>
            </label>
            <p className={hint}>Other devices still receive silent banners where supported. Browser and installed app registrations may look alike. Remove only devices you recognize.</p>
            {!state.devices.length && <p className={hint}>No devices enrolled.</p>}
            {state.devices.map(d => <div key={d.id} className="mt-2 break-words rounded-lg bg-slate-800 p-3">
                <strong>{d.label} · {d.id.slice(-6)}</strong>{d.deviceId && d.deviceId === localId && ' (this device)'}
                <p className={hint}>{d.active ? 'Active' : 'Off'} · {d.platform || d.transport} · Added {timestamp(d.enrolled)}</p>
                {d.duplicate && <p className={hint}>Possible duplicate registration</p>}
                <p className={hint}>Last display confirmed · {timestamp(d.displayed)}</p>
                <p className={hint}>Last receipt · {timestamp(d.received)}</p>
                <p className={hint}>Last provider acceptance · {timestamp(d.accepted)}</p>
                {d.active && <div className="mt-2 flex flex-wrap gap-2">
                    <button className={button} type="button" disabled={saving} onClick={() => confirm === d.id ?
                        save('remove',true,'device',d.id) : setConfirm(d.id)}>{confirm === d.id ? 'Confirm removal' : 'Remove'}</button>
                    {confirm === d.id && <button className={button} type="button" onClick={() => setConfirm(null)}>Cancel</button>}
                </div>}
            </div>)}
        </details>
        <button type="button" className={button} disabled={saving}
            onClick={() => confirm === 'reset' ? save('reset', true) : setConfirm('reset')}>
            {confirm === 'reset' ? 'Confirm reset of all join settings' : 'Restore join defaults'}
        </button>
        {confirm === 'reset' && <button type="button" className={button} onClick={() => setConfirm(null)}>Cancel</button>}
    </section>;
}
