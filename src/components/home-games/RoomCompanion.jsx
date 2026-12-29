import {clockSnapshot,restoreClock,clockReading,levelAction,levelTransfer,receiveLevels} from '../../lib/home-games/hostPreparation.mjs';
import { playClockChime } from '../../lib/home-games/powerPack.mjs';

function tvLevelCallouts(currentLevelIndex, list = [], rebuyEndLevel = 4) {
  const idx = Math.max(0, Number(currentLevelIndex) || 0);
  const safe = Array.isArray(list) ? list : [];
  const cur = safe[idx] || null;
  const next = safe[idx + 1] || null;
  const out = [];
  const curSmall = Number(cur?.smallBlind || cur?.sb || 0);
  const nextSmall = Number(next?.smallBlind || next?.sb || 0);
  if (next?.isBreak) {
    const afterSmall = Number((safe[idx + 2] || {})?.smallBlind || (safe[idx + 2] || {})?.sb || 0);
    out.push(curSmall > 0 && afterSmall >= curSmall * 4
      ? { kind: 'color_up', text: `Next Break: Color Up ${curSmall}-Value Chips` }
      : { kind: 'break_soon', text: 'Break Coming Up After This Level' });
  } else if (curSmall > 0 && nextSmall >= curSmall * 4) {
    out.push({ kind: 'color_up', text: `Color Up ${curSmall}-Value Chips Before Next Level` });
  }
  const num = idx + 1;
  if (rebuyEndLevel > 0 && num === rebuyEndLevel) out.push({ kind: 'rebuy_last', text: `Last Level For Rebuys & Add-Ons (Level ${num})` });
  return out;
}
import { useEffect, useRef, useState } from 'react';

const button = 'sd-button max-w-full break-words disabled:opacity-50';
const row = 'flex flex-wrap items-center gap-2';

function Code({ path, label }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let current = true;
    setImage('');
    import('qrcode').then(q => q.toDataURL(window.location.origin + path, { width: 320 }))
      .then(url => { if (current) setImage(url); })
      .catch(() => { if (current) setImage('failed'); });
    return () => { current = false; };
  }, [path]);
  return image && image !== 'failed'
    ? <a className="block mx-auto text-center text-sky-100 w-fit" href={path}>
      <img className="mx-auto rounded-lg w-64 max-w-full" alt={label + ' QR Code'} src={image} />{label}
    </a>
    : <p role="status">{image ? 'QR Code Unavailable' : 'Preparing QR Code'}</p>;
}

export function CameraHealth({ ends, session, paused }) {
  const [metrics, setMetrics] = useState('');
  useEffect(() => {
    let active = true;
    const start = session.started;
    function measure() {
      if (!active || !session.room) return;
      const rates = Array.from(session.room.localParticipant.videoTrackPublications.values(), pub => pub.track?.currentBitrate)
        .filter(Number.isFinite);
      const rate = rates.reduce((a, b) => a + b, 0);
      const age = Math.floor((Date.now() - start) / 1000);
      setMetrics([
        format(Math.max(0, age)) + ' Elapsed',
        paused ? 'Video Blocked' : rates.length ? Math.round(rate / 1000) + ' kbps Out · Est. ' + Math.round(rate * 3600 / 8000000) + ' MB/h' : '',
        !paused && session.room.remoteParticipants.size && rates.length && !rate && age > 20 ? 'No Outbound Video Detected' : '',
      ].filter(Boolean).join(' · '));
    }
    measure();
    const interval = setInterval(measure, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [session, paused]);
  const [health, setHealth] = useState('');
  useEffect(() => {
    let active = true;
    let battery;
    let lock;
    function update() {
      if (!active) return;
      setHealth([
        battery && Math.round(battery.level * 100) + '% Battery' + (battery.charging ? ' · Charging' : battery.level <= 0.2 ? ' · Connect Power' : ''),
        navigator.connection?.effectiveType?.toUpperCase(),
        lock && !lock.released ? 'Screen Awake' : 'Keep This Screen Awake',
        'Auto End ' + new Date(ends).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      ].filter(Boolean).join(' · '));
    }
    update();
    navigator.connection?.addEventListener('change', update);
    navigator.getBattery?.().then(b => {
      if (!active) return;
      battery = b;
      b.addEventListener('levelchange', update);
      b.addEventListener('chargingchange', update);
      update();
    }).catch(update);
    // The browser takes the lock back whenever the page is hidden. Asked for
    // only once, one look at a message left the camera phone free to lock
    // itself, and that ends the broadcast.
    let asking = false;
    async function keepAwake() {
      if (!active || asking || document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
      asking = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!active) return void next.release().catch(() => {});
        lock = next;
        next.addEventListener('release', update);
      } catch { /* The status line says Keep This Screen Awake. */ }
      finally { asking = false; if (active) update(); }
    }
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      active = false;
      battery?.removeEventListener('levelchange', update);
      battery?.removeEventListener('chargingchange', update);
      navigator.connection?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', keepAwake);
      lock?.removeEventListener('release', update);
      lock?.release().catch(() => {});
    };
  }, [ends]);
  return <div className="text-sm text-sky-100 tabular-nums">
    <p>{metrics}</p><p>{health}</p>
  </div>;
}

const panels = ['Floor', 'Waiting', 'Schedule', 'Join', 'Level Clock', 'Announcement'];
const format = seconds => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');

export function RoomCompanion({ mode, base, clockOwner, authorize, floor, title, stop, watch, activity, local }) {
  const [pair, setPair] = useState('');
  const [device, setDevice] = useState('');
  const [tvRemote, setTvRemote] = useState(false);
  const [status, setStatus] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState(0);
  const [rotate, setRotate] = useState(false);
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState('');
  const [clock, setClock] = useState({ duration: 1200, left: 1200, end: 0 });
  const [now, setNow] = useState(Date.now);
  // Never persist pairing, notices, floor data or a host's stream. The TV
  // restores only validated timing data in this tab after host authorization.
  const storageKey=mode==='tv' && clockOwner && base ? 'hg.tv.clock.v1:'+JSON.stringify([clockOwner,base]) : '';
  const [levels,setLevels]=useState(()=>{
    if (!storageKey || typeof window==='undefined') return null;
    try {
      const saved=restoreClock(window.sessionStorage.getItem(storageKey),Date.now());
      return levelTransfer(saved) ? saved : null;
    } catch {return null;}
  });
  const [storageFailed,storageError]=useState(false);
  const [remoteDone,setRemoteDone]=useState(false);
  const complete=!!levels && !clockReading(levels.plan,levels.clock,now).current;
  useEffect(()=>{
    if (!storageKey) return;
    try {
      if (!levels || complete) window.sessionStorage.removeItem(storageKey);
      else window.sessionStorage.setItem(storageKey,JSON.stringify(clockSnapshot(levels.plan,levels.clock,Date.now())));
      storageError(false);
    } catch {storageError(true);}
  },[storageKey,levels,complete]);
  useEffect(()=>{
    if (storageKey && levels) setPanel(4);
  },[storageKey,levels]);
  const [code,setCode] = useState('');
  const [invalid,markInvalid] = useState(false);
  const readout = levels && clockReading(levels.plan,levels.clock,now);
  const segment = readout?.current;
  const lastTvSegment = useRef(segment?.label || '');
  useEffect(() => {
    const label = segment?.label || '';
    if (mode === 'tv' && levels?.clock?.since !== null && lastTvSegment.current && label && label !== lastTvSegment.current) {
      playClockChime('level_up');
    }
    lastTvSegment.current = label;
  }, [mode, levels?.clock?.since, segment?.label]);
  const levelText = segment ? segment.label + (segment.big ? ' · '+segment.small+' / '+segment.big : '') + ' · ' + format(readout.seconds) : 'Levels Complete';
  const [confirmStop, setConfirmStop] = useState(false);
  const connection = useRef(null);
  const latest = useRef(null);
  const screen = useRef(null);
  const remote = mode === 'remote';
  const tv = mode === 'tv';
  const linked = status === 'Paired';
  const left = clock.end ? Math.max(0, Math.ceil((clock.end - now) / 1000)) : clock.left;
  const running = clock.end && left > 0;
  // Keep the remote aware of control availability without transmitting
  // private floor data, venue names, media grants or member identities.
  const states = ['Ready', 'Can Watch', 'Watching', 'Preview', 'Broadcasting', 'Connecting', 'Paused'];
  function sendStatus() {
    const peer = connection.current;
    if (remote || !peer?.room) return;
    peer.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ activity,
      complete:tv && complete, levels:tv ? levelTransfer(levels) : '', ticking:!!levels && levels.clock.since!==null,
      seconds:Math.max(0,clock.end ? Math.ceil((clock.end-Date.now())/1000) : clock.left), duration:clock.duration, running:!!clock.end
    })), { reliable: true })
      .catch(() => { if (peer === connection.current) unlink('Disconnected'); });
  }
  useEffect(() => {
    if (linked && !remote) sendStatus();
  }, [activity, linked, remote, levels, clock, complete]);
  const move = direction => setPanel(n => (n + direction + panels.length) % panels.length);
  useEffect(() => {
    if (!rotate) return;
    const timer = setInterval(() => move(1), 12000);
    return () => clearInterval(timer);
  }, [rotate]);
  useEffect(() => {
    if (!running && !(segment && levels.clock.since!==null)) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running,segment,levels]);

  function receive({ action, value }) {
    if (action === 'Status') return sendStatus();
    if (action === 'Stop') return stop();
    if (!tv) return;
    if (action === 'Watch') {
      if (document.fullscreenElement === screen.current) document.exitFullscreen().catch(() => {});
      return watch();
    }
    if (action === 'Rotate') return setRotate(v => !v);
    setRotate(false);
    if (action === 'Next' || action === 'Previous') move(action === 'Next' ? 1 : -1);
    if (panels.includes(action)) setPanel(panels.indexOf(action));
    if (action === 'Message' && typeof value === 'string') {
      setNotice(value.trim().slice(0, 120));
      setPanel(5);
    }
    if (action === 'Levels') {
      const next=receiveLevels(value,false);
      if (next) {
        setNow(Date.now()); setLevels(next); setPanel(4);
        setClock({duration:1200,left:1200,end:0});
      }
      return;
    }
    if (action === 'Timer' && [5, 10, 15, 20, 30, 60].includes(value)) {
      setLevels(null);
      setClock({ duration: value * 60, left: value * 60, end: 0 });
      setPanel(4);
    }
    if (action === 'Start' || action === 'Pause' || action === 'Reset') {
      const time = Date.now();
      setNow(time);
      setPanel(4);
      if (levels) return setLevels(previous=>levelAction(previous,action,time));
      setClock(previous => {
        if (action === 'Reset') return { ...previous, end: 0, left: previous.duration };
        if (action === 'Pause' && previous.end) return { ...previous, end: 0, left: Math.max(0, Math.ceil((previous.end - time) / 1000)) };
        if (action === 'Start' && !previous.end) return { ...previous, end: time + previous.left * 1000 };
        return previous;
      });
    }
  }
  latest.current = receive;

  function unlink(message = '') {
    const old = connection.current;
    connection.current = null;
    clearTimeout(old?.timer);
    clearTimeout(old?.reconnectTimer);
    old?.room?.removeAllListeners();
    old?.room?.disconnect();
    setPair('');
    setDevice('');
    if (remote) {setRemoteDone(false);setLevels(null);setClock({duration:1200,left:1200,end:0});}
    setStatus(message);
  }
  useEffect(() => {
    const leave = () => unlink();
    const view = () => setExpanded(document.fullscreenElement === screen.current);
    document.addEventListener('fullscreenchange', view);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('fullscreenchange', view); window.removeEventListener('pagehide', leave); unlink(); };
  }, []);

  async function link() {
    if (connection.current) return;
    const attempt = {};
    connection.current = attempt;
    setStatus('Pairing');
    try {
      const [{ Room, RoomEvent }, auth] = await Promise.all([
        import('livekit-client'), authorize(remote ? window.location.hash.slice(1) : null),
      ]);
      if (attempt !== connection.current) return;
      const room = new Room();
      attempt.room = room;
      const peer = remote ? auth.target : 'remote';
      const connected = () => {
        if (attempt !== connection.current || !room.remoteParticipants.has(peer)) return;
        setTvRemote(peer === 'tv');
        clearTimeout(attempt.timer);
        clearTimeout(attempt.reconnectTimer);
        setPair('');
        setStatus('Paired');
      };
      const disconnected = () => {
        if (connection.current === attempt) unlink('Disconnected');
      };
      const peerTemporarilyLeft = () => {
        if (connection.current !== attempt) return;
        setStatus('Reconnecting');
        clearTimeout(attempt.reconnectTimer);
        attempt.reconnectTimer = setTimeout(() => {
          if (connection.current === attempt && !room.remoteParticipants.has(peer)) unlink('Disconnected');
        }, 8000);
      };
      room.on(RoomEvent.ParticipantConnected, connected);
      room.on(RoomEvent.ParticipantDisconnected, peerTemporarilyLeft);
      room.on(RoomEvent.Disconnected, disconnected);
      room.on(RoomEvent.Reconnecting, () => setStatus('Reconnecting'));
      room.on(RoomEvent.Reconnected, () => {
        connected();
        if (connection.current!==attempt) return;
        if (!remote) latest.current({action:'Status'});
        else room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({action:'Status'})),{reliable:true})
          .catch(disconnected);
      });
      room.on(RoomEvent.DataReceived, (payload, participant) => {
        if (participant?.identity !== peer || payload.length > 1024 || connection.current !== attempt) return;
        let command;
        try { command = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
        if (remote) {
          if (states.includes(command?.activity)) {
            setDevice(command.activity);
            if (peer==='tv') {
              const time=Date.now();
              setNow(time);
              setRemoteDone(command.complete===true);
              setLevels(receiveLevels(command.levels,command.ticking,time));
              const {seconds,duration}=command;
              if ([300,600,900,1200,1800,3600].includes(duration) && Number.isInteger(seconds) && seconds>=0 && seconds<=duration)
                setClock({duration,left:seconds,end:command.running===true && seconds ? time+seconds*1000 : 0});
            }
          }
        } else if (typeof command?.action === 'string') latest.current(command);
      });
      await room.connect(auth.url, auth.token, { autoSubscribe: false });
      if (attempt !== connection.current) return room.disconnect();
      if (room.remoteParticipants.has(peer)) {
        connected();
        if (remote) await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ action: 'Status' })), { reliable: true });
        return;
      }
      if (remote) return disconnected();
      setStatus('Scan Within Three Minutes With The Same Signed-In Host Account');
      setPair(base + '&mode=remote#' + auth.ticket);
      attempt.timer = setTimeout(() => unlink('Pairing Code Expired'), Math.max(0, 180000));
    } catch {
      if (connection.current === attempt) unlink('Pairing Failed. Check Your Host Account And Scan A New Code.');
    }
  }
  async function send(action, value, confirmed = false) {
    if (action === 'Stop' && !confirmed) {
      setConfirmStop(true);
      return;
    }
    setConfirmStop(false);
    if (!remote) return receive({ action, value });
    try {
      if (!linked || !connection.current?.room) return;
      await connection.current.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ action, value })), { reliable: true });
    } catch { unlink('Command Failed. Pair Again.'); }
  }
  if (!mode) return <div className="space-y-3">
    <div className={row}><a className={button} href={base + '&mode=tv'}>TV Companion</a>
      <a className={button} href={base + '&mode=camera'}>Dedicated Camera</a></div>
    {/* Dan, 2026-12-22: a phone or tablet is the camera; it is never asked to
        scan a code. The code is only for bringing a different phone in. */}
    {!(local?.camera && local.touch) && <details open={local?.camera === false}>
      <summary className="cursor-pointer text-sky-100 py-3">{local?.camera === false
        ? 'No Camera Found On This Device. Use A Phone As The Camera' : 'Use A Different Phone As The Camera'}</summary>
      <p>Scan As A Signed-In Host. Preview And Consent Are Required On The Phone.</p>
      <Code path={base + '&mode=camera'} label="Open Camera Setup" /></details>}
  </div>;
  return <section className="space-y-3">
    {tv && <div ref={screen} className="overflow-auto text-center bg-[#041328] rounded-xl py-6 px-2 space-y-4 break-words">
      <p className="text-xl text-sky-200">{title} · {panels[panel]}</p>
      <div className="text-3xl md:text-5xl font-semibold leading-snug tabular-nums">
        {panel < 3 && !floor && 'No Current Floor Data'}
        {panel === 0 && floor && <>{floor.tables} Running · {floor.seated} Seated<br/>{floor.open} Open Seats</>}
        {panel === 1 && floor && <>{floor.waiting} Waiting<br/><span className="text-xl">{floor.games.join(' · ')}</span></>}
        {panel === 2 && floor && (floor.schedule?.length ? floor.schedule.map((s, i) => <p key={i} className="text-2xl">{s}</p>) : 'No Upcoming Games')}
        {panel === 3 && (floor?.join ? <Code path={floor.join} label="Open Game" /> : 'No Join Link Available')}
        {panel === 4 && levels && <>{levelText}<p className="text-xl">{levels.clock.since===null ? 'Paused' : segment ? 'Running' : ''}</p>{tvLevelCallouts(Math.max(0, (levels.clock.level || 1) - 1), levels.levels || []).map((c) => <p key={c.kind} className="text-lg text-sky-300 font-semibold mt-1">{c.text}</p>)}</>}
        {panel === 4 && !levels && <>{left ? format(left) : 'Time Up'}<p className="text-xl">{clock.duration / 60} Minutes · {running ? 'Running' : 'Stopped'}</p></>}
        {panel === 5 && (notice || 'No Announcement')}
      </div>
      <div className={row + ' justify-center'}>
        {['Previous', 'Rotate', 'Next'].map(a => <button key={a} className={button} aria-pressed={a === 'Rotate' ? rotate : undefined} onClick={() => send(a)}>{rotate && a === 'Rotate' ? 'Stop Rotation' : a}</button>)}
        {typeof document !== 'undefined' && document.fullscreenEnabled && <button className={button} onClick={async () => {
          try { if (document.fullscreenElement) await document.exitFullscreen(); else await screen.current.requestFullscreen(); }
          catch { setStatus('Full Screen Unavailable'); }
        }}>{expanded ? 'Collapse TV' : 'Expand TV'}</button>}
      </div>
    </div>}
    <div className={row}>
      {connection.current ? <button className={button} onClick={() => unlink()}>Unpair</button> :
        <button className={button} onClick={link}>{remote ? 'Connect Remote' : 'Pair Phone'}</button>}
      <span role="status">{status}</span>
      {storageKey && levels && !complete && <p role="status">{storageFailed
        ? 'Clock Storage Unavailable. Keep This Tab Open.'
        : 'Tournament Timing Saved In This Tab. Choose A Manual Timer To Clear It.'}</p>}
      <a className="text-sky-100 underline p-2" href={base}>Room Camera</a>
    </div>
    {pair && <Code path={pair} label="Pair Remote" />}
    {remote && linked && <div className={row}>
      <p className="w-full">{tvRemote ? 'TV' : 'Camera'} · {device || 'Checking Device'}</p>
      {device === 'Can Watch' && tvRemote && <button className={button} onClick={() => send('Watch')}>Watch</button>}
      <button className={button + ' !bg-red-900'} disabled={['Ready', 'Can Watch'].includes(device)} onClick={() => send('Stop')}>Stop Paired Device</button>
      {tvRemote && ['Previous', 'Rotate', 'Next'].map(a => <button key={a} className={button} onClick={() => send(a)}>{a}</button>)}
    </div>}
    {confirmStop && <div role="dialog" aria-modal="true" aria-label="Confirm Stop Paired Device" className="rounded-xl border border-[#EF4444] bg-[#0A1829] p-4 space-y-3">
      <p className="text-sky-100">Stop The Paired Camera Or Viewer Now?</p>
      <div className={row}>
        <button type="button" className={button} onClick={() => setConfirmStop(false)}>Cancel</button>
        <button type="button" className={button + ' !bg-red-900'} onClick={() => send('Stop', undefined, true)}>Stop Now</button>
      </div>
    </div>}
    {(tv || remote && tvRemote && linked) && <details>
      <summary className="cursor-pointer py-3 text-sky-100">TV Controls</summary>
      <div className={row}>{panels.map((a, i) => <button key={a} className={button} aria-pressed={tv ? panel === i : undefined} onClick={() => send(a)}>{a}</button>)}</div>
      {remote && <p className="text-xl tabular-nums">{remoteDone ? 'Levels Complete' : levels ? levelText : format(left)} · {(levels ? segment && levels.clock.since!==null : running) ? 'Running' : 'Stopped'}</p>}
      <details>
        <summary className="cursor-pointer py-3">Use Tournament Levels From Game Night</summary>
        <label>Timing Code<input className="block w-full rounded-lg p-3 bg-slate-950" value={code} maxLength={12}
          placeholder="180-10-0" onChange={e=>{setCode(e.target.value);markInvalid(false);}}/></label>
        <button className={button} onClick={()=>{
          if (!receiveLevels(code.trim(),false)) {markInvalid(true);return;}
          send('Levels',code.trim()); setCode(''); markInvalid(false);
        }}>Replace Timer With Paused Levels</button>
        {invalid && <p role="alert">Check The Timing Code In Game Night.</p>}
      </details>
      <p className="py-3">Manual Level Timer · Choosing Minutes Replaces The Schedule</p>
      <div className={row}>
        {[5, 10, 15, 20, 30, 60].map(n => <button key={n} className={button} onClick={() => send('Timer', n)}>{n} Min</button>)}
        {['Start','Pause','Reset'].map(a => <button key={a} className={button} onClick={() => send(a)}>{a}</button>)}
      </div>
      <label className="block py-3">TV Message
        <input className="block w-full bg-slate-950 rounded-xl p-3" maxLength={120} value={draft} onChange={e => setDraft(e.target.value)} />
      </label>
      <button className={button} onClick={() => send('Message', draft)}>{draft.trim() ? 'Show On TV' : 'Clear TV Message'}</button>
    </details>}
  </section>;
}

export function ViewerAlerts({ group }) {
  const [Dialog, setDialog] = useState(null);
  const [message, setMessage] = useState('');
  async function open() {
    setMessage('Opening Alerts');
    try {
      const { AlertDialog } = await import('./HomeAlertPreferences');
      setDialog(() => AlertDialog);
      setMessage('');
    } catch { setMessage('Could Not Open Alerts. Try Again.'); }
  }
  return <div className="space-y-1">
    <button className={button} onClick={open} disabled={message === 'Opening Alerts'}>Notify Me When Live</button>
    <p className="text-sm text-sky-100">Enable Room Streaming In My Game Alerts And Save.</p>
    {message && <span role="status">{message}</span>}
    {Dialog && <Dialog groupId={group} mode="player" onClose={() => setDialog(null)} />}
  </div>;
}
