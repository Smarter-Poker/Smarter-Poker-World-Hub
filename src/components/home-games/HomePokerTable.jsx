import { useEffect, useRef, useState } from 'react';
import { getClubArenaTheme, resolveArenaSkinUrl, ARENA_BACKGROUND_SIZE, ARENA_BACKGROUND_REPEAT } from '../../lib/clubArenaTheme';
import { seatAccessibleName, SEAT_STATE_MARK } from '../../lib/home-games/seatAccessibility.mjs';
import styles from './HomePokerTable.module.css';

/**
 * The one Home Games poker table. The lineup (HomeGameLineup) and the seat
 * picker (SeatGridTable) both draw this component, so seat order, names,
 * states, keyboard order and the 320px layout cannot drift apart.
 *
 * places: one entry per seat, in seat order:
 *   { n, state, name, guest, avatar, mine, friend, favorite, actionable }
 *   state is a key of SEAT_STATE_MARK. A guest seat shows Guest and is spoken by
 *   its name, so a player holding two seats can tell them apart.
 * layout: { shape, rotation, dealer, accessible } as the host saved it.
 * actionName: what choosing a seat does, spoken after the state.
 */
export default function HomePokerTable({ number, gameType, stakes, layout, places, onSelect, actionName }) {
  const { shape = 'oval', dealer, rotation = 0, accessible } = layout || {};
  const marked = accessible || [];
  const feltRef = useRef(null);
  const [compact, setCompact] = useState('');
  useEffect(() => {
    const el = feltRef.current;
    if (!el) return undefined;
    const measure = (width) => setCompact(width > 0 && width <= 212 ? 'tight' : width > 0 && width <= 269 ? 'narrow' : '');
    measure(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => measure(entry?.contentRect?.width ?? el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const theme = getClubArenaTheme();
  // A player's own Club Arena table is respected. Without one the table is blue,
  // not Arena's green. The WebP copy is about a twelfth of the PNG's download.
  const felt = (theme.fromCache ? theme.feltUrl : resolveArenaSkinUrl('ocean_blue')).replace(/\.png$/, '.webp');
  const capacity = places.length;
  return <div className={styles.room} style={{backgroundImage:theme.backgroundLayers,backgroundSize:ARENA_BACKGROUND_SIZE,backgroundRepeat:ARENA_BACKGROUND_REPEAT}}>
    <div ref={feltRef} className={styles.felt} data-shape={shape} data-compact={compact || undefined} role="group" aria-label={'Table ' + number + ' Seats, In Order Around The Table'}
      data-turned={capacity===10 && rotation%180===90}>
      <div className={styles.surface} aria-hidden="true" style={{backgroundImage:'url(' + felt + ')'}} />
      <span className={styles.stakes}>{gameType?.toUpperCase()}<br/>{stakes}</span>
      {places.map(({n,state,name,guest,avatar,mine,friend,favorite,actionable}) => {
        const angle = (n-1)*2*Math.PI/capacity+rotation*Math.PI/180;
        const stretch=shape==='rectangle' ? 1/Math.max(Math.abs(Math.sin(angle)),Math.abs(Math.cos(angle))) : 1;
        const x=Math.sin(angle)*stretch;
        const y=Math.cos(angle)*stretch;
        const text = seatAccessibleName({ seat: n, state, name, mine: !!mine && !guest, dealer: dealer===n,
          accessible: marked.includes(n), friend: !!friend, actionable: !!actionable, actionName });
        // aria-disabled, not disabled: every seat stays in the tab order, in
        // seat order around the table, and announces its state.
        return <button type="button" key={n} className={styles.chair} aria-label={text}
          data-state={state} data-own={!!mine} data-favorite={!!favorite}
          title={text} aria-disabled={!actionable} onClick={() => { if (actionable) onSelect(n); }}
          style={{left:'calc(50% + '+x*50+'% - '+x+' * var(--chair-half))',top:'calc(50% - '+y+' * var(--seat-radius))'}}>
          {dealer===n && <i className={styles.dealer} style={{background:theme.dealerButton?.bg,color:theme.dealerButton?.color}}>D</i>}
          {marked.includes(n) && <i className={styles.access} aria-hidden="true">&#9855;&#65038;</i>}
          <b>{n}{avatar && /^(https:\/\/|\/(?!\/))/.test(avatar)
            ? <img src={avatar} width="20" height="20" alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}</b>
          {name && <span>{guest ? 'Guest' : name.split(' ')[0]}</span>}<small>{state}</small>
          <i data-mark aria-hidden="true">{SEAT_STATE_MARK[state] || '?'}</i>
        </button>;
      })}
    </div>
  </div>;
}
