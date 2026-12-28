import { RoomCompanion, CameraHealth, ViewerAlerts } from '../src/components/home-games/RoomCompanion';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { bufferedCamera, cameraConstraints, readFloor } from '../src/lib/roomCameraMedia.mjs';
import { getAuthUserId, getFreshAccessToken } from '../src/lib/authUtils';
import { createThrottleGate, retryAfterMs } from '../src/lib/retryAfter.mjs';

async function request(scope, action, consent = false) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      send(scope, action, consent, controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Could Not Confirm Camera Access. Please Try Again.'));
        }, 12000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

// What a failed request means for the page. Read the status, never the words:
// the Sign In link once depended on the message's capitals and vanished when
// the copy was title-cased. An answer the server never gave (no status), 408,
// 429 and 5xx may pass, so status checks go on; 401 and 403 are decisions.
function failureOf(err) {
  return {
    signIn: err.status === 401,
    retry: err.retry === true || !err.status || err.status === 408 || err.status === 429 || err.status >= 500,
  };
}

async function send(scope, action, consent, signal) {
  const token = await getFreshAccessToken();
  // An account still stored here with no fresh token may only be a failed
  // refresh. Offer the sign-in, and keep checking.
  if (!token) throw Object.assign(new Error('Sign In To Smarter.Poker To Open This Room.'),
    { status: 401, retry: Boolean(getAuthUserId()) });
  const response = await fetch('/api/live/room-camera', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ ...scope, action, consent }),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Could Not Open The Camera.'), {
    status: response.status,
    // A refused check counts against the same allowance, so the next one waits
    // as long as the server said.
    waitMs: response.status === 429 ? retryAfterMs(response, result) : 0,
  });
  return result;
}

// A broadcast asks every 15 seconds whether it may go on: about a thousand
// times on a four hour night. One answer lost to a weak signal or a busy
// server used to end it for everyone. An answer that may still come is waited
// for this long; an answer that refuses ends the session at once, always.
const ACCESS_GRACE_MS = 90000;

export default function RoomLive() {
  const router = useRouter();
  const { group, venue, mode } = router.query;
  return <>
    <Head><title>Stream The Room | Smarter.Poker</title><meta name="robots" content="noindex" /></Head>
    {/* One session per room and role. Keyed by the address, any later query or
        #hash change would have restarted a live broadcast. */}
    {router.isReady && <Camera key={[mode, group, venue].join('|')} mode={['tv', 'camera', 'remote'].includes(mode) ? mode : undefined} group={group} venue={venue} />}
  </>;
}

function Camera({ group, venue, mode }) {
  const tv = mode === 'tv';
  const dedicated = mode === 'camera';
  const remote = mode === 'remote';
  const base = '/room-live?' + (group ? 'group=' + encodeURIComponent(group) : 'venue=' + encodeURIComponent(venue));
  const [orientation, setOrientation] = useState('auto');
  const [mask, setMask] = useState(false);
  const [power, setPower] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [backup, setBackup] = useState(false);
  const [minutes, setMinutes] = useState(120);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [failure, setFailure] = useState(null);
  const [checks] = useState(() => createThrottleGate());
  const [state, setState] = useState('Loading');
  const [consent, setConsent] = useState(false);
  const [front, setFront] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [accessNote, setAccessNote] = useState('');
  const [cameras, setCameras] = useState([]);
  const [swapping, setSwapping] = useState(false);
  const [second, setSecond] = useState(false);
  const [saver, setSaver] = useState(false);
  const [membersOnly, setMembersOnly] = useState(true);
  const [delay, setDelay] = useState(0);
  const [angles, setAngles] = useState([]);
  const [angle, setAngle] = useState(1);
  const [quality, setQuality] = useState('');
  const [size, setSize] = useState('');
  const [remoteDelay, setRemoteDelay] = useState(0);
  const [floor, setFloor] = useState(null);
  const [alertStatus, setAlertStatus] = useState('');
  const [canPip, setCanPip] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const secondary = useRef(null);
  const stage = useRef(null);
  const video = useRef(null);
  const session = useRef({});
  const scope = { group, venue };
  // What this device has. null until the browser has answered.
  const [device, setDevice] = useState(null);
  const offered = useRef(false);
  const page = useRef(null);
  const [windowed, setWindowed] = useState(false);
  const [sheet, setSheet] = useState(false);

  function close() {
    const old = session.current;
    clearTimeout(old.connectTimer);
    clearTimeout(old.endTimer);
    clearTimeout(old.recoveryTimer);
    session.current = {};
    old.room?.removeAllListeners();
    old.buffers?.forEach(buffer => buffer.dispose());
    old.track?.stop();
    old.second?.stop();
    if (video.current) old.attached?.detach(video.current);
    if (secondary.current) secondary.current.srcObject = null;
    if (video.current) video.current.srcObject = null;
    old.room?.disconnect();
  }

  function stop(message = '', err = null) {
    close();
    setError(message);
    checks.close(err?.waitMs);
    setFailure(err && failureOf(err));
    setConsent(false);
    setPaused(false);
    setBackup(false);
    setViewers(0);
    setSecond(false);
    setSwapping(false);
    setAngles([]);
    setAngle(1);
    setQuality('');
    setSize('');
    setAlertStatus('');
    setFeedback('');
    setAccessNote('');
    setFloor(null);
    setState('Stopped');
  }

  async function inspect() {
    close();
    const current = session.current;
    setState('Loading');
    setError('');
    setFailure(null);
    try {
      const next = await request(scope, 'inspect');
      if (current !== session.current) return;
      setInfo(next);
      setState(next.live ? 'Camera Live' : 'Camera Off');
    } catch (err) {
      if (current === session.current) { setInfo(null); stop(err.message, err); }
    }
  }

  useEffect(() => {
    inspect();
    // A camera is listed before permission is granted; only its label is withheld.
    const touch = Boolean(navigator.maxTouchPoints > 0 && window.matchMedia?.('(pointer: coarse)').matches);
    Promise.resolve(navigator.mediaDevices?.enumerateDevices?.()).then(
      list => setDevice({ touch, camera: Array.isArray(list) ? list.some(d => d.kind === 'videoinput') : null }),
      () => setDevice({ touch, camera: null }));
    if (navigator.connection?.saveData || /^(slow-)?2g$/.test(navigator.connection?.effectiveType)) setSaver(true);
    setCanPip(Boolean(document.pictureInPictureEnabled && video.current?.requestPictureInPicture));
    setCanExpand(Boolean(stage.current?.requestFullscreen || video.current?.webkitEnterFullscreen));
    function leave() { stop(); }
    function protect() {
      if (dedicated && document.hidden && session.current.capturing) stop('Camera Stopped When The Page Was Hidden.');
    }
    document.addEventListener('visibilitychange', protect);
    function restore(event) { if (event.persisted) inspect(); }
    window.addEventListener('pageshow', restore);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', protect);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('pagehide', leave);
      close();
    };
  }, []); // The page is keyed to the full route, including the room.

  const visibleFeed = state === 'Watching' || state === 'Broadcasting';
  async function updateFloor(current) {
    if ((!current.room && !tv) || current.reading || document.hidden) return;
    current.reading = true;
    try {
      const summary = await readFloor(scope, getAuthUserId(), tv);
      if (current === session.current) setFloor(summary);
    } catch {
      if (current === session.current) setFloor(null);
    } finally { current.reading = false; }
  }

  useEffect(() => {
    if (visibleFeed || tv && info?.host) updateFloor(session.current);
  }, [visibleFeed, tv, info]);

  async function notify(current, first = false) {
    if (current !== session.current || !group || !current.binding?.publisher || current.notifying) return;
    current.notifying = true;
    current.awaitingTrack = false;
    setAlertStatus('Sending');
    try {
      const { total, binding } = await request({ ...scope, ...current.binding }, 'announce');
      refreshPermission(current, { binding });
      if (current === session.current) setAlertStatus('Alerts Queued: ' + total);
    } catch (err) {
      if (current !== session.current) return;
      current.awaitingTrack = first && err.status === 409;
      setAlertStatus(current.awaitingTrack ? 'Waiting For Video Confirmation' : 'Unavailable');
    } finally { current.notifying = false; }
  }

  // Observe only while the camera page is open. A status change cannot turn on
  // hardware, publish, or start playback. An active session must keep access.
  const idle = state === 'Camera Live' || state === 'Camera Off' || state === 'Stopped';
  const active = ['Broadcasting', 'Watching', 'Reconnecting', 'Connecting'].includes(state);
  const observeIdle = idle && Boolean(info);
  // Dan, 2026-12-22: a host who opens Stream The Room on a phone, tablet or
  // computer that has a camera sees that camera at once, as a private preview.
  // Nothing is sent: Go Live still needs the filming consent. Decided once,
  // on the first answer, so a later status change never turns on hardware.
  useEffect(() => {
    if (offered.current || state === 'Loading' || !device) return;
    offered.current = true;
    if (state === 'Camera Off' && info?.host && !tv && !remote && device.camera) preview();
  }, [state, device, info]);
  useEffect(() => {
    if (!observeIdle && !active) {
      // A network failure clears sensitive details. Coming online can
      // re-open status only, never resume video or turn the camera on.
      if (state !== 'Stopped') return;
      const online = () => { if (checks.isOpen()) inspect(); };
      window.addEventListener('online', online);
      // One failed check must not end the checks: a wall TV has nobody there to
      // press Refresh. Private details stay cleared until a check succeeds.
      const current = session.current;
      let disposed = false;
      let pending = false;
      async function recheck() {
        if (pending || disposed || document.hidden || !checks.isOpen() || current !== session.current) return;
        pending = true;
        try {
          const next = await request(scope, 'inspect');
          if (disposed || current !== session.current) return;
          setFailure(null);
          setError('');
          setInfo(next);
          setState(next.live ? 'Camera Live' : 'Camera Off');
        } catch (err) {
          if (!disposed && current === session.current) {
            checks.close(err.waitMs);
            setError(err.message);
            setFailure(failureOf(err));
          }
        } finally { pending = false; }
      }
      const timer = failure?.retry ? window.setInterval(recheck, 8000) : null;
      return () => {
        disposed = true;
        if (timer) window.clearInterval(timer);
        window.removeEventListener('online', online);
      };
    }
    const current = session.current;
    let disposed = false;
    let pending = false;
    async function observe() {
      if (pending || disposed || current !== session.current) return;
      if (observeIdle && (document.hidden || current.connecting)) return;
      if (active && (!current.binding || current.recovering || current.resuming || !checks.isOpen())) return;
      const authority = current.authority;
      pending = true;
      try {
        const next = active
          ? await request({ ...scope, ...current.binding }, 'access')
          : await request(scope, 'inspect');
        if (disposed || current !== session.current || authority !== current.authority) return;
        if (active) {
          if (current.unanswered) setAccessNote('');
          current.unanswered = 0;
          refreshPermission(current, next);
          if (mode && info?.host && !next.host) { setInfo(null); stop('Host Access Changed.'); return; }
          if (current.binding.publisher && current.restricted) permit(current, next.allowed);
          if (current.awaitingTrack) notify(current);
          updateFloor(current);
        } else {
          setInfo(next);
          setError('');
          setFailure(null);
          setState(next.live ? 'Camera Live' : 'Camera Off');
        }
      } catch (err) {
        if (!disposed && current === session.current && authority === current.authority) {
          if (active && failureOf(err).retry) {
            current.unanswered ||= Date.now();
            if (Date.now() - current.unanswered < ACCESS_GRACE_MS) {
              checks.close(err.waitMs);
              setAccessNote('Connection Is Weak. Checking Access Again.');
              return;
            }
          }
          setInfo(null);
          stop(err.message, err);
        }
      } finally { pending = false; }
    }
    const timer = window.setInterval(observe, active ? 15000 : 8000);
    const resume = () => { if (!document.hidden) observe(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [observeIdle, active, idle, failure?.retry]);

  function permit(current, allowed) {
    if (!Array.isArray(allowed)) throw new Error('Could Not Verify The Approved Audience.');
    const key = allowed.join(',');
    if (current.permissions === key) return;
    current.room.localParticipant.setTrackSubscriptionPermissions(false,
      allowed.map(participantIdentity => ({ participantIdentity, allowAll: true })));
    current.permissions = key;
  }

  async function endRemote() {
    if (!window.confirm('Stop This Broadcast For Everyone, Including The Camera Device?')) return;
    close();
    const current = session.current;
    setState('Stopping Camera');
    try {
      await request({ ...scope, session: info.session }, 'stop');
      if (current === session.current) stop();
    } catch {
      if (current === session.current) stop('Camera Stop Unconfirmed. Refresh Status Or Stop At The Source.');
    }
  }

  function hold(current, blocked) {
    // A silent black frame replaces the live view. Keep room and viewer
    // permissions intact. Delayed outputs stay black until a fresh frame.
    current.buffers?.forEach(buffer => buffer.hold(blocked));
    for (const track of [current.track, current.second]) {
      if (track) track.enabled = !blocked;
    }
  }

  function pauseCamera() {
    const current = session.current;
    current.paused = true;
    hold(current, true);
    setPaused(true);
    setConsent(false);
  }

  function refreshPermission(current, next) {
    if (current.binding.publisher && !current.binding.games && next.binding?.publisher &&
        next.binding.session === current.binding.session && next.binding.games?.length) current.binding = next.binding;
  }

  async function withdraw() {
    const withdrawal = session.current.withdrawal || info?.withdrawal;
    if (withdrawing || !withdrawal || !window.confirm('I Am In View And Withdraw Permission To Film Me. Stop This Broadcast For Everyone?')) return;
    setWithdrawing(true);
    try {
      await request({ ...scope, withdrawal, inView: true }, 'withdraw');
      stop();
      setWithdrawn(true);
    } catch (err) {
      setError(err.message + ' Ask The Host To Stop Filming Now.');
    } finally { setWithdrawing(false); }
  }

  async function resumeCamera() {
    const current = session.current;
    if (!consent || !current.paused || current.resuming || current.recovering) return;
    current.authority = {};
    current.resuming = true;
    try {
      const next = await request({ ...scope, ...current.binding }, 'access');
      if (current !== session.current || current.recovering) return;
      refreshPermission(current, next);
      if (!next.host) return stop('Host Access Changed.');
      if (current.restricted) permit(current, next.allowed);
      current.paused = false;
      hold(current, false);
      setPaused(false);
    } catch { if (current === session.current) stop('Could Not Verify Camera Access.'); }
    finally { current.resuming = false; }
  }

  async function handoff() {
    const current = session.current;
    if (!backup || !consent || current.transferring || !info.session) return;
    if (!window.confirm('End The Current Broadcast? Viewers Must Rejoin. This Phone Stays Private Until You Press Go Live.')) return;
    current.transferring = true;
    setSwapping(true);
    try {
      await request({ ...scope, session: info.session }, 'stop');
      if (current !== session.current) return;
      setBackup(false);
      setFeedback('Previous Camera Stopped. Start This Camera When Ready.');
    } catch { if (current === session.current) stop('Camera Change Unconfirmed. Check The Room Before Starting.'); }
    finally { if (current === session.current) setSwapping(false); }
  }

  async function preview() {
    close();
    const current = session.current;
    setBackup(state === 'Camera Live');
    setConsent(false);
    current.capturing = true;
    current.endTimer = setTimeout(() => {
      if (current === session.current) stop('Private Preview Timed Out.');
    }, 300000);
    setState('Opening Camera');
    try {
      current.portrait = orientation === 'portrait' || orientation === 'auto' && Boolean(window.matchMedia?.('(orientation: portrait)').matches);
      const stream = await navigator.mediaDevices.getUserMedia(cameraConstraints({ front, saver, delay, power, portrait: current.portrait }));
      const [track] = stream.getVideoTracks();
      if (current !== session.current) return track.stop();
      current.track = track;
      track.onended = () => { if (current === session.current) stop('Camera Disconnected.'); };
      video.current.srcObject = stream;
      await video.current.play();
      if (current !== session.current) return;
      setState('Private Preview');
      const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
      if (current === session.current) setCameras((devices || []).filter(d => d.kind === 'videoinput' && d.deviceId));
    } catch {
      if (current === session.current) stop('Check Your Camera Permissions And Try Again.');
    }
  }

  async function switchCamera(device, extra = false) {
    const current = session.current;
    if (current.switching || !current.track || current.second && !extra) return;
    const live = state === 'Broadcasting';
    if (live && !window.confirm('Switch The Live View? Confirm Permission For Everyone In The New View First.')) return;
    current.switching = true;
    setSwapping(true);
    setError('');
    if (!live) setConsent(false);
    let candidate;
    try {
      if (extra && !device) {
        current.second?.stop();
        current.second = null;
        secondary.current.srcObject = null;
        setSecond(false);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia(cameraConstraints({ device, front: !front, saver, delay, power, portrait: current.portrait }));
      [candidate] = stream.getVideoTracks();
      if (session.current !== current) return;
      candidate.onended = () => { if (session.current === current) stop('Camera Disconnected.'); };
      if (live && !delay) await current.publication.track.replaceTrack(candidate, { userProvidedTrack: true });
      if (session.current !== current) return;
      const target = extra ? secondary.current : video.current;
      target.srcObject = stream;
      await target.play();
      if (session.current !== current) return;
      if (extra) {
        current.second?.stop();
        current.second = candidate;
        setSecond(true);
      } else {
        current.track.stop();
        current.track = candidate;
        setFront(candidate.getSettings?.().facingMode === 'user');
      }
      candidate = null;
    } catch {
      if (session.current === current) {
        if (live || current.track.readyState === 'ended') stop('Camera Change Failed. Broadcast Stopped.');
        else setError('Camera Unavailable. This Device May Only Support One Camera At A Time.');
      }
    } finally {
      candidate?.stop();
      current.switching = false;
      if (session.current === current) setSwapping(false);
    }
  }

  function choose(current, index) {
    const item = current.feeds?.get(index);
    if (!item || current !== session.current) return;
    current.attached?.detach(video.current);
    current.attached = item.track;
    current.attached.attach(video.current);
    setRemoteDelay(item.delay);
    setAngle(index);
    setState('Watching');
    if (tv) stage.current?.scrollIntoView?.({ block: 'center' });
  }

  async function connect(publish) {
    if (session.current.connecting || session.current.switching) return;
    if (!publish) close();
    const current = session.current;
    current.connectTimer = setTimeout(() => {
      if (current === session.current) stop('Camera Connection Timed Out. Please Try Again.');
    }, 30000 + (publish ? delay * 1000 : 0));
    current.connecting = true;
    try {
      let inputs = [current.track, current.second].filter(Boolean);
      if (publish && mask && !delay) return stop('A Privacy Mask Requires Delayed Video.');
      if (publish && delay) {
        setState('Buffering');
        current.buffers = [];
        for (const source of inputs.map((_, i) => i ? secondary.current : video.current)) {
          const buffer = bufferedCamera(source, delay, msg => { if (session.current === current) stop(msg); }, mask);
          current.buffers.push(buffer);
          buffer.firstFrame.catch(() => {}); // stop can discard a partial set
        }
        inputs = await Promise.all(current.buffers.map(b => b.firstFrame));
        if (current !== session.current) return;
      }
      setState('Connecting');
      const [{ Room, RoomEvent, Track }, auth] = await Promise.all([
        import('livekit-client'), request({ ...scope, membersOnly: !!venue && membersOnly }, publish ? 'publish' : 'watch', consent),
      ]);
      if (current !== session.current) return;
      const room = new Room({ adaptiveStream: saver ? { pixelDensity: 0.25 } : true, dynacast: true });
      current.room = room;
      current.binding = auth.binding;
      current.withdrawal = auth.withdrawal;
      current.restricted = Boolean(group || (venue && membersOnly));
      if (!current.binding) throw new Error('Could Not Verify This Camera Session.');
      const update = () => setViewers(publish ? room.remoteParticipants.size
        : room.remoteParticipants.size + 1 - Number(room.remoteParticipants.has('camera')));
      room.on(RoomEvent.ParticipantConnected, update);
      room.on(RoomEvent.ParticipantDisconnected, update);
      room.on(RoomEvent.ConnectionQualityChanged, (level, person) => {
        if (person === room.localParticipant) setQuality(String(level));
      });
      room.on(RoomEvent.Disconnected, () => stop('Connection ended.'));
      // The SDK unwinds a full reconnect by reporting every track unsubscribed
      // and every participant gone, all before it says Reconnecting. Decide once
      // that event has had its turn: a reconnect is not a camera that stopped.
      function cameraGone() {
        setTimeout(() => {
          if (current !== session.current || current.recovering) return;
          if (!current.feeds.size || !room.remoteParticipants.has('camera')) stop('Camera Stopped.');
        }, 0);
      }
      function recovering() {
        if (current !== session.current) return;
        current.authority = {};
        current.recovering = current.authority;
        if (publish) hold(current, true);
        setState('Reconnecting');
        current.recoveryTimer ??= setTimeout(() => {
          if (current === session.current) stop('Recovery Timed Out. Reopen The Camera.');
        }, 45000);
      }
      room.on(RoomEvent.Reconnecting, recovering);
      room.on(RoomEvent.SignalReconnecting, recovering);
      room.on(RoomEvent.Reconnected, async () => {
        if (current !== session.current) return;
        const recovery = current.recovering;
        try {
          // The first request on a line that just came back is the likeliest to
          // be lost. Ask until there is an answer; the recovery timer ends it,
          // and a broadcast stays black until access is confirmed.
          let next;
          while (!next) {
            try { next = await request({ ...scope, ...current.binding }, 'access'); }
            catch (err) {
              if (!failureOf(err).retry) throw err;
              await new Promise(done => setTimeout(done, Math.max(2000, err.waitMs || 0)));
            }
            if (current !== session.current || current.recovering !== recovery) return;
          }
          current.unanswered = 0;
          setAccessNote('');
          refreshPermission(current, next);
          if (publish && current.restricted) {
            current.permissions = undefined;
            permit(current, next.allowed);
          }
          current.recovering = null;
          if (publish && !current.paused) hold(current, false);
          if (publish || current.attached) {
            clearTimeout(current.recoveryTimer);
            current.recoveryTimer = null;
          }
        } catch {
          if (current === session.current) stop('Camera access could not be restored.');
          return;
        }
        // Back in the room and the camera is not: it stopped while we were away.
        if (!publish && !room.remoteParticipants.has('camera')) return stop('Camera Stopped.');
        if (!publish && !current.attached && current.feeds.size) {
          choose(current, current.feeds.keys().next().value);
          clearTimeout(current.recoveryTimer);
          current.recoveryTimer = null;
        }
        update();
        setState(publish ? 'Broadcasting' : current.attached ? 'Watching' : 'Connecting');
        if (current.awaitingTrack) notify(current);
      });
      if (!publish) {
        current.feeds = new Map();
        room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          if (participant.identity !== 'camera' || track.kind !== 'video' || current !== session.current) return;
          const [label, lag] = String(publication.trackName).split(':');
          const index = label === 'second' ? 2 : 1;
          current.feeds.set(index, { track, delay: Number(lag) || 0 });
          setAngles([...current.feeds.keys()].sort());
          clearTimeout(current.connectTimer);
          if (!current.recovering) {
            clearTimeout(current.recoveryTimer);
            current.recoveryTimer = null;
            if (!current.attached) choose(current, index);
          }
        });
        room.on(RoomEvent.TrackUnsubscribed, track => {
          for (const [index, item] of current.feeds) {
            if (item.track === track) current.feeds.delete(index);
          }
          if (!current.feeds.size) {
            current.attached?.detach(video.current);
            current.attached = null;
            return cameraGone();
          }
          setAngles([...current.feeds.keys()]);
          if (current.attached === track) choose(current, current.feeds.keys().next().value);
        });
        room.on(RoomEvent.ParticipantDisconnected, p => {
          if (p.identity === 'camera') cameraGone();
        });
      }
      await room.connect(auth.url, auth.token);
      if (current !== session.current) return room.disconnect();
      update();
      if (publish) {
        if (current.restricted && current.permissions === undefined) permit(current, auth.allowed);
        for (const [index, track] of inputs.entries()) {
          const publication = await room.localParticipant.publishTrack(track, {
            name: (index ? 'second' : 'room') + ':' + delay, source: Track.Source.Camera,
            simulcast: !saver && !power, ...(saver || power ? { videoEncoding: { maxBitrate: 350000, maxFramerate: 12 } } : {}),
          });
          if (current !== session.current) return;
          if (!index) current.publication = publication;
        }
        clearTimeout(current.connectTimer);
        clearTimeout(current.endTimer);
        current.started = Date.now();
        current.ends = current.started + minutes * 60000;
        current.endTimer = setTimeout(() => {
          if (current === session.current) stop('Camera Stopped At The Selected Time Limit.');
        }, minutes * 60000);
        setState('Broadcasting');
        if (group) notify(current, true);
      } else if (!room.remoteParticipants.has('camera')) stop('Camera Stopped.');
    } catch (err) {
      if (current === session.current) stop(err.message || 'Could Not Connect.', err);
    }
  }

  async function expand() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (page.current.requestFullscreen) await page.current.requestFullscreen();
      else video.current.webkitEnterFullscreen();
    } catch { setError('Full Screen Unavailable On This Device.'); }
  }

  // The page already fills the window. A tap may also hide the browser's own
  // bars where the device allows it (an iPhone does not); never an error.
  function fillScreen() {
    if (!windowed && !document.fullscreenElement) page.current?.requestFullscreen?.()?.catch?.(() => {});
  }

  async function pictureInPicture() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.current.requestPictureInPicture();
    } catch { setError('Picture In Picture Unavailable On This Device.'); }
  }

  const key = 'sd-button max-w-full disabled:opacity-50';
  const button = key + ' text-sm';
  const chosen = session.current.track?.getSettings?.().deviceId;
  const masked = mask && session.current.capturing ? 'inset(0 0 50% 0)' : undefined;
  const hostInput = state === 'Private Preview' || state === 'Broadcasting';
  const choosingAudience = !group && info?.host && !tv && !remote &&
    (state === 'Camera Off' || dedicated && state === 'Camera Live' || !idle && state !== 'Watching' && session.current.capturing);
  const ownAudience = membersOnly ? 'Active Venue Members And Managers Only' : 'All Signed-In Viewers';
  const lag = state === 'Watching' ? remoteDelay : delay;
  // Read when the broadcast starts, so they can be set before or during the preview.
  const liveSettings = <>
    <button className={key} aria-pressed={mask} onClick={() => { setMask(!mask); if (!mask && !delay) setDelay(5); }}>
      {mask ? 'Lower Half Hidden' : 'Hide Lower Half'}
    </button>
    {mask && <p className="text-sm">Both Cameras Hide The Lower Half Before Transmission. Requires At Least Five Seconds Of Delay. Check For Cards And Private Details Above The Mask.</p>}
    <select aria-label="Stop Camera After" className={key} value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
      {[15, 30, 60, 120, 240, 480].map(n => <option key={n} value={n}>Stop After {n} Minutes</option>)}
    </select>
    {venue && <select aria-label="Who Can Watch" className={key} value={membersOnly ? 'members' : 'signed'}
      onChange={e => setMembersOnly(e.target.value === 'members')}>
      <option value="signed">All Signed-In Viewers</option><option value="members">Active Members And Managers</option>
    </select>}
    <select aria-label="Video Delay" className={key} value={delay} onChange={e => setDelay(Number(e.target.value))}>
      <option disabled={mask} value="0">No Video Delay</option>{[5, 15, 30].map(n => <option key={n} value={n}>{n} Second Delay</option>)}
    </select>
  </>;
  // Dan, 2026-12-23: the camera opens in full screen, not in part of a page.
  // Everything else moves into bars over the picture and a panel behind Options.
  // The picture is fitted, never cropped: the host must see all that viewers
  // will see before confirming that cards and private details are out of view.
  const filled = !tv && !remote && !windowed && !idle && !['Loading', 'Stopping Camera'].includes(state);
  useEffect(() => {
    if (idle && !tv && !remote) { setSheet(false); if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); }
  }, [idle]);
  // A paused camera is resumed from the panel, so the panel stays open for it.
  const panel = sheet || paused;
  const launch = state === 'Private Preview' && <>
    <label className="flex gap-3 items-start text-sm">
      <input type="checkbox" className="mt-1 w-5 h-5 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
      I Have Permission To Film Everyone In View And Share With This Audience. Cards, Addresses And Private Details Are Out Of View.
    </label>
    {backup ? <button disabled={!consent || swapping} className={key} onClick={handoff}>End Previous Broadcast</button> :
      <button disabled={!consent || swapping} className={key + ' sd-primary' + (filled ? ' flex-1' : '')} onClick={() => { fillScreen(); connect(true); }}>Go Live</button>}
  </>;
  const overlay = floor && <div className="space-y-2 text-sm">
    <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold tabular-nums">
      <span>{floor.tables} Running</span><span>{floor.seated} Seated</span>
      <span>{floor.open} Open Seats</span><span>{floor.waiting} Waiting</span>
    </div>
    {floor.games.length > 0 && <div>{floor.games.join(' · ')}</div>}
  </div>;
  const bar = 'absolute inset-x-0 z-20 px-3 text-white break-words';
  return <main ref={page} data-camera-view={filled ? 'full' : 'page'}
    className={filled ? 'smarterdesign fixed inset-0 z-[2147483000] h-[100dvh] overflow-hidden bg-black text-white' : 'smarterdesign min-h-screen bg-[#050e1b] text-white px-4 pt-8 pb-32'}>
    <section className={filled ? 'contents' : 'sd-panel mx-auto max-w-4xl space-y-4 break-words'}>
      <div className={filled ? 'hidden' : 'space-y-4'}>
      <p className="text-xs uppercase tracking-widest text-sky-200">Smarter.Poker / Room Camera</p>
      <h1 className="text-2xl font-bold">{info?.title || 'Stream The Room'}</h1>
      {mode && info && !info.host && <p role="alert">Host Access Required For Device Controls</p>}
      {info?.host && (mode || idle) && <RoomCompanion key={JSON.stringify([base,mode,getAuthUserId()])}
        clockOwner={group && getAuthUserId()} mode={mode} base={base} floor={floor} title={info.title} local={device}
        authorize={ticket => ticket === null ? request({ ...scope, target: mode }, 'pair') : request({ ...scope, ticket }, 'remote')}
        activity={paused ? 'Paused' : state === 'Camera Live' ? 'Can Watch' : idle ? 'Ready' :
          visibleFeed ? state : state === 'Private Preview' ? 'Preview' : 'Connecting'}
        stop={() => { if (!idle) stop('Stopped By Paired Remote.'); }}
        watch={() => { if (state === 'Camera Live') connect(false); }} />}
      {dedicated && info?.host && <p>Dedicated Camera · Keep This Tab Visible. Hiding It Stops Capture.</p>}
      {info && <p className="text-sky-100">{choosingAudience ? ownAudience : info.audience} · Video Only</p>}
      </div>
      <div ref={stage} className={idle && (tv || remote) ? "hidden" : filled ? 'absolute inset-0 bg-black' : "relative overflow-hidden rounded-xl bg-black flex items-center justify-center"}>
        <video className={filled ? 'h-full w-full object-contain' : 'w-full object-contain'} ref={video} autoPlay muted playsInline
          style={filled ? { clipPath: masked } : { clipPath: masked, maxHeight: '100dvh', minHeight: 'min(22dvh,150px)', height: visibleFeed ? 'min(66dvh,560px)' : 'min(44dvh,380px)' }}
          onResize={e => setSize(e.target.videoWidth ? e.target.videoWidth + ' × ' + e.target.videoHeight : '')} />
        {cameras.length > 1 && <video style={{ clipPath: masked }} ref={secondary} autoPlay muted playsInline hidden={!second}
          className={(filled ? 'top-20' : 'top-2') + " absolute right-2 w-1/3 max-h-40 rounded-lg border border-slate-400 bg-black object-contain"} />}
        {visibleFeed && !filled && <>
          <div className="absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 p-2">
            <button className={button + ' !bg-slate-950/85'} aria-pressed={showOverlay} onClick={() => setShowOverlay(v => !v)}>
              {showOverlay ? 'Hide Info' : 'Show Info'}
            </button>
            {state === 'Broadcasting' && !paused && <button disabled={swapping} className={button} onClick={pauseCamera}>Privacy Pause</button>}
            {state === 'Broadcasting' && <button className={button + ' !bg-red-900'} onClick={() => stop()}>Stop Now</button>}
            {state === 'Watching' && canExpand && !windowed && <button className={button} onClick={expand}>Full Screen</button>}
          </div>
          {showOverlay && <div className="absolute inset-x-0 bottom-0 max-h-[55%] overflow-y-auto bg-slate-950/85 px-3 py-2 text-sm break-words">
            <div className="text-sky-100 font-semibold">{info?.title} · {paused ? 'Privacy Pause' : lag ? lag + 's Delay' : 'Live'} · Viewers: {viewers}</div>
            {overlay}
          </div>}
        </>}
      </div>
      {filled && <>
        <div className={bar + ' top-0 flex items-start justify-between gap-2 bg-gradient-to-b from-black/85 to-transparent pb-6'}
          style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <div className="min-w-0">
            <div className="font-bold truncate">{info?.title || 'Stream The Room'}</div>
            <div className="text-sm text-sky-100">{state === 'Private Preview' ? 'Only You Can See This' :
              state === 'Broadcasting' ? (paused ? 'Privacy Pause' : 'Live') + ' · ' + viewers + ' Watching' + (delay ? ' · ' + delay + 's Delay' : '') :
              state === 'Watching' ? viewers + ' Watching' + (lag ? ' · ' + lag + 's Delay' : '') : state}</div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button className={button} onClick={() => { setWindowed(true); setSheet(false); if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); }}>Exit Full Screen</button>
          </div>
        </div>
        <div className={bar + ' bottom-0 space-y-3 bg-gradient-to-t from-black/90 via-black/75 to-transparent pt-8'}
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
          {visibleFeed && showOverlay && !panel && overlay}
          {quality === 'poor' && <p role="status" className="text-sm">Weak Signal. Check Wi-Fi Or Stop And Restart With Data Saver.</p>}
          {accessNote && <p role="status" className="text-sm">{accessNote}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {!panel && launch}
            {state === 'Broadcasting' && !paused && <button disabled={swapping} className={button} onClick={pauseCamera}>Privacy Pause</button>}
            {!paused && <button className={button} aria-expanded={panel} onClick={() => setSheet(!sheet)}>{sheet ? 'Close Options' : 'Options'}</button>}
            <button className={button + ' !bg-red-900'} onClick={() => stop()}>Stop Now</button>
          </div>
        </div>
      </>}
      <div className={!filled ? 'space-y-4' : panel
        ? 'smarterdesign sd-panel absolute inset-x-2 bottom-24 z-30 max-h-[min(70dvh,calc(100dvh-11rem))] space-y-4 overflow-y-auto overscroll-contain !bg-[#071526] break-words' : 'hidden'}>
      <p aria-live="polite">{state}{visibleFeed && ' · ' + viewers + ' Watching'}</p>
      {state === 'Broadcasting' && <CameraHealth ends={session.current.ends} session={session.current} paused={paused} />}
      {state === 'Reconnecting' && <p role="status">Reconnecting And Rechecking Room Access.</p>}
      {state === 'Private Preview' && <p className="text-sm text-sky-100">{session.current.portrait ? 'Portrait Requested' : 'Landscape Requested'} · Confirm The Actual View Above. Preview Ends In Five Minutes.</p>}
      {state === 'Broadcasting' && paused && <div className="space-y-2">
        <p role="status">Privacy Pause · Viewers See Black. Unsent Video Was Discarded.</p>
        <label className="flex gap-2 items-start"><input className="w-5 h-5" type="checkbox" checked={consent}
          onChange={e => setConsent(e.target.checked)} /> Everyone In View Consents To Resume.</label>
        <button className={button} disabled={!consent} onClick={resumeCamera}>Resume Camera</button>
      </div>}
      {!filled && quality === 'poor' && <p role="status">Weak Signal. Check Wi-Fi Or Stop And Restart With Data Saver.</p>}
      {state === 'Buffering' && <p role="status">Preparing A {delay} Second Delay. Video Is Still Private.</p>}
      {(visibleFeed || state === 'Private Preview') && <p className="text-sm text-sky-200 capitalize">
        {[size, quality && 'Connection: ' + quality, saver ? 'Data Saver' : 'Adaptive Video'].filter(Boolean).join(' · ')}
      </p>}
      {observeIdle && <p className="text-sm text-sky-100">Camera Status Updates Automatically While This Page Is Open.</p>}
      {error && <p role="alert">{error}</p>}
      {failure?.signIn && <a className="block underline text-sky-200" href={`/auth/login?redirect=${encodeURIComponent('/room-live?' + (group ? 'group=' + encodeURIComponent(group) : 'venue=' + encodeURIComponent(venue)))}`}>Sign In To Watch</a>}
      {group && info?.host && !tv && !remote && <a href={'/hub/commander/home-games/' + encodeURIComponent(group) + '/manage?tab=members'}
        target="_blank" rel="noopener noreferrer" className={button}>Manage Viewer Approvals</a>}
      {group && !info && error === 'You Do Not Have Access To This Camera Action.' &&
        <a className={button} href="/hub/commander/home-games">Request To Join With A Code</a>}
      {group && info && <p className="text-sm">Silent Video Only. No Recording By Smarter.Poker. Viewers Could Capture Screens. Keep Hole Cards, Names And Addresses Out Of View.</p>}
      {withdrawn && <p role="status">You Withdrew Consent For The Previous Broadcast. Tell The Host Before Any New Broadcast.</p>}
      {group && info && !info.host && (state === 'Camera Live' || active) && (session.current.withdrawal || info.withdrawal) &&
        <button disabled={withdrawing} className={key + ' !bg-red-900'} onClick={withdraw}>Withdraw Filming Consent</button>}
      {group && info && !info.host && !tv && <ViewerAlerts group={group} />}
      {idle && info?.host && !tv && !remote && <details>
        <summary className="cursor-pointer py-3 text-sky-100">Mounting And Backup Tips</summary>
        <p>Mount Above The Room, Away From Cards And Screens. Check Every Angle. Connect Power And Keep The Phone Cool. Use Data Saver To Reduce Battery And Network Use.</p>
        <p>For A Handoff, Open Dedicated Camera On A Second Host Phone. Preview First. Ending A Broadcast Disconnects Viewers. Allow Up To 45 Seconds After A Recent Start.</p>
      </details>}
      <div className="flex flex-wrap gap-3">
        {(state === 'Camera Live' || !tv && !remote && state === 'Camera Off' && info.host) &&
          <button className={button} aria-pressed={saver} onClick={() => setSaver(!saver)}>
            {saver ? 'Data Saver On' : 'Data Saver Off'}
          </button>}
        {(state === 'Camera Off' || dedicated && state === 'Camera Live') && info.host && !tv && !remote && <>
          <select className={key} aria-label="Camera Orientation" value={orientation} onChange={e => setOrientation(e.target.value)}>
            <option value="auto">Match Screen At Preview</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option>
          </select>
          <button className={key} aria-pressed={power} onClick={() => setPower(!power)}>
            {power ? 'Low Power On' : 'Low Power Off'}
          </button>
          {liveSettings}
          <select aria-label="Preferred Camera" className={key} value={front ? 'front' : 'rear'} onChange={e => setFront(e.target.value === 'front')}>
            <option value="rear">Rear Camera</option><option value="front">Front Camera</option>
          </select>
          <button className={key} onClick={preview}>{state === 'Camera Live' ? 'Preview Backup Camera' : 'Preview Camera'}</button>
        </>}
        {hostInput && !paused && !second && cameras.length > 1 &&
          <select className={key} value={chosen || ''} disabled={swapping}
            aria-label="Switch Camera" onChange={e => switchCamera(e.target.value)}>
            {cameras.map((device, i) => <option key={device.deviceId} value={device.deviceId}>
              {device.label || 'Camera ' + (i + 1)}
            </option>)}
          </select>}
        {state === 'Private Preview' && <>
          {cameras.length > 1 && <select aria-label="Second Camera" disabled={swapping} className={key}
            value={session.current.second?.getSettings?.().deviceId || ''}
            onChange={e => switchCamera(e.target.value, true)}>
            <option value="">Single Camera</option>
            {cameras.filter(d => d.deviceId !== chosen).map((device, i) => <option key={device.deviceId} value={device.deviceId}>
              Add {device.label || 'Camera ' + (i + 1)}
            </option>)}
          </select>}
          {!backup && liveSettings}
          <button className={key} onClick={inspect}>Camera Setup</button>
          {group && <p className="text-sm">The Camera Stops At The Time Limit Or When The Games In Progress End. Game Status Is Checked Every 15 Seconds.</p>}
          {delay > 0 && <p className="text-sm text-sky-100">Video Is Delayed {delay} Seconds. Floor Counts Stay Current. Stop Now Discards Unsent Video.</p>}
          {!filled && launch}
          {feedback && <p role="status">{feedback}</p>}
        </>}
        {state === 'Camera Live' && <button className={key} onClick={() => connect(false)}>Watch Live</button>}
        {state === 'Camera Live' && info.host && <button className={key + ' !bg-red-900'} onClick={endRemote}>End Broadcast</button>}
        {idle && <button className={key} onClick={inspect}>Refresh Status</button>}
        {state === 'Watching' && angles.length > 1 && angles.map(n => <button key={n} className={key}
          aria-pressed={angle === n} onClick={() => choose(session.current, n)}>Camera {n}</button>)}
        {state === 'Watching' && canPip && <button className={button} onClick={pictureInPicture}>Picture In Picture</button>}
        {windowed && !idle && !tv && !remote && <button className={button} onClick={() => { setWindowed(false); fillScreen(); }}>Full Screen</button>}
        {filled && visibleFeed && <button className={button} aria-pressed={showOverlay} onClick={() => setShowOverlay(v => !v)}>{showOverlay ? 'Hide Info' : 'Show Info'}</button>}
        {!filled && !idle && state !== 'Loading' && state !== 'Broadcasting' && state !== 'Stopping Camera' && <button className={key + ' !bg-red-900'} onClick={() => stop()}>Stop Now</button>}
        {state === 'Broadcasting' && <button className={key + ' !bg-red-900'} onClick={() => stop('Filming Permission Withdrawn.')}>Withdraw Consent</button>}
        {state === 'Broadcasting' && <button className={key} onClick={async () => {
          try { await navigator.clipboard.writeText(window.location.origin + base); setFeedback('Link Copied.'); }
          catch { setFeedback('Use The Room Camera Link For Viewers.'); }
        }}>Copy Viewer Link</button>}
      </div>
      {visibleFeed && floor && <nav aria-label="Room Actions" className="flex flex-wrap gap-2">
        {floor.join && <a className={button} href={floor.join} target="_blank" rel="noopener noreferrer">{group && floor.open > 0 ? 'Join Game' : 'Join Waitlist'}</a>}
        {floor.open > 0 && floor.reserve && <a className={button} href={floor.reserve} target="_blank" rel="noopener noreferrer">Reserve Seat</a>}
        {floor.directions && <a className={button} href={floor.directions} target="_blank" rel="noopener noreferrer">Get Directions</a>}
      </nav>}
      {state === 'Broadcasting' && <p role="status">{feedback}</p>}
      {!filled && active && accessNote && <p role="status">{accessNote}</p>}
      {state === 'Broadcasting' && group && alertStatus && <p role="status">
        {alertStatus === 'Unavailable' ? <>Live Alerts Unavailable. <button className={button} onClick={() => notify(session.current)}>Retry Alert</button></> : alertStatus}
      </p>}
      <button className="underline text-sky-200 py-2" onClick={() => window.history.back()}>Back</button>
      </div>
    </section>
  </main>;
}
