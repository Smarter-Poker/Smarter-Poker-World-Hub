import { calendarFile, playerSchedule } from '../../lib/home-games/playerSchedule.mjs';

export default function PlayerSchedule({events,groups}) {
  const items = playerSchedule(events);
  if (!items.length) return null;
  return <section aria-label="My Poker Schedule" className="cmd-panel mb-5 p-4">
    <h2 className="text-xl font-bold text-white">My Poker Schedule</h2>
    {items.map(e=>{
      const group=groups.find(g=>g.id===e.group_id);
      const url=group?.club_code ? '/home-game/'+encodeURIComponent(group.club_code)+'?lineupEvent='+encodeURIComponent(e.id)+'#lineup' :
        '/hub/commander/home-games/'+encodeURIComponent(e.group_id);
      const file=calendarFile(e);
      return <article key={e.id} className="py-3 border-b border-white/10">
        <h3 className="font-bold text-white">{e.title} · {e.commander_home_groups?.name}</h3>
        <p>{e.status==='in_progress' ? 'In Progress' : e.scheduled_date+' · '+e.start_time?.slice(0,5)+' '+(e.zone || 'Room Time')}</p>
        <p>{({yes:e.my_confirmed ? 'Confirmed' : 'RSVP Sent',no:'Declined',maybe:'Maybe',waitlist:'Waitlisted',pending:'Pending Approval'})[e.my_rsvp] || 'No Reply Yet'}</p>
        {e.conflict && <p className="text-[#9ADFFF]">Overlaps Another Game You Accepted</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <a className="cmd-btn cmd-btn-primary" href={url}>{group?.club_code ? 'View Lineup' : 'View Game'}</a>
          {file && <a className="cmd-btn" href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(file)} download="home-game.ics">Add To Calendar</a>}
        </div>
      </article>;
    })}
  </section>;
}
