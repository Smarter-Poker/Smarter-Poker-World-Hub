import Head from 'next/head';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { useRef, useState } from 'react';
import catalog from '../../../public/rewards/daily-v2/catalog.json';
import { RewardClose, RewardStage, rewardArt } from '../../../src/components/rewards/RewardPop';
import pop from '../../../src/components/rewards/RewardPop.module.css';
import styles from './collection.module.css';

const tracks = [
  { id: 'hub', label: 'World Hub', unit: 'Visits' },
  { id: 'arena', label: 'Club Arena', unit: 'Check-Ins' },
  { id: 'missions', label: 'Daily Missions', unit: 'Seals' },
];
const asset = (key) => '/rewards/daily-v2/' + key + '.webp';
const maxDay = 2147483647;

function dayRewards(track, day) {
  const slot = (day - 1) % 28 + 1;
  const rows = catalog.index;
  let items;
  if (track === 'hub') {
    const choices = catalog.cosmetics[slot] || [];
    items = [rows.find((row) => row.id === 'stamp-' + slot),
      ...choices.map(([, key]) => rows.find((row) => row.id === 'cosmetic-' + key))];
  } else if (track === 'arena') {
    items = catalog.arena[slot - 1].ids.map((id) => rows.find((row) => row.id === 'arena-' + id));
  } else {
    items = [rows.find((row) => row.id === 'mission-seal')];
    const badge = catalog.badges[day];
    if (badge) items.push(rows.find((row) => row.id === 'mission-' + badge[1]));
  }
  if ([30, 60, 100].includes(day) || day % 365 === 0) {
    const key = day > 365 ? 730 : day;
    const honor = rows.find((row) => row.id === track + '-record-' + key);
    items.push({ ...honor, label: day >= 365 ? 'Year ' + day / 365 + ' Recognition' : day + '-Day Recognition',
      desc: tracks.find((item) => item.id === track).label + ' · ' + day.toLocaleString('en-US') + ' Qualifying Days. Engraved Keepsake.' });
  }
  return items;
}

export default function DailyRewardCollection() {
  const [track, setTrack] = useState('hub');
  const [day, setDay] = useState(1);
  const [input, setInput] = useState('1');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const dialog = useRef(null);
  const opener = useRef(null);
  const current = tracks.find((item) => item.id === track);
  const daily = dayRewards(track, day);
  const pool = catalog.index.filter((row) => row.group === track);
  function changeDay(event) {
    event.preventDefault();
    const candidate = Number(input);
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(candidate) || candidate < 1 || candidate > maxDay) {
      setError('Enter A Whole Number From 1 To 2,147,483,647.');
      return;
    }
    setError('');
    setDay(candidate);
  }
  function inspect(item, event) {
    opener.current = event.currentTarget;
    setSelected(item);
    dialog.current.showModal();
  }
  function tile(item) {
    return <button type="button" key={item.id} className={styles.tile} onClick={(event) => inspect(item, event)}>
      <img src={asset(item.art)} alt="" loading="lazy" width="120" height="100" />
      <span>{item.label}</span>
    </button>;
  }
  return <><UniversalHeader pageDepth={2} /><main className={styles.guide}>
    <Head>
      <title>Daily Reward Collection | Smarter.Poker</title>
      <meta name="description" content="Explore Smarter.Poker daily reward tracks, qualifying streak days, and free World Hub member collection unlocks." />
      <link rel="canonical" href="https://smarter.poker/hub/daily-rewards/collection" />
    </Head>
    <div className={styles.wrapper}>
      <a className={styles.back} href="/hub">‹ World Hub</a>
      <header className={styles.hero}>
        <div><h1>Daily Reward Collection</h1><p>Explore The Rewards For Each Track And Qualifying Day. Your Member Rewards Show Your Eligibility And Available Choices.</p></div>
        <img src={asset(daily[0].art)} width="148" height="124" alt={daily[0].label} />
      </header>
      <nav aria-label="Reward Tracks" className={styles.tabs}>
        {tracks.map((item) => <button type="button" key={item.id} aria-pressed={item.id === track}
          onClick={() => setTrack(item.id)}>{item.label}</button>)}
      </nav>
      <section className={styles.surface} aria-label="Daily Reward Guide">
        <form onSubmit={changeDay} noValidate className={styles.form}>
          <label htmlFor="reward-guide-day">Qualifying Day</label>
          <input id="reward-guide-day" inputMode="numeric" value={input} maxLength={12}
            onChange={(event) => setInput(event.target.value)} aria-describedby={error ? 'reward-day-error' : undefined} />
          <button type="submit">Show Day</button>
        </form>
        {error && <p id="reward-day-error" role="alert">{error}</p>}
        <h2>{current.label} · Day {day.toLocaleString('en-US')}</h2>
        <p>Chapter {Math.ceil(day / 28).toLocaleString('en-US')} · {current.unit}</p>
        {track === 'arena' && catalog.arena[(day-1)%28].ids.length > 1 && <p>Choose One Available Arena Benefit.</p>}
        {track === 'hub' && day % 7 === 0 && <p>One Passport Stamp Plus A Choice Of One Available Cosmetic. Members With A Full Collection Can Choose A Display.</p>}
        {track === 'missions' && <p>Complete Two Distinct Objectives For A Seal. Eligible Missions Also Pay Diamonds. Your Amount And Limits Are Shown On Daily Missions.</p>}
        <div className={styles.grid}>{daily.map(tile)}</div>
      </section>
      <section className={styles.surface}>
        <h2>All {current.label} Rewards</h2>
        <p>{pool.length} Catalog Entries · Select An Item To View Its Details.</p>
        <div className={styles.grid}>{pool.map(tile)}</div>
      </section>
    </div>
    <dialog ref={dialog} className={pop.pop} data-place="dialog" aria-labelledby="daily-collection-item"
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      onClose={() => { setSelected(null); opener.current?.focus(); }}>
      {selected && <><RewardStage src={rewardArt(selected.art)} />
        <div className={pop.body}><h2 id="daily-collection-item" className={pop.title}>{selected.label}</h2>
          <p className={pop.kicker}>{selected.kind}</p><p className={pop.note}>{selected.desc}</p></div>
        <RewardClose label="Close Reward Details" onClick={() => dialog.current.close()} /></>}
    </dialog>
  </main></>;
}
