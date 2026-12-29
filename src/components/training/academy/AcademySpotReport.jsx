import { useEffect, useRef, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { makeSpotReport } from '../../../lib/academy/reportedSpot.mjs';

export default function AcademySpotReport({ label, href, excerpt, includeLab = false, film = false, language = 'en' }) {
  const es = language === 'es';
  const [state, setState] = useState('idle');
  const busy = useRef(false);
  useEffect(() => { setState('idle'); }, [href, label, excerpt]);
  async function send() {
    if (busy.current || state === 'sent') return;
    busy.current = true;
    setState('sending');
    try {
      const lab = includeLab ? document.querySelector('[data-academy-lab]') : null;
      const hand = lab?.querySelector('[data-academy-hand]');
      // Labs contain only the local training exercise. Read the displayed text on
      // the player's tap so random deals can be reviewed without replaying a run.
      const displayed = hand?.dataset.academyHand || lab?.innerText?.trim().slice(-1250);
      const report = makeSpotReport(label, href || location.pathname + location.search, displayed || excerpt);
      if (!report) throw new Error('Unknown Academy spot');
      const res = await authedFetch('/api/live-help/report-bug', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report),
      });
      const receipt = await res.json();
      if (!res.ok || !receipt.success) throw new Error('Report unconfirmed');
      setState('sent');
    } catch { setState('failed'); }
    finally { busy.current = false; }
  }

  return <div>
    <button type="button" className="sd-button" style={{ minHeight: 44 }} disabled={state === 'sending' || state === 'sent'} onClick={send}>
      {es ? ({ idle: 'Enviar informe', sending: 'Enviando…', sent: 'Informe enviado', failed: 'Reintentar envío' })[state] :
        state === 'sending' ? 'Sending…' : state === 'sent' ? 'Report Sent' : state === 'failed' ? 'Retry Report' : film ? 'Send Report' : 'Report A Confusing Spot'}
    </button>
    <div role="status">{es ? ({ sent: 'El equipo recibió el informe.', failed: 'No pudimos confirmar el envío.' })[state] : state === 'sent' ? 'The Course Team Received This Spot. You Can Keep Playing.' : state === 'failed' ? 'Your Report Could Not Be Confirmed.' : ''}</div>
  </div>;
}

// Opening an inbox link displays the actual recorded example, including random
// hands and test-out questions which may differ on a subsequent attempt.
export function ReportedSpotPreview() {
  const [spot, setSpot] = useState(null);
  useEffect(() => {
    const read = () => {
      const params = new URLSearchParams(location.hash.slice(1));
      setSpot(params.has('spot') ? { title: params.get('spot').slice(0, 120), text: (params.get('example') || '').slice(0, 1250) } : null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!spot) return null;
  return <aside className="sd-panel" aria-label="Reported Academy Spot">
    <strong>Reported Spot · <span data-preserve-case="true">{spot.title}</span></strong>
    {spot.text && <p data-preserve-case="true" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{spot.text}</p>}
    <button type="button" className="sd-button" onClick={() => { window.history.replaceState(window.history.state, '', location.pathname + location.search); setSpot(null); }}>Close Reported Spot</button>
  </aside>;
}


export function AcademySpotHelp(props) {
  return <details><summary style={{ minHeight: 44, alignContent: 'center', cursor: 'pointer' }}>Help With This Spot</summary>
    <AcademySpotReport {...props} />
  </details>;
}
