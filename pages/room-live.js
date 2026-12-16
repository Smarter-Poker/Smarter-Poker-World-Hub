import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { getFreshAccessToken } from '../src/lib/authUtils';

async function request(scope, action, consent = false) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to Smarter.Poker to open this room.');
  const response = await fetch('/api/live/room-camera', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ ...scope, action, consent }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not open the camera.');
  return result;
}

export default function RoomLive() {
  const router = useRouter();
  const { group, venue } = router.query;
  return <>
    <Head><title>Stream The Room | Smarter.Poker</title><meta name="robots" content="noindex" /></Head>
    {router.isReady && <Camera key={router.asPath} group={group} venue={venue} />}
  </>;
}

function Camera({ group, venue }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [state, setState] = useState('Loading');
  const [consent, setConsent] = useState(false);
  const [front, setFront] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [feedback, setFeedback] = useState('');
  const video = useRef(null);
  const session = useRef({});
  const scope = { group, venue };

  function close() {
    const old = session.current;
    session.current = {};
    old.track?.stop();
    if (video.current) video.current.srcObject = null;
    old.room?.removeAllListeners();
    old.room?.disconnect();
  }

  function stop(message = '') {
    close();
    setError(message);
    setConsent(false);
    setViewers(0);
    setState('Stopped');
  }

  async function inspect() {
    const current = session.current;
    setState('Loading');
    setError('');
    try {
      const next = await request(scope, 'inspect');
      if (current !== session.current) return;
      setInfo(next);
      setState(next.live ? 'Camera Live' : 'Camera Off');
    } catch (err) {
      if (current === session.current) stop(err.message);
    }
  }

  useEffect(() => {
    inspect();
    function leave() { stop(); }
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      close();
    };
  }, []); // The page is keyed to the full route, including the room.

  async function endRemote() {
    if (!window.confirm('Stop this broadcast for everyone, including the camera device?')) return;
    const current = session.current;
    setState('Stopping Camera');
    try {
      await request({ ...scope, session: info.session }, 'stop');
      if (current === session.current) stop();
    } catch {
      if (current === session.current) stop('Camera stop unconfirmed. Refresh status or stop at the source.');
    }
  }

  async function preview() {
    const current = session.current;
    setState('Opening Camera');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: front ? 'user' : 'environment' },
          width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
      });
      const [track] = stream.getVideoTracks();
      if (current !== session.current) return track.stop();
      current.track = track;
      track.onended = () => { if (current === session.current) stop('Camera disconnected.'); };
      video.current.srcObject = stream;
      await video.current.play();
      if (current === session.current) setState('Private Preview');
    } catch {
      if (current === session.current) stop('Check your camera permissions and try again.');
    }
  }

  async function connect(publish) {
    const current = session.current;
    if (current.connecting) return;
    current.connecting = true;
    setState('Connecting');
    try {
      const [{ Room, RoomEvent, Track }, auth] = await Promise.all([
        import('livekit-client'), request(scope, publish ? 'publish' : 'watch', consent),
      ]);
      if (current !== session.current) return;
      const room = new Room({ adaptiveStream: true, dynacast: true });
      current.room = room;
      const update = () => setViewers(room.remoteParticipants.size);
      room.on(RoomEvent.Disconnected, () => stop('Connection ended.'));
      room.on(RoomEvent.Reconnecting, () => setState('Reconnecting'));
      room.on(RoomEvent.Reconnected, () => setState(publish ? 'Broadcasting' : 'Watching'));
      if (publish) {
        room.on(RoomEvent.ParticipantConnected, update);
        room.on(RoomEvent.ParticipantDisconnected, update);
      } else {
        room.on(RoomEvent.TrackSubscribed, (track, _, participant) => {
          if (participant.identity !== 'camera' || track.kind !== 'video') return;
          track.attach(video.current);
          setState('Watching');
        });
        room.on(RoomEvent.TrackUnsubscribed, () => stop('Camera stopped.'));
        room.on(RoomEvent.ParticipantDisconnected, p => {
          if (p.identity === 'camera') stop('Camera stopped.');
        });
      }
      await room.connect(auth.url, auth.token);
      if (current !== session.current) return room.disconnect();
      if (publish) {
        await room.localParticipant.publishTrack(current.track, { name: 'room', source: Track.Source.Camera, simulcast: true });
        if (current === session.current) setState('Broadcasting');
      } else if (!room.remoteParticipants.has('camera')) stop('Camera stopped.');
    } catch (err) {
      if (current === session.current) stop(err.message || 'Could not connect.');
    }
  }

  const idle = state === 'Camera Live' || state === 'Camera Off' || state === 'Stopped';
  const key = 'min-h-12 rounded-xl px-5 py-3 font-semibold border border-slate-500 bg-slate-800 disabled:opacity-50';
  return <main className="min-h-screen bg-[#050e1b] text-white px-4 pt-8 pb-32">
    <section className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-slate-500 bg-[#0a1d35] p-5 shadow-xl">
      <p className="text-xs uppercase tracking-widest text-sky-200">Smarter.Poker / Room Camera</p>
      <h1 className="text-2xl font-bold">{info?.title || 'Stream The Room'}</h1>
      {info && <p className="text-sky-100">{info.audience} · Video Only</p>}
      <video className="w-full aspect-video rounded-xl bg-black object-contain" ref={video} autoPlay muted playsInline />
      <p aria-live="polite">{state}{state === 'Broadcasting' && ' · ' + viewers + ' Watching'}</p>
      {error && <p role="alert">{error}</p>}
      {error.startsWith('Sign in') && <a className="block underline text-sky-200" href={`/auth/login?redirect=${encodeURIComponent('/room-live?' + (group ? 'group=' + encodeURIComponent(group) : 'venue=' + encodeURIComponent(venue)))}`}>Sign In To Watch</a>}
      <div className="flex flex-wrap gap-3">
        {state === 'Camera Off' && info.host && <>
          <select aria-label="Preferred Camera" className={key} value={front ? 'front' : 'rear'} onChange={e => setFront(e.target.value === 'front')}>
            <option value="rear">Rear Camera</option><option value="front">Front Camera</option>
          </select>
          <button className={key} onClick={preview}>Preview Camera</button>
        </>}
        {state === 'Private Preview' && <>
          <label className="flex gap-3 items-start">
            <input type="checkbox" className="mt-1 w-5 h-5 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
            I Have Permission To Film Everyone In View And Share With This Audience. Cards, Addresses And Private Details Are Out Of View.
          </label>
          <button disabled={!consent} className={key + ' !bg-blue-700'} onClick={() => connect(true)}>Go Live</button>
        </>}
        {state === 'Camera Live' && <button className={key} onClick={() => connect(false)}>Watch Live</button>}
        {state === 'Camera Live' && info.host && <button className={key + ' !bg-red-900'} onClick={endRemote}>End Broadcast</button>}
        {idle && <button className={key} onClick={inspect}>Refresh Status</button>}
        {!idle && state !== 'Loading' && state !== 'Stopping Camera' && <button className={key + ' !bg-red-900'} onClick={() => stop()}>Stop Now</button>}
        {state === 'Broadcasting' && <button className={key} onClick={async () => {
          try { await navigator.clipboard.writeText(window.location.href); setFeedback('Link copied.'); }
          catch { setFeedback('Copy the address from your browser.'); }
        }}>Copy Viewer Link</button>}
      </div>
      {state === 'Broadcasting' && <p role="status">{feedback}</p>}
      <button className="underline text-sky-200 py-2" onClick={() => window.history.back()}>Back</button>
    </section>
  </main>;
}
