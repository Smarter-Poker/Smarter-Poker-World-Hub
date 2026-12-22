import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { adminFetch, buildAdminMfaHref } from '../../src/lib/admin/adminClientFetch.js';
import styles from '../../src/components/admin/OperatorAdminSurface.module.css';
import css from '../../src/components/admin/VipOperations.module.css';

const SOURCES = {
  card: 'Hub Cards', directory: 'Explore All List', search: 'Search', favorites: 'Favorites', recent: 'Pick Up Where You Left Off',
  checklist: 'New Player Checklist', task: 'How Do I Steps', news: "What's New", explain: "What's This?", help: 'Help', games: 'Your Games Strip',
};

function Ranking({ title, note, rows }) {
  return <section className={styles.panel}>
    <h2>{title}</h2>
    {note && <p>{note}</p>}
    {rows.length === 0 ? <p>Nothing Counted Yet.</p> : (
      <div className={styles.tableWell} role="region" aria-label={title} tabIndex={0}>
        <table><thead><tr><th scope="col">Name</th><th scope="col">Times</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.name}>
            <td><span className={css.field} aria-hidden="true">Name</span>{row.name}</td>
            <td><span className={css.field} aria-hidden="true">Times</span>{row.count.toLocaleString()}</td>
          </tr>)}</tbody></table>
      </div>
    )}
  </section>;
}

function Switches() {
  const [state, setState] = useState({ switches: [] });
  const [busy, setBusy] = useState(false);
  async function send(change) {
    setBusy(true);
    try {
      const { response, redirected } = await adminFetch('/api/admin/hub-switches', change
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) } : { cache: 'no-store' });
      if (redirected) return;
      const data = await response.json();
      setState(previous => (response.ok ? data : { ...previous, error: 'The Switches Could Not Be Reached. Nothing Changed.' }));
    } catch {
      setState(previous => ({ ...previous, error: 'The Switches Could Not Be Reached. Check This Page Again Before Retrying.' }));
    } finally { setBusy(false); }
  }
  useEffect(() => { send(); }, []);
  return <section className={styles.panel}>
    <h2>Turn Hub Features On Or Off</h2>
    <p>A Change Reaches Players The Next Time They Open The Hub.</p>
    {state.error && <p role="alert">{state.error}</p>}
    <form onSubmit={event => event.preventDefault()}>
      {state.switches.map(item => <button key={item.id} type="button" role="switch" aria-checked={item.enabled} disabled={busy}
        onClick={() => send({ feature: item.id, enabled: !item.enabled })}>{item.label}: {item.enabled ? 'On' : 'Off'}</button>)}
    </form>
  </section>;
}

export default function HubNavigationReport() {
  const [state, setState] = useState({ loading: true });
  const request = useRef(0);
  async function load(days) {
    const id = ++request.current;
    setState({ loading: true });
    try {
      const { response, redirected } = await adminFetch('/api/admin/hub-navigation?days=' + days, { cache: 'no-store' });
      if (redirected) return;
      const data = await response.json();
      if (id !== request.current) return;
      if (response.status === 403 && data.requiresMfa) {
        setState({ mfa: buildAdminMfaHref(data.requiresEnrollment, '/admin/hub-navigation') });
      } else if (!response.ok) {
        setState({ error: response.status === 403 ? 'Administrator Access Required.' : 'Report Unavailable. Try Again.' });
      } else setState({ data, days });
    } catch {
      if (id === request.current) setState({ error: 'Could Not Load The Report. Check Your Connection And Retry.' });
    }
  }
  useEffect(() => { load(7); return () => { request.current++; }; }, []);
  const { data, loading, error, mfa, days } = state;
  return <div className={styles.surface}>
    <Head><title>Where Players Go | Smarter.Poker</title><meta name="robots" content="noindex" /></Head>
    <div className={css.page}>
      <h1>Where Players Go And Get Stuck</h1>
      <section className={styles.panel}>
        <p>Plain Totals From The World Hub. No Player, Device Or Typed Word Is Recorded. Players Who Ask Not To Be Tracked Are Not Counted.</p>
        <form onSubmit={event => event.preventDefault()}>
          {[7, 30].map(n => <button key={n} type="button" disabled={loading} aria-pressed={days === n} onClick={() => load(n)}>{n} Days</button>)}
        </form>
        {loading && <p role="status">Adding Up The Totals...</p>}
        {error && <p role="alert">{error}</p>}
        {mfa && <p><a href={mfa}>Verify Administrator Access</a></p>}
        {data && <dl className={css.grid}>
          <div className={styles.metric}><dt>Features Opened From Search</dt><dd>{data.searches.toLocaleString()}</dd></div>
          <div className={styles.metric}><dt>Searches That Found Nothing</dt><dd>{data.missed.toLocaleString()}</dd></div>
        </dl>}
      </section>
      {data && <>
        <Switches />
        <Ranking title="Where Players Say They Are Stuck" rows={data.trouble} />
        <Ranking title="Where New Players Leave The First Tour" note={data.tour.finished.toLocaleString() + ' Finished It. This Is The Last Step Everyone Else Saw.'} rows={data.tour.left} />
        <section className={styles.panel}>
          <h2>What Players Were Looking For</h2>
          <p>Sent By Choice After A Search Found Nothing. No Account Is Attached.</p>
          {data.notes?.length ? <ul>{data.notes.map((note, index) => <li key={index}>{note.words} <small>{note.day}</small></li>)}</ul> : <p>Nothing Sent Yet.</p>}
        </section>
        <Ranking title="Most Opened Features" rows={data.opened} />
        <Ranking title="How They Got There" rows={data.sources.map(row => ({ ...row, name: SOURCES[row.name] || row.name }))} />
        <Ranking title="Steps Players Asked For" rows={data.tasks} />
        <Ranking title="Tutorials Started" rows={data.guides} />
        <Ranking title="Cards Players Asked About" note="A High Number Here Means The Name Or Artwork Does Not Explain Itself." rows={data.explained} />
        <section className={styles.panel}>
          <h2>Never Opened From The Hub</h2>
          <p>{data.neverOpened.length ? data.neverOpened.join(' · ') : 'Every Feature Was Opened.'}</p>
        </section>
      </>}
    </div>
  </div>;
}
