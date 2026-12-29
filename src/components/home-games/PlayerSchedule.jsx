import { useEffect, useState } from 'react';
import HomePlanner from './HomePlanner';
import HomeGameLineup from './HomeGameLineup';
import { calendarLinks, calendarFile, playerSchedule } from '../../lib/home-games/playerSchedule.mjs';

export default function PlayerSchedule({events,groups,userId,dashboard=false,focus,showGame}) {
  const [selected, select] = useState(null);
  const [planner,plan]=useState(null);
  useEffect(()=>{
    if (!focus) return;
    plan(null);
    select(focus.id);
    document.getElementById('night-'+focus.id)?.scrollIntoView({block:'start'});
  },[focus]);
  const items = dashboard ? events : playerSchedule(events);
  if (!items.length) return null;
  return <section aria-label="My Poker Schedule" className={dashboard ? undefined : 'cmd-panel mb-5 p-4'}>
    {!dashboard && <><h2 className="text-xl font-bold text-white">My Poker Schedule</h2>
      <a href="/hub/my-poker-nights" className="cmd-btn">My Poker Nights</a></>}
    {items.map(e=>{
      const group=groups.find(g=>g.id===e.group_id);
      const room=group?.club_code ? '/home-game/'+encodeURIComponent(group.club_code) :
        '/hub/commander/home-games/'+encodeURIComponent(e.group_id);
      const url=room+'?lineupEvent='+encodeURIComponent(e.id)+'#lineup';
      const file=calendarFile(e);
      const links=calendarLinks(e);
      return <article id={dashboard?'night-'+e.id:undefined} key={e.id} className="py-3 border-b border-white/10">
        <h3 className="font-bold text-white">{e.title} · {e.commander_home_groups?.name}</h3>
        <p>{e.status==='in_progress' ? 'In Progress' : e.scheduled_date+' · '+e.start_time?.slice(0,5)+' '+(e.zone || 'Room Time')}</p>
        <p>{({yes:e.my_confirmed ? 'Confirmed' : 'RSVP Sent',no:'Declined',maybe:'Maybe',waitlist:'Waitlisted',pending:'Pending Approval'})[e.my_rsvp] || 'No Reply Yet'}</p>
        {dashboard && <>
          <p>{e.game_type?.toUpperCase()} {e.stakes} · {e.open} Empty · {e.playing} Playing · {e.friends} {e.friends===1?'Friend':'Friends'} At The Tables</p>
          {e.spot && <p>Table {e.spot.table} · Seat {e.spot.seat} · {e.spot.status==='seated'?'Playing':e.arrived?'Checked In':'Reserved'}</p>}
          {e.queue==='offered' && <p>Seat Offer · Respond By {new Date(e.deadline).toLocaleString()}</p>}
        </>}
        {e.conflict && <p className="text-[#9ADFFF]">Overlaps Another Game You Accepted</p>}
        <div className="mt-2 flex flex-wrap gap-2" data-schedule-actions>
          {showGame && e.conflictWith && <button type="button" className="cmd-btn" onClick={()=>showGame(e.conflictWith)}>Review Overlapping Game</button>}
          {userId && <button type="button" className="cmd-btn cmd-btn-primary" aria-expanded={selected===e.id} onClick={()=>select(selected===e.id?null:e.id)}>{selected===e.id?'Hide Seats':dashboard && e.spot?'Ticket And Check-In':dashboard && e.queue?'Review Waiting List':'RSVP And Pick A Seat'}</button>}
          {dashboard && <button type="button" className="cmd-btn" aria-expanded={planner===e.id}
            onClick={()=>plan(planner===e.id?null:e.id)}>{planner===e.id?'Hide Planner':'Game Planner'}</button>}
          {dashboard && e.host_id && e.host_id!==userId && <a className="cmd-btn" href={'/hub/messenger?recipientId='+encodeURIComponent(e.host_id)+'&recipientName=Host'}>Message Host</a>}
          <a className="cmd-btn" href={url}>{group?.club_code ? 'View Lineup' : 'View Game'}</a>
          {file && <a className="cmd-btn" href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(file)} download="home-game.ics">Add To Calendar</a>}
          {links && <><a className="cmd-btn" href={links.google} target="_blank" rel="noreferrer">Google Calendar</a>
            <a className="cmd-btn" href={links.outlook} target="_blank" rel="noreferrer">Outlook</a></>}
        </div>
        {dashboard && planner===e.id && <HomePlanner groupId={e.group_id} initialGame={e.id}/>}
        {userId && selected===e.id && <HomeGameLineup groupId={e.group_id} userId={userId} eventId={e.id} area={[group?.city ?? e.city, group?.state ?? e.state].filter(Boolean).join(', ')} arrival={focus?.id===e.id && focus.action==='eta'} embedded />}
      </article>;
    })}
  </section>;
}
