import { useCallback, useRef, useState } from 'react';
import { offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';
import { getFreshAccessToken } from '../../lib/authUtils';
import { OPENS_IN_TAB, openTask, sendTaskToPhone } from '../../lib/offerwall/openTask.mjs';

export async function readToken() {
  try {
    return await Promise.race([
      getFreshAccessToken(),
      new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

const IDLE = { launching: false, notice: null, phone: null };

/** Opening one task from a sheet, for every page that shows one. */
export default function useTaskLaunch({ onEnded, onStarted, onFrame }) {
  const [state, setState] = useState(IDLE);
  // An answer for a sheet that has since been closed or changed is dropped.
  const turn = useRef(0);
  const reset = useCallback(() => {
    turn.current += 1;
    setState(IDLE);
  }, []);

  async function start(offer) {
    turn.current += 1;
    const mine = turn.current;
    setState({ ...IDLE, launching: true });
    const answer = await openTask(offer, { token: await readToken(), outboundPath: offerwallOutboundPath });
    // The start is on record even when the sheet is gone.
    if (['store', 'frame', 'tab'].includes(answer.mode)) onStarted?.(offer);
    if (mine !== turn.current) return;
    const say = (notice) => setState({ ...IDLE, notice });
    if (answer.mode === 'refused' && answer.ended) {
      setState(IDLE);
      onEnded(offer, answer.error);
    } else if (answer.mode === 'refused') say({ mode: 'refused', words: answer.error, retry: answer.retry });
    else if (answer.mode === 'tab') say({ mode: 'tab', words: OPENS_IN_TAB, url: answer.url });
    else if (answer.mode === 'frame') {
      setState(IDLE);
      onFrame(offer, answer.url);
    } else {
      say({ mode: 'store', words: answer.mode === 'store' ? 'The App Store Is Opening. Come Back Here To See Your Steps.' : 'Opening...' });
      window.location.assign(answer.path);
    }
  }

  async function sendToPhone(offer) {
    turn.current += 1;
    const mine = turn.current;
    setState({ ...IDLE, launching: true });
    const phone = await sendTaskToPhone(offer, { token: await readToken(), origin: window.location.origin });
    if (mine === turn.current) setState({ ...IDLE, phone });
  }

  return { ...state, start, sendToPhone, reset };
}
