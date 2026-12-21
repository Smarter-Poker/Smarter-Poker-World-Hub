// Only explicit user choices and receipt references belong in this contract.
// Authorization, profile, and action data always come from the fresh feed.
export const inboxFilters = {
    all:'All Notifications', unread:'Unread', personal:'Personal', pages:'Followed Pages', older:'Earlier History',
};
export const filters = {
    ...inboxFilters, joins:'New Members', today:'Joined Today', attention:'Needs Attention',
    unresolved:'Unresolved Actions', welcome:'Pending Welcomes', ticket:'Outstanding Tickets', unused:'Unused Tickets',
    onboarding:'Incomplete Onboarding', returning:'Returning Members', favorite:'Favorite Joins',
    pinned:'Pinned', priority:'Priority Joins', due:'Follow-Up Due', snoozed:'Snoozed', dismissed:'Dismissed Joins',
};
export const defaults = {
    pins:[], priority:[], snooze:{}, saved:null, folders:[], compact:false, grouped:false,
    previews:true, historyDays:0,
};
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const text = (value,max) => typeof value==='string' && value.length<=max && !/[\x00-\x1f]/.test(value);
const list = (items,valid) => Array.isArray(items) && items.length<=30 && items.every(valid);
const object = o => o && typeof o==='object' && !Array.isArray(o);

export function validView(v) {
    return object(v) && typeof v.filter==='string' && Object.hasOwn(filters,v.filter) && text(v.query,80) && !v.query.includes('*') &&
        (v.clubId==='' || (uuid(v.clubId) && !Object.hasOwn(inboxFilters,v.filter))) &&
        Object.keys(v).every(k=>['filter','query','clubId'].includes(k));
}

export function validSettings(s) {
    return object(s) && Object.keys(s).every(k=>Object.hasOwn(defaults,k)) &&
        list(s.pins,uuid) && list(s.priority,k=>text(k,200) && /^(club|campaign|referral):/.test(k)) &&
        object(s.snooze) && list(Object.keys(s.snooze),uuid) &&
        Object.values(s.snooze).every(n=>Number.isSafeInteger(n) && n>0 && n<8640000000000000) &&
        (s.saved===null || validView(s.saved)) && [0,7,30,90].includes(s.historyDays) &&
        [s.compact,s.grouped,s.previews].every(v=>typeof v==='boolean') &&
        Array.isArray(s.folders) && s.folders.length<=12 && s.folders.every(f=>object(f) &&
            text(f.name,32) && !!f.name.trim() && validView(f.view) && Object.keys(f).length===2) &&
        new Set(s.folders.map(f=>f.name.trim().toLowerCase())).size===s.folders.length;
}

export function matchesInbox(row,filter,prefs,now) {
    const unread = !row.read && !row.is_read;
    const old = !unread && Date.parse(row.created_at)<now-(prefs.historyDays||90)*86400000;
    if (filter==='older') return old;
    if (filter==='unread') return unread;
    if (filter==='personal' && row._source==='poker') return false;
    if (filter==='pages' && row._source!=='poker') return false;
    return !prefs.historyDays || !old || prefs.pins?.includes(row.id) || !!prefs.snooze?.[row.id];
}

export function safeDestination(path,origin) {
    if (typeof path!=='string' || /[\\\x00-\x1f]/.test(path) || !/^(?:\/(?!\/)|https:\/\/)/i.test(path)) return null;
    try {
        const u = new URL(path,origin);
        if (u.username || u.password || (u.origin!==origin && u.origin!=='https://smarter.poker')) return null;
        if (/^\/\/|%2f|%5c/i.test(u.pathname) || /^\/(?:api|_next)(?:\/|$)/i.test(u.pathname)) return null;
        return u;
    } catch { return null; }
}
