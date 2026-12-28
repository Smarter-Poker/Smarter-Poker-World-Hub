import {locationProblem,memberText} from '../../../src/lib/home-games/memberPrivacy.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { validateBase64Image } from '../../../src/lib/security/uploadValidation.mjs';

export const config={api:{bodyParser:{sizeLimit:'3mb'}}};
const uuid=value=>typeof value==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

async function normalize(raw) {
  const checked=validateBase64Image(raw,{maxBytes:2*1024*1024,allowedMimes:['image/jpeg','image/png','image/webp']});
  if (!checked.ok) return null;
  const {default:sharp}=await import('sharp');
  try {
    // Decode a single still, respect orientation, discard source metadata
    // and trailing bytes. Never store or return the original upload.
    const photo=await sharp(checked.buffer,{limitInputPixels:16000000,failOn:'warning'})
      .rotate().resize(960,960,{fit:'inside',withoutEnlargement:true})
      .flatten({background:'#101b30'}).jpeg({quality:74}).toBuffer();
    return photo.length<=196608 ? photo.toString('base64') : null;
  } catch { return null; }
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.method!=='POST') return res.status(405).json({error:'POST Required'});
  const {group,action,id,caption,album,consent,enabled,image}=req.body || {};
  if (!applyRateLimit(req,res,['list','read'].includes(action)?LIMITS.read:LIMITS.write)) return;
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({error:'Sign In First'});
  if (!uuid(group) || !['list','read','remove','upload','anniversary'].includes(action) ||
    (['read','upload','remove'].includes(action) && !uuid(id))) return res.status(400).json({error:'Invalid Album Request'});
  try {
    const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,requireServiceRoleKey('home-games/album'));
    const {user}=await getServerUserWithFallback(req,db);
    if (!user?.id) return res.status(401).json({error:'Sign In First'});
    const call=(op,input)=>db.rpc('hg_album',{p_group:group,p_actor:user.id,p_action:op,p_data:input});
    const payload={};
    if (action==='anniversary') payload.enabled=enabled===true;
    if (action==='read' || action==='remove') payload.id=id;
    if (action==='upload') {
      if (consent!==true || typeof caption!=='string' || typeof album!=='string' ||
         !album.trim() || !caption.trim() || caption.length>180 || album.length>60)
        return res.status(400).json({error:'Album, Caption And Permission Required'});
      if (locationProblem(album,caption)) return res.status(400).json({error:'Contact The Host Directly For The Address'});
      if (!(await call('inspect',{})).data?.ok) return res.status(403).json({error:'Membership Required'});
      const jpeg=await normalize(image);
      if (!jpeg) return res.status(422).json({error:'Choose A Smaller JPEG, PNG Or WebP Photo'});
      Object.assign(payload,{id,caption,album,consent,jpeg});
    }
    const {data,error}=await call(action,payload);
    if (error?.message==='ALBUM_FULL') return res.status(409).json({error:'Album Storage Full. Remove A Photo First.'});
    if (error || !data?.ok) return res.status(403).json({error:'Album Access Unavailable'});
    if (action==='list' && Array.isArray(data.photos))
      data.photos=data.photos.map(row=>({...row,album:memberText(row.album),caption:memberText(row.caption)}));
    return res.status(200).json(data);
  } catch (error) {
    if (sendServiceKeyMissing(res,error)) return;
    return res.status(503).json({error:'Album Unavailable'});
  }
}
