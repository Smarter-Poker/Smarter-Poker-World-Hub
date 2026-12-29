import { manualOnly } from './manualOrigin.mjs';
import { milesFrom } from './localDiscovery.mjs';

export function gpsMessage(error) {
  // WebKit returns code 1 for both a document restriction and a permission
  // denial. Never display raw browser text or attribute a refusal to the user.
  if (error?.code === 1 && /origin does not have permission|permissions? policy/i.test(error.message || ''))
    return 'Location Blocked By Page Policy. Reload And Retry.';
  if (error?.code === 1 || error?.name === 'NotAllowedError' || error?.name === 'SecurityError')
    return 'Location Access Blocked. Allow Location For This App, Then Retry.';
  if (error?.code === 3) return 'GPS Timed Out. Check Location Services And Retry.';
  if (error?.code === 4) return 'This App Cannot Access GPS On This Device. Choose A City.';
  return 'No GPS Signal. Check Location Services And Retry.';
}

// One browser subscription per visible page. No background polling. Only a
// direct tap may prompt. Resume a previously successful session on return.
export function travelGps({ target, onFix, onFailure, onPending }) {
  const doc = target.document;
  let attempt = 0;
  let generation = 0, watch, timer, resume = false, latest;
  function clear() {
    generation++;
    target.clearTimeout(timer);
    timer = undefined;
    if (watch != null) target.navigator.geolocation.clearWatch(watch);
    watch = undefined;
  }
  function stop() {
    resume = false;
    clear();
  }
  function start(explicit = true, precise = true) {
    stop();
    if (manualOnly(target)) return;
    if (explicit && precise) attempt++;
    if (doc.hidden) {
      // A suspended tab can finish loading after the user has switched apps.
      // Defer a known grant, never defer a user gesture that could prompt.
      if (!explicit) resume = true;
      else onFailure('GPS Interrupted. Retry When The App Is Open.', false, false);
      return;
    }
    resume = !explicit;
    const id = generation;
    let acquired = false;
    const fail = (error, expired = false) => {
      if (id !== generation) return;
      const denied = error?.code === 1 || ['NotAllowedError','SecurityError'].includes(error?.name);
      // A watch can emit POSITION_UNAVAILABLE between two good readings.
      // Leave the same subscription alive briefly, with a fixed deadline.
      // Repeated errors must never postpone failure or mask a revocation.
      if (acquired && !denied && !expired && error?.sensor !== false && [2,3].includes(error?.code)) {
        if (timer == null) {
          const deadline = target.setTimeout(() => {
            if (timer === deadline) fail(error, true);
          }, 5000);
          timer = deadline;
        }
        return;
      }
      // One standard-accuracy attempt if precision fails or never responds.
      // A denial is final, and a stale callback cannot reopen the request.
      if (!denied && precise && !acquired && [2, 3].includes(error?.code) && error?.sensor !== false) {
        return start(explicit, false);
      }
      stop();
      const interactive = explicit && !acquired;
      const prefix = interactive ? 'GPS Attempt ' + attempt + ' · ' : '';
      onFailure(prefix + gpsMessage(error), denied, interactive);
    };
    const receive = position => {
      if (id !== generation || doc.hidden) return;
      const { latitude: lat, longitude: lng } = position?.coords || {};
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180 || (!lat && !lng)) return fail({code:2,sensor:false});
      if (position.timestamp && Date.now() - position.timestamp > 60000) return;
      target.clearTimeout(timer);
      timer = undefined;
      // Avoid refetching the directory for small stationary GPS drift.
      if (acquired && milesFrom(latest,{lat,lng}) < 0.05) return;
      const first = !acquired;
      acquired = resume = true;
      latest = {lat,lng};
      onFix(position, explicit && first, () => id === generation && latest.lat === lat && latest.lng === lng);
    };
    onPending(explicit, precise);
    timer = target.setTimeout(() => fail({code:3}), 20000);
    try {
      const geo = target.navigator.geolocation;
      if (!geo) return fail({code:4});
      const options = {enableHighAccuracy:precise, maximumAge:0};
      const follow = () => {
        if (id !== generation || doc.hidden || typeof geo.watchPosition !== 'function') return;
        const handle = geo.watchPosition(receive, fail, options);
        if (id === generation) watch = handle;
        else geo.clearWatch(handle);
      };
      // Acquire on the initiating gesture using the original single-position
      // API. Only a valid fix authorizes starting the ongoing travel watch.
      if (typeof geo.getCurrentPosition === 'function') {
        geo.getCurrentPosition(position => {
          if (id !== generation || doc.hidden || acquired) return;
          receive(position);
          if (acquired) {
            try { follow(); } catch (error) { fail(error); }
          }
        }, fail, {...options, timeout:precise ? 15000 : 10000});
      } else if (typeof geo.watchPosition === 'function') follow();
      else fail({code:4});
    } catch (error) { fail(error); }
  }
  function hide() {
    if (timer != null && !resume) onFailure('GPS Interrupted. Retry When The App Is Open.', false, false);
    clear();
    timer = undefined;
  }
  function show() {
    if (resume && !doc.hidden && watch == null && timer == null) start(false);
  }
  const visibility = () => doc.hidden ? hide() : show();
  doc.addEventListener('visibilitychange', visibility);
  target.addEventListener('pagehide', hide);
  target.addEventListener('pageshow', show);
  return { start, stop, dispose() {
    stop();
    doc.removeEventListener('visibilitychange', visibility);
    target.removeEventListener('pagehide', hide);
    target.removeEventListener('pageshow', show);
  }};
}
