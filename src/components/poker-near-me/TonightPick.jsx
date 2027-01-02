/** One room to go to tonight, why, and two more behind it. See tonightPick.mjs. */
import { myGameLine } from '../../lib/poker-near-me/tonightPick.mjs';
import { buildVenueNavigationLinks } from '../../lib/poker-near-me/tournamentValue.mjs';
import { rememberHeading } from '../../lib/poker-near-me/arrivalAsk.mjs';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import styles from './TonightPick.module.css';

const GAMES = [
  ['$1/$3 Cash', { kind: 'CASH', game: 'NLH', stakes: 'LOW' }], ['$2/$5 Cash', { kind: 'CASH', game: 'NLH', stakes: 'MID' }],
  ['Tournaments', { kind: 'TOURNAMENT' }], ['PLO', { kind: 'CASH', game: 'PLO' }], ['A Bit Of Everything', {}],
];

export default function TonightPick({ picks, choices, evening, checking, radius, onChangeGame, changing, onSayGame }) {
  const [first, ...rest] = picks;
  const place = first && { ...first.row, id: first.room, name: first.name };
  return (
    <section className={styles.pick} aria-labelledby="tonight-pick" data-testid="tonight-pick">
      <h2 id="tonight-pick">Where To Play {evening ? 'Tonight' : 'Today'}</h2>
      <button type="button" className={styles.game} aria-expanded={changing} aria-controls="nearby-game-filters" onClick={onChangeGame}>
        <span>{myGameLine(choices)} · {radius} Mi</span><b>Change</b>
      </button>
      {first ? <>
        <div className={styles.first}>
          <a href={first.href} data-testid="tonight-first"><strong>{first.name}</strong><span>{first.headline}</span></a>
          <ul>{first.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          <div className={styles.go}>
            <a data-main="true" href={buildVenueNavigationLinks(place).googleMaps} target="_blank" rel="noopener noreferrer"
              onClick={() => { rememberHeading(place, Date.now(), undefined, true); trackPnmAttribution('directions_click', { surface: 'tonight_pick', venueId: first.room, target: 'google_maps' }); }}>Get Directions</a>
            <a href={first.href}>See The Room</a>
          </div>
        </div>
        {onSayGame && <div className={styles.say} role="group" aria-labelledby="what-you-play" data-testid="what-you-play">
          <h3 id="what-you-play">What Do You Play?</h3>
          <p>One Tap, And Every Page Here Starts With Your Game.</p>
          <div>{GAMES.map(([label, game]) => <button type="button" key={label} onClick={() => onSayGame(game)}>{label}</button>)}</div>
        </div>}
        {rest.length > 0 && <div className={styles.rest}>
          <h3>If Not There</h3>
          {rest.map((pick) => <a key={pick.key} href={pick.href}>
            <strong>{pick.name}</strong><span>{[pick.headline, ...pick.reasons.slice(0, 1), `${Math.round(pick.miles)} Mi`].join(' · ')}</span>
          </a>)}
        </div>}
      </> : checking ? <p role="status" className={styles.checking}>Checking The Rooms Around You…</p> : <div className={styles.first}>
        <p role="status">No Game We Are Sure Of Within {radius} Mi Right Now.</p>
        <div className={styles.go}>
          <a data-main="true" href="/hub/club-arena/" data-testid="tonight-online">Play Online In Club Arena</a>
          <a href="/hub/poker-near-me/map">Look Further On The Map</a>
        </div>
      </div>}
    </section>
  );
}
