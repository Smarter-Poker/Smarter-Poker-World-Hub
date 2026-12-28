import styles from './HomeGameLineup.module.css';

export const policies = {
  fifo: 'First Come, First Served',
  approval: 'Host Approval',
  draw: 'Random Draw',
  rotate: 'Rotating Priority',
  regular: 'Regulars First',
  early: 'Regulars Early Access',
};
const time = date => new Date(date).toLocaleString(undefined, {
  month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short',
});
const detail = {
  fifo:'Players Can Pick Any Open Seat. The Waiting List Uses Join Order.',
  approval:'Players Join Standby. Approve Players In The Queue To Offer Them Seats.',
  draw:'Pause Offers To Collect Entries, Then Resume To Draw. Each Person Gets One Stable Random Rank.',
  rotate:'Offers Go First To Players With Fewer Check-Ins At Completed Games In The Last 90 Days.',
  regular:'Offers Go First To Players With More Check-Ins At Completed Games In The Last 90 Days.',
  early:'Only Players Checked In At A Completed Game Here In The Last 90 Days Get Offers. Change Policy To Admit Others.',
};

function place(game,tableId,n) {
  const table=game.tables.find(t=>t.id===tableId);
  return table ? 'Table '+table.number+' · Seat '+n : 'Seat '+n;
}

export function PlayerTicket({game, own, act, confirm, arrival=false}) {
  const table = game.tables.find(t=>t.seats.some(s=>s.mine));
  if (!own || !table) return null;
  const reservation = own.mine;
  const ticket = own.ticket || {};
  const exchange = game.exchange;
  const seated = own.status==='seated';
  const candidates = game.tables.filter(t=>t.status==='open_for_rsvp').flatMap(t=>
    t.seats.filter(s=>!s.mine && !s.guest && s.status==='reserved').map(s=>({...s,table:t.id})));
  const state = own.away ? 'On Break' : seated ? 'Playing' : own.arrival ? 'Checked In' : own.late ? 'Running Late' : 'Reserved';
  return <section className={styles.ticket} aria-label="My Game Ticket">
    <header><strong>My Game Ticket</strong><span>{state}</span></header>
    <h3>{game.title || 'Home Game'}</h3>
    <strong className={styles.place}>{place(game,table.id,own.seat)}</strong>
    <p>{game.starts ? time(game.starts) : game.date} · {table.gameType?.toUpperCase()} {table.stakes}</p>
    {ticket.confirmed && <p>Seat Reconfirmed</p>}
    {ticket.deadline && !ticket.confirmed && <>
      <p role="alert">Reconfirm By {time(ticket.deadline)} To Keep Your Seat.</p>
      <button type="button" className={styles.action} onClick={()=>act('cmd_confirm',{reservation})}>Reconfirm My Seat</button>
    </>}
    {!seated && !own.arrival && <>
      {ticket.eta && <p>Estimated Arrival · {time(ticket.eta)}</p>}
      <details open={arrival || undefined}>
        <summary>On My Way</summary>
        <p>Your ETA Is Shared With The Host. Use Running Late For A Seat Extension.</p>
        <div className={styles.row}>
          {[5,15,30,45,60].map(minutes=><button type="button" key={minutes} onClick={()=>act('cmd_eta',{reservation,minutes})}>{minutes} Min</button>)}
          {ticket.eta && <button type="button" onClick={()=>act('cmd_eta',{reservation,minutes:null})}>Clear ETA</button>}
        </div>
      </details>
    </>}
    {seated && <>
      <div className={styles.row}>
        <button type="button" onClick={()=>act(own.away?'cmd_return':'cmd_break',{reservation})}>{own.away?'Back At Table':'Take A Break'}</button>
        <button type="button" onClick={()=>act(ticket.relief?'cmd_clear_relief':'cmd_relief',{reservation})}>{ticket.relief?'Cancel Replacement Request':'Leaving Soon'}</button>
      </div>
      {ticket.relief && <p>Host Notified On The Lineup. Your Seat Stays Yours Until You Leave And The Host Releases It.</p>}
    </>}
    {!seated && <details>
      <summary>Seating Needs</summary>
      <label><input type="checkbox" checked={!!ticket.access} onChange={e=>act('cmd_access',{reservation,enabled:e.target.checked})}/> Request An Accessible Seat From The Host</label>
      <p>Visible Only To You And The Host. Your Current Seat Stays Reserved Until A Move Is Agreed.</p>
    </details>}
    {!seated && game.transfers && !game.closed && (exchange ? <>
      <p role="status">{exchange.incoming?'Swap Request':'Swap Sent'} · {place(game,exchange.table,exchange.seat)} · Until {time(exchange.expires)}</p>
      <div className={styles.row}>
        {exchange.incoming && <button type="button" onClick={()=>confirm('Accept Seat Swap?', 'Move To '+place(game,exchange.table,exchange.seat)+' And Give The Other Player Your Current Seat.', 'cmd_accept_swap',{swap:exchange.id},'Accept Swap')}>Accept Swap</button>}
        <button type="button" onClick={()=>act('cmd_decline_swap',{swap:exchange.id})}>{exchange.incoming?'Decline Swap':'Withdraw Request'}</button>
      </div>
    </> : !!candidates.length && <details>
      <summary>Request A Seat Swap</summary>
      <p>Both Reservations Stay In Place Unless The Other Player Accepts Within 10 Minutes.</p>
      <form onSubmit={e=>{
        e.preventDefault();
        const [tableId,seat]=new FormData(e.currentTarget).get('destination').split('/');
        confirm('Offer Your Seat?', 'Request '+place(game,tableId,seat)+'. If Accepted, Both Seats Will Change Together.', 'cmd_swap',{reservation,table:tableId,seat:Number(seat)},'Send Request');
      }}>
        <select required name="destination" defaultValue="" aria-label="Swap With">
          <option disabled value="">Choose Another Player</option>
          {candidates.map(s=><option key={s.table+s.seat} value={s.table+'/'+s.seat}>{place(game,s.table,s.seat)} · {s.name || 'Player'}</option>)}
        </select>
        <button type="submit">Offer Swap</button>
      </form>
    </details>)}
  </section>;
}

export function HostCommand({game,groupId,act,confirm,showTV}) {
  const occupied=game.tables.flatMap(t=>t.seats.map(s=>({...s,number:t.number})));
  const empty=game.tables.flatMap(t=>Array.from({length:t.capacity},(_,i)=>i+1)
    .filter(n=>!t.offers.includes(n) && !t.seats.some(s=>s.seat===n)).map(n=>({table:t.id,seat:n})));
  const needsAttention=occupied.filter(s=>s.away || s.ticket?.access || s.ticket?.relief || (!s.arrival && (s.late || s.ticket?.eta || (s.ticket?.deadline && !s.ticket?.confirmed))));
  const policy=game.allocation || 'fifo';
  return <section aria-label="Host Command Mode" className={styles.command}>
    <header><strong>Command Mode</strong><span>{occupied.filter(s=>s.arrival || s.status==='seated').length} Here · {game.waiting} Waiting</span></header>
    {needsAttention.length===0 && <p>No Pending Arrival Or Seat Requests</p>}
    {needsAttention.map(s=><div key={s.manage} className={styles.attention}>
      <strong>{s.ticket?.guestName || s.name || 'Player'} · Table {s.number}, Seat {s.seat}</strong>
      <p>{[
        s.away && 'Break Since '+time(s.away),s.ticket?.access && 'Accessible Seat Requested',
        s.ticket?.relief && 'Leaving Soon',!s.arrival && s.ticket?.eta && 'ETA '+time(s.ticket.eta),
        !s.arrival && s.late && 'Late Until '+time(s.late),
        s.ticket?.deadline && !s.ticket.confirmed && 'Reconfirm By '+time(s.ticket.deadline)
      ].filter(Boolean).join(' · ')}</p>
      <div className={styles.row}>
        {s.ticket?.relief && <button type="button" onClick={()=>confirm('Confirm Departure?', 'Only Release After The Player Has Left. This Will Free The Seat For A Replacement.', 'release',{reservation:s.manage},'Release Seat')}>Player Has Left</button>}
        {s.away && <button type="button" onClick={()=>act('cmd_return',{reservation:s.manage})}>End Break</button>}
        {!s.arrival && !s.guest && s.status==='reserved' && <button type="button" onClick={()=>act('checkin',{reservation:s.manage})}>Mark Here</button>}
      </div>
    </div>)}
    {policy==='early' && <p>{detail.early}</p>}
    <details>
      <summary>Seat Allocation · {policies[policy]}</summary>
      <form key={[policy,game.rolling,game.transfers,game.paused].join('-')} onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        const allocation=data.get('allocation');
        const paused=data.has('paused');
        confirm('Apply Seat Policy?',detail[allocation]+' Existing Reservations Stay In Place.'+(paused?' Offers Will Pause.':' Available Seats May Be Offered Immediately.'),
          'cmd_policy',{allocation,rolling:data.has('rolling'),transfers:data.has('transfers'),paused},'Apply Policy');
      }}>
        <label>New Seat Requests
          <select name="allocation" defaultValue={policy}>
            {Object.entries(policies).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label><input type="checkbox" name="paused" defaultChecked={game.paused}/> Hold New Offers Until I Resume</label>
        <label><input type="checkbox" name="rolling" defaultChecked={game.rolling}/> Fill Empty Seats At Running Cash Tables</label>
        <label><input type="checkbox" name="transfers" defaultChecked={game.transfers}/> Allow Mutual Swaps Before Play</label>
        <p>For A Draw, Hold Offers While Players Join. Resume To Allocate Available Seats.</p>
        <button type="submit">Review Policy</button>
      </form>
    </details>
    {!game.closed && <details>
      <summary>Request Reconfirmation</summary>
      <p>Ask Each Reserved Player Once. Checked-In, Late And Guest Seats Are Excluded. Unconfirmed Seats Are Automatically Released.</p>
      <form onSubmit={e=>{
        e.preventDefault();
        const minutes=Number(new FormData(e.currentTarget).get('minutes'));
        confirm('Request Reconfirmation?', 'Send A Seat Notice And Release Unconfirmed Reservations In '+minutes+' Minutes. Delivery Depends On Player Settings.', 'cmd_challenge',{minutes},'Send Request');
      }}>
        <label>Response Window In Minutes<input type="number" name="minutes" required min="10" max="1440" defaultValue="60"/></label>
        <button type="submit">Review Deadline</button>
      </form>
    </details>}
    {Array.isArray(game.roster) && !game.closed && <details>
      <summary>Seat A Walk-In</summary>
      {!game.roster.length ? <p>Add An Unlinked Guest To Your Roster First.</p> : game.waiting ? <p>Serve Waiting Players First.</p> : !empty.length ? <p>No Empty Seats</p> :
        <form onSubmit={e=>{
          e.preventDefault();
          const data=new FormData(e.currentTarget);
          const member=data.get('member');
          const [table,n]=data.get('place').split('/');
          confirm('Seat Walk-In?', 'Confirm The Player Is Present At '+place(game,table,n)+'. Other Members Will See Guest.', 'cmd_walkin',{member,table,seat:Number(n)},'Seat Guest');
        }}>
          <p>One Host Guest Per Table. Select An Approved Roster Entry.</p>
          <select required name="member" aria-label="Roster Guest" defaultValue="">
            <option disabled value="">Select Guest</option>
            {game.roster.map(m=><option key={m.member} value={m.member}>{m.name}</option>)}
          </select>
          <select required name="place" aria-label="Guest Seat" defaultValue="">
            <option disabled value="">Select Seat</option>
            {empty.map(s=><option key={s.table+s.seat} value={s.table+'/'+s.seat}>{place(game,s.table,s.seat)}</option>)}
          </select>
          <button type="submit">Review Walk-In</button>
        </form>}
    </details>}
    <p>TV Mode Shows Seat Numbers And Status Only. Keep The Host Screen Private.</p>
    <div className={styles.row}>
      <button type="button" onClick={showTV}>Open TV Mode</button>
      <a className={styles.companion} href={'/room-live?group='+encodeURIComponent(groupId)+'&mode=tv'}>TV Companion</a>
    </div>
  </section>;
}
