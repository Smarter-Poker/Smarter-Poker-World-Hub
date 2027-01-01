// Mirror Commander on card text, event details and host templates. This
// warning supplements the server's general-area-only location projection.
const residential = /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){1,5}(?:street|st|avenue|ave|lane|ln|road|rd|drive|dr|blvd|boulevard|court|ct|way|terrace|ter|place|pl|pkwy|parkway|circle|cir|highway|hwy|trail|trl|crescent|cres)\b|(?:maps\.app\.goo\.gl|maps\.google\.|google\.com\/maps|maps\.apple\.com|goo\.gl\/maps|waze\.com\/)/i;
export function locationProblem(...texts) {
  return texts.some(text => typeof text === 'string' && sensitiveLocation(text))
    ? 'Remove Street Addresses And Map Links. Players Contact The Host Directly For The Address.'
    : null;
}

/** The text with each match of the street address rule replaced, so a city named after it can still be read. */
export const withoutStreetAddress=(text,mark)=>text.replace(new RegExp(residential.source,'gi'),mark);

function sensitiveLocation(text) {
  // Decode escaped segments independently. A literal percent in "25% off"
  // must not defeat the location check for the rest of a post or media URL.
  let value = text;
  for (let pass = 0; pass < 2 && value.includes('%'); pass++) {
    value = value.replace(/(?:%[\da-f]{2})+/gi, segment => {
      try { return decodeURIComponent(segment); }
      catch { return segment.replace(/%([0-7][\da-f])/gi, (_, code) => String.fromCharCode(parseInt(code, 16))); }
    });
  }
  value = value.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
  if (residential.test(value.replace(/[-_+]+/g, ' '))) return true;
  return /(?:\bgeo:|maps\.app\.goo\.gl|maps\.apple\/|openstreetmap\.org\/|\b(?:latitude|longitude)\s*[:=]\s*-?\d|[-+]?\d{1,2}\.\d{4,}\s*[,; ]\s*[-+]?\d{1,3}\.\d{4,})/i.test(value);
}

export const memberText=value=>locationProblem(value)?'Location Hidden · Contact The Host Directly For The Address.':value;

export function memberPosts(data){
  return {...data,posts:data.posts.map(p=>({...p,content:memberText(p.content),
    photo:!data.private && typeof p.photo==='string' &&
      /^https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co\/storage\/v1\/object\/public\/social-media\/comment-images?\/[a-zA-Z0-9_/-]+\.(?:jpe?g|png|webp)$/i.test(p.photo)?p.photo:null,
    replies:(p.replies||[]).map(r=>({...r,content:memberText(r.content)}))})),
    polls:data.polls.map(p=>({...p,question:memberText(p.question),
      options:p.options?.map(o=>({...o,label:memberText(o.label)}))}))};
}

// Old social posts and room descriptions predate the write-time validation.
// Apply the same location filter after projecting each public response, before
// it can enter HTML, structured data, a share preview or a directory cache.
// Keep identifiers, dates, counts and share codes intact.
const publicText = new Set([
  'name','display_name','host','description','tagline','title','content','neighborhood','food_drinks',
  'city','state','country','default_stakes','default_game_type','typical_day','frequency','typical_time',
  'game_type','stakes','structure','next_game_type','next_game_stakes','next_game_title','next_game_structure',
  'games_offered','contact_phone','website_url','media_urls','avatar_url','cover_url','host_avatar',
  'profile_photo_url','cover_photo_url','slug','social_page_slug','canonical_slug','detailUrl','smarter_poker','location_city','location_state',
  'image_urls','video_url','tournament_name','schedule_summary','schedule_description','stakes_cash','website','logo_url',
]);
export function publicLocationFilter(value, key='') {
  if (Array.isArray(value)) return value.map(item => publicLocationFilter(item,key)).filter(item=>item!=null);
  if (value && typeof value==='object') {
    return Object.fromEntries(Object.entries(value).map(([field,item])=>[field,publicLocationFilter(item,field)]));
  }
  if (typeof value!=='string' || !publicText.has(key) || !locationProblem(value)) return value;
  if (key==='name') return 'Home Game';
  if (key==='display_name' || key==='host') return 'Host';
  if (key==='content' || key==='description') return 'Contact The Host Directly For The Address.';
  return null;
}
