import React, { useEffect, useRef, useState } from 'react';
import { scanFilmInventory } from '../../lib/academy/filmInventory.mjs';
import { countLabel } from '../../lib/format/countLabel.mjs';
import styles from './OperatorAdminSurface.module.css';

async function load(url, signal) {
  const response = await fetch(url, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error('Index unavailable');
  return response.json();
}

export default function AcademyFilmInventory() {
  const [rows,setRows] = useState([]);
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [errorsOnly,setErrorsOnly] = useState(true);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function run() {
    if (pending.current) {
      pending.current.abort();
      pending.current = null;
      setStatus('Check Canceled');
      setBusy(false);
      return;
    }
    const current = new AbortController();
    pending.current = current;
    setRows([]);
    setBusy(true);
    setStatus('Checking Lesson Files…');
    try {
      const results = await scanFilmInventory(load,current.signal,(done,total) => setStatus(done + ' / ' + total));
      if (current.signal.aborted) return;
      setRows(results);
      setStatus([
        countLabel(results.length,'Lesson'),
        countLabel(results.reduce((sum,row) => sum+row.checked,0),'Page Recording'),
        countLabel(results.filter(row => row.issues.length).length,'Flagged Lesson'),
      ].join(' · '));
    } finally {
      if (pending.current === current && !current.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return <section className={styles.panel} aria-label="Lesson Media">
    <h2>Lesson Media</h2>
    <p>Check Published Film Links Against Voice And Sentence Timing Records. Playback Requires A Separate Check.</p>
    <button type="button" className="sd-button" style={{minHeight:44}} onClick={run}>{busy ? 'Cancel Check' : 'Check Lesson Media'}</button>
    <p role="status">{status}</p>
    {rows.length > 0 && <>
      <label style={{display:'flex',alignItems:'center',gap:8,minHeight:44}}>
        <input type="checkbox" checked={errorsOnly} onChange={event=>setErrorsOnly(event.target.checked)} />
        Show Flagged Lessons Only
      </label>
      <ul style={{maxHeight:'45vh',overflow:'auto',overflowWrap:'anywhere'}}>
        {rows.filter(row => !errorsOnly || row.issues.length).map(row=>
          <li key={row.topic}><strong>{row.topic.replaceAll('-', ' ')}</strong> · {countLabel(row.checked,'Recording')}
            {row.issues.length > 0 && <ul>{row.issues.map(issue=><li key={issue}>{issue}</li>)}</ul>}
          </li>)}
      </ul>
    </>}
  </section>;
}
