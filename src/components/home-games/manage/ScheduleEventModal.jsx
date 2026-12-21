import { useState, useEffect, useRef } from 'react';
import { Calendar, Loader2, X } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import useAccessibleDialog from '../../../hooks/useAccessibleDialog';
import { getAccessToken } from '../../../lib/authUtils';
import { planner } from '../../../lib/home-games/plannerRpc';
import { getLocalDateKey, nextGameDate } from '../../../lib/home-games/playerSchedule.mjs';
import { makeIdemKey } from './requests';

// The manage page keeps this mounted after it is first opened, so a game the
// host started typing is still here when they close the dialog and come back.
export default function ScheduleEventModal({ isOpen, onClose, onSubmit, group, events }) {
  const [eventData, setEventData] = useState({
    scheduled_date: '',
    scheduled_time: '19:00',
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
    if (!remove && (!eventData.scheduled_time || !Number.isInteger(eventData.min_players) || eventData.min_players<2 || eventData.min_players>eventData.max_players)) return toast.error('Check Start Time And Minimum Players');
    if(saving||!templateName.trim())return;
    saveLock(true);
    try {
      await planner(group.id,null,remove?'forget_template':'template',{...eventData,name:templateName.trim()});
      library((await planner(group.id)).templates||{});
      toast.success(remove?'Template Removed':'Template Saved');
    } catch {toast.error('Could Not Verify Template Change');}
    finally {saveLock(false);}
  }
  const [minDate, setMinDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMinDate(getLocalDateKey(group?.timezone));
    }
  }, [isOpen, group?.timezone]);
  // Phase 41/audit-sweep-B-mgmt: idempotency token kept stable across
  // retries until a 2xx or 4xx settles (then rotate). Network/5xx errors
  // keep the token so a safe retry doesn't double-create the event.
  const idemKeyRef = useRef(makeIdemKey());
  const scheduleDialog = useAccessibleDialog({
    open: isOpen,
    onClose,
    dismissDisabled: submitting,
  });

  async function handleSubmit() {
    if (!eventData.scheduled_date) return;
    if (eventData.scheduled_date<minDate) return toast.error('Choose A Current Or Future Game Date');

    if (submitting) return;
    if (!eventData.scheduled_time || !Number.isInteger(eventData.min_players) || eventData.min_players<2 || eventData.min_players>eventData.max_players) return toast.error('Check Start Time And Minimum Players');
    setSubmitting(true);

    try {
        const token = getAccessToken();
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
          title: eventData.title.trim() || undefined,
          min_players: eventData.min_players,
          allow_guests: eventData.allow_guests,
          guest_limit: eventData.guest_limit,
          food_drinks: eventData.food_drinks.trim() || undefined,
          stakes: eventData.stakes,
          game_type: eventData.game_type,
          max_players: eventData.max_players,
          special_rules: eventData.notes || undefined
        })
      });

      const data = await res.json();
      const created = res.ok && !data.error && data.success !== false && data.event?.id;
      // A confirmed create or refusal rotates the token so the next
      // attempt is a fresh logical operation. Keep it on 5xx/network so
      // the retry stays deduplicated.
      if (created || (res.status >= 400 && res.status < 500)) {
        idemKeyRef.current = makeIdemKey();
      }

      if (created) {
        onSubmit?.(data.event);
        onClose();
      } else {
        // B13: surface PAST_SCHEDULED_DATE from the DB trigger
        const errMsg = data.error?.message || (typeof data.error === 'string' ? data.error : '');
        if (errMsg.includes('PAST_SCHEDULED_DATE') || errMsg.includes('past')) {
          toast.error('Cannot Schedule A Game In The Past - Please Choose A Future Date');
        } else {
          toast.error(errMsg || 'Failed To Schedule Game');
        }
      }
    } catch (error) {
      console.warn('Failed to schedule event:', error);
      toast.error(error.message || 'Failed To Schedule Game');
    } finally {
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

        <div className="p-4 space-y-4">
          <details className="space-y-3">
            <summary className="cursor-pointer py-2">Saved Templates And Quick Dates</summary>
            <label className="block">Templates<select className="w-full cmd-input" value="" onChange={e=>{
              const name=e.target.value;
              if(!Object.hasOwn(templates,name))return;
              nameTemplate(name);setEventData(old=>({...old,...templates[name]}));
            }}><option value="">Choose Template</option>{Object.keys(templates).map(k=><option key={k}>{k}</option>)}</select></label>
            <label className="block">Template Name<input className="w-full cmd-input" maxLength={60} value={templateName} onChange={e=>nameTemplate(e.target.value)}/></label>
            <p>Templates Save Settings For Hosts, Excluding The Date And Private Directions.</p>
            <button type="button" className="cmd-btn" disabled={!templateName.trim()||saving} onClick={()=>saveTemplate()}>{Object.hasOwn(templates,templateName.trim())?'Update Template':'Save As Template'}</button>
            {Object.hasOwn(templates,templateName.trim())&&<button type="button" className="cmd-btn" disabled={saving} onClick={()=>saveTemplate(true)}>Remove Template</button>}
            <div className="flex flex-wrap gap-2">{['Friday','Saturday','Sunday'].map((day,i)=><button key={day} type="button" disabled={!minDate} className="cmd-btn" onClick={()=>{
              // Compute from today's venue date at click time, including after an overnight pause.
              const today=getLocalDateKey(group?.timezone);
              setMinDate(today);
              setEventData(prev=>({...prev,scheduled_date:nextGameDate(today,(5+i)%7)}));
            }}>Next {day}</button>)}</div>
          </details>
          {!!events.length && <label className="block">Copy Game Settings
            <select className="w-full cmd-input" value="" onChange={e=>{
              const game=events.find(item=>item.id===e.target.value);
              if (!game) return;
              setEventData(prev=>({...prev,title:game.title||'',scheduled_time:game.start_time?.slice(0,5)||prev.scheduled_time,
                game_type:game.game_type||prev.game_type,stakes:game.stakes||'',min_players:game.min_players||2,max_players:game.max_players||9,
                notes:game.special_rules||'',food_drinks:game.food_drinks||'',allow_guests:!!game.allow_guests,guest_limit:game.guest_limit||1}));
            }}>
              <option value="">Choose A Game</option>
              {events.map(game=><option key={game.id} value={game.id}>{game.scheduled_date} · {game.title || game.game_type}</option>)}
            </select></label>}
          <label className="block">Game Name<input className="w-full cmd-input" maxLength={100} value={eventData.title} onChange={e=>setEventData({...eventData,title:e.target.value})}/></label>
          <label className="block">Game Type<input className="w-full cmd-input" list="night-formats" maxLength={40} value={eventData.game_type} onChange={e=>setEventData({...eventData,game_type:e.target.value})}/></label>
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
              <label htmlFor="schedule-home-game-time" className="block text-sm font-medium text-white mb-2">Time {group?.timezone || '(Room Time)'}</label>
              <input
                id="schedule-home-game-time"
                type="time"
                value={eventData.scheduled_time}
                onChange={(e) => setEventData(prev => ({ ...prev, scheduled_time: e.target.value }))}
                className="w-full h-10 px-3 cmd-input"
              />
            </div>
          </div>

          <div>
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
            <label className="block text-sm font-medium text-white mb-2">Max Players</label>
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

          <label className="block">Minimum Players<input className="w-full cmd-input" type="number" min="2" max={eventData.max_players} value={eventData.min_players} onChange={e=>setEventData({...eventData,min_players:e.target.value ? Number(e.target.value):''})}/></label>
          <label className="block"><input type="checkbox" checked={eventData.allow_guests} onChange={e=>setEventData({...eventData,allow_guests:e.target.checked})}/> Allow Guest Requests</label>
          {eventData.allow_guests && <label className="block">Guest Limit<select className="w-full cmd-input" value={eventData.guest_limit} onChange={e=>setEventData({...eventData,guest_limit:Number(e.target.value)})}>
            {Array.from({length:20},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>}
          <label className="block">Food And Drinks<textarea className="w-full cmd-input" maxLength={500} value={eventData.food_drinks} onChange={e=>setEventData({...eventData,food_drinks:e.target.value})}/></label>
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
        </div>

        <div className="p-4 border-t border-[#445E77]">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!eventData.scheduled_date || submitting}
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
