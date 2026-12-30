import { useRef, useState } from 'react';
import { hostImportChoices } from '../../lib/home-games/hostAdImport.mjs';

// The source stays inside this disclosure. Only selected, typed fields can
// enter the setup wizard and its local and account draft writers.
export default function HomeGameAdImport({ stakesOptions, onApply }) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [applied, setApplied] = useState('');
  const text = useRef(null);
  const toggle = useRef(null);

  function reset() {
    setReview(null);
    setSelected([]);
    setApplied('');
  }

  function apply() {
    const accepted = review.choices.filter(choice => selected.includes(choice.label));
    if (!accepted.length) return;
    onApply(Object.assign({}, ...accepted.map(choice => choice.fields)));
    reset();
    setApplied(accepted.map(choice => choice.label).join(' · '));
    setOpen(false);
    toggle.current.focus();
  }

  return <div className="space-y-3">
    <button ref={toggle} type="button" aria-expanded={open}
      className="cmd-btn cmd-btn-secondary w-full min-h-11"
      onClick={() => { reset(); setOpen(!open); }}>
      {open ? 'Cancel Import' : 'Import My Game'}
    </button>
    {open && <>
      <label className="block font-medium text-white">Paste Your Game Invite
        <textarea ref={text} rows={4} autoComplete="off" spellCheck={false}
          className="cmd-input mt-2 w-full px-3 py-2" onChange={reset}
          placeholder="Every Friday At 7 PM, $1/$2 NLH, $100 To $300 Buy-In, 9-Max" />
      </label>
      <p className="text-sm text-[var(--sd-silver)]">
        Use An Invite You Own Or Have Permission To Use. Leave Out Addresses And Contact Details.
        Your Paste Stays On This Device. Only Selected Settings Go Into Your Draft.
      </p>
      <button type="button" className="cmd-btn cmd-btn-secondary min-h-11"
        onClick={() => { reset(); setReview(hostImportChoices(text.current.value, stakesOptions)); }}>
        Review Details
      </button>
      {review?.problem && <p role="alert" className="text-sm text-[var(--sd-red)]">
        {review.problem}
      </p>}
      {!!review?.choices.length && <fieldset className="min-w-0">
        <legend className="font-semibold text-white">Choose Settings To Replace</legend>
        <p className="mt-1 text-sm text-[var(--sd-silver)]">Check Each Match. Other Settings Keep Their Current Values. You Can Edit Everything Before Launch.</p>
        {review.choices.map(({ label }) => <label key={label}
          className="flex cursor-pointer items-center gap-3 min-h-11 text-white">
          <input type="checkbox" checked={selected.includes(label)} className="w-5 h-5 shrink-0 accent-blue-600"
            onChange={event => setSelected(event.target.checked ? [...selected, label] : selected.filter(item => item !== label))}/>
          {label}
        </label>)}
        <button type="button" className="cmd-btn cmd-btn-primary w-full min-h-11 disabled:opacity-50"
          disabled={!selected.length} onClick={apply}>Use Selected Settings</button>
      </fieldset>}
    </>}
    {applied && <p role="status" className="text-sm text-[var(--sd-ice)]">Applied To Setup · {applied}</p>}
  </div>;
}
