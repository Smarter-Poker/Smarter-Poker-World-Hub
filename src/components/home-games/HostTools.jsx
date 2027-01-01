import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { UNDERAGE_NOTE_LIMIT, download, exportRoster, fileName, flagUnderage, myDataExport, transferCandidates, transferGroup } from '../../lib/home-games/hostTools.mjs';
import { exportGroup } from '../../lib/home-games/groupExport.mjs';
import { trustErrorMessage } from '../../lib/home-games/trustMessages.mjs';

const button = {
  minHeight: 44, padding: '8px 14px', borderRadius: 10, cursor: 'pointer', fontWeight: 700, color: '#fff',
  border: '1px solid #8099b6', background: 'linear-gradient(#234564,#0b1b33)', boxShadow: 'inset 0 1px #c7edff70',
};
// The consequential actions (age flag, ownership) use the red of Report A Problem.
const warn = { ...button, border: '1px solid #ff9a9a', background: 'linear-gradient(#c43a3a,#6d1111)', boxShadow: 'inset 0 1px #ffd1d170, 0 0 8px #ff3b3b44' };
const field = { minHeight: 44, width: '100%', padding: '8px 12px', borderRadius: 10, color: '#fff', border: '1px solid #8099b6', background: '#0b1b33', boxShadow: 'inset 0 1px 4px #000a', font: 'inherit' };
const panel = { padding: 16, borderRadius: 14, border: '1px solid #6d86a3', background: 'linear-gradient(160deg,#2a3a4f,#101b2b 60%,#1b2a3d)', boxShadow: 'inset 0 1px #d6ecff55, 0 0 14px #2f8cff22', display: 'grid', gap: 10 };
const fail = (error, fallback) => trustErrorMessage(error) || fallback;

// Host: "Flag Age" on an approved member who may be underage. Only the final
// send is red; the button sits beside every member.
export function FlagUnderage({ groupId, userId, name, db = supabase }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [state, setState] = useState('');
  if (!groupId || !userId) return null;
  if (state === 'sent') return <p role="status" style={{ fontSize: '.85rem' }}>Flagged For Age Review</p>;
  return <div>
    <button type="button" style={{ ...button, padding: '6px 12px', fontSize: '.85rem', whiteSpace: 'nowrap' }} aria-expanded={open} aria-label={'Flag Age: ' + (name || 'This Player') + ' May Be Underage'} onClick={() => setOpen(!open)}>Flag Age</button>
    {open && <form style={{ ...panel, marginTop: 8 }} onSubmit={async (e) => {
      e.preventDefault(); setState('sending');
      try { await flagUnderage(db, { group: groupId, user: userId, note }); setState('sent'); }
      catch (error) { setState(fail(error, 'The Flag Was Not Sent. Try Again.')); }
    }}>
      <strong>Flag Possible Underage Player</strong>
      <p>{name || 'This Player'} Will Be Reviewed By Our Team. Until Then They Cannot Join Other Home Games. They Are Not Told Who Flagged Them.</p>
      <label style={{ display: 'grid', gap: 6 }}>What Did You Notice? <textarea style={{ ...field, minHeight: 88 }} maxLength={UNDERAGE_NOTE_LIMIT} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button type="submit" style={warn} disabled={state === 'sending'}>{state === 'sending' ? 'Sending' : 'Send For Age Review'}</button>
      {state && !['sending'].includes(state) && <p role="alert">{state}</p>}
    </form>}
  </div>;
}

// Owner: hand the group to a co-host.
export function TransferGroup({ groupId, members, ownerId, onDone, db = supabase }) {
  const choices = transferCandidates(members, ownerId);
  const [to, setTo] = useState('');
  const [state, setState] = useState('');
  const [confirmTransferMsg, setConfirmTransferMsg] = useState('');
  async function executeTransfer() {
    setConfirmTransferMsg('');
    setState('sending');
    try { await transferGroup(db, { group: groupId, to }); setState('done'); onDone?.(); }
    catch (error) { setState(fail(error, 'The Transfer Did Not Complete. Nothing Changed.')); }
  }
  return <section style={panel} aria-label="Transfer Group">
    <h3 style={{ margin: 0 }}>Transfer Group</h3>
    <p style={{ margin: 0, color: '#cfe3ff' }}>{'Hand Your Group To A Co-Host. They Become The Owner, And You Stay As A Co-Host. Members, Games And History Stay As They Are.'}</p>
    {!choices.length ? <p>{'Make A Member A Co-Host First. Only Co-Hosts Can Receive The Group.'}</p> : <>
      <label style={{ display: 'grid', gap: 6 }}>New Owner <select style={field} value={to} onChange={(e) => { setTo(e.target.value); setConfirmTransferMsg(''); }}>
        <option value="">{'Choose A Co-Host'}</option>
        {choices.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name || 'Co-Host'}</option>)}
      </select></label>
      <button type="button" style={warn} disabled={!to || state === 'sending'} onClick={() => {
        const name = choices.find((m) => m.user_id === to)?.profiles?.display_name || 'This Co-Host';
        setConfirmTransferMsg('Transfer The Group To ' + name + '? Only The New Owner Can Transfer It Back.');
      }}>Transfer Ownership</button>
      {confirmTransferMsg && <div role="dialog" aria-modal="true" aria-label="Confirm Ownership Transfer" style={{ ...panel, border: '1px solid #EF4444' }}>
        <p style={{ margin: 0 }}>{confirmTransferMsg}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={button} onClick={() => setConfirmTransferMsg('')}>Cancel</button>
          <button type="button" style={warn} disabled={state === 'sending'} onClick={executeTransfer}>Confirm Transfer</button>
        </div>
      </div>}
    </>}
    {state === 'done' && <p role="status">Ownership Transferred.</p>}
    {state && !['sending', 'done'].includes(state) && <p role="alert">{state}</p>}
  </section>;
}

// Host: download the roster as a spreadsheet.
export function ExportRoster({ groupId, groupName, db = supabase }) {
  const [state, setState] = useState('');
  return <button type="button" style={button} disabled={state === 'busy'} onClick={async () => {
    setState('busy');
    try {
      const csv = await exportRoster(db, groupId);
      if (!csv) { setState('Your Roster Is Empty.'); return; }
      download(fileName(groupName + '-roster', 'csv'), csv, 'text/csv;charset=utf-8');
      setState('');
    } catch (error) { setState(fail(error, 'The Export Failed. Try Again.')); }
  }}>{state === 'busy' ? 'Preparing Roster' : state || 'Export Roster'}</button>;
}

// Owner: every game with its attendance totals, and the roster, before a delete.
export function ExportEverything({ groupId, groupName, db = supabase }) {
  const [state, setState] = useState('');
  return <div style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
    <button type="button" style={button} disabled={state === 'busy'} onClick={async () => {
      setState('busy');
      try {
        const files = await exportGroup(db, groupId);
        for (const [part, csv] of files) download(fileName(`${String(groupName || 'home-game').slice(0, 18)}-${part}`, 'csv'), csv, 'text/csv;charset=utf-8');
        setState(files.length ? `${files.length} ${files.length === 1 ? 'File' : 'Files'} Requested. Open Your Downloads And Check Them Before You Delete.` : 'There Is Nothing To Export Yet.');
      } catch (error) { setState(fail(error, 'The Export Failed. Nothing Was Saved. Try Again Before You Delete.')); }
    }}>{state === 'busy' ? 'Preparing Export' : 'Export Everything First'}</button>
    <p style={{ margin: 0, fontSize: '.85rem', color: '#cfe3ff' }}>Downloads Your Games With Attendance Totals, And Your Roster, As Spreadsheets.</p>
    {state && state !== 'busy' && <p role="status" style={{ margin: 0 }}>{state}</p>}
  </div>;
}

// Player: download everything Home Games holds about them.
export function MyHomeGamesData({ db = supabase }) {
  const [state, setState] = useState('');
  return <section style={panel} aria-label="My Home Games Data">
    <h3 style={{ margin: 0 }}>My Home Games Data</h3>
    <p style={{ margin: 0, color: '#cfe3ff' }}>Download Your Groups, Replies, Seats, Attendance And Messages As A File. Nothing Is Shared.</p>
    <button type="button" style={button} disabled={state === 'busy'} onClick={async () => {
      setState('busy');
      try { download(fileName('my-home-games-data', 'json'), await myDataExport(db), 'application/json'); setState('done'); }
      catch (error) { setState(fail(error, 'The Download Failed. Try Again.')); }
    }}>{state === 'busy' ? 'Preparing Download' : 'Download My Home Games Data'}</button>
    {state === 'done' && <p role="status">Download Started.</p>}
    {state && !['busy', 'done'].includes(state) && <p role="alert">{state}</p>}
  </section>;
}
