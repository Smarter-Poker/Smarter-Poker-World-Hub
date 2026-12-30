import { useState, useEffect, useRef } from 'react';
import { Calendar, Loader2, X } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import useAccessibleDialog from '../../../hooks/useAccessibleDialog';
import { getAccessToken } from '../../../lib/authUtils';
import { planner } from '../../../lib/home-games/plannerRpc';
import { getLocalDateKey, nextGameDate } from '../../../lib/home-games/playerSchedule.mjs';
import { hostErrorMessage } from '../../../lib/home-games/hostErrors.mjs';
import { venueTimeZone, scheduleTimeZoneForVenue } from '../../../lib/poker-near-me/pnmToday.mjs';
import { registrationDeadline, suggestedNights, savedScheduleMatches, eventProblem, guestCapacity, locationProblem, templateProblem } from '../../../lib/home-games/hostSchedule.mjs';
import { applyScheduleDraft, mentionsTournament } from '../../../lib/home-games/scheduleDraft.mjs';
import { makeIdemKey } from './requests';
import { PaymentWordingWarning } from '../PaymentSafetyNotice';

// The manage page keeps this mounted after it is first opened, so a game the
// host started typing is still here when they close the dialog and come back.
export default function ScheduleEventModal({ isOpen, onClose, onSubmit, onReview, group, events, initialDraft = null }) {
  const zone = scheduleTimeZoneForVenue(group);
  const areaZone = venueTimeZone({state: group?.state});
  const needsReview = areaZone && areaZone !== zone;
  const [confirmedZone, confirmZone] = useState('');
  const nights = isOpen ? suggestedNights(group,events) : [];
  const busy = useRef(false);
  const [review, setReview] = useState('');
  const [eventData, setEventData] = useState({
    scheduled_date: '',
    scheduled_time: /^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(group?.typical_time) ? group.typical_time.slice(0,5) : '19:00',
    end_time: '',
    cutoff_hours: '',
    buyin_min:group?.typical_buyin_min ?? '', buyin_max:group?.typical_buyin_max ?? '',
    title: '', food_drinks: '', allow_guests: false, guest_limit: 1, min_players: Math.min(4,group?.max_players||9),
    stakes: group?.default_stakes || group?.stakes || '$1/$2',
    game_type: group?.default_game_type || group?.game_type || 'nlhe',
    max_players: group?.max_players || 9,
    notes: ''
  });
  const [templates,library]=useState({});
  const [templateName,nameTemplate]=useState('');
  const [saving,saveLock]=useState(false);
  useEffect(()=>{
    if(!isOpen || !group?.id) return;
    let active=true;
    planner(group.id).then(row=>{if(active)library(row.templates||{});}).catch(()=>{if(active)toast.error('Could Not Load Templates');});
    return ()=>{active=false;};
  },[isOpen,group?.id]);
  async function saveTemplate(remove=false){
    const issue = locationProblem(templateName) || templateProblem(eventData);
    if (!remove && issue) return toast.error(issue);
    if(saving||!templateName.trim())return;
    saveLock(true);
    try {
      await planner(group.id,null,remove?'forget_template':'template',{
        name:templateName.trim(), scheduled_time:eventData.scheduled_time, end_time:eventData.end_time || '',
        cutoff_hours:eventData.cutoff_hours || '', buyin_min:eventData.buyin_min, buyin_max:eventData.buyin_max,
        title:eventData.title, min_players:eventData.min_players, max_players:eventData.max_players,
        game_type:eventData.game_type, stakes:eventData.stakes, allow_guests:eventData.allow_guests,
        guest_limit:eventData.allow_guests ? eventData.guest_limit : 1,
        food_drinks:eventData.food_drinks, notes:eventData.notes,
      });
      library((await planner(group.id)).templates||{});
      toast.success(remove?'Template Removed':'Template Saved');
    } catch {toast.error('Could Not Verify Template Change');}
    finally {saveLock(false);}
  }
  const [minDate, setMinDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      confirmZone('');
      setMinDate(getLocalDateKey(zone));
    }
  }, [isOpen, zone, group?.id, areaZone]);
  // A draft from JARVIS, a poll or an earlier game fills the form once. Opening
  // the form again keeps what the host typed since.
  const usedDraft = useRef(null);
  const [draftFrom, setDraftFrom] = useState(null);
  useEffect(() => {
    if (!isOpen || !initialDraft || review || usedDraft.current === initialDraft) return;
    usedDraft.current = initialDraft;
    setDraftFrom(initialDraft);
    setEventData(old => applyScheduleDraft(old, initialDraft, getLocalDateKey(zone)));
  }, [isOpen, initialDraft, review, zone]);
  const deadline = registrationDeadline(eventData,zone);
  // Transport failures and throttling can follow a committed write. Keep the
  // operation key, and require schedule review before risking another write.
  const idemKeyRef = useRef(makeIdemKey());
  const scheduleDialog = useAccessibleDialog({
    open: isOpen,
    onClose,
    dismissDisabled: submitting,
  });

  async function handleSubmit() {
    if (busy.current || submitting || review) return;
    if (needsReview && confirmedZone !== zone) return toast.error('Confirm The Room Time Zone Before Scheduling.');
    const problem = eventProblem(eventData, zone);
    if (problem) return toast.error(problem);
    const token = getAccessToken();
    if (!token) return toast.error('Sign In Again Before Scheduling A Game.');
    busy.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/commander/home-games/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': idemKeyRef.current,
        },
        // 2026-07-25 audit fix: the events API requires scheduled_date and
        // start_time as SEPARATE fields (packing the time into scheduled_date
        // broke creation) and expects special_rules, not notes - same mapping
        // create.js uses.
        body: JSON.stringify({
          group_id: group.id,
          scheduled_date: eventData.scheduled_date,
          start_time: eventData.scheduled_time,
          ...(eventData.end_time ? { end_time: eventData.end_time } : {}),
          ...(deadline ? { rsvp_closes_at: deadline } : {}),
          buyin_min:eventData.buyin_min === '' ? undefined : Number(eventData.buyin_min),
          buyin_max:eventData.buyin_max === '' ? undefined : Number(eventData.buyin_max),
          title: eventData.title.trim() || undefined,
          min_players: eventData.min_players,
          allow_guests: eventData.allow_guests,
          guest_limit: eventData.allow_guests ? eventData.guest_limit : 1,
          food_drinks: eventData.food_drinks.trim() || undefined,
          stakes: eventData.stakes,
          game_type: eventData.game_type,
          max_players: eventData.max_players,
          special_rules: eventData.notes || undefined
        })
      });

      const data = await res.json();
      const created = res.ok && !data?.error && data?.success !== false
        && savedScheduleMatches(data.event,group.id,eventData,zone)
        && typeof data?.event?.id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.event.id);
      if (created) {
        idemKeyRef.current = makeIdemKey();
        setEventData(previous => ({ ...previous, scheduled_date: '' }));
        setDraftFrom(null);
        if (data.host_seat_confirmed === false) toast.warning('Game Saved. Check Your Host Seat On The Roster.', 8000);
        onClose();
        onSubmit?.(data.event);
      } else if ([400,401,403,404,422].includes(res.status)) {
        idemKeyRef.current = makeIdemKey();
        toast.error(hostErrorMessage(data, 'Failed To Schedule Game'));
      } else {
        setReview(eventData.scheduled_date);
      }
    } catch {
      setReview(eventData.scheduled_date);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      ref={scheduleDialog.dialogRef}
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
      data-pnm-home-games="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-home-game-title"
      tabIndex={-1}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose?.();
      }}
    >
      <div className="cmd-panel cmd-corner-lights w-full max-w-md max-h-[88dvh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-[#445E77]">
          <h3 id="schedule-home-game-title" className="text-lg font-semibold text-white">Schedule Game</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
            disabled={submitting}
            aria-label="Close Schedule Dialog"
          >
            <X className="w-5 h-5 text-[#9FB3C8]" />
          </button>
        </div>

        {review && <div role="alert" className="m-4 rounded-xl border border-[#6694BF] bg-[#0B1C34] p-4 text-white">
          <p>Saving Is Unconfirmed For {review}. Review Your Group Schedule Before Trying Again.</p>
          <button type="button" className="cmd-btn cmd-btn-secondary mt-3" onClick={() => {
            setReview('');
            onClose();
            onReview?.();
          }}>Review Group Schedule</button>
        </div>}
        <fieldset className="min-w-0 p-4 space-y-4" disabled={submitting || !!review}>
          <p className="text-sm text-[#C9E4FF]">Room Time Zone · {zone}. Players Contact You Directly For The Address. Keep It Out Of Game Notes And Templates.</p>
          {draftFrom && <div role="status" className="rounded-xl border border-[#6694BF] bg-[#0B1C34] p-3 text-sm text-white">
            <p>{draftFrom.source}{draftFrom.text ? ' · ' + draftFrom.text : ''}</p>
            <p>Check Every Field. Details That Were Not Stated Keep Your Usual Settings.</p>
            {mentionsTournament(draftFrom.text) && <p>This Form Schedules Cash Games. Use The Tournaments Tab For A Tournament.</p>}
          </div>}
          {needsReview && <div className="rounded-xl border border-[#6694BF] bg-[#0B1C34] p-3 text-white">
            <p role="alert">The Usual Zone For This State Is {areaZone}. Check Settings If The Room Clock Is Wrong.</p>
            <label className="flex items-center gap-2 py-3"><input type="checkbox" checked={confirmedZone===zone}
              onChange={e=>confirmZone(e.target.checked?zone:'')}/>Use {zone} For This Game</label>
          </div>}
          {nights.length>0 && <section aria-label="Dates From Room Settings" className="space-y-2 rounded-xl border border-[#39638D] bg-[#07182D] p-3 text-white">
            <h3>Suggested Dates · {zone}</h3>
            <p className="text-sm text-[#C9E4FF]">Choose A Date To Review. Nothing Is Published Until You Schedule.</p>
            <div className="flex flex-wrap gap-2">{nights.map(({date,time})=><button key={date} type="button" className="cmd-btn cmd-btn-secondary"
              aria-pressed={eventData.scheduled_date===date && eventData.scheduled_time===time}
              onClick={()=>setEventData(old=>({...old,scheduled_date:date,scheduled_time:time}))}>{date} · {time}</button>)}</div>
          </section>}
          <details className="space-y-3">
            <summary className="cursor-pointer py-2">Saved Templates And Quick Dates</summary>
            <label className="block">Templates<select className="w-full cmd-input" value="" onChange={e=>{
              const name=e.target.value;
              if(!Object.hasOwn(templates,name))return;
              nameTemplate(name);
              const template=templates[name];
              // Old templates can have null optional fields. Reset those
              // instead of reusing notes from the previous game.
              setEventData(old => ({ ...old,
                buyin_min:template.buyin_min ?? group?.typical_buyin_min ?? '',
                buyin_max:template.buyin_max ?? group?.typical_buyin_max ?? '',
                end_time:template.end_time ?? '',
                cutoff_hours:template.cutoff_hours ?? '',
                title:template.title ?? '', notes:template.notes ?? '',
                stakes:template.stakes ?? '', food_drinks:template.food_drinks ?? '',
                game_type:template.game_type ?? '', scheduled_time:template.scheduled_time ?? '',
                min_players:template.min_players ?? 2, max_players:template.max_players ?? old.max_players,
                allow_guests:!!template.allow_guests, guest_limit:template.guest_limit ?? 1 }));
            }}><option value="">Choose Template</option>{Object.keys(templates).map(k=><option key={k}>{k}</option>)}</select></label>
            <label className="block">Template Name<input className="w-full cmd-input" maxLength={60} value={templateName} onChange={e=>nameTemplate(e.target.value)}/></label>
            <p>Templates Save Settings For Hosts, Excluding The Date And Private Directions.</p>
            <button type="button" className="cmd-btn" disabled={!templateName.trim()||saving} onClick={()=>saveTemplate()}>{Object.hasOwn(templates,templateName.trim())?'Update Template':'Save As Template'}</button>
            {Object.hasOwn(templates,templateName.trim())&&<button type="button" className="cmd-btn" disabled={saving} onClick={()=>saveTemplate(true)}>Remove Template</button>}
            <div className="flex flex-wrap gap-2">{['Friday','Saturday','Sunday'].map((day,i)=><button key={day} type="button" disabled={!minDate} className="cmd-btn" onClick={()=>{
              // Compute from today's venue date at click time, including after an overnight pause.
              const today=getLocalDateKey(zone);
              setMinDate(today);
              setEventData(prev=>({...prev,scheduled_date:nextGameDate(today,(5+i)%7)}));
            }}>Next {day}</button>)}</div>
          </details>
          {!!events.length && <label className="block">Copy Game Settings
            <select className="w-full cmd-input" value="" onChange={e=>{
              const game=events.find(item=>item.id===e.target.value);
              if (!game) return;
              setEventData(prev=>({...prev,buyin_min:game.buyin_min??'',buyin_max:game.buyin_max??'',title:game.title||'',scheduled_time:game.start_time?.slice(0,5)||prev.scheduled_time,
                game_type:game.game_type||prev.game_type,stakes:game.stakes||'',min_players:game.min_players||2,max_players:game.max_players||9,
                notes:game.special_rules||'',food_drinks:game.food_drinks||'',allow_guests:!!game.allow_guests,guest_limit:game.guest_limit||1}));
            }}>
              <option value="">Choose A Game</option>
              {events.map(game=><option key={game.id} value={game.id}>{game.scheduled_date} · {game.title || game.game_type}</option>)}
            </select></label>}
          <label className="block">Game Name<input className="w-full cmd-input" maxLength={100} value={eventData.title} onChange={e=>setEventData(old => ({...old,title:e.target.value}))}/></label>
          <label className="block">Game Type<input className="w-full cmd-input" list="night-formats" maxLength={40} value={eventData.game_type} onChange={e=>setEventData(old => ({...old,game_type:e.target.value}))}/></label>
          <datalist id="night-formats">{['nlhe','plo','plo5','plo6','mixed','Dealer’s Choice','HORSE','Big O','Pineapple','Crazy Pineapple','Short Deck'].map(t=><option key={t} value={t}/>)}</datalist>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label htmlFor="schedule-home-game-date" className="block text-sm font-medium text-white mb-2">Date</label>
              <input
                ref={scheduleDialog.initialFocusRef}
                id="schedule-home-game-date"
                type="date"
                value={eventData.scheduled_date}
                onChange={(e) => setEventData(prev => ({ ...prev, scheduled_date: e.target.value }))}
                min={minDate || undefined}
                className="w-full h-10 px-3 cmd-input"
              />
            </div>
            <div>
              <label htmlFor="schedule-home-game-time" className="block text-sm font-medium text-white mb-2">Time</label>
              <input
                id="schedule-home-game-time"
                type="time"
                value={eventData.scheduled_time}
                onChange={(e) => setEventData(prev => ({ ...prev, scheduled_time: e.target.value }))}
                className="w-full h-10 px-3 cmd-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <label className="block text-sm font-medium text-white">End Time (Optional)
              <input id="schedule-end-time" type="time" value={eventData.end_time}
                onChange={(e) => setEventData(prev => ({ ...prev, end_time: e.target.value }))}
                className="w-full h-10 px-3 cmd-input mt-1" />
            </label>
            <label className="block text-sm font-medium text-white">RSVP Cutoff Hours Before Start
              <input aria-describedby="schedule-deadline" id="schedule-cutoff-hours" type="number" min="0" max="168" step="1" placeholder="Optional"
                value={eventData.cutoff_hours}
                onChange={(e) => setEventData(prev => ({ ...prev, cutoff_hours: e.target.value }))}
                className="w-full h-10 px-3 cmd-input mt-1" />
            </label>
            <p id="schedule-deadline" aria-live="polite" className="col-span-full text-sm text-[#C9E4FF]">
              {deadline ? 'RSVPs Close · '+new Date(deadline).toLocaleString('en-US',{
                timeZone:zone,weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
              }) : Number(eventData.cutoff_hours) > 0 ? 'Choose A Valid Date And Start Time To Preview The Deadline.' : 'Blank Or Zero Keeps RSVPs Open Until Game Time.'}
            </p>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              {['buyin_min','buyin_max'].map(key=><label key={key} className="min-w-0 text-sm text-white">{key==='buyin_min'?'Minimum Buy-In':'Maximum Buy-In'}
                <input type="number" min="0" max="1000000" step="1" className="cmd-input w-full" id={'schedule-'+key}
                  value={eventData[key]} onChange={e=>setEventData(old=>({...old,[key]:e.target.value}))}/>
              </label>)}
            </div>
            <label htmlFor="schedule-home-game-stakes" className="block text-sm font-medium text-white mb-2">Stakes</label>
            <input
              id="schedule-home-game-stakes" maxLength={40}
              type="text"
              value={eventData.stakes}
              onChange={(e) => setEventData(prev => ({ ...prev, stakes: e.target.value }))}
              className="w-full h-10 px-3 cmd-input"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white mb-2" htmlFor="schedule-seat-limit">Max Players</label>
            <input id="schedule-seat-limit" className="cmd-input w-full mb-2" type="number" min="2" max="100"
              value={eventData.max_players}
              onChange={e => setEventData(old => ({ ...old, max_players: e.target.value === '' ? '' : Number(e.target.value) }))}/>
            <div className="flex gap-2">
              {[6, 8, 9, 10].map((num) => (
                <button
                  key={num}
                  type="button"
                  aria-pressed={eventData.max_players === num}
                  onClick={() => setEventData(prev => ({ ...prev, max_players: num }))}
                  className={`flex-1 h-10 rounded-lg border font-medium transition-colors ${
                    eventData.max_players === num
                      ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                      : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <label className="block">Minimum Players<input className="w-full cmd-input" type="number" min="2" max={eventData.max_players} value={eventData.min_players} onChange={e=>setEventData(old => ({...old,min_players:e.target.value ? Number(e.target.value):''}))}/></label>
          <label className="block"><input type="checkbox" checked={eventData.allow_guests} onChange={e=>setEventData(old => ({...old,allow_guests:e.target.checked}))}/> Allow Guest Requests</label>
          {eventData.allow_guests && <label className="block">Guest Limit<select className="w-full cmd-input" value={eventData.guest_limit} onChange={e=>setEventData(old => ({...old,guest_limit:Number(e.target.value)}))}>
            {eventData.guest_limit > guestCapacity(eventData.max_players) && <option disabled value={eventData.guest_limit}>Choose A Lower Limit</option>}
            {Array.from({length:guestCapacity(eventData.max_players)},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>}
          <label className="block">Food And Drinks<textarea className="w-full cmd-input" maxLength={500} value={eventData.food_drinks} onChange={e=>setEventData(old => ({...old,food_drinks:e.target.value}))}/></label>
          <div>
            <label htmlFor="schedule-home-game-notes" className="block text-sm font-medium text-white mb-2">House Rules And Notes (Visible To Members)</label>
            <textarea
              id="schedule-home-game-notes" maxLength={2000}
              value={eventData.notes}
              onChange={(e) => setEventData(prev => ({ ...prev, notes: e.target.value }))}
              placeholder="Any Special Details For This Game..."
              rows={2}
              className="w-full px-3 py-2 cmd-input resize-none"
            />
          </div>
          <PaymentWordingWarning texts={[eventData.title, eventData.notes, eventData.food_drinks]} />
          {templateProblem(eventData) && <p role="status" className="text-sm text-[#BDD0E2]">{templateProblem(eventData)}</p>}
        </fieldset>

        <div className="p-4 border-t border-[#445E77]">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!eventData.scheduled_date || submitting || !!review}
            className="cmd-btn cmd-btn-primary w-full h-12 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Calendar className="w-5 h-5" />
                Schedule Game
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
