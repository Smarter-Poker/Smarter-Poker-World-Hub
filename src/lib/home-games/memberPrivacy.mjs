// Mirror Commander on card text, event details and host templates. This
// warning supplements the server's general-area-only location projection.
const residential = /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){1,5}(?:street|st|avenue|ave|lane|ln|road|rd|drive|dr|blvd|boulevard|court|ct|way|terrace|place|pl)\b|(?:maps\.app\.goo\.gl|maps\.google\.|google\.com\/maps|maps\.apple\.com|goo\.gl\/maps|waze\.com\/)/i;
export function locationProblem(...texts) {
  return texts.some(text => typeof text === 'string' && sensitiveLocation(text))
    ? 'Remove Street Addresses And Map Links. Players Contact The Host Directly For The Address.'
    : null;
}


function sensitiveLocation(text) {
  let value=text.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g,'');
  try { value=decodeURIComponent(value); } catch { /* Keep checking the literal text. */ }
  return residential.test(value) || /(?:\bgeo:|maps\.app\.goo\.gl|maps\.apple\/|openstreetmap\.org\/|\b(?:latitude|longitude)\s*[:=]\s*-?\d|[-+]?\d{1,2}\.\d{4,}\s*[,; ]\s*[-+]?\d{1,3}\.\d{4,})/i.test(value);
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
