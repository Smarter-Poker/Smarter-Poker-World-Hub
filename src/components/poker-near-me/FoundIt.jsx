/** At the end of a room page, once a week at most: did you find it, and if not, what was missing. */
import { useEffect, useState } from 'react';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

const KEY = 'pnm_found_it_asked';
const WEEK = 7 * 86_400_000;
export const MISSING = [['hours', 'The Hours'], ['stakes', 'The Stakes'], ['tables', 'How Busy It Is'], ['tournaments', 'Tournaments'], ['other', 'Something Else']];

export default function FoundIt({ venueId }) {
  const [step, setStep] = useState(null);
  useEffect(() => {
    try { if (!(Date.now() - Number(localStorage.getItem(KEY)) < WEEK)) setStep('ask'); } catch { /* a private store is never asked */ }
  }, []);
  if (!step) return null;
  const answered = (event, surface, next) => {
    trackPnmAttribution(event, { surface, venueId });
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* asked again next time */ }
    setStep(next);
  };
  return (
    <section className="pnm-ask" aria-label="Did You Find What You Needed?" data-testid="found-it">
      <strong role="status">{step === 'ask' ? 'Did You Find What You Needed?' : step === 'what' ? 'What Was Missing?' : 'Thanks. That Helps Us Fix It.'}</strong>
      <div>
        {step === 'ask' && <>
          <button type="button" onClick={() => answered('found_it', 'venue-page', 'done')}>Yes</button>
          <button type="button" onClick={() => answered('not_found', 'venue-page', 'what')}>No</button>
        </>}
        {step === 'what' && MISSING.map(([key, label]) => <button type="button" key={key} onClick={() => answered('missing', `need-${key}`, 'done')}>{label}</button>)}
      </div>
    </section>
  );
}
