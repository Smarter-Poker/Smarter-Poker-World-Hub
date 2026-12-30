import { useEffect, useRef, useState } from 'react';
import { hostImportChoices } from '../../lib/home-games/hostAdImport.mjs';

// The source stays inside this disclosure. Only selected, typed fields can
// enter the setup wizard and its local and account draft writers.
export default function HomeGameAdImport({ stakesOptions, values = {}, onApply }) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [applied, setApplied] = useState('');
  const [undo, setUndo] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const [reading, setReading] = useState(false);
  const generation = useRef(0);
  const picker = useRef(null);
  const text = useRef(null);
  const toggle = useRef(null);

  useEffect(() => () => { generation.current += 1; }, []);

  function reset() {
    generation.current += 1;
    setReading(false);
    setCalendar(null);
    setReview(null);
    setSelected([]);
    setApplied('');
    setUndo(null);
  }

  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    reset();
    const request = generation.current;
    text.current.value = '';
    setReading(true);
    try {
      const { importHostFile } = await import('../../lib/home-games/hostFileImport.mjs');
      if (request !== generation.current) return;
      const result = await importHostFile(file, stakesOptions);
      if (request !== generation.current) return;
      if (result.events?.length) setCalendar(result);
      else setReview(result);
    } catch {
      if (request === generation.current) setReview({ problem: 'Could Not Read This File. Try Another File Or Paste The Invite.' });
    } finally {
      if (request === generation.current) setReading(false);
    }
  }

  function apply() {
    const accepted = review.choices.filter(choice => selected.includes(choice.label));
    if (!accepted.length) return;
    const fields = Object.assign({}, ...accepted.map(choice => choice.fields));
    const before = Object.fromEntries(Object.keys(fields).map(key => [key, values[key]]));
    onApply(fields);
    reset();
    setUndo({ fields, before });
    setApplied('Applied To Setup · ' + accepted.map(choice => choice.label).join(' · '));
    setOpen(false);
    toggle.current.focus();
  }

  // Put back only what the import changed and the host has not edited since.
  function undoImport() {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    onApply(Object.fromEntries(Object.entries(undo.before).filter(([key]) => same(values[key], undo.fields[key]))));
    setUndo(null);
    setApplied('Import Undone. Later Edits Were Kept.');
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
        Use Only Your Own Or Authorized Material. Leave Out Addresses And Contact Details.
        Files And Pasted Text Stay On This Device. Only Selected Settings Enter Your Draft.
      </p>
      <button type="button" className="cmd-btn cmd-btn-secondary min-h-11"
        onClick={() => { reset(); setReview(hostImportChoices(text.current.value, stakesOptions)); }}>
        Review Details
      </button>
      <input type="file" hidden ref={picker} aria-label="Flyer, Calendar Or List File"
        accept="image/jpeg,image/png,application/pdf,.pdf,.ics,.csv" onChange={readFile} />
      <button type="button" className="cmd-btn cmd-btn-secondary min-h-11 w-full disabled:opacity-50"
        disabled={reading} onClick={() => picker.current.click()}>Read Flyer, Calendar Or List</button>
      <p className="text-sm text-[var(--sd-silver)]">JPG, PNG Or PDF Up To 8 MB, First PDF Page Only · ICS Or CSV Up To 512 KB. Check All Scanned Values.</p>
      {reading && <p role="status">Reading File On This Device...</p>}
      {calendar && <>
        <label className="block text-white">{calendar.table ? 'Choose One Game From The List' : 'Choose One Calendar Event'}
          <select className="cmd-input w-full min-h-11 mt-2" defaultValue=""
            onChange={event => { setSelected([]); setReview(calendar.events[Number(event.target.value)]); }}>
            <option disabled value="">{calendar.table ? 'Select A Game' : 'Select An Event'}</option>
            {calendar.events.map(({ label }, index) => <option key={index} value={index}>{index + 1}. {label}</option>)}
          </select>
        </label>
        <p className="text-sm text-[var(--sd-silver)]">
          {calendar.events.length} Eligible · {calendar.skipped} Skipped. {calendar.table ? 'Rows Without A Clear Game Setting Are Skipped.'
            : 'Only Future, Dated Poker Games With Time Zones Are Supported. Confirm The Room Zone On The Schedule Step.'}
        </p>
      </>}
      {review?.problem && <p role="alert" className="text-sm text-[var(--sd-red)]">
        {review.problem}
      </p>}
      {!!review?.choices?.length && <fieldset className="min-w-0 break-words">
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
    {applied && <p role="status" className="text-sm text-[var(--sd-ice)]">{applied}</p>}
    {undo && <button type="button" className="cmd-btn cmd-btn-secondary min-h-11" onClick={undoImport}>Undo Import</button>}
  </div>;
}
