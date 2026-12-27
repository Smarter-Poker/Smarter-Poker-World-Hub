import { useState } from 'react';
import { historyLines } from '../../../lib/home-games/hostSettings.mjs';
import { gamesAhead } from '../../../lib/home-games/playerSchedule.mjs';
import { scheduleTimeZoneForVenue } from '../../../lib/poker-near-me/pnmToday.mjs';
import styles from './SettingsOverview.module.css';

export default function SettingsOverview({group, events, members, setActiveTab, status, socialPageId, draft, history, isGroupOwner}) {
  const [view, setView] = useState('Visitor');
  const zone = scheduleTimeZoneForVenue(group);
  const upcoming = gamesAhead(events.filter(e => ['scheduled','confirmed'].includes(e.status)), zone);
  const pending = members.filter(m => m.status === 'pending').length;
  const publicView = status === 'Listed' && group.visibility === 'public';
  const tiles = [
    ['calendar','Upcoming Games',String(upcoming.length),'events'],
    ['social','Member Requests',String(pending),'members'],
    ['favorites','Audience',socialPageId ? 'Connected' : 'Check Link','saves'],
  ];
  return <section className={styles.overview} aria-label="Group Overview">
    <div className={styles.top}><h2>Home Game Settings</h2><a href="/hub/home-games/host-guide" target="_blank" rel="noopener noreferrer">Host Guide ↗</a></div>
    <div className={styles.tiles}>
      {tiles.map(([asset,label,count,tab])=><button type="button" key={tab} onClick={()=>setActiveTab(tab)}>
        <img src={'/images/smarterdesign/pnm/tile-'+asset+'.webp'} alt="" width="80" height="60"/>
        <strong>{count}</strong><span>{label}</span>
      </button>)}
    </div>
    <div className={styles.preview}>
      <div className={styles.top}><h3>Visibility Preview</h3><span>{draft ? 'Draft' : 'Saved Settings'}</span></div>
      <div className={styles.switches}>
        {['Visitor','Member','Registered Player'].map(label=><button type="button" aria-pressed={view===label} key={label} onClick={()=>setView(label)}>{label}</button>)}
      </div>
      <div className={styles.row}>
        <img src="/images/smarterdesign/pnm/tile-homegames.webp" alt="" width="82" height="72"/>
        <div><strong>{view==='Visitor' && !publicView ? 'No Confirmed Public Listing' : group.name}</strong>
        {(view!=='Visitor'||publicView) && <p>{[group.city,group.state,group.default_game_type,group.stakes].filter(Boolean).join(' · ')}</p>}
        <p>{view==='Visitor' ? (group.visibility==='private' ? 'Invitation Required' : group.requires_approval ? 'Membership Requires Approval' : 'Open Membership') :
          view==='Member' ? 'Members Can Check The Schedule And Request A Seat.' : 'A Confirmed Seat Keeps Arrival Details Private.'}</p></div>
      </div>
      <p>Poker Near Me · {group.visibility==='private' ? 'Private' : status} · Social Page · {socialPageId ? 'Linked' : 'Unconfirmed'}</p>
      <p>Only The General Area Appears On The Map. Contact The Host Directly For The Address.</p>
      {draft && <p>Public Links Reflect Saved Settings. Review Visibility Again After Saving.</p>}
    </div>
    {isGroupOwner && <details className={styles.preview}>
      <summary>Recent Settings Changes</summary>
      {!Array.isArray(history) ? <p>History Unavailable. Refresh Settings To Check Again.</p> :
        !history.length ? <p>No Recorded Changes Yet.</p> : history.slice(0,10).map((entry,index) => {
          const at = Date.parse(entry?.created_at);
          return <article key={index}>
            <strong>{entry?.actor === 'Owner' ? 'Owner' : 'Unattributed Update'}</strong>
            {Number.isFinite(at) && <time> · {new Date(at).toLocaleString(undefined,{timeZone:zone})} {zone}</time>}
            <p>{historyLines(entry).join(' · ') || 'Settings Changed'}</p>
          </article>;
        })}
    </details>}
    <details className={styles.preview}>
      <summary>Host Resources</summary>
      <div className={styles.top}>
        <a href="/tools/home-game-kit" target="_blank" rel="noopener noreferrer">Chip Distribution ↗</a>
        <a href="/tools/home-game-director" target="_blank" rel="noopener noreferrer">Tournament Tools ↗</a>
        <a href="/club-commander/home-game-templates" target="_blank" rel="noopener noreferrer">Rules And League Templates ↗</a>
      </div>
    </details>
  </section>;
}
