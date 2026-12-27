// The Hub schedules a first game in the group's general area. Its event
// payload deliberately contains no residential location or access settings.
export default function CreateGameForm({ groupId, initialData, isLoading, onSubmit, onCancel, timezone }) {
  const input = 'cmd-input w-full min-w-0';
  function submit(event) {
    event.preventDefault();
    if (isLoading) return;
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form);
    const amount = key => data[key] === '' ? null : Number(data[key]);
    const low = amount('buy_in_min');
    const high = amount('buy_in_max');
    if (low != null && high != null && high < low) {
      const field = event.currentTarget.elements.namedItem('buy_in_max');
      field.setCustomValidity('Enter A Maximum At Least As High As The Minimum');
      field.reportValidity();
      return;
    }
    onSubmit({ ...data, group_id: groupId, title: data.title.trim(), buy_in_min: low,
      buy_in_max: high, max_players: Number(data.max_players), allow_guests: form.has('allow_guests') });
  }
  const fields = [
    ['title','Game Name','text',{required:true,pattern:'.*\\S.*',maxLength:100}],
    ['event_date','Game Date','date',{required:true}],
    ['start_time','Start Time','time',{required:true}],['end_time','End Time','time'],
    ['stakes','Stakes','text',{maxLength:40}],['max_players','Seats','number',{required:true,min:2,max:100}],
    ['buy_in_min','Minimum Buy-In','number',{min:0,max:1000000}],['buy_in_max','Maximum Buy-In','number',{min:0,max:1000000}],
    ['description','Description','text',{maxLength:2000}],['notes','House Rules','text',{maxLength:2000}]
  ];
  return (
    <form className="cmd-panel p-4 space-y-4" onSubmit={submit}
      onChange={event => event.currentTarget.elements.namedItem('buy_in_max').setCustomValidity('')}>
      <h3 className="text-lg font-bold text-white">Schedule Your First Game</h3>
      <p className="text-sm text-[#BDD0E2]">Only The General Area Appears On The Map. Players Contact You Directly For The Address. Keep It Out Of Public Fields.</p>
      {timezone && <p className="text-sm text-[#BDD0E2]">Room Time Zone · {timezone}</p>}
      <fieldset disabled={isLoading} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#CEE5FF]">
        <label>Game Type<select name="game_type" className={input} defaultValue={initialData.game_type || ''} required>
          <option value="">Choose A Game</option>
          {Object.entries({nlhe:"No Limit Hold’em",plo:'Pot Limit Omaha',plo5:'PLO-5',plo6:'PLO-6',mixed:'Mixed Games',limit:'Limit Hold’em',stud:'Stud',other:'Other'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        {fields.map(([name,label,type,options])=><label key={name}>{label}
          <input className={input} name={name} type={type} defaultValue={initialData[name]} {...options}/>
        </label>)}
        <label><input type="checkbox" name="allow_guests"/> Allow Guests</label>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={isLoading} className="cmd-btn cmd-btn-primary">{isLoading?'Scheduling…':'Schedule Game'}</button>
        <button type="button" disabled={isLoading} className="cmd-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
