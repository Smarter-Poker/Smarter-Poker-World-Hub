import { locationProblem } from './hostSchedule.mjs';
import { listingFieldsProblem } from './listingText.mjs';
// Only fields the editor actually owns. Never send the staff view or nested settings.
export const fields = Object.freeze({
  name: 'Group Name', description: 'Description', stakes: 'Stakes', default_game_type: 'Format',
  typical_buyin_min: 'Minimum Buy-In', typical_buyin_max: 'Maximum Buy-In', max_players: 'Capacity',
  timezone: 'Time Zone', contact_phone: 'Public Phone', website_url: 'Public Link',
  requires_approval: 'Member Approval', visibility: 'Group Visibility',
});

function normalize(key, value) {
  if (typeof value === 'string') value = value.trim();
  if (value == null || value === '') return null;
  if (['typical_buyin_min','typical_buyin_max','max_players'].includes(key)) return Number(value);
  return value;
}

export function changesFor(base, draft) {
  const changes = {};
  for (const key of Object.keys(fields)) {
    if (!Object.hasOwn(draft, key)) continue;
    const value = normalize(key, draft[key]);
    if (normalize(key, base[key]) !== value) changes[key] = value;
  }
  return changes;
}

export function settingsError(base, changes) {
  const row = { ...base, ...changes };
  if (!base.updated_at) return 'Refresh To Verify The Current Settings Before Saving.';
  const location = locationProblem(changes.name,changes.description,changes.website_url,changes.contact_phone,changes.default_game_type,changes.stakes);
  if (location) return location;
  const listing = listingFieldsProblem(changes);
  if (listing) return listing.problem;
  if (!row.name?.trim()) return 'Enter A Group Name.';
  if ('max_players' in changes && (!Number.isInteger(row.max_players) || row.max_players < 2 || row.max_players > 100)) return 'Choose A Capacity From 2 To 100.';
  const {typical_buyin_min: min, typical_buyin_max: max} = row;
  if ('typical_buyin_min' in changes || 'typical_buyin_max' in changes) {
    if ([min,max].some(n => n != null && (!Number.isInteger(Number(n)) || Number(n)<0 || Number(n)>1000000))) return 'Enter Whole, Nonnegative Buy-Ins Up To 1,000,000.';
    if (min != null && max != null && Number(min)>Number(max)) return 'Minimum Buy-In Exceeds Maximum Buy-In.';
  }
  if (changes.timezone) {
    try { new Intl.DateTimeFormat('en', { timeZone: changes.timezone }); }
    catch { return 'Select A Valid Time Zone.'; }
  }
  if (changes.website_url && !/^https?:\/\//i.test(changes.website_url)) return 'Use An Http Or Https Website Address.';
  return '';
}

export function confirmedGroup(result, id, changes) {
  const group = result?.group;
  return !!(result?.success && group?.id === id && group.updated_at &&
    Object.keys(changes).every(key => Object.hasOwn(group,key) && normalize(key,group[key]) === changes[key]));
}

export function discoveryState(group, listing, slug) {
  if (!group || group.is_active === false || group.is_private !== false || group.visibility !== 'public') return 'Private';
  if (!listing || listing.private) return 'Unconfirmed';
  if (!listing.listed) return 'Paused';
  if (!listing.fresh) return 'Inactive';
  return slug ? 'Listed' : 'Unconfirmed';
}

// Recover work only within the same signed-in console. No roster or invitation data.
export function rebaseDraft(base, draft, current) {
  if (!base || base.id !== current?.id) return { draft: {}, conflicts: [] };
  const edits = changesFor(base, draft);
  const conflicts = [];
  for (const key of Object.keys(edits)) {
    const value = normalize(key, current[key]);
    if (edits[key] === value) delete edits[key];
    else if (normalize(key, base[key]) !== value) conflicts.push(key);
  }
  return {draft: edits, conflicts};
}

const historyLabels = Object.freeze({
  ...fields, is_private:'Private Group', auto_generate_games:'Automatic Scheduling', default_stakes:'Default Stakes',
  city:'City', state:'State', tagline:'Tagline', typical_day:'Game Day', typical_time:'Start Time',
  frequency:'Frequency', cover_photo_url:'Cover Image', profile_photo_url:'Profile Image', tags:'Tags',
  settings:'Listing Preferences', is_active:'Active Group', smoking_policy:'Smoking Policy',
  is_21_plus:'Age Requirement', is_charity:'Charity Game', charity_beneficiary:'Charity',
  auto_generate_weeks_ahead:'Schedule Horizon', auto_ban_after_flakes:'Attendance Rule',
});
export function historyLines(change) {
  if (!Array.isArray(change?.fields)) return [];
  return change.fields.filter(key => typeof key === 'string' && Object.hasOwn(historyLabels,key)).map(key => {
    const label = historyLabels[key];
    const before = change.before?.[key], after = change.after?.[key];
    const valid = value => key === 'max_players' ? Number.isInteger(value) && value >= 2 && value <= 100 :
      ['is_private','requires_approval','auto_generate_games'].includes(key) && typeof value === 'boolean';
    const show = value => typeof value === 'boolean' ? (value ? 'On' : 'Off') : value;
    return valid(before) && valid(after) ? label + ' · ' + show(before) + ' → ' + show(after) : label;
  });
}
