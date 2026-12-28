// A structured member post uses hg_night's existing member visibility, moderation,
// duplicate suppression, deletion and reply rules. A post is never proof of a
// reservation, membership, host identity or ownership of lost property.
export const categories = {
  requests: 'Game Requests',
  hands: 'Hand Review',
  items: 'Lost And Found',
};
export const choices = {
  format: ['Hold’em Cash', 'Omaha Cash', 'Mixed Games', 'Tournament'],
  day: ['Any Day','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],
  time: ['Any Time','Morning','Afternoon','Evening','Late Night'],
  pace: ['Any Style','Beginner Friendly','Social','Competitive'],
  status: ['Lost','Found'],
  item: ['Keys','Phone','Glasses','Wallet','Clothing','Bag','Electronics','Other'],
  variant: ['Hold’em','Omaha'],
  decision: ['Fold Or Call','Call Or Raise','Check Or Bet','Bet Sizing','Review Equity'],
};
const sep = ' · ';
function cards(value,counts) {
  if (typeof value !== 'string' || value.length > 35) return null;
  const raw = value.trim().replace(/10/gi,'T').replace(/[ ,]/g,'');
  if (!counts.includes(raw.length / 2) || !/^(?:[2-9TJQKA][shdc])*$/i.test(raw)) return null;
  return (raw.match(/../g) || []).map(s=>s[0].toUpperCase()+s[1].toLowerCase());
}

export function composeExchange(kind, input = {}) {
  if (kind === 'requests' || kind === 'items') {
    const fields = kind === 'requests' ? ['format','day','time','pace'] : ['status','item'];
    if (!fields.every(field => choices[field].includes(input[field]))) return null;
    return [kind === 'requests' ? 'Game Request' : 'Lost And Found', ...fields.map(field=>input[field])].join(sep);
  }
  if (kind !== 'hands' || !choices.variant.includes(input.variant) || !choices.decision.includes(input.decision)) return null;
  const count = input.variant === 'Omaha' ? 4 : 2;
  const hero = cards(input.hero, [count]);
  const opponent = cards(input.opponent ?? '', [0,count]);
  const board = cards(input.board ?? '', [0,3,4,5]);
  if (!hero || !opponent || !board) return null;
  const all = [...hero,...opponent,...board];
  if (new Set(all).size !== all.length) return null;
  return ['Hand Review', input.variant, hero.join(' '), opponent.join(' ') || 'Unknown', board.join(' ') || 'Preflop',input.decision].join(sep);
}

// A generic update can contain arbitrary text. Rebuild and compare before using
// any part of it as structured data or as input to an outbound link.
export function readExchange(text) {
  if (typeof text !== 'string' || text.length > 180) return null;
  const [label,a,b,c,d,e] = text.split(sep);
  if (label === 'Game Request' && text === composeExchange('requests',{format:a,day:b,time:c,pace:d})) return {kind:'requests',summary:[a,b,c,d].join(sep)};
  if (label === 'Lost And Found' && text === composeExchange('items',{status:a,item:b})) return {kind:'items',summary:[a,b].join(sep)};
  if (label !== 'Hand Review') return null;
  const hand = {variant:a,hero:b,opponent:c==='Unknown'?'':c,board:d==='Preflop'?'':d,decision:e};
  if (text !== composeExchange('hands',hand)) return null;
  const query = 'variant='+(a==='Omaha'?'plo4':'holdem')+'&hero='+encodeURIComponent(b)
    +(hand.opponent?'&villain='+encodeURIComponent(c):'')+(hand.board?'&board='+encodeURIComponent(d):'');
  return {kind:'hands',summary:[a,e].join(sep),hero:b,opponent:c,board:d,calculator:'/hub/training/equity-calculator?'+query};
}

export function exchangeRows(posts,kind) {
  if (!Array.isArray(posts) || !Object.hasOwn(categories,kind)) return [];
  const rows=[];
  for (const post of posts) {
    if (!post?.id) continue;
    const parsed=readExchange(post.content);
    if (parsed?.kind===kind) rows.push({post,parsed});
  }
  if (kind==='requests') rows.sort((a,b)=>
    Number(!!b.post.is_pinned)-Number(!!a.post.is_pinned) ||
    Number(b.post.likes_count||0)-Number(a.post.likes_count||0));
  return rows;
}

export const resources = [
  ['Poker Academy','/hub/training/academy'],
  ['Hand Lab','/hub/training/hand-lab'],
  ['Group Trivia','/hub/trivia/group-quiz'],
  ['Club Arena','/hub/club-arena'],
  ['Bankroll Manager','/hub/bankroll-manager'],
  ['Toke Tracker','/hub/toke-tracker'],
  ['Video Library','/hub/video-library'],
  ['Merch Store','/hub/merch-store'],
];
